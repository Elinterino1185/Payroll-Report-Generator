import type { ParsedDtrRecordFromApi } from '../types/dtr';
import { authFetch } from './adminAuth';

const MAX_IMAGE_WIDTH = 1400;
const MAX_IMAGE_HEIGHT = 1900;
const RESIZE_SIZE_THRESHOLD_BYTES = 250 * 1024;
const JPEG_QUALITY = 0.82;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function guessMimeType(file: File): string {
  if (file.type) {
    return file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; revoke: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, revoke: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image ${file.name}`));
    };
    img.src = url;
  });
}

/**
 * Prepares a DTR PDF or image for fast, reliable upload to /api/parse-dtr.
 * - PDFs are sent untouched.
 * - Large/oversized image scans are downscaled cleanly (max 1800x2400) and JPEG-encoded
 *   so upload and OCR run noticeably faster while keeping small timestamp digits sharp.
 */
export async function prepareDtrFilePayload(
  file: File
): Promise<{ base64: string; mimeType: string }> {
  const mimeType = guessMimeType(file);
  if (mimeType === 'application/pdf' || !mimeType.startsWith('image/')) {
    const base64 = await readFileAsDataUrl(file);
    return { base64, mimeType };
  }

  try {
    const { img, revoke } = await loadImageFromFile(file);
    try {
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const scale = Math.min(1, MAX_IMAGE_WIDTH / srcW, MAX_IMAGE_HEIGHT / srcH);
      const needsResize = scale < 1;
      const needsCompress = file.size > RESIZE_SIZE_THRESHOLD_BYTES && mimeType !== 'image/jpeg';

      if (!needsResize && !needsCompress) {
        const base64 = await readFileAsDataUrl(file);
        return { base64, mimeType };
      }

      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const base64 = await readFileAsDataUrl(file);
        return { base64, mimeType };
      }

      // White background prevents transparent PNG scans from turning black as JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      return { base64: dataUrl, mimeType: 'image/jpeg' };
    } finally {
      revoke();
    }
  } catch {
    const base64 = await readFileAsDataUrl(file);
    return { base64, mimeType };
  }
}

/**
 * Runs async work over items with a fixed upper concurrency limit while preserving result order.
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runners = Array.from(
    { length: Math.min(Math.max(1, concurrency), items.length) },
    async () => {
      while (nextIndex < items.length) {
        const current = nextIndex;
        nextIndex += 1;
        results[current] = await worker(items[current], current);
      }
    }
  );

  await Promise.all(runners);
  return results;
}

export interface DtrBatchParseItem {
  ok: boolean;
  fileName: string;
  records: ParsedDtrRecordFromApi[];
  error?: string;
}

export function deduplicateSelectedFiles(files: File[]): {
  uniqueFiles: File[];
  duplicateFiles: File[];
} {
  const seen = new Set<string>();
  const uniqueFiles: File[] = [];
  const duplicateFiles: File[] = [];
  for (const f of files) {
    const key = `${f.name.toLowerCase()}::${f.size}::${f.lastModified}`;
    if (seen.has(key)) {
      duplicateFiles.push(f);
    } else {
      seen.add(key);
      uniqueFiles.push(f);
    }
  }
  return { uniqueFiles, duplicateFiles };
}

export async function parseDtrFilesBatch(
  files: File[],
  options: {
    knownEmployees?: { name: string; empNo: string }[];
    defaultMonth: number;
    defaultYear: number;
    concurrency?: number;
    allowCloudFallback?: boolean;
    onProgress?: (completed: number, total: number) => void;
    onItemComplete?: (item: DtrBatchParseItem, index: number) => void;
  }
): Promise<DtrBatchParseItem[]> {
  const { safeParseJsonResponse } = await import('./apiResponse');
  const { parseDtrPdfLocallyOffline } = await import('./offlineDtrPdfParser');
  const concurrency = options.concurrency ?? 4;
  const allowCloudFallback = options.allowCloudFallback !== false;
  let completed = 0;
  const total = files.length;

  return runWithConcurrency<File, DtrBatchParseItem>(files, concurrency, async (file, index) => {
    let result: DtrBatchParseItem;
    try {
      const mimeTypeGuess = guessMimeType(file);
      const isPdf = mimeTypeGuess === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

      const sourceFileDataUrl = await readFileAsDataUrl(file).catch(() => undefined);

      // 1. Offline-first path: try deterministic local PDF text extraction first (no internet needed)
      let hadSelectableText = false;
      let localParseError: string | null = null;
      if (isPdf) {
        try {
          const localParsed = await parseDtrPdfLocallyOffline(
            file,
            options.defaultMonth,
            options.defaultYear
          );
          hadSelectableText = localParsed.hasSelectableText;
          const usableRecords = localParsed.records.filter(
            (rec) => Array.isArray(rec.entries) && rec.entries.length > 0
          );
          if (usableRecords.length > 0) {
            result = {
              ok: true,
              fileName: file.name,
              records: usableRecords.map((rec) => ({ ...rec, sourceFileDataUrl })),
            };
            options.onItemComplete?.(result, index);
            return result;
          }
        } catch (localErr) {
          localParseError = localErr instanceof Error ? localErr.message : String(localErr);
          // Fall through to cloud scanner if online
        }
      }

      // 2. If offline or cloud fallback disabled, explain clearly without making a network call
      if (!allowCloudFallback) {
        result = {
          ok: false,
          fileName: file.name,
          records: [],
          error: isPdf
            ? hadSelectableText
              ? 'Offline Mode is active and no readable Form 48 punch rows were detected locally. Switch to Online Mode to try cloud scanning.'
              : localParseError
              ? `Could not read PDF locally (${localParseError}).`
              : 'Offline Mode is active and this PDF appears to be a scanned image (no selectable text). Switch to Online Mode to scan image/photo DTRs.'
            : 'Offline Mode is active. Switch to Online Mode to scan photo/image DTRs; text-based PDFs work offline.',
        };
        options.onItemComplete?.(result, index);
        return result;
      }

      // 3. Online cloud OCR fallback for scanned PDFs and photo/image DTRs
      const { base64, mimeType } = await prepareDtrFilePayload(file);
      const res = await authFetch('/api/parse-dtr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64: base64,
          mimeType,
          fileName: file.name,
          defaultMonth: options.defaultMonth,
          defaultYear: options.defaultYear,
        }),
      });

      const payload = await safeParseJsonResponse<{
        error?: string;
        records?: DtrBatchParseItem['records'];
      }>(res, file.name);

      if (!res.ok) {
        let errorText = payload.error || `Failed to parse ${file.name}`;
        if (res.status === 503 && isPdf && !hadSelectableText && !localParseError) {
          errorText = `Scanned/image PDF (no selectable text). ${errorText}`;
        } else if (res.status === 503 && localParseError) {
          errorText = `Local PDF reader failed (${localParseError}). ${errorText}`;
        }
        result = {
          ok: false,
          fileName: file.name,
          records: [],
          error: errorText,
        };
      } else {
        const payloadRecords = payload.records || [];
        result = {
          ok: true,
          fileName: file.name,
          records: payloadRecords.map((rec) => ({ ...rec, sourceFileDataUrl })),
        };
      }
    } catch (err) {
      result = {
        ok: false,
        fileName: file.name,
        records: [],
        error: err instanceof Error ? err.message : `Failed to parse ${file.name}`,
      };
    } finally {
      completed += 1;
      options.onProgress?.(completed, total);
    }
    options.onItemComplete?.(result, index);
    return result;
  });
}
