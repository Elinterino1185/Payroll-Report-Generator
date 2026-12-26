var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});

// server.ts
import dotenv from "dotenv";
import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs2 from "fs";
import http from "http";
import path2 from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// serverSqlite.ts
import fs from "fs";
import { createRequire } from "module";
import path from "path";
import initSqlJs from "sql.js";
var nodeRequire = typeof __require === "function" ? __require : createRequire(import.meta.url);
var DB_FILENAME = "payroll-reports.db";
var SQLITE_HEADER = Buffer.from("SQLite format 3\0", "ascii");
var sqlStatic = null;
var dbInstance = null;
var dbDataDir = "";
var dbFilePath = "";
var initPromise = null;
function resolveWasmDir() {
  const entry = nodeRequire.resolve("sql.js/dist/sql-wasm.js");
  const dir = path.dirname(entry);
  const unpackedDir = dir.replace(/app\.asar([\\/])/i, "app.asar.unpacked$1");
  return unpackedDir !== dir && fs.existsSync(unpackedDir) ? unpackedDir : dir;
}
function ensureSchema(db) {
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
function persistDbAtomic() {
  if (!dbInstance || !dbFilePath || !dbDataDir) return;
  if (!dbFilePath.startsWith(dbDataDir + path.sep)) {
    throw new Error("Database path outside configured data directory.");
  }
  if (!fs.existsSync(dbDataDir)) {
    fs.mkdirSync(dbDataDir, { recursive: true });
  }
  const bytes = Buffer.from(dbInstance.export());
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, bytes);
  fs.renameSync(tmpPath, dbFilePath);
}
async function initSqliteStore(dataDir) {
  const resolvedDir = path.resolve(dataDir);
  const resolvedFile = path.resolve(resolvedDir, DB_FILENAME);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
    throw new Error("Invalid database directory.");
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
        locateFile: (file) => path.join(wasmDir, file)
      });
      const existingBytes = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath) : null;
      const db = existingBytes ? new sqlStatic.Database(new Uint8Array(existingBytes)) : new sqlStatic.Database();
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
async function getDb() {
  if (!dbInstance) {
    if (!dbDataDir) {
      throw new Error("SQLite store is not initialized yet.");
    }
    await initSqliteStore(dbDataDir);
  }
  if (!dbInstance) {
    throw new Error("Failed to open SQLite database.");
  }
  return dbInstance;
}
function queryScalarInt(db, sql) {
  const stmt = db.prepare(sql);
  try {
    if (!stmt.step()) return 0;
    const row = stmt.get();
    return Number(row[0] || 0);
  } finally {
    stmt.free();
  }
}
async function getSqliteDbStats() {
  const db = await getDb();
  const snapshotCount = queryScalarInt(db, "SELECT COUNT(*) FROM report_history");
  const monthlyPeriodCount = queryScalarInt(db, "SELECT COUNT(*) FROM monthly_sheets");
  let sizeBytes = 0;
  try {
    if (fs.existsSync(dbFilePath)) {
      sizeBytes = fs.statSync(dbFilePath).size;
    }
  } catch {
    sizeBytes = 0;
  }
  return {
    dbEngine: "sqlite",
    dbFileName: DB_FILENAME,
    sizeBytes,
    snapshotCount,
    monthlyPeriodCount
  };
}
function readKvJson(db, key) {
  const stmt = db.prepare("SELECT value_json FROM workspace_kv WHERE key = ?");
  try {
    stmt.bind([key]);
    if (!stmt.step()) return null;
    const row = stmt.get();
    return JSON.parse(String(row[0]));
  } catch {
    return null;
  } finally {
    stmt.free();
  }
}
function writeKvJson(db, key, value, updatedAt) {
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
async function loadAllSqliteState() {
  const db = await getDb();
  const employees = readKvJson(db, "employees");
  const settings = readKvJson(db, "settings");
  const range = readKvJson(
    db,
    "dataset_range"
  );
  const sheetsByMonth = {};
  const sheetsStmt = db.prepare("SELECT month_key, sheets_json FROM monthly_sheets");
  try {
    while (sheetsStmt.step()) {
      const row = sheetsStmt.get();
      const mKey = String(row[0] || "");
      if (!mKey) continue;
      try {
        sheetsByMonth[mKey] = JSON.parse(String(row[1]));
      } catch {
      }
    }
  } finally {
    sheetsStmt.free();
  }
  const history = [];
  const histStmt = db.prepare(
    "SELECT snapshot_json FROM report_history ORDER BY created_at DESC"
  );
  try {
    while (histStmt.step()) {
      const row = histStmt.get();
      try {
        history.push(JSON.parse(String(row[0])));
      } catch {
      }
    }
  } finally {
    histStmt.free();
  }
  const dbStats = await getSqliteDbStats();
  const hasData = employees !== null || settings !== null || Object.keys(sheetsByMonth).length > 0 || history.length > 0;
  return {
    hasData,
    dbStats,
    employees,
    settings,
    dataSetStartRow: typeof range?.startRow === "number" && range.startRow >= 1 ? range.startRow : null,
    dataSetEndRow: typeof range?.endRow === "number" && range.endRow >= 1 ? range.endRow : null,
    sheetsByMonth,
    history
  };
}
async function saveSqliteWorkspace(params) {
  const db = await getDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.run("BEGIN TRANSACTION");
  try {
    if (Array.isArray(params.employees)) {
      writeKvJson(db, "employees", params.employees, now);
    }
    if (params.settings && typeof params.settings === "object") {
      writeKvJson(db, "settings", params.settings, now);
    }
    if (typeof params.dataSetStartRow === "number") {
      writeKvJson(
        db,
        "dataset_range",
        {
          startRow: params.dataSetStartRow,
          endRow: params.dataSetEndRow ?? null
        },
        now
      );
    }
    db.run("COMMIT");
  } catch (err) {
    db.run("ROLLBACK");
    throw err;
  }
  persistDbAtomic();
  return getSqliteDbStats();
}
async function saveSqliteMonthSheets(monthKey, monthSheets) {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new Error("Invalid month key format.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const db = await getDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const keysCount = Object.keys(monthSheets || {}).length;
  if (keysCount === 0) {
    const delStmt = db.prepare("DELETE FROM monthly_sheets WHERE month_key = ?");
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
async function saveAllSqliteSheets(sheetsByMonth) {
  const db = await getDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.run("BEGIN TRANSACTION");
  try {
    db.run("DELETE FROM monthly_sheets");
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
          now
        ]);
      }
    } finally {
      stmt.free();
    }
    db.run("COMMIT");
  } catch (err) {
    db.run("ROLLBACK");
    throw err;
  }
  persistDbAtomic();
  return getSqliteDbStats();
}
async function upsertSqliteHistorySnapshot(snapshot) {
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
      JSON.stringify(snapshot)
    ]);
  } finally {
    stmt.free();
  }
  persistDbAtomic();
  return getSqliteDbStats();
}
async function deleteSqliteHistorySnapshot(id) {
  const db = await getDb();
  const stmt = db.prepare("DELETE FROM report_history WHERE id = ?");
  try {
    stmt.run([id]);
  } finally {
    stmt.free();
  }
  persistDbAtomic();
  return getSqliteDbStats();
}
async function exportSqliteDatabaseBuffer() {
  const db = await getDb();
  persistDbAtomic();
  return {
    buffer: Buffer.from(db.export()),
    fileName: DB_FILENAME
  };
}
async function importSqliteDatabaseBuffer(rawBuffer) {
  if (rawBuffer.length < 100 || !rawBuffer.subarray(0, 16).equals(SQLITE_HEADER)) {
    throw new Error("The uploaded file is not a valid SQLite (.db) database.");
  }
  await getDb();
  if (!sqlStatic) {
    throw new Error("SQLite runtime not available.");
  }
  let candidateDb = null;
  try {
    candidateDb = new sqlStatic.Database(new Uint8Array(rawBuffer));
    const tableStmt = candidateDb.prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name IN ('workspace_kv', 'monthly_sheets', 'report_history')`
    );
    const found = /* @__PURE__ */ new Set();
    try {
      while (tableStmt.step()) {
        found.add(String(tableStmt.get()[0]));
      }
    } finally {
      tableStmt.free();
    }
    if (!found.has("workspace_kv") || !found.has("monthly_sheets") || !found.has("report_history")) {
      throw new Error(
        "This SQLite file does not match the Payroll Reports Generator database schema."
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

// server.ts
var currentFile = typeof __filename === "string" && __filename ? __filename : fileURLToPath(import.meta.url);
var currentDir = typeof __dirname === "string" && __dirname ? __dirname : path2.dirname(currentFile);
var PORT = Number(process.env.PORT || 3e3);
var HOST = process.env.BIND_HOST || "0.0.0.0";
var distDir = process.env.DIST_DIR ? path2.resolve(process.env.DIST_DIR) : path2.resolve(currentDir, "dist");
var isProduction = process.env.NODE_ENV === "production";
var cachedGeminiClient = null;
var cachedGeminiKey = "";
function getGeminiClient(forceRecreate = false) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (forceRecreate || !cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
        timeout: 9e4,
        // Disable internal Request.clone() retries; outer loop sends fresh requests cleanly
        // to avoid Node undici "TypeError: unusable" errors on large base64 PDF uploads.
        retryOptions: { attempts: 1 }
      }
    });
  }
  return cachedGeminiClient;
}
var app = express();
app.use(express.json({ limit: "30mb" }));
var modelCooldownUntil = /* @__PURE__ */ new Map();
var MAX_CONCURRENT_GEMINI = 3;
var activeGeminiCalls = 0;
var geminiWaitQueue = [];
async function acquireGeminiSlot() {
  if (activeGeminiCalls < MAX_CONCURRENT_GEMINI) {
    activeGeminiCalls += 1;
    return;
  }
  await new Promise((resolve) => geminiWaitQueue.push(resolve));
  activeGeminiCalls += 1;
}
function releaseGeminiSlot() {
  activeGeminiCalls = Math.max(0, activeGeminiCalls - 1);
  const next = geminiWaitQueue.shift();
  if (next) next();
}
function isDailyQuotaMessage(message) {
  return /per day|requests per day|daily/i.test(message);
}
function parseRetryDelayMs(message) {
  const retryMatch = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
    const hrs = Number(retryMatch[1] || 0);
    const mins = Number(retryMatch[2] || 0);
    const secs = Number(retryMatch[3] || 0);
    const totalMs = Math.ceil((hrs * 3600 + mins * 60 + secs) * 1e3);
    if (totalMs > 0) return totalMs;
  }
  return 0;
}
function parseDailyCooldownMs(message) {
  const parsed = parseRetryDelayMs(message);
  if (parsed > 0) return parsed;
  if (isDailyQuotaMessage(message)) {
    return 60 * 60 * 1e3;
  }
  return 0;
}
app.get("/api/health", (_req, res) => {
  res.status(200).json({ ok: true });
});
app.get("/api/app/version", (_req, res) => {
  res.status(200).json({
    version: "1.0.2",
    appName: "Payroll Reports Generator",
    releasedAt: "2026-12-25",
    cloudOcrAvailable: Boolean(process.env.GEMINI_API_KEY)
  });
});
var ADMIN_AUTH_DIR = process.env.APP_DATA_DIR ? path2.resolve(process.env.APP_DATA_DIR) : path2.resolve(__dirname, ".data");
var dataEnvFile = path2.join(ADMIN_AUTH_DIR, ".env");
if (dataEnvFile.startsWith(ADMIN_AUTH_DIR + path2.sep) && fs2.existsSync(dataEnvFile)) {
  dotenv.config({ path: dataEnvFile, override: false });
}
var ADMIN_AUTH_FILE = path2.join(ADMIN_AUTH_DIR, "admin-auth.json");
var SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var MAX_LOGIN_ATTEMPTS = 5;
var LOGIN_WINDOW_MS = 10 * 60 * 1e3;
var SCRYPT_KEYLEN = 64;
var adminSessions = /* @__PURE__ */ new Map();
var loginAttempts = /* @__PURE__ */ new Map();
function hashPasswordScrypt(password, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  return {
    salt: salt.toString("hex"),
    hash: derived.toString("hex")
  };
}
function verifyPasswordScrypt(password, saltHex, expectedHashHex) {
  try {
    const { hash } = hashPasswordScrypt(password, saltHex);
    const actual = Buffer.from(hash, "hex");
    const expected = Buffer.from(expectedHashHex, "hex");
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
function safeEqualStrings(a, b) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}
function isEnvAdminConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}
var ADMIN_EMAIL_RE = /^[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']+$/;
function isValidAdminEmail(email) {
  const clean = email.trim();
  return clean.length >= 5 && clean.length <= 254 && ADMIN_EMAIL_RE.test(clean);
}
function normalizeSecurityAnswer(answer) {
  return String(answer || "").trim().replace(/\s+/g, " ").toLowerCase();
}
function validateAndHashSecurityQuestions(rawQuestions) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length !== 2) {
    return { ok: false, error: "Please provide 2 distinct security questions and answers." };
  }
  const items = [];
  const seenQuestions = /* @__PURE__ */ new Set();
  for (let i = 0; i < rawQuestions.length; i += 1) {
    const entry = rawQuestions[i] || {};
    const question = String(entry.question || "").trim();
    const rawAnswer = String(entry.answer || "");
    const normalizedAnswer = normalizeSecurityAnswer(rawAnswer);
    if (question.length < 5 || question.length > 160) {
      return {
        ok: false,
        error: `Security question ${i + 1} must be between 5 and 160 characters.`
      };
    }
    const qKey = question.toLowerCase();
    if (seenQuestions.has(qKey)) {
      return {
        ok: false,
        error: "Please choose 2 different security questions."
      };
    }
    seenQuestions.add(qKey);
    if (normalizedAnswer.length < 2 || normalizedAnswer.length > 120) {
      return {
        ok: false,
        error: `Answer for security question ${i + 1} must be between 2 and 120 characters.`
      };
    }
    const { salt, hash } = hashPasswordScrypt(normalizedAnswer);
    items.push({ question, salt, hash });
  }
  return { ok: true, items };
}
function readStoredAdmin() {
  try {
    if (!fs2.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = fs2.readFileSync(ADMIN_AUTH_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed.username || !parsed.salt || !parsed.hash) return null;
    const securityQuestions = Array.isArray(parsed.securityQuestions) ? parsed.securityQuestions.filter(
      (q) => Boolean(q && typeof q.question === "string" && typeof q.salt === "string" && typeof q.hash === "string")
    ).map((q) => ({
      question: q.question,
      salt: q.salt,
      hash: q.hash
    })) : void 0;
    return {
      username: String(parsed.username),
      ...typeof parsed.email === "string" && parsed.email.trim() ? { email: parsed.email.trim() } : {},
      salt: String(parsed.salt),
      hash: String(parsed.hash),
      updatedAt: String(parsed.updatedAt || ""),
      ...securityQuestions && securityQuestions.length > 0 ? { securityQuestions } : {}
    };
  } catch {
    return null;
  }
}
function writeStoredAdmin(cred) {
  fs2.mkdirSync(ADMIN_AUTH_DIR, { recursive: true, mode: 448 });
  fs2.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(cred, null, 2), {
    encoding: "utf8",
    mode: 384
  });
}
function issueSession(username, email = "") {
  const now = Date.now();
  for (const [tok, sess] of adminSessions.entries()) {
    if (sess.expiresAt <= now) adminSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString("base64url");
  adminSessions.set(token, { username, email: email.trim(), expiresAt: now + SESSION_TTL_MS });
  return token;
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const tok = header.slice(7).trim();
  return tok || null;
}
function getValidSession(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return { token, session };
}
function requireAdminAuth(req, res, next) {
  const valid = getValidSession(req);
  if (!valid) {
    res.status(401).json({ error: "Administrator sign-in required." });
    return;
  }
  next();
}
function getClientKey(req) {
  return String(req.ip || req.socket.remoteAddress || "unknown");
}
function checkLoginThrottle(clientKey) {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) return { allowed: true, retryAfterSec: 0 };
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1e3)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}
function recordFailedLogin(clientKey) {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(clientKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}
function clearFailedLogins(clientKey) {
  loginAttempts.delete(clientKey);
}
function verifyAdminCredentials(username, password) {
  const trimmedUser = username.trim();
  if (isEnvAdminConfigured()) {
    const envUser = (process.env.ADMIN_USERNAME || "admin").trim();
    const envPass = process.env.ADMIN_PASSWORD || "";
    const userOk2 = safeEqualStrings(trimmedUser.toLowerCase(), envUser.toLowerCase());
    const passOk2 = safeEqualStrings(password, envPass);
    return { ok: userOk2 && passOk2, canonicalUser: envUser };
  }
  const stored = readStoredAdmin();
  if (!stored) return { ok: false, canonicalUser: "" };
  const userOk = safeEqualStrings(trimmedUser.toLowerCase(), stored.username.toLowerCase());
  const passOk = verifyPasswordScrypt(password, stored.salt, stored.hash);
  return { ok: userOk && passOk, canonicalUser: stored.username };
}
app.get("/api/auth/status", (req, res) => {
  const envConfigured = isEnvAdminConfigured();
  const stored = envConfigured ? null : readStoredAdmin();
  const needsSetup = !envConfigured && !stored;
  const valid = getValidSession(req);
  res.json({
    needsSetup,
    configuredViaEnv: envConfigured,
    hasSecurityQuestions: Boolean(stored?.securityQuestions && stored.securityQuestions.length >= 2),
    username: valid?.session.username || "",
    email: valid ? valid.session.email || stored?.email || "" : "",
    authenticated: Boolean(valid)
  });
});
app.post("/api/auth/setup", (req, res) => {
  if (isEnvAdminConfigured() || readStoredAdmin()) {
    res.status(409).json({
      error: "Administrator account is already configured. Please sign in instead."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (username.length < 3 || username.length > 48 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({
      error: "Username must be 3\u201348 characters using letters, numbers, dots, underscores, or hyphens."
    });
    return;
  }
  if (!isValidAdminEmail(email)) {
    res.status(400).json({
      error: "Please enter a valid email address (such as your DepEd, school, or Gmail address)."
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: "Password must be between 8 and 128 characters." });
    return;
  }
  const sqCheck = validateAndHashSecurityQuestions(body.securityQuestions);
  if (sqCheck.ok === false) {
    res.status(400).json({ error: sqCheck.error });
    return;
  }
  const { salt, hash } = hashPasswordScrypt(password);
  writeStoredAdmin({
    username,
    email,
    salt,
    hash,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    securityQuestions: sqCheck.items
  });
  const token = issueSession(username, email);
  res.status(201).json({
    token,
    username,
    email,
    configuredViaEnv: false,
    hasSecurityQuestions: true
  });
});
app.post("/api/auth/login", async (req, res) => {
  const clientKey = getClientKey(req);
  const throttle = checkLoginThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`
    });
    return;
  }
  if (!isEnvAdminConfigured() && !readStoredAdmin()) {
    res.status(409).json({
      error: "No administrator account exists yet. Complete initial setup first."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!username || !password) {
    res.status(400).json({ error: "Enter both username and password." });
    return;
  }
  const check = verifyAdminCredentials(username, password);
  if (!check.ok) {
    recordFailedLogin(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: "Invalid administrator username or password." });
    return;
  }
  clearFailedLogins(clientKey);
  const envConfigured = isEnvAdminConfigured();
  const stored = envConfigured ? null : readStoredAdmin();
  const email = envConfigured ? String(process.env.ADMIN_EMAIL || "").trim() : stored?.email || "";
  const token = issueSession(check.canonicalUser, email);
  res.json({
    token,
    username: check.canonicalUser,
    email,
    configuredViaEnv: envConfigured,
    hasSecurityQuestions: Boolean(stored?.securityQuestions && stored.securityQuestions.length >= 2)
  });
});
app.post("/api/auth/logout", (req, res) => {
  const token = extractBearerToken(req);
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});
app.post("/api/auth/change-password", requireAdminAuth, (req, res) => {
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error: "Password is managed by the ADMIN_PASSWORD server secret. Update it in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredAdmin();
  if (!stored) {
    res.status(404).json({ error: "Administrator credential record not found." });
    return;
  }
  const body = req.body || {};
  const currentPassword = String(body.currentPassword || "");
  const newPassword = String(body.newPassword || "");
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: "Enter both your current password and a new password." });
    return;
  }
  if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: "New password must be between 8 and 128 characters." });
    return;
  }
  if (newPassword === currentPassword) {
    res.status(400).json({ error: "New password must be different from your current password." });
    return;
  }
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  const current = getValidSession(req);
  for (const tok of adminSessions.keys()) {
    if (tok !== current?.token) adminSessions.delete(tok);
  }
  res.json({ ok: true, message: "Administrator password updated successfully." });
});
app.post("/api/auth/security-questions", requireAdminAuth, (req, res) => {
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error: "Administrator credentials are managed by the ADMIN_PASSWORD server secret in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredAdmin();
  if (!stored) {
    res.status(404).json({ error: "Administrator credential record not found." });
    return;
  }
  const body = req.body || {};
  const currentPassword = String(body.currentPassword || "");
  if (!currentPassword) {
    res.status(400).json({ error: "Enter your current password to save security questions." });
    return;
  }
  if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }
  const sqCheck = validateAndHashSecurityQuestions(body.securityQuestions);
  if (sqCheck.ok === false) {
    res.status(400).json({ error: sqCheck.error });
    return;
  }
  writeStoredAdmin({
    ...stored,
    securityQuestions: sqCheck.items,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  res.json({
    ok: true,
    hasSecurityQuestions: true,
    message: "Security questions saved for password recovery."
  });
});
app.post("/api/auth/forgot/questions", async (req, res) => {
  const clientKey = getClientKey(req);
  const throttle = checkLoginThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`
    });
    return;
  }
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error: "Administrator password is managed by the ADMIN_PASSWORD server secret in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredAdmin();
  if (!stored) {
    res.status(409).json({
      error: "No administrator account exists yet. Complete first-use sign up first."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  if (!username) {
    res.status(400).json({ error: "Enter your administrator username." });
    return;
  }
  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  const questions = stored.securityQuestions || [];
  if (!userOk || questions.length < 2) {
    recordFailedLogin(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    if (userOk && questions.length < 2) {
      res.status(400).json({
        error: "Security questions have not been set up for this account yet. Sign in and add them in School Settings."
      });
      return;
    }
    res.status(404).json({
      error: "No matching administrator account with configured security questions was found."
    });
    return;
  }
  res.json({
    username: stored.username,
    questions: questions.map((q) => q.question)
  });
});
app.post("/api/auth/forgot/reset", async (req, res) => {
  const clientKey = getClientKey(req);
  const throttle = checkLoginThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`
    });
    return;
  }
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error: "Administrator password is managed by the ADMIN_PASSWORD server secret in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredAdmin();
  const questions = stored?.securityQuestions || [];
  if (!stored || questions.length < 2) {
    res.status(409).json({
      error: "Security-question password recovery is not configured for this account."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  const answers = Array.isArray(body.answers) ? body.answers : [];
  const newPassword = String(body.newPassword || "");
  if (!username || answers.length !== questions.length) {
    res.status(400).json({ error: "Enter your username and answer all security questions." });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: "New password must be between 8 and 128 characters." });
    return;
  }
  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  let answersOk = true;
  for (let i = 0; i < questions.length; i += 1) {
    const normalizedAns = normalizeSecurityAnswer(String(answers[i] ?? ""));
    if (!normalizedAns || !verifyPasswordScrypt(normalizedAns, questions[i].salt, questions[i].hash)) {
      answersOk = false;
    }
  }
  if (!userOk || !answersOk) {
    recordFailedLogin(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: "One or more security question answers did not match." });
    return;
  }
  clearFailedLogins(clientKey);
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  adminSessions.clear();
  const email = stored.email || "";
  const token = issueSession(stored.username, email);
  res.json({
    token,
    username: stored.username,
    email,
    configuredViaEnv: false,
    hasSecurityQuestions: true
  });
});
var MOTHER_AUTH_FILE = path2.join(ADMIN_AUTH_DIR, "mother-admin.json");
var motherSessions = /* @__PURE__ */ new Map();
var motherLoginAttempts = /* @__PURE__ */ new Map();
function isEnvMotherConfigured() {
  return Boolean(
    process.env.MOTHER_ADMIN_PASSWORD && process.env.MOTHER_ADMIN_PASSWORD.trim().length > 0
  );
}
function validateAndHashSingleSecurityQuestion(rawQuestion, rawAnswer) {
  const question = String(rawQuestion || "").trim();
  const normalizedAnswer = normalizeSecurityAnswer(String(rawAnswer || ""));
  if (question.length < 5 || question.length > 160) {
    return {
      ok: false,
      error: "Please nominate a security question between 5 and 160 characters."
    };
  }
  if (normalizedAnswer.length < 2 || normalizedAnswer.length > 120) {
    return {
      ok: false,
      error: "Security question answer must be between 2 and 120 characters."
    };
  }
  const { salt, hash } = hashPasswordScrypt(normalizedAnswer);
  return { ok: true, item: { question, salt, hash } };
}
function readStoredMotherAdmin() {
  try {
    if (!fs2.existsSync(MOTHER_AUTH_FILE)) return null;
    const raw = fs2.readFileSync(MOTHER_AUTH_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed.username || !parsed.salt || !parsed.hash) return null;
    const sq = parsed.securityQuestion;
    const validSq = sq && typeof sq.question === "string" && typeof sq.salt === "string" && typeof sq.hash === "string" ? { question: sq.question, salt: sq.salt, hash: sq.hash } : void 0;
    return {
      username: String(parsed.username),
      salt: String(parsed.salt),
      hash: String(parsed.hash),
      updatedAt: String(parsed.updatedAt || ""),
      ...validSq ? { securityQuestion: validSq } : {}
    };
  } catch {
    return null;
  }
}
function writeStoredMotherAdmin(cred) {
  fs2.mkdirSync(ADMIN_AUTH_DIR, { recursive: true, mode: 448 });
  fs2.writeFileSync(MOTHER_AUTH_FILE, JSON.stringify(cred, null, 2), {
    encoding: "utf8",
    mode: 384
  });
}
function issueMotherSession(username) {
  const now = Date.now();
  for (const [tok, sess] of motherSessions.entries()) {
    if (sess.expiresAt <= now) motherSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString("base64url");
  motherSessions.set(token, { username, expiresAt: now + SESSION_TTL_MS });
  return token;
}
function getValidMotherSession(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = motherSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    motherSessions.delete(token);
    return null;
  }
  return { token, session };
}
function requireMotherAuth(req, res, next) {
  if (!getValidMotherSession(req)) {
    res.status(401).json({ error: "Mother Administrator sign-in required." });
    return;
  }
  next();
}
function checkMotherThrottle(clientKey) {
  const now = Date.now();
  const entry = motherLoginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) return { allowed: true, retryAfterSec: 0 };
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1e3))
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}
function recordMotherFailure(clientKey) {
  const now = Date.now();
  const entry = motherLoginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    motherLoginAttempts.set(clientKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}
function clearMotherFailures(clientKey) {
  motherLoginAttempts.delete(clientKey);
}
function verifyMotherCredentials(username, password) {
  const trimmedUser = username.trim();
  if (isEnvMotherConfigured()) {
    const envUser = (process.env.MOTHER_ADMIN_USERNAME || "owner").trim();
    const envPass = process.env.MOTHER_ADMIN_PASSWORD || "";
    const userOk2 = safeEqualStrings(trimmedUser.toLowerCase(), envUser.toLowerCase());
    const passOk2 = safeEqualStrings(password, envPass);
    return { ok: userOk2 && passOk2, canonicalUser: envUser };
  }
  const stored = readStoredMotherAdmin();
  if (!stored) return { ok: false, canonicalUser: "" };
  const userOk = safeEqualStrings(trimmedUser.toLowerCase(), stored.username.toLowerCase());
  const passOk = verifyPasswordScrypt(password, stored.salt, stored.hash);
  return { ok: userOk && passOk, canonicalUser: stored.username };
}
app.get("/api/mother-auth/status", (req, res) => {
  const envConfigured = isEnvMotherConfigured();
  const stored = envConfigured ? null : readStoredMotherAdmin();
  const needsSetup = !envConfigured && !stored;
  const valid = getValidMotherSession(req);
  res.json({
    needsSetup,
    configuredViaEnv: envConfigured,
    hasSecurityQuestion: Boolean(stored?.securityQuestion),
    username: valid?.session.username || "",
    authenticated: Boolean(valid)
  });
});
app.post("/api/mother-auth/setup", (req, res) => {
  if (isEnvMotherConfigured() || readStoredMotherAdmin()) {
    res.status(409).json({
      error: "Mother Administrator account is already configured. Please sign in instead."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (username.length < 3 || username.length > 48 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({
      error: "Username must be 3\u201348 characters using letters, numbers, dots, underscores, or hyphens."
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: "Password must be between 8 and 128 characters." });
    return;
  }
  const sqCheck = validateAndHashSingleSecurityQuestion(
    body.securityQuestion,
    body.securityAnswer
  );
  if (sqCheck.ok === false) {
    res.status(400).json({ error: sqCheck.error });
    return;
  }
  const { salt, hash } = hashPasswordScrypt(password);
  writeStoredMotherAdmin({
    username,
    salt,
    hash,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    securityQuestion: sqCheck.item
  });
  const token = issueMotherSession(username);
  res.status(201).json({
    token,
    username,
    configuredViaEnv: false,
    hasSecurityQuestion: true
  });
});
app.post("/api/mother-auth/login", async (req, res) => {
  const clientKey = getClientKey(req);
  const throttle = checkMotherThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`
    });
    return;
  }
  if (!isEnvMotherConfigured() && !readStoredMotherAdmin()) {
    res.status(409).json({
      error: "No Mother Administrator account exists yet. Complete first-time setup first."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!username || !password) {
    res.status(400).json({ error: "Enter both username and password." });
    return;
  }
  const check = verifyMotherCredentials(username, password);
  if (!check.ok) {
    recordMotherFailure(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: "Invalid Mother Administrator username or password." });
    return;
  }
  clearMotherFailures(clientKey);
  const envConfigured = isEnvMotherConfigured();
  const stored = envConfigured ? null : readStoredMotherAdmin();
  const token = issueMotherSession(check.canonicalUser);
  res.json({
    token,
    username: check.canonicalUser,
    configuredViaEnv: envConfigured,
    hasSecurityQuestion: Boolean(stored?.securityQuestion)
  });
});
app.post("/api/mother-auth/logout", (req, res) => {
  const token = extractBearerToken(req);
  if (token) motherSessions.delete(token);
  res.json({ ok: true });
});
app.post("/api/mother-auth/change-password", requireMotherAuth, (req, res) => {
  if (isEnvMotherConfigured()) {
    res.status(409).json({
      error: "Password is managed by the MOTHER_ADMIN_PASSWORD server secret. Update it in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredMotherAdmin();
  if (!stored) {
    res.status(404).json({ error: "Mother Administrator account record not found." });
    return;
  }
  const body = req.body || {};
  const currentPassword = String(body.currentPassword || "");
  const newPassword = String(body.newPassword || "");
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: "Enter both your current password and a new password." });
    return;
  }
  if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: "New password must be between 8 and 128 characters." });
    return;
  }
  if (newPassword === currentPassword) {
    res.status(400).json({ error: "New password must be different from your current password." });
    return;
  }
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredMotherAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  const current = getValidMotherSession(req);
  for (const tok of motherSessions.keys()) {
    if (tok !== current?.token) motherSessions.delete(tok);
  }
  res.json({ ok: true, message: "Mother Administrator password updated successfully." });
});
app.post(
  "/api/mother-auth/security-question",
  requireMotherAuth,
  (req, res) => {
    if (isEnvMotherConfigured()) {
      res.status(409).json({
        error: "Credentials are managed by the MOTHER_ADMIN_PASSWORD server secret in Settings > Secrets."
      });
      return;
    }
    const stored = readStoredMotherAdmin();
    if (!stored) {
      res.status(404).json({ error: "Mother Administrator account record not found." });
      return;
    }
    const body = req.body || {};
    const currentPassword = String(body.currentPassword || "");
    if (!currentPassword) {
      res.status(400).json({ error: "Enter your current password to update the security question." });
      return;
    }
    if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
      res.status(401).json({ error: "Current password is incorrect." });
      return;
    }
    const sqCheck = validateAndHashSingleSecurityQuestion(
      body.securityQuestion,
      body.securityAnswer
    );
    if (sqCheck.ok === false) {
      res.status(400).json({ error: sqCheck.error });
      return;
    }
    writeStoredMotherAdmin({
      ...stored,
      securityQuestion: sqCheck.item,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    res.json({
      ok: true,
      hasSecurityQuestion: true,
      message: "Nominated security question updated."
    });
  }
);
app.post("/api/mother-auth/forgot/question", async (req, res) => {
  const clientKey = getClientKey(req);
  const throttle = checkMotherThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`
    });
    return;
  }
  if (isEnvMotherConfigured()) {
    res.status(409).json({
      error: "Mother Administrator password is managed by the MOTHER_ADMIN_PASSWORD server secret in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredMotherAdmin();
  if (!stored) {
    res.status(409).json({
      error: "No Mother Administrator account exists yet. Complete first-time setup first."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  if (!username) {
    res.status(400).json({ error: "Enter your Mother Administrator username." });
    return;
  }
  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  if (!userOk || !stored.securityQuestion) {
    recordMotherFailure(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(404).json({
      error: "No matching Mother Administrator account with a security question was found."
    });
    return;
  }
  res.json({
    username: stored.username,
    question: stored.securityQuestion.question
  });
});
app.post("/api/mother-auth/forgot/reset", async (req, res) => {
  const clientKey = getClientKey(req);
  const throttle = checkMotherThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`
    });
    return;
  }
  if (isEnvMotherConfigured()) {
    res.status(409).json({
      error: "Mother Administrator password is managed by the MOTHER_ADMIN_PASSWORD server secret in Settings > Secrets."
    });
    return;
  }
  const stored = readStoredMotherAdmin();
  if (!stored || !stored.securityQuestion) {
    res.status(409).json({
      error: "Security question password recovery is not configured for this account."
    });
    return;
  }
  const body = req.body || {};
  const username = String(body.username || "").trim();
  const normalizedAns = normalizeSecurityAnswer(String(body.answer || ""));
  const newPassword = String(body.newPassword || "");
  if (!username || !normalizedAns) {
    res.status(400).json({ error: "Enter your username and answer your security question." });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: "New password must be between 8 and 128 characters." });
    return;
  }
  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  const ansOk = verifyPasswordScrypt(
    normalizedAns,
    stored.securityQuestion.salt,
    stored.securityQuestion.hash
  );
  if (!userOk || !ansOk) {
    recordMotherFailure(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: "Security question answer did not match." });
    return;
  }
  clearMotherFailures(clientKey);
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredMotherAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  motherSessions.clear();
  const token = issueMotherSession(stored.username);
  res.json({
    token,
    username: stored.username,
    configuredViaEnv: false,
    hasSecurityQuestion: true
  });
});
function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}
app.get("/api/db/state", requireAdminAuth, async (_req, res) => {
  try {
    const state = await loadAllSqliteState();
    res.json(state);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to load SQLite database state."
    });
  }
});
app.put("/api/db/workspace", requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.employees !== void 0 && !Array.isArray(body.employees)) {
      res.status(400).json({ error: "Invalid employees list." });
      return;
    }
    if (body.settings !== void 0 && !isPlainObject(body.settings)) {
      res.status(400).json({ error: "Invalid school settings payload." });
      return;
    }
    if (body.dataSetStartRow !== void 0 && (typeof body.dataSetStartRow !== "number" || !Number.isInteger(body.dataSetStartRow) || body.dataSetStartRow < 1 || body.dataSetStartRow > 1e4)) {
      res.status(400).json({ error: "Invalid DataSet start row." });
      return;
    }
    if (body.dataSetEndRow !== void 0 && body.dataSetEndRow !== null && (typeof body.dataSetEndRow !== "number" || !Number.isInteger(body.dataSetEndRow) || body.dataSetEndRow < 1 || body.dataSetEndRow > 1e5)) {
      res.status(400).json({ error: "Invalid DataSet end row." });
      return;
    }
    const dbStats = await saveSqliteWorkspace({
      employees: body.employees,
      settings: body.settings,
      dataSetStartRow: body.dataSetStartRow,
      dataSetEndRow: body.dataSetEndRow
    });
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to save workspace to SQLite."
    });
  }
});
app.put("/api/db/sheets", requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    if (typeof body.monthKey === "string") {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.monthKey)) {
        res.status(400).json({ error: "Invalid monthKey format (expected YYYY-MM)." });
        return;
      }
      if (!isPlainObject(body.monthSheets)) {
        res.status(400).json({ error: "Invalid monthSheets payload." });
        return;
      }
      const dbStats = await saveSqliteMonthSheets(body.monthKey, body.monthSheets);
      res.json({ ok: true, dbStats });
      return;
    }
    if (isPlainObject(body.sheetsByMonth)) {
      const dbStats = await saveAllSqliteSheets(
        body.sheetsByMonth
      );
      res.json({ ok: true, dbStats });
      return;
    }
    res.status(400).json({ error: "Provide either monthKey + monthSheets or sheetsByMonth." });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to save DTR sheets to SQLite."
    });
  }
});
app.post("/api/db/history", requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const snap = isPlainObject(body.snapshot) ? body.snapshot : null;
    if (!snap || typeof snap.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(snap.id) || typeof snap.title !== "string" || !snap.title.trim() || typeof snap.month !== "number" || !Number.isInteger(snap.month) || snap.month < 1 || snap.month > 12 || typeof snap.year !== "number" || !Number.isInteger(snap.year) || snap.year < 2e3 || snap.year > 2100 || typeof snap.createdAt !== "string" || typeof snap.updatedAt !== "string" || !Array.isArray(snap.employees)) {
      res.status(400).json({ error: "Invalid report history snapshot payload." });
      return;
    }
    const dbStats = await upsertSqliteHistorySnapshot({
      ...snap,
      id: snap.id,
      title: snap.title.trim(),
      month: snap.month,
      year: snap.year,
      note: typeof snap.note === "string" ? snap.note : void 0,
      autoSaved: Boolean(snap.autoSaved),
      createdAt: snap.createdAt,
      updatedAt: snap.updatedAt
    });
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to save report history snapshot."
    });
  }
});
app.delete("/api/db/history/:id", requireAdminAuth, async (req, res) => {
  try {
    const rawId = String(req.params.id || "");
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(rawId)) {
      res.status(400).json({ error: "Invalid snapshot ID." });
      return;
    }
    const dbStats = await deleteSqliteHistorySnapshot(rawId);
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to delete snapshot from SQLite."
    });
  }
});
app.get("/api/db/export-file", requireAdminAuth, async (_req, res) => {
  try {
    const { buffer, fileName } = await exportSqliteDatabaseBuffer();
    res.setHeader("Content-Type", "application/x-sqlite3");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("Content-Length", String(buffer.length));
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to export SQLite database."
    });
  }
});
app.post("/api/db/import-file", requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    if (typeof body.fileBase64 !== "string" || !body.fileBase64.trim()) {
      res.status(400).json({ error: "Missing SQLite database file payload." });
      return;
    }
    const raw = body.fileBase64.trim();
    const cleanB64 = raw.includes(",") ? raw.slice(raw.indexOf(",") + 1) : raw;
    const buffer = Buffer.from(cleanB64, "base64");
    if (buffer.length > 25 * 1024 * 1024) {
      res.status(413).json({ error: "SQLite database file must be 25 MB or smaller." });
      return;
    }
    const dbStats = await importSqliteDatabaseBuffer(buffer);
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Could not import SQLite database file."
    });
  }
});
var ALLOWED_MIME_TYPES = /* @__PURE__ */ new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp"
]);
var DTR_CACHE_MAX = 100;
var dtrParseCache = /* @__PURE__ */ new Map();
function getCachedDtr(key) {
  const hit = dtrParseCache.get(key);
  if (!hit) return null;
  dtrParseCache.delete(key);
  dtrParseCache.set(key, hit);
  return hit;
}
function setCachedDtr(key, records) {
  if (records.length === 0) return;
  if (dtrParseCache.size >= DTR_CACHE_MAX) {
    const oldest = dtrParseCache.keys().next().value;
    if (oldest) dtrParseCache.delete(oldest);
  }
  dtrParseCache.set(key, records);
}
function normalizeServerDtrTime(raw) {
  const s = (raw || "").trim().toUpperCase().replace(/\bA\.?\s*M\.?(?=$|\s)/g, "AM").replace(/\bP\.?\s*M\.?(?=$|\s)/g, "PM").replace(/\b(NN|NOON)\b/g, "PM");
  if (!s || s === "-" || s === "--" || s === "\u2014" || s === "N/A" || s === "NONE") return "";
  const m = s.match(/^(\d{1,2})[:.;](\d{2})(?::\d{2})?\s*(AM|PM|A|P)?$/);
  if (!m) return "";
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const meridiem = m[3];
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm < 0 || mm > 59) return "";
  if (meridiem === "AM" || meridiem === "A") {
    if (hh === 12) hh = 0;
  } else if (meridiem === "PM" || meridiem === "P") {
    if (hh < 12) hh += 12;
  }
  if (hh < 0 || hh > 23) return "";
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
function parseCompactRowLine(line) {
  const parts = String(line || "").split("|");
  const day = Number((parts[0] || "").trim());
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const amIn = normalizeServerDtrTime(parts[1] || "");
  const amOut = normalizeServerDtrTime(parts[2] || "");
  const pmIn = normalizeServerDtrTime(parts[3] || "");
  const pmOut = normalizeServerDtrTime(parts[4] || "");
  const rawRemark = parts.slice(5).join("|").trim();
  const cleanRemark = /^[-–—]+$/.test(rawRemark) ? "" : rawRemark;
  const hasPunch = Boolean(amIn || amOut || pmIn || pmOut);
  const isPureWeekend = !hasPunch && /^(sat(urday)?|sun(day)?)\.?$/i.test(cleanRemark);
  if (isPureWeekend || !hasPunch && !cleanRemark) return null;
  return { day, amIn, amOut, pmIn, pmOut, rawRemark: cleanRemark };
}
app.post("/api/parse-dtr", requireAdminAuth, async (req, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      const isDesktop = Boolean(process.env.APP_DATA_DIR);
      res.status(503).json({
        error: isDesktop ? "Scanned/image DTR OCR needs a GEMINI_API_KEY on this PC. Text-based PDFs parse offline automatically. To scan photo or image-only PDFs, add GEMINI_API_KEY to your app data .env file and restart, or use the published web app." : "Server Gemini API key is not configured. Check your Settings > Secrets panel."
      });
      return;
    }
    const body = req.body;
    const rawBase64 = body.fileBase64?.trim();
    const rawMime = (body.mimeType || "application/pdf").toLowerCase().trim();
    const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    if (!rawBase64) {
      res.status(400).json({ error: "Missing file data." });
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      res.status(400).json({
        error: `Unsupported file type (${rawMime}). Upload a PDF, PNG, JPEG, or WebP DTR.`
      });
      return;
    }
    const base64Data = rawBase64.includes(",") ? rawBase64.slice(rawBase64.indexOf(",") + 1) : rawBase64;
    const nowDate = /* @__PURE__ */ new Date();
    const rawDefaultMonth = Number(body.defaultMonth);
    const rawDefaultYear = Number(body.defaultYear);
    const defaultMonth = Number.isInteger(rawDefaultMonth) && rawDefaultMonth >= 1 && rawDefaultMonth <= 12 ? rawDefaultMonth : nowDate.getMonth() + 1;
    const defaultYear = Number.isInteger(rawDefaultYear) && rawDefaultYear >= 2e3 && rawDefaultYear <= 2100 ? rawDefaultYear : nowDate.getFullYear();
    const cacheKey = crypto.createHash("sha256").update(base64Data).update(`:${defaultMonth}:${defaultYear}`).digest("hex");
    const cached = getCachedDtr(cacheKey);
    if (cached) {
      res.json({
        fileName: body.fileName || "DTR.pdf",
        records: cached,
        cached: true
      });
      return;
    }
    const promptText = `Extract each distinct employee DTR from this Philippine Form 48 / biometric DTR ("${body.fileName || "DTR.pdf"}").

RULES:
1. If TWO identical copies appear side-by-side (LEFT and RIGHT), read ONLY the LEFT copy and ignore the RIGHT copy completely.
2. Copy employeeName and empNo verbatim as printed ("" if missing). Read the exact printed Month (1-12) and 4-digit Year from the "For the Month of ..." header; use ${defaultMonth}/${defaultYear} only if no month/year is printed.
3. For each day 1-31 that has ANY punch OR non-weekend remark (OB, Holiday, Leave, SL, VL, Absent, Travel, Suspended, Power Interruption), emit ONE compact pipe-delimited string in "rows":
   "day|amIn|amOut|pmIn|pmOut|remark"
   - Copy EVERY printed time VERBATIM including seconds and AM/PM if printed (e.g. "3|06:52:52 AM|11:19:04 AM|11:33:29 AM|04:16:50 PM|"). Do NOT convert AM/PM or drop seconds yourself \u2014 copy exact digits as printed.
   - Blank/"-" cells -> leave empty between pipes (e.g. "8|||||Regular Holiday").
   - OMIT completely blank rows AND pure Saturday/Sunday rows with no punches or special remarks.`;
    const contentBlock = normalizedMime === "application/pdf" ? {
      type: "document",
      mime_type: "application/pdf",
      data: base64Data
    } : {
      type: "image",
      mime_type: normalizedMime,
      data: base64Data
    };
    const responseFormat = {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          records: {
            type: "array",
            items: {
              type: "object",
              properties: {
                employeeName: { type: "string" },
                empNo: { type: "string" },
                month: { type: "integer" },
                year: { type: "integer" },
                note: { type: "string" },
                rows: {
                  type: "array",
                  items: { type: "string" }
                }
              },
              required: ["employeeName", "empNo", "month", "year", "note", "rows"]
            }
          }
        },
        required: ["records"]
      }
    };
    const extractErrorStatus = (err) => typeof err === "object" && err !== null && "status" in err ? Number(err.status) : 500;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const runModel = async (model, thinkingLevel, forceNewClient = false) => {
      const client = forceNewClient ? getGeminiClient(true) : ai;
      if (!client) throw new Error("Server Gemini API key is not configured.");
      await acquireGeminiSlot();
      try {
        return await client.interactions.create({
          model,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
          input: [
            { ...contentBlock },
            {
              type: "text",
              text: promptText
            }
          ],
          response_format: responseFormat
        });
      } finally {
        releaseGeminiSlot();
      }
    };
    const primaryModel = "gemini-3.5-flash-lite";
    const fallbackModel = "gemini-helium";
    const primaryBackoffs = [0, 1500, 3e3, 5e3];
    let interaction = null;
    let lastErr = null;
    const isTransientClientError = (msg) => /unusable|unexpected http client error|fetch failed|econnreset|etimedout|socket hang up|terminated|network/i.test(
      msg
    );
    let needFreshClient = false;
    const primaryAvailable = (modelCooldownUntil.get(primaryModel) || 0) <= Date.now();
    if (primaryAvailable) {
      for (let i = 0; i < primaryBackoffs.length; i++) {
        if (primaryBackoffs[i] > 0) await sleep(primaryBackoffs[i]);
        try {
          interaction = await runModel(primaryModel, "minimal", needFreshClient);
          needFreshClient = false;
          break;
        } catch (err) {
          lastErr = err;
          const status = extractErrorStatus(err);
          const msg = err instanceof Error ? err.message : "";
          if (status === 403 || status === 400 && /api[_ ]?key/i.test(msg)) throw err;
          const isRateLimit = status === 429 || /rate limit|resource_exhausted|quota/i.test(msg);
          if (isRateLimit && isDailyQuotaMessage(msg)) {
            const cooldownMs = parseDailyCooldownMs(msg);
            if (cooldownMs > 0) {
              modelCooldownUntil.set(primaryModel, Date.now() + cooldownMs);
            }
            console.warn(`DTR parse: ${primaryModel} daily quota reached; checking fallback.`);
            break;
          }
          const clientNetErr = isTransientClientError(msg);
          if (clientNetErr) {
            needFreshClient = true;
          }
          const isRetryable = isRateLimit || clientNetErr || status === 503 || status === 500 || status === 502 || status === 504 || /overloaded|unavailable/i.test(msg);
          if (!isRetryable) throw err;
          if (isRateLimit) {
            const hintDelay = Math.min(8e3, parseRetryDelayMs(msg));
            if (hintDelay > 0 && i < primaryBackoffs.length - 1) {
              await sleep(hintDelay);
            }
          }
          console.warn(
            `DTR parse: ${primaryModel} transient ${clientNetErr ? "http-client" : `status ${status}`} (attempt ${i + 1}/${primaryBackoffs.length}); retrying.`
          );
        }
      }
    }
    if (!interaction && (modelCooldownUntil.get(fallbackModel) || 0) <= Date.now()) {
      try {
        interaction = await runModel(fallbackModel, "low", needFreshClient);
      } catch (err) {
        lastErr = err;
        const status = extractErrorStatus(err);
        const msg = err instanceof Error ? err.message : "";
        if (status === 403 || status === 400 && /api[_ ]?key/i.test(msg)) throw err;
        const isRateLimit = status === 429 || /rate limit|resource_exhausted|quota/i.test(msg);
        if (isRateLimit && isDailyQuotaMessage(msg)) {
          const cooldownMs = parseDailyCooldownMs(msg);
          if (cooldownMs > 0) {
            modelCooldownUntil.set(fallbackModel, Date.now() + cooldownMs);
          }
          console.warn(`DTR parse: ${fallbackModel} daily quota reached; skipping until reset.`);
        }
      }
    }
    if (!interaction) {
      if (lastErr) throw lastErr;
      res.status(429).json({
        error: "Daily free-tier limit reached for document scanning right now. Please try again later, or select a billing-enabled API key in Settings > Secrets to increase your quota."
      });
      return;
    }
    const jsonText = "output_text" in interaction && typeof interaction.output_text === "string" ? interaction.output_text.trim() : "";
    if (!jsonText) {
      res.status(502).json({
        error: "The parser returned an empty response for this document."
      });
      return;
    }
    const cleanedJsonText = jsonText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(cleanedJsonText);
    const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
    const recordIndexByKey = /* @__PURE__ */ new Map();
    const dedupedRecords = [];
    for (let idx = 0; idx < rawRecords.length; idx++) {
      const rec = rawRecords[idx];
      const entries = [];
      const seenDays = /* @__PURE__ */ new Set();
      for (const line of Array.isArray(rec.rows) ? rec.rows : []) {
        const entry = parseCompactRowLine(line);
        if (!entry || seenDays.has(entry.day)) continue;
        seenDays.add(entry.day);
        entries.push(entry);
      }
      entries.sort((a, b) => a.day - b.day);
      const normName = String(rec.employeeName || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]/g, "");
      if (!normName && entries.length === 0) continue;
      const recMonth = Number.isInteger(rec.month) && rec.month >= 1 && rec.month <= 12 ? rec.month : defaultMonth;
      const recYear = Number.isInteger(rec.year) && rec.year >= 2e3 && rec.year <= 2100 ? rec.year : defaultYear;
      const key = normName ? `${normName}_${recMonth}_${recYear}` : `unnamed_${idx}`;
      const existingIdx = recordIndexByKey.get(key);
      if (existingIdx !== void 0) {
        const target = dedupedRecords[existingIdx];
        const existingDays = new Set(target.entries.map((e) => e.day));
        const newEntries = entries.filter((e) => !existingDays.has(e.day));
        const overlapCount = entries.length - newEntries.length;
        if (newEntries.length > 0 && overlapCount < entries.length * 0.7) {
          target.entries = [...target.entries, ...newEntries].sort((a, b) => a.day - b.day);
          if (!target.empNo && rec.empNo) target.empNo = String(rec.empNo).trim();
        }
        continue;
      }
      recordIndexByKey.set(key, dedupedRecords.length);
      const cleanedEmployeeName = String(rec.employeeName || "").replace(/\(\s*\d{1,8}\s*\)/g, "").replace(/\s+/g, " ").trim();
      dedupedRecords.push({
        employeeName: cleanedEmployeeName,
        empNo: String(rec.empNo || "").trim(),
        month: recMonth,
        year: recYear,
        note: String(rec.note || "").trim(),
        entries
      });
    }
    setCachedDtr(cacheKey, dedupedRecords);
    res.json({
      fileName: body.fileName || "DTR.pdf",
      records: dedupedRecords
    });
  } catch (err) {
    const status = typeof err === "object" && err !== null && "status" in err ? Number(err.status) : 500;
    const message = err instanceof Error ? err.message : "Failed to parse DTR document.";
    if (status === 429 || /rate limit|resource_exhausted|quota/i.test(message)) {
      const isDaily = isDailyQuotaMessage(message);
      console.warn(`DTR parse rate-limited (HTTP 429, daily=${isDaily}).`);
      res.status(429).json({
        error: isDaily ? "Daily free-tier limit reached for document scanning right now. Please try again later, or select a billing-enabled API key in Settings > Secrets to increase your quota." : "Rate limit reached while reading PDFs. Wait a moment and try again."
      });
      return;
    }
    console.error("Error parsing DTR PDF:", message);
    if (status === 403 || status === 400 && /api[_ ]?key/i.test(message)) {
      res.status(status).json({
        error: "API key error while reading the PDF. Please check your key in Settings > Secrets."
      });
      return;
    }
    if (/unusable|unexpected http client error|fetch failed|econnreset|etimedout|socket hang up|terminated/i.test(message)) {
      res.status(503).json({
        error: "Temporary connection error while scanning this DTR. Please re-upload the skipped file."
      });
      return;
    }
    res.status(500).json({ error: message });
  }
});
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});
app.use(
  (err, req, res, next) => {
    if (!req.path.startsWith("/api")) {
      next(err);
      return;
    }
    if (err?.type === "entity.too.large" || err?.status === 413) {
      res.status(413).json({
        error: "Uploaded file is too large. Please upload a smaller PDF or image (under ~20 MB)."
      });
      return;
    }
    if (err?.type === "entity.parse.failed") {
      res.status(400).json({ error: "Invalid request payload." });
      return;
    }
    res.status(err?.status && err.status >= 400 ? err.status : 500).json({
      error: err?.message || "Unexpected server error."
    });
  }
);
async function startServer() {
  if (process.env.PRG_REQUIRE_DESKTOP_GATE === "1" && !process.versions.electron) {
    throw new Error("Desktop server must be launched by the licensed Payroll Reports Generator runtime.");
  }
  await initSqliteStore(ADMIN_AUTH_DIR);
  const hasBuiltDist = fs2.existsSync(path2.join(distDir, "index.html"));
  const serveStatic = isProduction || process.env.NODE_ENV !== "development" && hasBuiltDist && path2.basename(currentFile) === "server.js";
  if (!serveStatic) {
    const { createServer: createViteServer } = await import("vite");
    const enableHmr = process.env.ENABLE_HMR === "true" && process.env.DISABLE_HMR !== "true";
    const vite = await createViteServer({
      plugins: enableHmr ? [] : [
        {
          name: "disable-vite-client-ws",
          enforce: "post",
          transform(code, id) {
            const cleanId = id.split("?")[0].replace(/\\/g, "/");
            if (cleanId.endsWith("/vite/dist/client/client.mjs")) {
              return {
                code: code.replace(
                  /transport\.connect\(createHMRHandler\(handleMessage\)\);?/g,
                  "/* HMR WebSocket disabled */"
                ).replace(
                  /else\s+throw\s+new\s+SendBeforeConnectError\("send was called before connect"\);?/g,
                  "else return;"
                ),
                map: null
              };
            }
            if (cleanId.includes("pwa-entry-point-loaded")) {
              return {
                code: code.replace(
                  /import\.meta\.hot\.send\([^)]*\);?/g,
                  "/* dev SW HMR message skipped while HMR is disabled */"
                ),
                map: null
              };
            }
            return null;
          }
        }
      ],
      server: {
        middlewareMode: true,
        hmr: enableHmr,
        ws: enableHmr ? void 0 : false,
        watch: enableHmr ? {} : null
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(".mjs")) {
            res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          }
        }
      })
    );
    app.get("*", (_req, res) => {
      const indexHtml = path2.join(distDir, "index.html");
      if (fs2.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found. Run npm run build first.");
      }
    });
  }
  app.listen(PORT, HOST, () => {
    console.log(`Payroll Reports Generator server listening on http://${HOST}:${PORT}`);
  });
  if (HOST === "127.0.0.1") {
    try {
      const ipv6LoopbackServer = http.createServer(app);
      ipv6LoopbackServer.on("error", () => {
      });
      ipv6LoopbackServer.listen(PORT, "::1");
    } catch {
    }
  }
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
