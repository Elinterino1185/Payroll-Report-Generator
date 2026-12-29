import dotenv from 'dotenv';
import 'dotenv/config';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  deleteSqliteHistorySnapshot,
  exportSqliteDatabaseBuffer,
  importSqliteDatabaseBuffer,
  initSqliteStore,
  loadAllSqliteState,
  saveAllSqliteSheets,
  saveSqliteMonthSheets,
  saveSqliteWorkspace,
  upsertSqliteHistorySnapshot,
} from './serverSqlite';

const currentFile =
  typeof __filename === 'string' && __filename
    ? __filename
    : fileURLToPath(import.meta.url);
const currentDir =
  typeof __dirname === 'string' && __dirname
    ? __dirname
    : path.dirname(currentFile);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.BIND_HOST || '0.0.0.0';
const distDir = process.env.DIST_DIR
  ? path.resolve(process.env.DIST_DIR)
  : path.resolve(currentDir, 'dist');
const isProduction = process.env.NODE_ENV === 'production';

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiClient(forceRecreate = false): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (forceRecreate || !cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 90_000,
        // Disable internal Request.clone() retries; outer loop sends fresh requests cleanly
        // to avoid Node undici "TypeError: unusable" errors on large base64 PDF uploads.
        retryOptions: { attempts: 1 },
      },
    });
  }
  return cachedGeminiClient;
}

const app = express();
app.disable('x-powered-by');
app.use((_req: Request, res: Response, next: express.NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
const defaultJsonParser = express.json({ limit: '1mb' });
const largeJsonParser = express.json({ limit: '150mb' });
const LARGE_JSON_ROUTES = new Set([
  'PUT:/api/db/workspace',
  'PUT:/api/db/sheets',
  'POST:/api/db/history',
  'POST:/api/db/import-file',
  'POST:/api/parse-dtr',
]);
app.use((req: Request, res: Response, next: express.NextFunction) => {
  if (LARGE_JSON_ROUTES.has(`${req.method}:${req.path}`)) {
    next();
    return;
  }
  defaultJsonParser(req, res, next);
});

// Track DAILY quota exhaustion per model so we never stampede a 20/day fallback model
const modelCooldownUntil = new Map<string, number>();

// Limit concurrent in-flight Gemini calls to prevent burst 429 throttling
const MAX_CONCURRENT_GEMINI = 3;
let activeGeminiCalls = 0;
const geminiWaitQueue: (() => void)[] = [];

async function acquireGeminiSlot(): Promise<void> {
  if (activeGeminiCalls < MAX_CONCURRENT_GEMINI) {
    activeGeminiCalls += 1;
    return;
  }
  await new Promise<void>((resolve) => geminiWaitQueue.push(resolve));
  activeGeminiCalls += 1;
}

function releaseGeminiSlot(): void {
  activeGeminiCalls = Math.max(0, activeGeminiCalls - 1);
  const next = geminiWaitQueue.shift();
  if (next) next();
}

function isDailyQuotaMessage(message: string): boolean {
  return /per day|requests per day|daily/i.test(message);
}

function parseRetryDelayMs(message: string): number {
  const retryMatch = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
    const hrs = Number(retryMatch[1] || 0);
    const mins = Number(retryMatch[2] || 0);
    const secs = Number(retryMatch[3] || 0);
    const totalMs = Math.ceil((hrs * 3600 + mins * 60 + secs) * 1000);
    if (totalMs > 0) return totalMs;
  }
  return 0;
}

function parseDailyCooldownMs(message: string): number {
  const parsed = parseRetryDelayMs(message);
  if (parsed > 0) return parsed;
  if (isDailyQuotaMessage(message)) {
    return 60 * 60 * 1000; // 1 hour fallback cooldown for daily exhaustion
  }
  return 0;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({ ok: true });
});

app.get('/api/app/version', (_req: Request, res: Response) => {
  res.status(200).json({
    version: '1.0.2',
    appName: 'Payroll Reports Generator',
    releasedAt: '2026-12-25',
    cloudOcrAvailable: Boolean(process.env.GEMINI_API_KEY),
  });
});

// ---------------------------------------------------------------------------
// Administrator Authentication (scrypt + timingSafeEqual + in-memory Bearer)
// ---------------------------------------------------------------------------
const ADMIN_AUTH_DIR = process.env.APP_DATA_DIR
  ? path.resolve(process.env.APP_DATA_DIR)
  : path.resolve(currentDir, '.data');
const dataEnvFile = path.join(ADMIN_AUTH_DIR, '.env');
if (dataEnvFile.startsWith(ADMIN_AUTH_DIR + path.sep) && fs.existsSync(dataEnvFile)) {
  dotenv.config({ path: dataEnvFile, override: false });
}
const ADMIN_AUTH_FILE = path.join(ADMIN_AUTH_DIR, 'admin-auth.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const SCRYPT_KEYLEN = 64;

interface StoredSecurityQuestion {
  question: string;
  salt: string;
  hash: string;
}

interface StoredAdminCredential {
  username: string;
  email?: string;
  salt: string;
  hash: string;
  updatedAt: string;
  securityQuestions?: StoredSecurityQuestion[];
}

interface AdminSession {
  username: string;
  email: string;
  expiresAt: number;
}

const adminSessions = new Map<string, AdminSession>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  return {
    salt: salt.toString('hex'),
    hash: derived.toString('hex'),
  };
}

function verifyPasswordScrypt(password: string, saltHex: string, expectedHashHex: string): boolean {
  try {
    const { hash } = hashPasswordScrypt(password, saltHex);
    const actual = Buffer.from(hash, 'hex');
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against dummy buffer of equal length to reduce timing differences
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

const ADMIN_EMAIL_RE = /^[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']+$/;

function isValidAdminEmail(email: string): boolean {
  const clean = email.trim();
  return clean.length >= 5 && clean.length <= 254 && ADMIN_EMAIL_RE.test(clean);
}

function normalizeSecurityAnswer(answer: string): string {
  return String(answer || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function validateAndHashSecurityQuestions(
  rawQuestions: unknown
): { ok: true; items: StoredSecurityQuestion[] } | { ok: false; error: string } {
  if (!Array.isArray(rawQuestions) || rawQuestions.length !== 2) {
    return { ok: false, error: 'Please provide 2 distinct security questions and answers.' };
  }
  const items: StoredSecurityQuestion[] = [];
  const seenQuestions = new Set<string>();

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const entry = (rawQuestions[i] || {}) as { question?: string; answer?: string };
    const question = String(entry.question || '').trim();
    const rawAnswer = String(entry.answer || '');
    const normalizedAnswer = normalizeSecurityAnswer(rawAnswer);

    if (question.length < 5 || question.length > 160) {
      return {
        ok: false,
        error: `Security question ${i + 1} must be between 5 and 160 characters.`,
      };
    }
    const qKey = question.toLowerCase();
    if (seenQuestions.has(qKey)) {
      return {
        ok: false,
        error: 'Please choose 2 different security questions.',
      };
    }
    seenQuestions.add(qKey);

    if (normalizedAnswer.length < 2 || normalizedAnswer.length > 120) {
      return {
        ok: false,
        error: `Answer for security question ${i + 1} must be between 2 and 120 characters.`,
      };
    }

    const { salt, hash } = hashPasswordScrypt(normalizedAnswer);
    items.push({ question, salt, hash });
  }

  return { ok: true, items };
}

function readStoredAdmin(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (!parsed.username || !parsed.salt || !parsed.hash) return null;
    const securityQuestions = Array.isArray(parsed.securityQuestions)
      ? parsed.securityQuestions
          .filter(
            (q): q is StoredSecurityQuestion =>
              Boolean(q && typeof q.question === 'string' && typeof q.salt === 'string' && typeof q.hash === 'string')
          )
          .map((q) => ({
            question: q.question,
            salt: q.salt,
            hash: q.hash,
          }))
      : undefined;
    return {
      username: String(parsed.username),
      ...(typeof parsed.email === 'string' && parsed.email.trim()
        ? { email: parsed.email.trim() }
        : {}),
      salt: String(parsed.salt),
      hash: String(parsed.hash),
      updatedAt: String(parsed.updatedAt || ''),
      ...(securityQuestions && securityQuestions.length > 0 ? { securityQuestions } : {}),
    };
  } catch {
    return null;
  }
}

function writeStoredAdmin(cred: StoredAdminCredential): void {
  fs.mkdirSync(ADMIN_AUTH_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(cred, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function issueSession(username: string, email = ''): string {
  const now = Date.now();
  for (const [tok, sess] of adminSessions.entries()) {
    if (sess.expiresAt <= now) adminSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  adminSessions.set(token, { username, email: email.trim(), expiresAt: now + SESSION_TTL_MS });
  return token;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const tok = header.slice(7).trim();
  return tok || null;
}

function getValidSession(req: Request): { token: string; session: AdminSession } | null {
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

function requireAdminAuth(req: Request, res: Response, next: express.NextFunction): void {
  const valid = getValidSession(req);
  if (!valid) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  next();
}

function getClientKey(req: Request): string {
  return String(req.ip || req.socket.remoteAddress || 'unknown');
}

function checkLoginThrottle(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) return { allowed: true, retryAfterSec: 0 };
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedLogin(clientKey: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(clientKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedLogins(clientKey: string): void {
  loginAttempts.delete(clientKey);
}

function verifyAdminCredentials(username: string, password: string): { ok: boolean; canonicalUser: string } {
  const trimmedUser = username.trim();
  if (isEnvAdminConfigured()) {
    const envUser = (process.env.ADMIN_USERNAME || 'admin').trim();
    const envPass = process.env.ADMIN_PASSWORD || '';
    const userOk = safeEqualStrings(trimmedUser.toLowerCase(), envUser.toLowerCase());
    const passOk = safeEqualStrings(password, envPass);
    return { ok: userOk && passOk, canonicalUser: envUser };
  }
  const stored = readStoredAdmin();
  if (!stored) return { ok: false, canonicalUser: '' };
  const userOk = safeEqualStrings(trimmedUser.toLowerCase(), stored.username.toLowerCase());
  const passOk = verifyPasswordScrypt(password, stored.salt, stored.hash);
  return { ok: userOk && passOk, canonicalUser: stored.username };
}

app.get('/api/auth/status', (req: Request, res: Response) => {
  const envConfigured = isEnvAdminConfigured();
  const stored = envConfigured ? null : readStoredAdmin();
  const needsSetup = !envConfigured && !stored;
  const valid = getValidSession(req);
  res.json({
    needsSetup,
    configuredViaEnv: envConfigured,
    hasSecurityQuestions: Boolean(stored?.securityQuestions && stored.securityQuestions.length >= 2),
    username: valid?.session.username || '',
    email: valid ? valid.session.email || stored?.email || '' : '',
    authenticated: Boolean(valid),
  });
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  if (isEnvAdminConfigured() || readStoredAdmin()) {
    res.status(409).json({
      error: 'Administrator account is already configured. Please sign in instead.',
    });
    return;
  }
  const body = (req.body || {}) as {
    username?: string;
    email?: string;
    password?: string;
    securityQuestions?: unknown;
  };
  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (username.length < 3 || username.length > 48 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({
      error: 'Username must be 3–48 characters using letters, numbers, dots, underscores, or hyphens.',
    });
    return;
  }
  if (!isValidAdminEmail(email)) {
    res.status(400).json({
      error: 'Please enter a valid email address (such as your DepEd, school, or Gmail address).',
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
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
    updatedAt: new Date().toISOString(),
    securityQuestions: sqCheck.items,
  });
  const token = issueSession(username, email);
  res.status(201).json({
    token,
    username,
    email,
    configuredViaEnv: false,
    hasSecurityQuestions: true,
  });
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const throttle = checkLoginThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`,
    });
    return;
  }

  if (!isEnvAdminConfigured() && !readStoredAdmin()) {
    res.status(409).json({
      error: 'No administrator account exists yet. Complete initial setup first.',
    });
    return;
  }

  const body = (req.body || {}) as { username?: string; password?: string };
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  if (!username || !password) {
    res.status(400).json({ error: 'Enter both username and password.' });
    return;
  }

  const check = verifyAdminCredentials(username, password);
  if (!check.ok) {
    recordFailedLogin(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: 'Invalid administrator username or password.' });
    return;
  }

  clearFailedLogins(clientKey);
  const envConfigured = isEnvAdminConfigured();
  const stored = envConfigured ? null : readStoredAdmin();
  const email = envConfigured ? String(process.env.ADMIN_EMAIL || '').trim() : stored?.email || '';
  const token = issueSession(check.canonicalUser, email);
  res.json({
    token,
    username: check.canonicalUser,
    email,
    configuredViaEnv: envConfigured,
    hasSecurityQuestions: Boolean(stored?.securityQuestions && stored.securityQuestions.length >= 2),
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAdminAuth, (req: Request, res: Response) => {
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error:
        'Password is managed by the ADMIN_PASSWORD server secret. Update it in Settings > Secrets.',
    });
    return;
  }
  const stored = readStoredAdmin();
  if (!stored) {
    res.status(404).json({ error: 'Administrator credential record not found.' });
    return;
  }

  const body = (req.body || {}) as { currentPassword?: string; newPassword?: string };
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'Enter both your current password and a new password.' });
    return;
  }
  if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }
  if (newPassword === currentPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  });

  // Invalidate all other active sessions for safety
  const current = getValidSession(req);
  for (const tok of adminSessions.keys()) {
    if (tok !== current?.token) adminSessions.delete(tok);
  }

  res.json({ ok: true, message: 'Administrator password updated successfully.' });
});

app.post('/api/auth/security-questions', requireAdminAuth, (req: Request, res: Response) => {
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error:
        'Administrator credentials are managed by the ADMIN_PASSWORD server secret in Settings > Secrets.',
    });
    return;
  }
  const stored = readStoredAdmin();
  if (!stored) {
    res.status(404).json({ error: 'Administrator credential record not found.' });
    return;
  }

  const body = (req.body || {}) as {
    currentPassword?: string;
    securityQuestions?: unknown;
  };
  const currentPassword = String(body.currentPassword || '');
  if (!currentPassword) {
    res.status(400).json({ error: 'Enter your current password to save security questions.' });
    return;
  }
  if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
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
    updatedAt: new Date().toISOString(),
  });

  res.json({
    ok: true,
    hasSecurityQuestions: true,
    message: 'Security questions saved for password recovery.',
  });
});

app.post('/api/auth/forgot/questions', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const throttle = checkLoginThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`,
    });
    return;
  }

  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error:
        'Administrator password is managed by the ADMIN_PASSWORD server secret in Settings > Secrets.',
    });
    return;
  }

  const stored = readStoredAdmin();
  if (!stored) {
    res.status(409).json({
      error: 'No administrator account exists yet. Complete first-use sign up first.',
    });
    return;
  }

  const body = (req.body || {}) as { username?: string };
  const username = String(body.username || '').trim();
  if (!username) {
    res.status(400).json({ error: 'Enter your administrator username.' });
    return;
  }

  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  const questions = stored.securityQuestions || [];
  if (!userOk || questions.length < 2) {
    recordFailedLogin(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    if (userOk && questions.length < 2) {
      res.status(400).json({
        error:
          'Security questions have not been set up for this account yet. Sign in and add them in School Settings.',
      });
      return;
    }
    res.status(404).json({
      error: 'No matching administrator account with configured security questions was found.',
    });
    return;
  }

  res.json({
    username: stored.username,
    questions: questions.map((q) => q.question),
  });
});

app.post('/api/auth/forgot/reset', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const throttle = checkLoginThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`,
    });
    return;
  }

  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error:
        'Administrator password is managed by the ADMIN_PASSWORD server secret in Settings > Secrets.',
    });
    return;
  }

  const stored = readStoredAdmin();
  const questions = stored?.securityQuestions || [];
  if (!stored || questions.length < 2) {
    res.status(409).json({
      error: 'Security-question password recovery is not configured for this account.',
    });
    return;
  }

  const body = (req.body || {}) as {
    username?: string;
    answers?: unknown;
    newPassword?: string;
  };
  const username = String(body.username || '').trim();
  const answers = Array.isArray(body.answers) ? body.answers : [];
  const newPassword = String(body.newPassword || '');

  if (!username || answers.length !== questions.length) {
    res.status(400).json({ error: 'Enter your username and answer all security questions.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }

  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  let answersOk = true;
  for (let i = 0; i < questions.length; i += 1) {
    const normalizedAns = normalizeSecurityAnswer(String(answers[i] ?? ''));
    if (!normalizedAns || !verifyPasswordScrypt(normalizedAns, questions[i].salt, questions[i].hash)) {
      answersOk = false;
    }
  }

  if (!userOk || !answersOk) {
    recordFailedLogin(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: 'One or more security question answers did not match.' });
    return;
  }

  clearFailedLogins(clientKey);
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  });

  // Invalidate all existing sessions and start a fresh session
  adminSessions.clear();
  const email = stored.email || '';
  const token = issueSession(stored.username, email);
  res.json({
    token,
    username: stored.username,
    email,
    configuredViaEnv: false,
    hasSecurityQuestions: true,
  });
});

// ---------------------------------------------------------------------------
// Separate Mother Software Administrator Account (scrypt + custom security question)
// ---------------------------------------------------------------------------
const MOTHER_AUTH_FILE = path.join(ADMIN_AUTH_DIR, 'mother-admin.json');

interface StoredMotherCredential {
  username: string;
  salt: string;
  hash: string;
  updatedAt: string;
  securityQuestion?: StoredSecurityQuestion;
}

interface MotherSession {
  username: string;
  expiresAt: number;
}

const motherSessions = new Map<string, MotherSession>();
const motherLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function isEnvMotherConfigured(): boolean {
  return Boolean(
    process.env.MOTHER_ADMIN_PASSWORD && process.env.MOTHER_ADMIN_PASSWORD.trim().length > 0
  );
}

function validateAndHashSingleSecurityQuestion(
  rawQuestion: unknown,
  rawAnswer: unknown
): { ok: true; item: StoredSecurityQuestion } | { ok: false; error: string } {
  const question = String(rawQuestion || '').trim();
  const normalizedAnswer = normalizeSecurityAnswer(String(rawAnswer || ''));
  if (question.length < 5 || question.length > 160) {
    return {
      ok: false,
      error: 'Please nominate a security question between 5 and 160 characters.',
    };
  }
  if (normalizedAnswer.length < 2 || normalizedAnswer.length > 120) {
    return {
      ok: false,
      error: 'Security question answer must be between 2 and 120 characters.',
    };
  }
  const { salt, hash } = hashPasswordScrypt(normalizedAnswer);
  return { ok: true, item: { question, salt, hash } };
}

function readStoredMotherAdmin(): StoredMotherCredential | null {
  try {
    if (!fs.existsSync(MOTHER_AUTH_FILE)) return null;
    const raw = fs.readFileSync(MOTHER_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredMotherCredential>;
    if (!parsed.username || !parsed.salt || !parsed.hash) return null;
    const sq = parsed.securityQuestion;
    const validSq =
      sq &&
      typeof sq.question === 'string' &&
      typeof sq.salt === 'string' &&
      typeof sq.hash === 'string'
        ? { question: sq.question, salt: sq.salt, hash: sq.hash }
        : undefined;
    return {
      username: String(parsed.username),
      salt: String(parsed.salt),
      hash: String(parsed.hash),
      updatedAt: String(parsed.updatedAt || ''),
      ...(validSq ? { securityQuestion: validSq } : {}),
    };
  } catch {
    return null;
  }
}

function writeStoredMotherAdmin(cred: StoredMotherCredential): void {
  fs.mkdirSync(ADMIN_AUTH_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(MOTHER_AUTH_FILE, JSON.stringify(cred, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function issueMotherSession(username: string): string {
  const now = Date.now();
  for (const [tok, sess] of motherSessions.entries()) {
    if (sess.expiresAt <= now) motherSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  motherSessions.set(token, { username, expiresAt: now + SESSION_TTL_MS });
  return token;
}

function getValidMotherSession(req: Request): { token: string; session: MotherSession } | null {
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

function requireMotherAuth(req: Request, res: Response, next: express.NextFunction): void {
  if (!getValidMotherSession(req)) {
    res.status(401).json({ error: 'Mother Administrator sign-in required.' });
    return;
  }
  next();
}

function checkMotherThrottle(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = motherLoginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) return { allowed: true, retryAfterSec: 0 };
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordMotherFailure(clientKey: string): void {
  const now = Date.now();
  const entry = motherLoginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    motherLoginAttempts.set(clientKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearMotherFailures(clientKey: string): void {
  motherLoginAttempts.delete(clientKey);
}

function verifyMotherCredentials(
  username: string,
  password: string
): { ok: boolean; canonicalUser: string } {
  const trimmedUser = username.trim();
  if (isEnvMotherConfigured()) {
    const envUser = (process.env.MOTHER_ADMIN_USERNAME || 'owner').trim();
    const envPass = process.env.MOTHER_ADMIN_PASSWORD || '';
    const userOk = safeEqualStrings(trimmedUser.toLowerCase(), envUser.toLowerCase());
    const passOk = safeEqualStrings(password, envPass);
    return { ok: userOk && passOk, canonicalUser: envUser };
  }
  const stored = readStoredMotherAdmin();
  if (!stored) return { ok: false, canonicalUser: '' };
  const userOk = safeEqualStrings(trimmedUser.toLowerCase(), stored.username.toLowerCase());
  const passOk = verifyPasswordScrypt(password, stored.salt, stored.hash);
  return { ok: userOk && passOk, canonicalUser: stored.username };
}

app.get('/api/mother-auth/status', (req: Request, res: Response) => {
  const envConfigured = isEnvMotherConfigured();
  const stored = envConfigured ? null : readStoredMotherAdmin();
  const needsSetup = !envConfigured && !stored;
  const valid = getValidMotherSession(req);
  res.json({
    needsSetup,
    configuredViaEnv: envConfigured,
    hasSecurityQuestion: Boolean(stored?.securityQuestion),
    username: valid?.session.username || '',
    authenticated: Boolean(valid),
  });
});

app.post('/api/mother-auth/setup', (req: Request, res: Response) => {
  if (isEnvMotherConfigured() || readStoredMotherAdmin()) {
    res.status(409).json({
      error: 'Mother Administrator account is already configured. Please sign in instead.',
    });
    return;
  }
  const body = (req.body || {}) as {
    username?: string;
    password?: string;
    securityQuestion?: string;
    securityAnswer?: string;
  };
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  if (username.length < 3 || username.length > 48 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({
      error:
        'Username must be 3–48 characters using letters, numbers, dots, underscores, or hyphens.',
    });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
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
    updatedAt: new Date().toISOString(),
    securityQuestion: sqCheck.item,
  });
  const token = issueMotherSession(username);
  res.status(201).json({
    token,
    username,
    configuredViaEnv: false,
    hasSecurityQuestion: true,
  });
});

app.post('/api/mother-auth/login', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const throttle = checkMotherThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`,
    });
    return;
  }
  if (!isEnvMotherConfigured() && !readStoredMotherAdmin()) {
    res.status(409).json({
      error: 'No Mother Administrator account exists yet. Complete first-time setup first.',
    });
    return;
  }
  const body = (req.body || {}) as { username?: string; password?: string };
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) {
    res.status(400).json({ error: 'Enter both username and password.' });
    return;
  }
  const check = verifyMotherCredentials(username, password);
  if (!check.ok) {
    recordMotherFailure(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(401).json({ error: 'Invalid Mother Administrator username or password.' });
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
    hasSecurityQuestion: Boolean(stored?.securityQuestion),
  });
});

app.post('/api/mother-auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) motherSessions.delete(token);
  res.json({ ok: true });
});

app.post('/api/mother-auth/change-password', requireMotherAuth, (req: Request, res: Response) => {
  if (isEnvMotherConfigured()) {
    res.status(409).json({
      error:
        'Password is managed by the MOTHER_ADMIN_PASSWORD server secret. Update it in Settings > Secrets.',
    });
    return;
  }
  const stored = readStoredMotherAdmin();
  if (!stored) {
    res.status(404).json({ error: 'Mother Administrator account record not found.' });
    return;
  }
  const body = (req.body || {}) as { currentPassword?: string; newPassword?: string };
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'Enter both your current password and a new password.' });
    return;
  }
  if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }
  if (newPassword === currentPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredMotherAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  });
  const current = getValidMotherSession(req);
  for (const tok of motherSessions.keys()) {
    if (tok !== current?.token) motherSessions.delete(tok);
  }
  res.json({ ok: true, message: 'Mother Administrator password updated successfully.' });
});

app.post(
  '/api/mother-auth/security-question',
  requireMotherAuth,
  (req: Request, res: Response) => {
    if (isEnvMotherConfigured()) {
      res.status(409).json({
        error:
          'Credentials are managed by the MOTHER_ADMIN_PASSWORD server secret in Settings > Secrets.',
      });
      return;
    }
    const stored = readStoredMotherAdmin();
    if (!stored) {
      res.status(404).json({ error: 'Mother Administrator account record not found.' });
      return;
    }
    const body = (req.body || {}) as {
      currentPassword?: string;
      securityQuestion?: string;
      securityAnswer?: string;
    };
    const currentPassword = String(body.currentPassword || '');
    if (!currentPassword) {
      res.status(400).json({ error: 'Enter your current password to update the security question.' });
      return;
    }
    if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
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
      updatedAt: new Date().toISOString(),
    });
    res.json({
      ok: true,
      hasSecurityQuestion: true,
      message: 'Nominated security question updated.',
    });
  }
);

app.post('/api/mother-auth/forgot/question', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const throttle = checkMotherThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`,
    });
    return;
  }
  if (isEnvMotherConfigured()) {
    res.status(409).json({
      error:
        'Mother Administrator password is managed by the MOTHER_ADMIN_PASSWORD server secret in Settings > Secrets.',
    });
    return;
  }
  const stored = readStoredMotherAdmin();
  if (!stored) {
    res.status(409).json({
      error: 'No Mother Administrator account exists yet. Complete first-time setup first.',
    });
    return;
  }
  const body = (req.body || {}) as { username?: string };
  const username = String(body.username || '').trim();
  if (!username) {
    res.status(400).json({ error: 'Enter your Mother Administrator username.' });
    return;
  }
  const userOk = safeEqualStrings(username.toLowerCase(), stored.username.toLowerCase());
  if (!userOk || !stored.securityQuestion) {
    recordMotherFailure(clientKey);
    await new Promise((r) => setTimeout(r, 350));
    res.status(404).json({
      error: 'No matching Mother Administrator account with a security question was found.',
    });
    return;
  }
  res.json({
    username: stored.username,
    question: stored.securityQuestion.question,
  });
});

app.post('/api/mother-auth/forgot/reset', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const throttle = checkMotherThrottle(clientKey);
  if (!throttle.allowed) {
    res.status(429).json({
      error: `Too many recovery attempts. Please wait ${throttle.retryAfterSec} seconds and try again.`,
    });
    return;
  }
  if (isEnvMotherConfigured()) {
    res.status(409).json({
      error:
        'Mother Administrator password is managed by the MOTHER_ADMIN_PASSWORD server secret in Settings > Secrets.',
    });
    return;
  }
  const stored = readStoredMotherAdmin();
  if (!stored || !stored.securityQuestion) {
    res.status(409).json({
      error: 'Security question password recovery is not configured for this account.',
    });
    return;
  }
  const body = (req.body || {}) as {
    username?: string;
    answer?: string;
    newPassword?: string;
  };
  const username = String(body.username || '').trim();
  const normalizedAns = normalizeSecurityAnswer(String(body.answer || ''));
  const newPassword = String(body.newPassword || '');
  if (!username || !normalizedAns) {
    res.status(400).json({ error: 'Enter your username and answer your security question.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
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
    res.status(401).json({ error: 'Security question answer did not match.' });
    return;
  }
  clearMotherFailures(clientKey);
  const { salt, hash } = hashPasswordScrypt(newPassword);
  writeStoredMotherAdmin({
    ...stored,
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  });
  motherSessions.clear();
  const token = issueMotherSession(stored.username);
  res.json({
    token,
    username: stored.username,
    configuredViaEnv: false,
    hasSecurityQuestion: true,
  });
});

// ---------------------------------------------------------------------------
// SQLite Persistence API (protected by administrator Bearer session)
// ---------------------------------------------------------------------------
function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

app.get('/api/db/state', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const state = await loadAllSqliteState();
    res.json(state);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load SQLite database state.',
    });
  }
});

app.put('/api/db/workspace', requireAdminAuth, largeJsonParser, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      employees?: unknown;
      settings?: unknown;
      dataSetStartRow?: unknown;
      dataSetEndRow?: unknown;
    };

    if (body.employees !== undefined && !Array.isArray(body.employees)) {
      res.status(400).json({ error: 'Invalid employees list.' });
      return;
    }
    if (body.settings !== undefined && !isPlainObject(body.settings)) {
      res.status(400).json({ error: 'Invalid school settings payload.' });
      return;
    }
    if (
      body.dataSetStartRow !== undefined &&
      (typeof body.dataSetStartRow !== 'number' ||
        !Number.isInteger(body.dataSetStartRow) ||
        body.dataSetStartRow < 1 ||
        body.dataSetStartRow > 10000)
    ) {
      res.status(400).json({ error: 'Invalid DataSet start row.' });
      return;
    }
    if (
      body.dataSetEndRow !== undefined &&
      body.dataSetEndRow !== null &&
      (typeof body.dataSetEndRow !== 'number' ||
        !Number.isInteger(body.dataSetEndRow) ||
        body.dataSetEndRow < 1 ||
        body.dataSetEndRow > 100000)
    ) {
      res.status(400).json({ error: 'Invalid DataSet end row.' });
      return;
    }

    const dbStats = await saveSqliteWorkspace({
      employees: body.employees as unknown[] | undefined,
      settings: body.settings as Record<string, unknown> | undefined,
      dataSetStartRow: body.dataSetStartRow as number | undefined,
      dataSetEndRow: body.dataSetEndRow as number | null | undefined,
    });
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save workspace to SQLite.',
    });
  }
});

app.put('/api/db/sheets', requireAdminAuth, largeJsonParser, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      monthKey?: unknown;
      monthSheets?: unknown;
      sheetsByMonth?: unknown;
    };

    if (typeof body.monthKey === 'string') {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.monthKey)) {
        res.status(400).json({ error: 'Invalid monthKey format (expected YYYY-MM).' });
        return;
      }
      if (!isPlainObject(body.monthSheets)) {
        res.status(400).json({ error: 'Invalid monthSheets payload.' });
        return;
      }
      const dbStats = await saveSqliteMonthSheets(body.monthKey, body.monthSheets);
      res.json({ ok: true, dbStats });
      return;
    }

    if (isPlainObject(body.sheetsByMonth)) {
      const dbStats = await saveAllSqliteSheets(
        body.sheetsByMonth as Record<string, Record<string, unknown>>
      );
      res.json({ ok: true, dbStats });
      return;
    }

    res.status(400).json({ error: 'Provide either monthKey + monthSheets or sheetsByMonth.' });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save DTR sheets to SQLite.',
    });
  }
});

app.post('/api/db/history', requireAdminAuth, largeJsonParser, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { snapshot?: unknown };
    const snap = isPlainObject(body.snapshot) ? body.snapshot : null;
    if (
      !snap ||
      typeof snap.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(snap.id) ||
      typeof snap.title !== 'string' ||
      !snap.title.trim() ||
      typeof snap.month !== 'number' ||
      !Number.isInteger(snap.month) ||
      snap.month < 1 ||
      snap.month > 12 ||
      typeof snap.year !== 'number' ||
      !Number.isInteger(snap.year) ||
      snap.year < 2000 ||
      snap.year > 2100 ||
      typeof snap.createdAt !== 'string' ||
      typeof snap.updatedAt !== 'string' ||
      !Array.isArray(snap.employees)
    ) {
      res.status(400).json({ error: 'Invalid report history snapshot payload.' });
      return;
    }

    const dbStats = await upsertSqliteHistorySnapshot({
      ...snap,
      id: snap.id,
      title: snap.title.trim(),
      month: snap.month,
      year: snap.year,
      note: typeof snap.note === 'string' ? snap.note : undefined,
      autoSaved: Boolean(snap.autoSaved),
      createdAt: snap.createdAt,
      updatedAt: snap.updatedAt,
    });
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save report history snapshot.',
    });
  }
});

app.delete('/api/db/history/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid snapshot ID.' });
      return;
    }
    const dbStats = await deleteSqliteHistorySnapshot(rawId);
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to delete snapshot from SQLite.',
    });
  }
});

app.get('/api/db/export-file', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const { buffer, fileName } = await exportSqliteDatabaseBuffer();
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to export SQLite database.',
    });
  }
});

app.post('/api/db/import-file', requireAdminAuth, largeJsonParser, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { fileBase64?: unknown };
    if (typeof body.fileBase64 !== 'string' || !body.fileBase64.trim()) {
      res.status(400).json({ error: 'Missing SQLite database file payload.' });
      return;
    }
    const raw = body.fileBase64.trim();
    const cleanB64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
    const maxEncodedLen = Math.ceil((25 * 1024 * 1024 * 4) / 3) + 16;
    if (cleanB64.length > maxEncodedLen) {
      res.status(413).json({ error: 'SQLite database file must be 25 MB or smaller.' });
      return;
    }
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length > 25 * 1024 * 1024) {
      res.status(413).json({ error: 'SQLite database file must be 25 MB or smaller.' });
      return;
    }
    const dbStats = await importSqliteDatabaseBuffer(buffer);
    res.json({ ok: true, dbStats });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Could not import SQLite database file.',
    });
  }
});

interface ParseDtrRequestBody {
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  knownEmployees?: { name: string; empNo: string }[];
  defaultMonth?: number;
  defaultYear?: number;
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

interface NormalizedDtrEntry {
  day: number;
  amIn: string;
  amOut: string;
  pmIn: string;
  pmOut: string;
  rawRemark: string;
}

interface NormalizedDtrRecord {
  employeeName: string;
  empNo: string;
  month: number;
  year: number;
  note: string;
  entries: NormalizedDtrEntry[];
}

// Bounded in-memory cache so re-uploading the same file returns in milliseconds
const DTR_CACHE_MAX = 100;
const dtrParseCache = new Map<string, NormalizedDtrRecord[]>();

function getCachedDtr(key: string): NormalizedDtrRecord[] | null {
  const hit = dtrParseCache.get(key);
  if (!hit) return null;
  // Refresh insertion order for simple LRU behavior
  dtrParseCache.delete(key);
  dtrParseCache.set(key, hit);
  return hit;
}

function setCachedDtr(key: string, records: NormalizedDtrRecord[]): void {
  if (records.length === 0) return;
  if (dtrParseCache.size >= DTR_CACHE_MAX) {
    const oldest = dtrParseCache.keys().next().value;
    if (oldest) dtrParseCache.delete(oldest);
  }
  dtrParseCache.set(key, records);
}

/**
 * Deterministically normalize printed DTR timestamps ("04:16:50 PM", "06:43:00 AM", "17:45")
 * into exact 24-hour "HH:MM", strictly dropping seconds without LLM rounding mistakes.
 */
function normalizeServerDtrTime(raw: string): string {
  const s = (raw || '')
    .trim()
    .toUpperCase()
    .replace(/\bA\.?\s*M\.?(?=$|\s)/g, 'AM')
    .replace(/\bP\.?\s*M\.?(?=$|\s)/g, 'PM')
    .replace(/\b(NN|NOON)\b/g, 'PM');
  if (!s || s === '-' || s === '--' || s === '—' || s === 'N/A' || s === 'NONE') return '';
  const m = s.match(/^(\d{1,2})[:.;](\d{2})(?::\d{2})?\s*(AM|PM|A|P)?$/);
  if (!m) return '';
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const meridiem = m[3];
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm < 0 || mm > 59) return '';
  if (meridiem === 'AM' || meridiem === 'A') {
    if (hh === 12) hh = 0;
  } else if (meridiem === 'PM' || meridiem === 'P') {
    if (hh < 12) hh += 12;
  }
  if (hh < 0 || hh > 23) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function serverTimeToMinutes(hhmm: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function repairServerOutOfOrderDtrPunches(punches: {
  amIn: string;
  amOut: string;
  pmIn: string;
  pmOut: string;
}): { amIn: string; amOut: string; pmIn: string; pmOut: string } {
  const slots = [punches.amIn, punches.amOut, punches.pmIn, punches.pmOut];
  const occupied: { time: string; mins: number }[] = [];
  for (const s of slots) {
    const m = serverTimeToMinutes(s);
    if (s && m !== null) occupied.push({ time: s, mins: m });
  }
  if (occupied.length < 2) return punches;

  let outOfOrder = false;
  for (let i = 1; i < occupied.length; i++) {
    if (occupied[i].mins < occupied[i - 1].mins) {
      outOfOrder = true;
      break;
    }
  }
  if (!outOfOrder) return punches;

  // Preserve genuine overnight shifts (evening arrival >= 18:00, morning departure <= 08:00, no midday punch)
  const firstMins = occupied[0].mins;
  const lastMins = occupied[occupied.length - 1].mins;
  const hasMiddayPunch = occupied.some((o) => o.mins >= 10 * 60 && o.mins < 17 * 60);
  if (!hasMiddayPunch && firstMins >= 18 * 60 && lastMins <= 8 * 60) {
    return punches;
  }

  const sorted = [...occupied].sort((a, b) => a.mins - b.mins);
  if (sorted.length >= 4) {
    return {
      amIn: sorted[0].time,
      amOut: sorted[1].time,
      pmIn: sorted[2].time,
      pmOut: sorted[3].time,
    };
  }
  if (sorted.length === 3) {
    const m0 = sorted[0].mins;
    const m1 = sorted[1].mins;
    const m2 = sorted[2].mins;
    if (m0 >= 11 * 60 + 30) {
      return { amIn: '', amOut: sorted[0].time, pmIn: sorted[1].time, pmOut: sorted[2].time };
    }
    if (m1 < 12 * 60 && m2 >= 13 * 60) {
      return { amIn: sorted[0].time, amOut: sorted[1].time, pmIn: '', pmOut: sorted[2].time };
    }
    if (m1 >= 12 * 60 && m2 >= 13 * 60 && m2 - m1 >= 60) {
      return { amIn: sorted[0].time, amOut: '', pmIn: sorted[1].time, pmOut: sorted[2].time };
    }
    return { amIn: sorted[0].time, amOut: sorted[1].time, pmIn: sorted[2].time, pmOut: '' };
  }
  const m0 = sorted[0].mins;
  const m1 = sorted[1].mins;
  if (m0 >= 12 * 60) {
    return { amIn: '', amOut: '', pmIn: sorted[0].time, pmOut: sorted[1].time };
  }
  if (m1 < 12 * 60 + 30) {
    return { amIn: sorted[0].time, amOut: sorted[1].time, pmIn: '', pmOut: '' };
  }
  return { amIn: sorted[0].time, amOut: '', pmIn: '', pmOut: sorted[1].time };
}

function parseCompactRowLine(line: string): NormalizedDtrEntry | null {
  const parts = String(line || '').split('|');
  const day = Number((parts[0] || '').trim());
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const repaired = repairServerOutOfOrderDtrPunches({
    amIn: normalizeServerDtrTime(parts[1] || ''),
    amOut: normalizeServerDtrTime(parts[2] || ''),
    pmIn: normalizeServerDtrTime(parts[3] || ''),
    pmOut: normalizeServerDtrTime(parts[4] || ''),
  });
  const { amIn, amOut, pmIn, pmOut } = repaired;
  const rawRemark = parts.slice(5).join('|').trim();
  const cleanRemark = /^[-–—]+$/.test(rawRemark) ? '' : rawRemark;
  const hasPunch = Boolean(amIn || amOut || pmIn || pmOut);
  const isPureWeekend =
    !hasPunch && /^(sat(urday)?|sun(day)?)\.?$/i.test(cleanRemark);
  if (isPureWeekend || (!hasPunch && !cleanRemark)) return null;
  return { day, amIn, amOut, pmIn, pmOut, rawRemark: cleanRemark };
}

app.post('/api/parse-dtr', requireAdminAuth, largeJsonParser, async (req: Request, res: Response) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      const isDesktop = Boolean(process.env.APP_DATA_DIR);
      res.status(503).json({
        error: isDesktop
          ? 'Cloud OCR is not active on this PC; built-in offline OCR will be used automatically.'
          : 'Cloud OCR is temporarily unavailable.',
      });
      return;
    }

    const body = req.body as ParseDtrRequestBody;
    const rawBase64 = body.fileBase64?.trim();
    const rawMime = (body.mimeType || 'application/pdf').toLowerCase().trim();
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

    if (!rawBase64) {
      res.status(400).json({ error: 'Missing file data.' });
      return;
    }

    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      res.status(400).json({
        error: `Unsupported file type (${rawMime}). Upload a PDF, PNG, JPEG, or WebP DTR.`,
      });
      return;
    }

    // Strip data URL prefix if present
    const base64Data = rawBase64.includes(',')
      ? rawBase64.slice(rawBase64.indexOf(',') + 1)
      : rawBase64;

    const nowDate = new Date();
    const rawDefaultMonth = Number(body.defaultMonth);
    const rawDefaultYear = Number(body.defaultYear);
    const defaultMonth =
      Number.isInteger(rawDefaultMonth) && rawDefaultMonth >= 1 && rawDefaultMonth <= 12
        ? rawDefaultMonth
        : nowDate.getMonth() + 1;
    const defaultYear =
      Number.isInteger(rawDefaultYear) && rawDefaultYear >= 2000 && rawDefaultYear <= 2100
        ? rawDefaultYear
        : nowDate.getFullYear();
    const cacheKey = crypto
      .createHash('sha256')
      .update('v2:')
      .update(base64Data)
      .update(`:${defaultMonth}:${defaultYear}`)
      .digest('hex');

    const safeFileName = String(body.fileName || 'DTR.pdf')
      .replace(/[\r\n\t\x00-\x1F\x7F"]/g, ' ')
      .trim()
      .slice(0, 120) || 'DTR.pdf';

    const cached = getCachedDtr(cacheKey);
    if (cached) {
      res.json({
        fileName: safeFileName,
        records: cached,
        cached: true,
      });
      return;
    }

    const promptText = `Extract each distinct employee DTR from this Philippine Form 48 / biometric DTR ("${safeFileName}").

RULES:
1. If TWO identical copies appear side-by-side (LEFT and RIGHT), read ONLY the LEFT copy and ignore the RIGHT copy completely.
2. Copy employeeName and empNo verbatim as printed ("" if missing). Read the exact printed Month (1-12) and 4-digit Year from the "For the Month of ..." header; use ${defaultMonth}/${defaultYear} only if no month/year is printed.
3. For each day 1-31 that has ANY punch OR non-weekend remark (OB, Holiday, Leave, SL, VL, Absent, Travel, Suspended, Power Interruption), emit ONE compact pipe-delimited string in "rows":
   "day|A.M. Arrival|A.M. Departure|P.M. Arrival|P.M. Departure|remark"
   - Read columns strictly LEFT-TO-RIGHT: Day, A.M. Arrival (even if lightly shaded gray!), A.M. Departure, P.M. Arrival, P.M. Departure. Do NOT skip a shaded A.M. Arrival cell or move it to P.M. Departure!
   - For standard daytime rows, times increase strictly left-to-right (amIn < amOut <= pmIn < pmOut).
   - Ignore the rightmost UNDERTIME Hrs / Min columns completely.
   - Copy EVERY printed time VERBATIM including seconds and AM/PM if printed (e.g. "3|06:40:51 AM|11:21:31 AM|11:52:22 AM|02:40:12 PM|"). Do NOT convert AM/PM or drop seconds yourself — copy exact digits as printed.
   - Blank/"-" cells -> leave empty between pipes (e.g. "8|||||Regular Holiday").
   - OMIT completely blank rows AND pure Saturday/Sunday rows with no punches or special remarks.`;

    const contentBlock =
      normalizedMime === 'application/pdf'
        ? {
            type: 'document' as const,
            mime_type: 'application/pdf' as const,
            data: base64Data,
          }
        : {
            type: 'image' as const,
            mime_type: normalizedMime,
            data: base64Data,
          };

    const responseFormat = {
      type: 'text' as const,
      mime_type: 'application/json' as const,
      schema: {
        type: 'object',
        properties: {
          records: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                employeeName: { type: 'string' },
                empNo: { type: 'string' },
                month: { type: 'integer' },
                year: { type: 'integer' },
                note: { type: 'string' },
                rows: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['employeeName', 'empNo', 'month', 'year', 'note', 'rows'],
            },
          },
        },
        required: ['records'],
      },
    };

    const extractErrorStatus = (err: unknown): number =>
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 500;

    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const runModel = async (
      model: string,
      thinkingLevel: 'minimal' | 'low',
      forceNewClient = false
    ): Promise<Awaited<ReturnType<typeof ai.interactions.create>>> => {
      const client = forceNewClient ? getGeminiClient(true) : ai;
      if (!client) throw new Error('Server Gemini API key is not configured.');
      await acquireGeminiSlot();
      try {
        return await client.interactions.create({
          model,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
          input: [
            { ...contentBlock },
            {
              type: 'text',
              text: promptText,
            },
          ],
          response_format: responseFormat,
        });
      } finally {
        releaseGeminiSlot();
      }
    };

    // Prefer gemini-3.5-flash-lite with backoff retries for transient RPM 429s/5xx.
    // Only touch gemini-helium (20 req/day on Free Tier) if flash-lite hits a daily limit or stays unavailable.
    const primaryModel = 'gemini-3.5-flash-lite';
    const fallbackModel = 'gemini-helium';
    const primaryBackoffs = [0, 1500, 3000, 5000];

    let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
    let lastErr: unknown = null;

    const isTransientClientError = (msg: string): boolean =>
      /unusable|unexpected http client error|fetch failed|econnreset|etimedout|socket hang up|terminated|network/i.test(
        msg
      );

    let needFreshClient = false;
    const primaryAvailable = (modelCooldownUntil.get(primaryModel) || 0) <= Date.now();
    if (primaryAvailable) {
      for (let i = 0; i < primaryBackoffs.length; i++) {
        if (primaryBackoffs[i] > 0) await sleep(primaryBackoffs[i]);
        try {
          interaction = await runModel(primaryModel, 'low', needFreshClient);
          needFreshClient = false;
          break;
        } catch (err: unknown) {
          lastErr = err;
          const status = extractErrorStatus(err);
          const msg = err instanceof Error ? err.message : '';
          if (status === 403 || (status === 400 && /api[_ ]?key/i.test(msg))) throw err;

          const isRateLimit =
            status === 429 || /rate limit|resource_exhausted|quota/i.test(msg);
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

          const isRetryable =
            isRateLimit ||
            clientNetErr ||
            status === 503 ||
            status === 500 ||
            status === 502 ||
            status === 504 ||
            /overloaded|unavailable/i.test(msg);
          if (!isRetryable) throw err;

          if (isRateLimit) {
            const hintDelay = Math.min(8000, parseRetryDelayMs(msg));
            if (hintDelay > 0 && i < primaryBackoffs.length - 1) {
              await sleep(hintDelay);
            }
          }
          console.warn(
            `DTR parse: ${primaryModel} transient ${clientNetErr ? 'http-client' : `status ${status}`} (attempt ${i + 1}/${primaryBackoffs.length}); retrying.`
          );
        }
      }
    }

    if (!interaction && (modelCooldownUntil.get(fallbackModel) || 0) <= Date.now()) {
      try {
        interaction = await runModel(fallbackModel, 'low', needFreshClient);
      } catch (err: unknown) {
        lastErr = err;
        const status = extractErrorStatus(err);
        const msg = err instanceof Error ? err.message : '';
        if (status === 403 || (status === 400 && /api[_ ]?key/i.test(msg))) throw err;
        const isRateLimit =
          status === 429 || /rate limit|resource_exhausted|quota/i.test(msg);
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
        error:
          'Daily free-tier limit reached for document scanning right now. Please try again later, or select a billing-enabled API key in Settings > Secrets to increase your quota.',
      });
      return;
    }

    const jsonText =
      'output_text' in interaction && typeof interaction.output_text === 'string'
        ? interaction.output_text.trim()
        : '';
    if (!jsonText) {
      res.status(502).json({
        error: 'The parser returned an empty response for this document.',
      });
      return;
    }

    const cleanedJsonText = jsonText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJsonText) as {
      records?: {
        employeeName?: string;
        empNo?: string;
        month?: number;
        year?: number;
        note?: string;
        rows?: string[];
      }[];
    };

    // Convert compact pipe-delimited rows into normalized HH:MM entries, merge multi-page continuations, & deduplicate two-up copies
    const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
    const recordIndexByKey = new Map<string, number>();
    const dedupedRecords: NormalizedDtrRecord[] = [];

    for (let idx = 0; idx < rawRecords.length; idx++) {
      const rec = rawRecords[idx];
      const entries: NormalizedDtrEntry[] = [];
      const seenDays = new Set<number>();
      for (const line of Array.isArray(rec.rows) ? rec.rows : []) {
        const entry = parseCompactRowLine(line);
        if (!entry || seenDays.has(entry.day)) continue;
        seenDays.add(entry.day);
        entries.push(entry);
      }
      entries.sort((a, b) => a.day - b.day);

      const normName = String(rec.employeeName || '')
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z0-9]/g, '');
      // Allow unnamed records (e.g. cropped DTR screenshot uploaded directly on an employee's worksheet) if entries exist
      if (!normName && entries.length === 0) continue;
      const recMonth = Number.isInteger(rec.month) && rec.month! >= 1 && rec.month! <= 12
        ? rec.month!
        : defaultMonth;
      const recYear = Number.isInteger(rec.year) && rec.year! >= 2000 && rec.year! <= 2100
        ? rec.year!
        : defaultYear;
      const key = normName
        ? `${normName}_${recMonth}_${recYear}`
        : `unnamed_${idx}`;
      const existingIdx = recordIndexByKey.get(key);
      if (existingIdx !== undefined) {
        const target = dedupedRecords[existingIdx];
        const existingDays = new Set(target.entries.map((e) => e.day));
        const newEntries = entries.filter((e) => !existingDays.has(e.day));
        const overlapCount = entries.length - newEntries.length;
        // Merge continuation pages (e.g. days 1-15 + 16-31); skip duplicate two-up copies
        if (newEntries.length > 0 && overlapCount < entries.length * 0.7) {
          target.entries = [...target.entries, ...newEntries].sort((a, b) => a.day - b.day);
          if (!target.empNo && rec.empNo) target.empNo = String(rec.empNo).trim();
        }
        continue;
      }
      recordIndexByKey.set(key, dedupedRecords.length);

      const cleanedEmployeeName = String(rec.employeeName || '')
        .replace(/\(\s*\d{1,8}\s*\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      dedupedRecords.push({
        employeeName: cleanedEmployeeName,
        empNo: String(rec.empNo || '').trim(),
        month: recMonth,
        year: recYear,
        note: String(rec.note || '').trim(),
        entries,
      });
    }

    setCachedDtr(cacheKey, dedupedRecords);

    res.json({
      fileName: safeFileName,
      records: dedupedRecords,
    });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 500;
    const message =
      err instanceof Error ? err.message : 'Failed to parse DTR document.';

    if (status === 429 || /rate limit|resource_exhausted|quota/i.test(message)) {
      const isDaily = isDailyQuotaMessage(message);
      console.warn(`DTR parse rate-limited (HTTP 429, daily=${isDaily}).`);
      res.status(429).json({
        error: isDaily
          ? 'Daily free-tier limit reached for document scanning right now. Please try again later, or select a billing-enabled API key in Settings > Secrets to increase your quota.'
          : 'Rate limit reached while reading PDFs. Wait a moment and try again.',
      });
      return;
    }

    console.error('Error parsing DTR PDF:', message);

    if (status === 403 || (status === 400 && /api[_ ]?key/i.test(message))) {
      res.status(status).json({
        error:
          'API key error while reading the PDF. Please check your key in Settings > Secrets.',
      });
      return;
    }

    if (/unusable|unexpected http client error|fetch failed|econnreset|etimedout|socket hang up|terminated/i.test(message)) {
      res.status(503).json({
        error: 'Temporary connection error while scanning this DTR. Please re-upload the skipped file.',
      });
      return;
    }

    res.status(500).json({ error: message });
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(
  (
    err: { status?: number; type?: string; message?: string },
    req: Request,
    res: Response,
    next: express.NextFunction
  ) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error: 'Uploaded file is too large. Please upload a smaller PDF or image (under ~20 MB).',
      });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const statusCode = err?.status && err.status >= 400 ? err.status : 500;
    res.status(statusCode).json({
      error: statusCode >= 500 ? 'Unexpected server error.' : err?.message || 'Request failed.',
    });
  }
);

async function startServer() {
  if (process.env.PRG_REQUIRE_DESKTOP_GATE === '1' && !process.versions.electron) {
    throw new Error('Desktop server must be launched by the licensed Payroll Reports Generator runtime.');
  }
  await initSqliteStore(ADMIN_AUTH_DIR);
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const serveStatic = isProduction || (process.env.NODE_ENV !== 'development' && hasBuiltDist && path.basename(currentFile) === 'server.js');

  if (!serveStatic) {
    const { createServer: createViteServer } = await import('vite');
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      plugins: enableHmr
        ? []
        : [
            {
              name: 'disable-vite-client-ws',
              enforce: 'post',
              transform(code, id) {
                const cleanId = id.split('?')[0].replace(/\\/g, '/');
                if (cleanId.endsWith('/vite/dist/client/client.mjs')) {
                  return {
                    code: code
                      .replace(
                        /transport\.connect\(createHMRHandler\(handleMessage\)\);?/g,
                        '/* HMR WebSocket disabled */'
                      )
                      .replace(
                        /else\s+throw\s+new\s+SendBeforeConnectError\("send was called before connect"\);?/g,
                        'else return;'
                      ),
                    map: null,
                  };
                }
                if (cleanId.includes('pwa-entry-point-loaded')) {
                  return {
                    code: code.replace(
                      /import\.meta\.hot\.send\([^)]*\);?/g,
                      '/* dev SW HMR message skipped while HMR is disabled */'
                    ),
                    map: null,
                  };
                }
                return null;
              },
            },
          ],
      server: {
        middlewareMode: true,
        hmr: enableHmr,
        ws: enableHmr ? undefined : false,
        watch: enableHmr ? {} : null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.mjs')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Payroll Reports Generator server listening on http://${HOST}:${PORT}`);
  });

  if (HOST === '127.0.0.1') {
    try {
      const ipv6LoopbackServer = http.createServer(app);
      ipv6LoopbackServer.on('error', () => {
        // IPv6 loopback is best-effort for Windows localhost resolution
      });
      ipv6LoopbackServer.listen(PORT, '::1');
    } catch {
      // Ignore if IPv6 loopback is unavailable
    }
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
