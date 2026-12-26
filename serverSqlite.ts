import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';

const nodeRequire =
  typeof require === 'function' && typeof require.resolve === 'function'
    ? require
    : createRequire(import.meta.url);
const DB_FILENAME = 'payroll-reports.db';
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'ascii');

export interface SqliteDbStats {
  dbEngine: 'sqlite';
  dbFileName: string;
  sizeBytes: number;
  snapshotCount: number;
  monthlyPeriodCount: number;
}

let sqlStatic: SqlJsStatic | null = null;
let dbInstance: Database | null = null;
let dbDataDir = '';
let dbFilePath = '';
let initPromise: Promise<Database> | null = null;

function resolveWasmDir(): string {
  const entry = nodeRequire.resolve('sql.js/dist/sql-wasm.js');
  const dir = path.dirname(entry);
  const unpackedDir = dir.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  return unpackedDir !== dir && fs.existsSync(unpackedDir) ? unpackedDir : dir;
}

function ensureSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS workspace_kv (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS monthly_sheets (
      month_key TEXT PRIMARY KEY,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      sheets_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS report_history (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      month INTEGER NOT NULL,
      year INTEGER NOT NULL,
      note TEXT,
      auto_saved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      snapshot_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_report_history_period
      ON report_history(year DESC, month DESC, created_at DESC);
  `);
}

function persistDbAtomic(): void {
  if (!dbInstance || !dbFilePath || !dbDataDir) return;
  if (!dbFilePath.startsWith(dbDataDir + path.sep)) {
    throw new Error('Database path outside configured data directory.');
  }
  if (!fs.existsSync(dbDataDir)) {
    fs.mkdirSync(dbDataDir, { recursive: true });
  }
  const bytes = Buffer.from(dbInstance.export());
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, bytes);
  fs.renameSync(tmpPath, dbFilePath);
}

export async function initSqliteStore(dataDir: string): Promise<void> {
  const resolvedDir = path.resolve(dataDir);
  const resolvedFile = path.resolve(resolvedDir, DB_FILENAME);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
    throw new Error('Invalid database directory.');
  }
  dbDataDir = resolvedDir;
  dbFilePath = resolvedFile;

  if (dbInstance) return;
  if (!initPromise) {
    initPromise = (async () => {
      if (!fs.existsSync(dbDataDir)) {
        fs.mkdirSync(dbDataDir, { recursive: true });
      }
      const wasmDir = resolveWasmDir();
      sqlStatic = await initSqlJs({
        locateFile: (file: string) => path.join(wasmDir, file),
      });
      const existingBytes = fs.existsSync(dbFilePath)
        ? fs.readFileSync(dbFilePath)
        : null;
      const db = existingBytes
        ? new sqlStatic.Database(new Uint8Array(existingBytes))
        : new sqlStatic.Database();
      ensureSchema(db);
      dbInstance = db;
      if (!existingBytes) {
        persistDbAtomic();
      }
      return db;
    })();
  }
  await initPromise;
}

async function getDb(): Promise<Database> {
  if (!dbInstance) {
    if (!dbDataDir) {
      throw new Error('SQLite store is not initialized yet.');
    }
    await initSqliteStore(dbDataDir);
  }
  if (!dbInstance) {
    throw new Error('Failed to open SQLite database.');
  }
  return dbInstance;
}

function queryScalarInt(db: Database, sql: string): number {
  const stmt = db.prepare(sql);
  try {
    if (!stmt.step()) return 0;
    const row = stmt.get();
    return Number(row[0] || 0);
  } finally {
    stmt.free();
  }
}

export async function getSqliteDbStats(): Promise<SqliteDbStats> {
  const db = await getDb();
  const snapshotCount = queryScalarInt(db, 'SELECT COUNT(*) FROM report_history');
  const monthlyPeriodCount = queryScalarInt(db, 'SELECT COUNT(*) FROM monthly_sheets');
  let sizeBytes = 0;
  try {
    if (fs.existsSync(dbFilePath)) {
      sizeBytes = fs.statSync(dbFilePath).size;
    }
  } catch {
    sizeBytes = 0;
  }
  return {
    dbEngine: 'sqlite',
    dbFileName: DB_FILENAME,
    sizeBytes,
    snapshotCount,
    monthlyPeriodCount,
  };
}

function readKvJson<T>(db: Database, key: string): T | null {
  const stmt = db.prepare('SELECT value_json FROM workspace_kv WHERE key = ?');
  try {
    stmt.bind([key]);
    if (!stmt.step()) return null;
    const row = stmt.get();
    return JSON.parse(String(row[0])) as T;
  } catch {
    return null;
  } finally {
    stmt.free();
  }
}

function writeKvJson(db: Database, key: string, value: unknown, updatedAt: string): void {
  const stmt = db.prepare(
    `INSERT INTO workspace_kv (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_at = excluded.updated_at`
  );
  try {
    stmt.run([key, JSON.stringify(value), updatedAt]);
  } finally {
    stmt.free();
  }
}

export async function loadAllSqliteState(): Promise<{
  hasData: boolean;
  dbStats: SqliteDbStats;
  employees: unknown[] | null;
  settings: Record<string, unknown> | null;
  dataSetStartRow: number | null;
  dataSetEndRow: number | null;
  sheetsByMonth: Record<string, Record<string, unknown>>;
  history: unknown[];
}> {
  const db = await getDb();
  const employees = readKvJson<unknown[]>(db, 'employees');
  const settings = readKvJson<Record<string, unknown>>(db, 'settings');
  const range = readKvJson<{ startRow?: number; endRow?: number | null }>(
    db,
    'dataset_range'
  );

  const sheetsByMonth: Record<string, Record<string, unknown>> = {};
  const sheetsStmt = db.prepare('SELECT month_key, sheets_json FROM monthly_sheets');
  try {
    while (sheetsStmt.step()) {
      const row = sheetsStmt.get();
      const mKey = String(row[0] || '');
      if (!mKey) continue;
      try {
        sheetsByMonth[mKey] = JSON.parse(String(row[1])) as Record<string, unknown>;
      } catch {
        // Ignore malformed row
      }
    }
  } finally {
    sheetsStmt.free();
  }

  const history: unknown[] = [];
  const histStmt = db.prepare(
    'SELECT snapshot_json FROM report_history ORDER BY created_at DESC'
  );
  try {
    while (histStmt.step()) {
      const row = histStmt.get();
      try {
        history.push(JSON.parse(String(row[0])));
      } catch {
        // Ignore malformed snapshot
      }
    }
  } finally {
    histStmt.free();
  }

  const dbStats = await getSqliteDbStats();
  const hasData =
    employees !== null ||
    settings !== null ||
    Object.keys(sheetsByMonth).length > 0 ||
    history.length > 0;

  return {
    hasData,
    dbStats,
    employees,
    settings,
    dataSetStartRow:
      typeof range?.startRow === 'number' && range.startRow >= 1 ? range.startRow : null,
    dataSetEndRow:
      typeof range?.endRow === 'number' && range.endRow >= 1 ? range.endRow : null,
    sheetsByMonth,
    history,
  };
}

export async function saveSqliteWorkspace(params: {
  employees?: unknown[];
  settings?: Record<string, unknown>;
  dataSetStartRow?: number;
  dataSetEndRow?: number | null;
}): Promise<SqliteDbStats> {
  const db = await getDb();
  const now = new Date().toISOString();
  db.run('BEGIN TRANSACTION');
  try {
    if (Array.isArray(params.employees)) {
      writeKvJson(db, 'employees', params.employees, now);
    }
    if (params.settings && typeof params.settings === 'object') {
      writeKvJson(db, 'settings', params.settings, now);
    }
    if (typeof params.dataSetStartRow === 'number') {
      writeKvJson(
        db,
        'dataset_range',
        {
          startRow: params.dataSetStartRow,
          endRow: params.dataSetEndRow ?? null,
        },
        now
      );
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  persistDbAtomic();
  return getSqliteDbStats();
}

export async function saveSqliteMonthSheets(
  monthKey: string,
  monthSheets: Record<string, unknown>
): Promise<SqliteDbStats> {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new Error('Invalid month key format.');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const db = await getDb();
  const now = new Date().toISOString();

  const keysCount = Object.keys(monthSheets || {}).length;
  if (keysCount === 0) {
    const delStmt = db.prepare('DELETE FROM monthly_sheets WHERE month_key = ?');
    try {
      delStmt.run([monthKey]);
    } finally {
      delStmt.free();
    }
  } else {
    const upsertStmt = db.prepare(
      `INSERT INTO monthly_sheets (month_key, year, month, sheets_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(month_key) DO UPDATE SET
         year = excluded.year,
         month = excluded.month,
         sheets_json = excluded.sheets_json,
         updated_at = excluded.updated_at`
    );
    try {
      upsertStmt.run([monthKey, year, month, JSON.stringify(monthSheets), now]);
    } finally {
      upsertStmt.free();
    }
  }

  persistDbAtomic();
  return getSqliteDbStats();
}

export async function saveAllSqliteSheets(
  sheetsByMonth: Record<string, Record<string, unknown>>
): Promise<SqliteDbStats> {
  const db = await getDb();
  const now = new Date().toISOString();
  db.run('BEGIN TRANSACTION');
  try {
    db.run('DELETE FROM monthly_sheets');
    const stmt = db.prepare(
      `INSERT INTO monthly_sheets (month_key, year, month, sheets_json, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    try {
      for (const [mKey, monthSheets] of Object.entries(sheetsByMonth || {})) {
        const match = mKey.match(/^(\d{4})-(\d{2})$/);
        if (!match || !monthSheets || Object.keys(monthSheets).length === 0) continue;
        stmt.run([
          mKey,
          Number(match[1]),
          Number(match[2]),
          JSON.stringify(monthSheets),
          now,
        ]);
      }
    } finally {
      stmt.free();
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  persistDbAtomic();
  return getSqliteDbStats();
}

export interface SnapshotRecordInput {
  id: string;
  title: string;
  month: number;
  year: number;
  note?: string;
  autoSaved?: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function upsertSqliteHistorySnapshot(
  snapshot: SnapshotRecordInput & Record<string, unknown>
): Promise<SqliteDbStats> {
  const db = await getDb();
  const stmt = db.prepare(
    `INSERT INTO report_history (
       id, title, month, year, note, auto_saved, created_at, updated_at, snapshot_json
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       month = excluded.month,
       year = excluded.year,
       note = excluded.note,
       auto_saved = excluded.auto_saved,
       updated_at = excluded.updated_at,
       snapshot_json = excluded.snapshot_json`
  );
  try {
    stmt.run([
      snapshot.id,
      snapshot.title,
      snapshot.month,
      snapshot.year,
      snapshot.note || null,
      snapshot.autoSaved ? 1 : 0,
      snapshot.createdAt,
      snapshot.updatedAt,
      JSON.stringify(snapshot),
    ]);
  } finally {
    stmt.free();
  }
  persistDbAtomic();
  return getSqliteDbStats();
}

export async function deleteSqliteHistorySnapshot(id: string): Promise<SqliteDbStats> {
  const db = await getDb();
  const stmt = db.prepare('DELETE FROM report_history WHERE id = ?');
  try {
    stmt.run([id]);
  } finally {
    stmt.free();
  }
  persistDbAtomic();
  return getSqliteDbStats();
}

export async function exportSqliteDatabaseBuffer(): Promise<{
  buffer: Buffer;
  fileName: string;
}> {
  const db = await getDb();
  persistDbAtomic();
  return {
    buffer: Buffer.from(db.export()),
    fileName: DB_FILENAME,
  };
}

export async function importSqliteDatabaseBuffer(
  rawBuffer: Buffer
): Promise<SqliteDbStats> {
  if (rawBuffer.length < 100 || !rawBuffer.subarray(0, 16).equals(SQLITE_HEADER)) {
    throw new Error('The uploaded file is not a valid SQLite (.db) database.');
  }
  await getDb();
  if (!sqlStatic) {
    throw new Error('SQLite runtime not available.');
  }

  let candidateDb: Database | null = null;
  try {
    candidateDb = new sqlStatic.Database(new Uint8Array(rawBuffer));
    const tableStmt = candidateDb.prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name IN ('workspace_kv', 'monthly_sheets', 'report_history')`
    );
    const found = new Set<string>();
    try {
      while (tableStmt.step()) {
        found.add(String(tableStmt.get()[0]));
      }
    } finally {
      tableStmt.free();
    }

    if (
      !found.has('workspace_kv') ||
      !found.has('monthly_sheets') ||
      !found.has('report_history')
    ) {
      throw new Error(
        'This SQLite file does not match the Payroll Reports Generator database schema.'
      );
    }

    ensureSchema(candidateDb);
    dbInstance?.close();
    dbInstance = candidateDb;
    candidateDb = null;
    persistDbAtomic();
    return getSqliteDbStats();
  } finally {
    if (candidateDb) {
      candidateDb.close();
    }
  }
}
