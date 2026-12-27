// Lightweight IndexedDB store for uploaded actual DTR PDF/image data URLs.
// Prevents localStorage 5 MB QuotaExceededError while keeping large actual DTR PDFs
// available across refreshes for viewing and Gmail attachment.

const DB_NAME = 'payroll_reports_dtr_files_v1';
const STORE_NAME = 'files';
const DB_VERSION = 1;

export interface StoredDtrSourceFile {
  key: string; // `${monthKey}::${employeeId}`
  monthKey: string;
  employeeId: string;
  fileName: string;
  dataUrl: string;
  updatedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex('monthKey', 'monthKey', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export function buildDtrFileKey(monthKey: string, employeeId: string): string {
  return `${monthKey}::${employeeId}`;
}

const SAFE_DTR_SOURCE_DATA_URL_RE =
  /^data:(application\/pdf|image\/(png|jpeg|webp));base64,[A-Za-z0-9+/=\s]+$/i;
const MAX_DTR_SOURCE_DATA_URL_LEN = 35 * 1024 * 1024; // ~26 MB decoded cap

export function isSafeDtrSourceDataUrl(value: string | undefined | null): value is string {
  if (!value || typeof value !== 'string') return false;
  if (value.length > MAX_DTR_SOURCE_DATA_URL_LEN) return false;
  return SAFE_DTR_SOURCE_DATA_URL_RE.test(value.trim());
}

export function sanitizeDtrFileName(rawName: string | undefined, fallback = 'DTR.pdf'): string {
  const clean = String(rawName || fallback)
    .replace(/[\x00-\x1F\x7F/\\"]/g, '_')
    .trim()
    .slice(0, 160);
  return clean || fallback;
}

export interface DecodedDtrSourceFile {
  bytes: Uint8Array;
  mimeType: string;
  isPdf: boolean;
}

export function decodeSafeDtrSourceFile(
  dataUrl: string | undefined | null
): DecodedDtrSourceFile | null {
  if (!isSafeDtrSourceDataUrl(dataUrl)) return null;
  const trimmed = dataUrl.trim();
  const commaIdx = trimmed.indexOf(',');
  if (commaIdx <= 0) return null;
  const header = trimmed.slice(0, commaIdx);
  const mimeMatch = header.match(/^data:(application\/pdf|image\/(?:png|jpeg|webp));base64$/i);
  if (!mimeMatch) return null;
  const mimeType = mimeMatch[1].toLowerCase();
  const cleanBase64 = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  try {
    const binary = atob(cleanBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return {
      bytes,
      mimeType,
      isPdf: mimeType === 'application/pdf',
    };
  } catch {
    return null;
  }
}

export function openSafeDtrSourceFile(dataUrl: string | undefined | null): boolean {
  const decoded = decodeSafeDtrSourceFile(dataUrl);
  if (!decoded) return false;
  try {
    const blob = new Blob([decoded.bytes.slice().buffer], { type: decoded.mimeType });
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return true;
  } catch {
    return false;
  }
}

export async function saveDtrSourceFile(
  monthKey: string,
  employeeId: string,
  fileName: string,
  dataUrl: string
): Promise<void> {
  if (!monthKey || !employeeId || !isSafeDtrSourceDataUrl(dataUrl)) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredDtrSourceFile = {
        key: buildDtrFileKey(monthKey, employeeId),
        monthKey,
        employeeId,
        fileName: sanitizeDtrFileName(fileName),
        dataUrl,
        updatedAt: new Date().toISOString(),
      };
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save DTR file'));
    });
    db.close();
  } catch {
    // Ignore storage failures (e.g. private browsing restrictions)
  }
}

export async function loadAllDtrSourceFiles(): Promise<StoredDtrSourceFile[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<StoredDtrSourceFile[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []) as StoredDtrSourceFile[]);
      req.onerror = () => reject(req.error || new Error('Failed to read DTR files'));
    });
    db.close();
    return rows.filter((row) => isSafeDtrSourceDataUrl(row?.dataUrl));
  } catch {
    return [];
  }
}
