import {
  EmployeeMonthlySheet,
  ReportHistorySnapshot,
  SchoolEmployee,
  SchoolSettings,
} from '../types/dtr';
import { authFetch } from './adminAuth';

export interface SqliteDbStats {
  dbEngine: 'sqlite';
  dbFileName: string;
  sizeBytes: number;
  snapshotCount: number;
  monthlyPeriodCount: number;
}

export interface SqliteStatePayload {
  hasData: boolean;
  dbStats: SqliteDbStats;
  employees: SchoolEmployee[] | null;
  settings: Partial<SchoolSettings> | null;
  dataSetStartRow: number | null;
  dataSetEndRow: number | null;
  sheetsByMonth: Record<string, Record<string, EmployeeMonthlySheet>>;
  history: ReportHistorySnapshot[];
}

async function parseResponseJson<T>(res: Response, fallbackError: string): Promise<T> {
  let data: (T & { error?: string }) | null = null;
  try {
    data = (await res.json()) as T & { error?: string };
  } catch {
    data = null;
  }
  if (!res.ok || !data) {
    throw new Error(data?.error || fallbackError);
  }
  return data;
}

export async function fetchSqliteState(): Promise<SqliteStatePayload> {
  const res = await authFetch('/api/db/state', { cache: 'no-store' });
  return parseResponseJson<SqliteStatePayload>(
    res,
    'Could not load payroll database.'
  );
}

export async function syncWorkspaceToSqlite(params: {
  employees?: SchoolEmployee[];
  settings?: SchoolSettings;
  dataSetStartRow?: number;
  dataSetEndRow?: number | null;
}): Promise<SqliteDbStats> {
  const res = await authFetch('/api/db/workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseResponseJson<{ ok: boolean; dbStats: SqliteDbStats }>(
    res,
    'Could not save workspace to SQLite.'
  );
  return data.dbStats;
}

export async function syncMonthSheetsToSqlite(
  monthKey: string,
  monthSheets: Record<string, EmployeeMonthlySheet>
): Promise<SqliteDbStats> {
  const res = await authFetch('/api/db/sheets', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ monthKey, monthSheets }),
  });
  const data = await parseResponseJson<{ ok: boolean; dbStats: SqliteDbStats }>(
    res,
    'Could not save monthly attendance sheets to SQLite.'
  );
  return data.dbStats;
}

export async function syncAllSheetsToSqlite(
  sheetsByMonth: Record<string, Record<string, EmployeeMonthlySheet>>
): Promise<SqliteDbStats> {
  const res = await authFetch('/api/db/sheets', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sheetsByMonth }),
  });
  const data = await parseResponseJson<{ ok: boolean; dbStats: SqliteDbStats }>(
    res,
    'Could not sync attendance sheets to SQLite.'
  );
  return data.dbStats;
}

export async function saveHistorySnapshotToSqlite(
  snapshot: ReportHistorySnapshot
): Promise<SqliteDbStats> {
  const res = await authFetch('/api/db/history', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot }),
  });
  const data = await parseResponseJson<{ ok: boolean; dbStats: SqliteDbStats }>(
    res,
    'Could not save history snapshot to SQLite.'
  );
  return data.dbStats;
}

export async function deleteHistorySnapshotFromSqlite(
  id: string
): Promise<SqliteDbStats> {
  const res = await authFetch(`/api/db/history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await parseResponseJson<{ ok: boolean; dbStats: SqliteDbStats }>(
    res,
    'Could not remove history snapshot from SQLite.'
  );
  return data.dbStats;
}

export async function downloadSqliteDatabaseFile(): Promise<void> {
  const res = await authFetch('/api/db/export-file', { cache: 'no-store' });
  if (!res.ok) {
    let message = 'Could not download SQLite database file.';
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData.error) message = errData.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `payroll-reports-${new Date().toISOString().slice(0, 10)}.db`;
  a.click();
  URL.revokeObjectURL(url);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function uploadSqliteDatabaseFile(
  file: File
): Promise<SqliteDbStats> {
  const buf = await file.arrayBuffer();
  const fileBase64 = arrayBufferToBase64(buf);
  const res = await authFetch('/api/db/import-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileBase64 }),
  });
  const data = await parseResponseJson<{ ok: boolean; dbStats: SqliteDbStats }>(
    res,
    'Could not import that SQLite database file.'
  );
  return data.dbStats;
}

export function formatDbSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
