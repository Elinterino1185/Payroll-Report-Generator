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

let cachedCloudOcrAvailable: boolean | null = null;
let cachedCloudOcrAt = 0;

async function isServerCloudOcrAvailable(): Promise<boolean> {
  const now = Date.now();
  if (cachedCloudOcrAvailable !== null && now - cachedCloudOcrAt < 60_000) {
    return cachedCloudOcrAvailable;
  }
  try {
    const res = await fetch('/api/app/version');
    if (res.ok) {
      const data = (await res.json()) as { cloudOcrAvailable?: boolean };
      cachedCloudOcrAvailable = Boolean(data?.cloudOcrAvailable);
      cachedCloudOcrAt = now;
      return cachedCloudOcrAvailable;
    }
  } catch {
    // Ignore transient network check errors
  }
  return false;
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
  const allowCloudFallback = options.allowCloudFallback !== false;
  const cloudOcrAvailable = allowCloudFallback ? await isServerCloudOcrAvailable() : false;
  const concurrency = options.concurrency ?? 4;
  let completed = 0;
  const total = files.length;

  return runWithConcurrency<File, DtrBatchParseItem>(files, concurrency, async (file, index) => {
    let result: DtrBatchParseItem;
    try {
      const mimeTypeGuess = guessMimeType(file);
      const isPdf = mimeTypeGuess === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

      const sourceFileDataUrl = await readFileAsDataUrl(file).catch(() => undefined);

      // 1. Offline-first path: try deterministic local PDF text extraction first (instant, zero OCR needed)
      let localParseError: string | null = null;
      if (isPdf) {
        try {
          const localParsed = await parseDtrPdfLocallyOffline(
            file,
            options.defaultMonth,
            options.defaultYear
          );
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
        }
      }

      // 2. If server cloud OCR is configured & Online Mode is active, use /api/parse-dtr first
      if (allowCloudFallback && cloudOcrAvailable) {
        try {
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

          if (res.ok && Array.isArray(payload.records) && payload.records.length > 0) {
            result = {
              ok: true,
              fileName: file.name,
              records: payload.records.map((rec) => ({ ...rec, sourceFileDataUrl })),
            };
            options.onItemComplete?.(result, index);
            return result;
          }
          if (res.status === 503) {
            cachedCloudOcrAvailable = false;
            cachedCloudOcrAt = Date.now();
          }
        } catch {
          // Fall through cleanly to built-in local OCR
        }
      }

      // 3. Keyless built-in local OCR fallback (works offline & on every PC with no API key)
      try {
        const { parseDtrFileWithLocalOcr } = await import('./offlineDtrOcrParser');
        const ocrRecords = await parseDtrFileWithLocalOcr(
          file,
          options.defaultMonth,
          options.defaultYear
        );
        const usableOcrRecords = ocrRecords.filter(
          (rec) => Array.isArray(rec.entries) && rec.entries.length > 0
        );
        if (usableOcrRecords.length > 0) {
          result = {
            ok: true,
            fileName: file.name,
            records: usableOcrRecords.map((rec) => ({ ...rec, sourceFileDataUrl })),
          };
          options.onItemComplete?.(result, index);
          return result;
        }
      } catch (ocrErr) {
        localParseError = ocrErr instanceof Error ? ocrErr.message : String(ocrErr);
      }

      result = {
        ok: false,
        fileName: file.name,
        records: [],
        error: localParseError
          ? `Could not read DTR rows from ${file.name} (${localParseError}).`
          : `No readable Form 48 punch rows were detected in ${file.name}.`,
      };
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
