// server.ts
import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var distDir = path.resolve(__dirname, "dist");
var isProduction = process.env.NODE_ENV === "production";
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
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
  const s = (raw || "").trim().toUpperCase();
  if (!s || s === "-" || s === "--" || s === "N/A") return "";
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/);
  if (!m) return "";
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const meridiem = m[3];
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm < 0 || mm > 59) return "";
  if (meridiem === "AM") {
    if (hh === 12) hh = 0;
  } else if (meridiem === "PM") {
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
app.post("/api/parse-dtr", async (req, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: "Server Gemini API key is not configured. Check your Settings > Secrets panel."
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
    const defaultMonth = body.defaultMonth ?? 12;
    const defaultYear = body.defaultYear ?? 2026;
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
    const runModel = async (model, thinkingLevel) => {
      await acquireGeminiSlot();
      try {
        return await ai.interactions.create({
          model,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
          input: [
            contentBlock,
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
    const primaryAvailable = (modelCooldownUntil.get(primaryModel) || 0) <= Date.now();
    if (primaryAvailable) {
      for (let i = 0; i < primaryBackoffs.length; i++) {
        if (primaryBackoffs[i] > 0) await sleep(primaryBackoffs[i]);
        try {
          interaction = await runModel(primaryModel, "minimal");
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
          const isRetryable = isRateLimit || status === 503 || status === 500 || status === 502 || status === 504 || /overloaded|unavailable/i.test(msg);
          if (!isRetryable) throw err;
          if (isRateLimit) {
            const hintDelay = Math.min(8e3, parseRetryDelayMs(msg));
            if (hintDelay > 0 && i < primaryBackoffs.length - 1) {
              await sleep(hintDelay);
            }
          }
          console.warn(
            `DTR parse: ${primaryModel} transient status ${status} (attempt ${i + 1}/${primaryBackoffs.length}); retrying.`
          );
        }
      }
    }
    if (!interaction && (modelCooldownUntil.get(fallbackModel) || 0) <= Date.now()) {
      try {
        interaction = await runModel(fallbackModel, "low");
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
    const parsed = JSON.parse(jsonText);
    const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
    const seenKeys = /* @__PURE__ */ new Set();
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
      const normName = String(rec.employeeName || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!normName && entries.length === 0) continue;
      const recMonth = Number.isInteger(rec.month) && rec.month >= 1 && rec.month <= 12 ? rec.month : defaultMonth;
      const recYear = Number.isInteger(rec.year) && rec.year >= 2e3 && rec.year <= 2100 ? rec.year : defaultYear;
      const key = normName ? `${normName}_${recMonth}_${recYear}` : `unnamed_${idx}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      dedupedRecords.push({
        employeeName: String(rec.employeeName || "").trim(),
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
  const hasBuiltDist = fs.existsSync(path.join(distDir, "index.html"));
  const serveStatic = isProduction || process.env.NODE_ENV !== "development" && hasBuiltDist && path.basename(__filename) === "server.js";
  if (!serveStatic) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found. Run npm run build first.");
      }
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`LedgerScript server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
