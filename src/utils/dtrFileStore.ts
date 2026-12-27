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

export async function saveDtrSourceFile(
  monthKey: string,
  employeeId: string,
  fileName: string,
  dataUrl: string
): Promise<void> {
  if (!monthKey || !employeeId || !dataUrl) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredDtrSourceFile = {
        key: buildDtrFileKey(monthKey, employeeId),
        monthKey,
        employeeId,
        fileName: fileName || 'DTR.pdf',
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
    return rows;
  } catch {
    return [];
  }
}
