import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createWorker, OEM, type Worker as TesseractWorker } from 'tesseract.js';
import type { ParsedDtrRecordFromApi } from '../types/dtr';
import {
  MONTH_NAMES,
  normalizeTimeString,
  repairOutOfOrderDtrPunches,
  sanitizeDtrRemark,
} from './dtrEngine';

type ParsedDtrEntryFromApi = ParsedDtrRecordFromApi['entries'][number];

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url
).href;

interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  xMid: number;
  yMid: number;
  h: number;
}

interface OcrLineRow {
  yMid: number;
  words: OcrWord[];
  text: string;
}

interface ParsedTimeMatch {
  normalized: string;
  hadExplicitMeridiem: boolean;
  xMid: number;
}

const MONTH_LOOKUP = new Map<string, number>(
  MONTH_NAMES.flatMap((name, idx) => [
    [name.toLowerCase(), idx + 1],
    [name.slice(0, 3).toLowerCase(), idx + 1],
  ])
);

const MONTH_YEAR_RE =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b[\s,.\-]*(\d{4})/i;

const HEADER_NOISE_RE =
  /\b(?:REPUBLIC\s+OF\s+THE\s+PHILIPPINES|DEPARTMENT\s+OF\s+EDUCATION|DEPED|CIVIL\s+SERVICE|FORM\s+NO\.?\s*48|DAILY\s+TIME\s+RECORD|OFFICIAL\s+HOURS|ARRIVAL|DEPARTURE|UNDERTIME|SIGNATURE|VERIFIED\s+AS|IN\s+CHARGE|CERTIFIED\s+CORRECT|PRINT\s+NAME|REGULAR\s+DAYS|SATURDAYS?|SUNDAYS?|MONTH\s+OF|FOR\s+THE\s+MONTH|TIME\s+RECORD|EMPLOYEE\s+RECORD|BIOMETRIC\s+REPORT)\b/i;

const FOOTER_LINE_RE =
  /\b(?:I\s*CERTIFY|CERTIFY\s+ON\s+MY\s+HONOR|TRUE\s+AND\s+CORRECT|HOURS\s+OF\s+WORK|ARRIVAL\s+AT\s+AND\s+DEPARTURE|EMPLOYEE.?S?\s+SIGNATURE|VERIFIED\s+AS\s+TO|PRESCRIBED\s+OFFICE\s+HOURS|PRINTED|DATE\s+PRINTED|GENERATED|TIMESTAMP|PAGE\s+\d+\s+OF\s+\d+|TOTAL\s+HOURS|TOTAL\s+DAYS|SCHOOL\s+PRINCIPAL|HEAD\s+TEACHER)\b/i;

const DAY_NAME_RE = /^(?:sat(?:urday)?|saurday|satuday|sun(?:day)?|sudey|sundey|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?)\.?$/i;

// Small pooled worker queue so batch imports reuse initialized Tesseract WASM workers
const MAX_POOL_WORKERS = 2;
const IDLE_TERMINATE_MS = 45_000;
const workerPool: TesseractWorker[] = [];
const idleWorkers: TesseractWorker[] = [];
const waiters: ((w: TesseractWorker) => void)[] = [];
let creatingCount = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

function resetIdleCleanup() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  if (idleWorkers.length === workerPool.length && workerPool.length > 0) {
    idleTimer = setTimeout(() => {
      if (idleWorkers.length === workerPool.length) {
        const toClose = workerPool.splice(0, workerPool.length);
        idleWorkers.splice(0, idleWorkers.length);
        for (const w of toClose) {
          void w.terminate().catch(() => {});
        }
      }
    }, IDLE_TERMINATE_MS);
  }
}

async function createLocalTesseractWorker(): Promise<TesseractWorker> {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return createWorker('eng', OEM.LSTM_ONLY, {
    workerBlobURL: false,
    workerPath: `${origin}/tesseract/worker.min.js`,
    corePath: `${origin}/tesseract`,
    langPath: `${origin}/tesseract/lang`,
    gzip: true,
    logger: () => {},
  });
}

async function acquireWorker(): Promise<TesseractWorker> {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  const available = idleWorkers.pop();
  if (available) return available;

  if (workerPool.length + creatingCount < MAX_POOL_WORKERS) {
    creatingCount += 1;
    try {
      const worker = await createLocalTesseractWorker();
      workerPool.push(worker);
      return worker;
    } finally {
      creatingCount -= 1;
    }
  }

  return new Promise<TesseractWorker>((resolve) => {
    waiters.push(resolve);
  });
}

function releaseWorker(worker: TesseractWorker) {
  const next = waiters.shift();
  if (next) {
    next(worker);
    return;
  }
  idleWorkers.push(worker);
  resetIdleCleanup();
}

/**
 * Checks whether a rendered DTR canvas holds two identical Form 48 copies side-by-side
 * (classic Form 48 / CamSur / DepEd PDF layout) and returns the crop width for the left copy.
 */
function detectTwoUpCropWidth(canvas: HTMLCanvasElement): number {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width < 600 || canvas.height < 400) return canvas.width;

  const w = canvas.width;
  const h = canvas.height;
  // Sample the table/header region vertically to avoid top/bottom edge ink
  const yStart = Math.floor(h * 0.08);
  const yEnd = Math.floor(h * 0.85);
  const yStep = Math.max(2, Math.floor((yEnd - yStart) / 220));
  const imgData = ctx.getImageData(0, yStart, w, yEnd - yStart).data;
  const sampleH = yEnd - yStart;

  const colDark = new Float32Array(w);
  let rowsSampled = 0;
  for (let y = 0; y < sampleH; y += yStep) {
    rowsSampled += 1;
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x += 2) {
      const idx = rowOffset + x * 4;
      const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
      if (lum < 165) {
        colDark[x] += 1;
      }
    }
  }
  if (rowsSampled === 0) return w;

  // Keep all indices even because colDark is sampled at x += 2 above
  const even = (n: number) => n & ~1;
  let leftInk = 0;
  let rightInk = 0;
  const leftStart = even(Math.floor(w * 0.06));
  const midStart = even(Math.floor(w * 0.45));
  const midEnd = even(Math.floor(w * 0.55));
  const rightEnd = even(Math.floor(w * 0.94));

  for (let x = leftStart; x < midStart; x += 2) {
    leftInk += colDark[x];
  }
  for (let x = midEnd; x < rightEnd; x += 2) {
    rightInk += colDark[x];
  }

  const leftCols = (midStart - leftStart) / 2;
  const rightCols = (rightEnd - midEnd) / 2;
  const leftAvg = leftInk / Math.max(1, leftCols * rowsSampled);
  const rightAvg = rightInk / Math.max(1, rightCols * rowsSampled);

  // If both halves clearly contain printed DTR text, look for a clean vertical gutter near 50%
  if (leftAvg > 0.01 && rightAvg > 0.01) {
    const ratio = Math.min(leftAvg, rightAvg) / Math.max(leftAvg, rightAvg);
    if (ratio > 0.55) {
      let bestX = even(Math.floor(w * 0.505));
      let minBandInk = Infinity;
      const searchStart = even(Math.floor(w * 0.475));
      const searchEnd = even(Math.floor(w * 0.525));
      for (let x = searchStart; x <= searchEnd; x += 2) {
        const band = colDark[x] + (colDark[x - 2] || 0) + (colDark[x + 2] || 0);
        if (band < minBandInk) {
          minBandInk = band;
          bestX = x;
        }
      }
      // Gutter should be near-white (< 4% dark rows across the narrow strip)
      if (minBandInk / (3 * rowsSampled) < 0.04) {
        return Math.min(w, bestX + 6);
      }
    }
  }

  return w;
}

/**
 * Crops the left copy (if 2-up) and applies smooth contrast stretching to erase light
 * watermarks (such as school division seals) while preserving crisp digit strokes.
 */
function prepareCanvasForOcr(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const cropW = detectTwoUpCropWidth(sourceCanvas);
  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = sourceCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  ctx.drawImage(sourceCanvas, 0, 0, cropW, sourceCanvas.height, 0, 0, cropW, sourceCanvas.height);

  const imageData = ctx.getImageData(0, 0, out.width, out.height);
  const px = imageData.data;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    let val: number;
    if (lum >= 180) {
      val = 255; // Erase light gray watermarks & off-white paper noise
    } else if (lum <= 90) {
      val = 0;
    } else {
      val = Math.round(((lum - 90) * 255) / 90);
    }
    px[i] = val;
    px[i + 1] = val;
    px[i + 2] = val;
    px[i + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);
  return out;
}

async function renderPdfPageToOcrCanvas(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  try {
    const baseVp = page.getViewport({ scale: 1 });
    // Aim for ~2550px full width (~1275px per side-by-side copy) for crisp 8pt timestamp OCR
    const targetScale = Math.min(3.5, Math.max(1.15, 2550 / Math.max(baseVp.width, 1)));
    const vp = page.getViewport({ scale: targetScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for PDF OCR.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    return prepareCanvasForOcr(canvas);
  } finally {
    page.cleanup();
  }
}

async function renderImageFileToOcrCanvas(file: File): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to load image ${file.name}`));
      el.src = objectUrl;
    });
    const srcW = img.naturalWidth || img.width || 1200;
    const srcH = img.naturalHeight || img.height || 1600;
    // Upscale small smartphone screenshots gently, keep large scans reasonable
    const scale = srcW < 1100 ? Math.min(2, 1300 / srcW) : srcW > 2800 ? 2550 / srcW : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for image OCR.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return prepareCanvasForOcr(canvas);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function groupWordsIntoRows(words: OcrWord[]): OcrLineRow[] {
  if (words.length === 0) return [];
  const heights = words
    .map((w) => w.h)
    .filter((h) => h >= 6 && h <= 60)
    .sort((a, b) => a - b);
  const medianH = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 16;
  const yTol = Math.max(10, medianH * 0.72);

  const sorted = [...words].sort((a, b) => a.yMid - b.yMid || a.x0 - b.x0);
  const rows: { ySum: number; words: OcrWord[] }[] = [];

  for (const word of sorted) {
    const last = rows[rows.length - 1];
    const lastAvgY = last ? last.ySum / last.words.length : 0;
    if (last && Math.abs(lastAvgY - word.yMid) <= yTol) {
      last.words.push(word);
      last.ySum += word.yMid;
    } else {
      rows.push({ ySum: word.yMid, words: [word] });
    }
  }

  return rows.map((row) => {
    const ordered = [...row.words].sort((a, b) => a.x0 - b.x0);
    return {
      yMid: row.ySum / ordered.length,
      words: ordered,
      text: ordered.map((w) => w.text).join(' ').trim(),
    };
  });
}

function normalizeOcrMeridiem(raw: string): string {
  return raw
    .replace(/\bA\.?\s*M\.?(?=$|\s)/gi, 'AM')
    .replace(/\bP\.?\s*M\.?(?=$|\s)/gi, 'PM')
    .replace(/\b(NN|NOON)\b/gi, 'PM')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseOcrTimeToken(rawCandidate: string): {
  normalized: string;
  hadExplicitMeridiem: boolean;
} | null {
  // Handle occasional OCR dot/no-colon glitches like "07.0000 AM", "065535 AM", or "07:10:00 AM"
  let cleaned = normalizeOcrMeridiem(rawCandidate)
    .replace(/^(\d{2})(\d{2})(\d{2})(?=\s*(?:AM|PM)$)/i, '$1:$2:$3')
    .replace(/^(\d{1,2})(\d{2})(?=\s*(?:AM|PM)$)/i, '$1:$2')
    .replace(/(\d)\.(\d{2})00(?=\s*(?:AM|PM)?$)/i, '$1:$2')
    .replace(/(\d)\.(\d{2})(?=[:.]\d{2}|\s*(?:AM|PM)?$)/gi, '$1:$2')
    .replace(/;/g, ':');

  const hadExplicitMeridiem = /(?:AM|PM)$/i.test(cleaned);
  const norm = normalizeTimeString(cleaned);
  if (!norm) return null;
  return { normalized: norm, hadExplicitMeridiem };
}

function extractTimesWithX(
  words: OcrWord[],
  maxXLimit: number
): { times: ParsedTimeMatch[]; remainderWords: OcrWord[] } {
  const times: ParsedTimeMatch[] = [];
  const usedIndices = new Set<number>();

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.xMid > maxXLimit) continue;
    const token = w.text.trim();

    const isColonTime = /^\d{1,2}[:.;]\d{2}(?:[:.;]?\d{2})?(?:(?:AM|PM))?$/i.test(token);
    const isBareMeridiemTime =
      /^\d{4}(?:\d{2})?$/.test(token) &&
      i + 1 < words.length &&
      words[i + 1].x0 - w.x1 < Math.max(45, w.h * 2.5) &&
      /^(?:A\.?M\.?|P\.?M\.?|NN|NOON)$/i.test(words[i + 1].text.trim());

    if (isColonTime || isBareMeridiemTime) {
      let combined = token;
      let nextMeridiemUsed = false;
      if (!/(?:AM|PM)$/i.test(token) && i + 1 < words.length) {
        const next = words[i + 1];
        if (
          next.x0 - w.x1 < Math.max(45, w.h * 2.5) &&
          /^(?:A\.?M\.?|P\.?M\.?|NN|NOON)$/i.test(next.text.trim())
        ) {
          combined = `${token} ${next.text.trim()}`;
          nextMeridiemUsed = true;
        }
      }
      const parsed = parseOcrTimeToken(combined);
      if (parsed) {
        times.push({
          normalized: parsed.normalized,
          hadExplicitMeridiem: parsed.hadExplicitMeridiem,
          xMid: w.xMid,
        });
        usedIndices.add(i);
        if (nextMeridiemUsed) usedIndices.add(i + 1);
      }
    }
  }

  const remainderWords = words.filter((w, idx) => !usedIndices.has(idx) && w.xMid <= maxXLimit);
  return { times, remainderWords };
}

function assignTimesByColumnsOrOrder(
  times: ParsedTimeMatch[],
  colCenters: number[] | null
): { amIn: string; amOut: string; pmIn: string; pmOut: string } {
  if (times.length === 0) {
    return { amIn: '', amOut: '', pmIn: '', pmOut: '' };
  }

  const toMins = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  // Convert bare 1..6 PM times when following midday/afternoon
  const adjusted = times.map((t) => t.normalized);
  let sawMidday = false;
  for (let i = 0; i < adjusted.length; i++) {
    const mins = toMins(adjusted[i]);
    if (mins >= 11 * 60 + 30) {
      sawMidday = true;
    } else if (!times[i].hadExplicitMeridiem && mins >= 60 && mins < 7 * 60 && (sawMidday || i >= 2)) {
      const [h, m] = adjusted[i].split(':').map(Number);
      adjusted[i] = `${String(h + 12).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      sawMidday = true;
    }
  }

  // If we know the 4 X column centers (amIn, amOut, pmIn, pmOut) AND all times fit distinctly,
  // place each punch into its nearest horizontal column!
  if (colCenters && colCenters.length === 4 && times.length <= 4) {
    const slots: string[] = ['', '', '', ''];
    let allClean = true;
    for (let i = 0; i < times.length; i++) {
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < 4; c++) {
        const d = Math.abs(times[i].xMid - colCenters[c]);
        if (d < bestDist) {
          bestDist = d;
          bestCol = c;
        }
      }
      if (slots[bestCol]) {
        allClean = false;
        break;
      }
      slots[bestCol] = adjusted[i];
    }
    if (allClean) {
      return repairOutOfOrderDtrPunches({
        amIn: slots[0],
        amOut: slots[1],
        pmIn: slots[2],
        pmOut: slots[3],
      });
    }
  }

  if (adjusted.length >= 4) {
    return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: adjusted[2], pmOut: adjusted[3] });
  }
  if (adjusted.length === 3) {
    const m0 = toMins(adjusted[0]);
    const m2 = toMins(adjusted[2]);
    if (m0 >= 11 * 60 + 30) return repairOutOfOrderDtrPunches({ amIn: '', amOut: adjusted[0], pmIn: adjusted[1], pmOut: adjusted[2] });
    if (m2 >= 13 * 60) return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: '', pmOut: adjusted[2] });
    return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: adjusted[2], pmOut: '' });
  }
  if (adjusted.length === 2) {
    const m0 = toMins(adjusted[0]);
    const m1 = toMins(adjusted[1]);
    if (m0 >= 12 * 60) return repairOutOfOrderDtrPunches({ amIn: '', amOut: '', pmIn: adjusted[0], pmOut: adjusted[1] });
    if (m1 < 12 * 60 + 30) return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: '', pmOut: '' });
    return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: '', pmIn: '', pmOut: adjusted[1] });
  }
  const m0 = toMins(adjusted[0]);
  return m0 >= 12 * 60
    ? { amIn: '', amOut: '', pmIn: adjusted[0], pmOut: '' }
    : { amIn: adjusted[0], amOut: '', pmIn: '', pmOut: '' };
}

function sanitizeDetectedName(raw: string): string {
  const cleaned = raw
    .replace(/\b(?:ID|EMP(?:LOYEE)?\s*(?:NO\.?|ID|#)|DEPT\.?|POSITION|OFFICE|STATION)\s*[:#\-].*$/i, '')
    .replace(/\((?:print\s*name|name|signature|in\s*charge|\s*\d{1,8}\s*)\)/gi, '')
    .replace(/\|/g, ' ')
    .replace(/[_]{2,}/g, ' ')
    .replace(/^[\s:,\-–—.]+|[\s:,\-–—.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3 || cleaned.length > 65) return '';
  if (HEADER_NOISE_RE.test(cleaned) || FOOTER_LINE_RE.test(cleaned)) return '';
  if (/\d{3,}/.test(cleaned) || MONTH_YEAR_RE.test(cleaned)) return '';
  return cleaned;
}

function sanitizeOcrEmpNo(raw: string): string {
  return raw
    .replace(/[§$]/g, '5')
    .replace(/[^A-Za-z0-9-]/g, '')
    .trim();
}

function parseForm48FromOcrWords(
  words: OcrWord[],
  canvasWidth: number,
  defaultMonth: number,
  defaultYear: number
): ParsedDtrRecordFromApi | null {
  if (words.length < 8) return null;
  const rows = groupWordsIntoRows(words);
  const lines = rows.map((r) => r.text);

  let empNo = '';
  let employeeName = '';
  let month = defaultMonth;
  let year = defaultYear;

  for (let i = 0; i < Math.min(lines.length, 16); i++) {
    const line = lines[i];

    const empMatch = line.match(
      /\b(?:EMP(?:LOYEE)?\s*(?:NO\.?|ID|#)|ID\s*NO\.?)\s*[:#.\-]?\s*([§$A-Za-z0-9-]{3,16})/i
    );
    if (empMatch && !empNo) {
      empNo = sanitizeOcrEmpNo(empMatch[1]);
    }

    const myMatch = line.match(MONTH_YEAR_RE);
    if (myMatch) {
      const m = MONTH_LOOKUP.get(myMatch[1].slice(0, 3).toLowerCase());
      const y = Number(myMatch[2]);
      if (m && m >= 1 && m <= 12) month = m;
      if (y >= 2000 && y <= 2100) year = y;
    }

    if (/\(\s*(?:print\s*)?name\s*\)/i.test(line) && i > 0) {
      const prev = sanitizeDetectedName(lines[i - 1]);
      if (prev) employeeName = prev;
    }

    const inlineName = line.match(/\bNAME\s*[:\-]\s*(.+)$/i);
    if (inlineName && !employeeName) {
      const cleaned = sanitizeDetectedName(inlineName[1]);
      if (cleaned) employeeName = cleaned;
    }
  }

  if (!employeeName) {
    for (let i = 0; i < Math.min(lines.length, 14); i++) {
      const clean = lines[i].replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
      if (
        !HEADER_NOISE_RE.test(clean) &&
        !FOOTER_LINE_RE.test(clean) &&
        !MONTH_YEAR_RE.test(clean) &&
        !/\d/.test(clean) &&
        /^[A-ZÑÁÉÍÓÚÜ][A-ZÑÁÉÍÓÚÜ\s.',-]{2,35}[,.]\s*[A-ZÑÁÉÍÓÚÜ][A-ZÑÁÉÍÓÚÜ\s.'-]+$/i.test(clean)
      ) {
        const candidate = sanitizeDetectedName(clean);
        if (candidate) {
          employeeName = candidate;
          break;
        }
      }
    }
  }

  // Detect X boundary before UNDERTIME Hrs/Min column so undertime digits like "4" never look like punches
  let undertimeMaxX = canvasWidth * 0.92;
  for (const r of rows.slice(0, 18)) {
    const hrsWord = r.words.find(
      (w) => /^(?:hrs|min|undertime)$/i.test(w.text.replace(/[^a-z]/gi, '')) && w.x0 > canvasWidth * 0.65
    );
    if (hrsWord) {
      undertimeMaxX = Math.min(undertimeMaxX, hrsWord.x0 - 12);
    }
  }

  // Detect table start (below header) and table end (above I CERTIFY / TOTAL).
  // Guard against matching "arrival at and departure from the office" inside the certification footer!
  let headerFloorY = 0;
  let bodyStartY = 0;
  let bodyEndY = Infinity;
  const maxRowY = rows[rows.length - 1]?.yMid || 1;

  for (const r of rows) {
    // Track top metadata/header lines ("For the Month of", "Official hours", "Arrival and departure (Saturdays)")
    if (
      r.yMid < maxRowY * 0.35 &&
      (MONTH_YEAR_RE.test(r.text) ||
        /\b(?:official\s+hours|for\s+the\s+month|regular\s+days|arrival\s+and\s+departure)\b/i.test(r.text))
    ) {
      headerFloorY = Math.max(headerFloorY, r.yMid + 12);
    }

    if (
      bodyEndY === Infinity &&
      r.yMid > Math.max(bodyStartY, headerFloorY, maxRowY * 0.35) &&
      FOOTER_LINE_RE.test(r.text)
    ) {
      bodyEndY = r.yMid - 8;
      break;
    }

    if (
      bodyStartY === 0 &&
      bodyEndY === Infinity &&
      r.yMid < maxRowY * 0.35 &&
      /\b(arrival|departure)\b/i.test(r.text) &&
      !/saturday|from\s+the\s+office|recorded\s+daily/i.test(r.text)
    ) {
      bodyStartY = r.yMid + 12;
    }
  }

  if (bodyStartY === 0 || bodyStartY >= bodyEndY) {
    bodyStartY = headerFloorY < bodyEndY ? headerFloorY : 0;
  }

  const bodyRows = rows.filter((r) => r.yMid > bodyStartY && r.yMid < bodyEndY);
  if (bodyRows.length === 0) return null;

  // Estimate column centers for the 4 punch columns from rows that have 4 timestamps
  const fourColSamples: number[][] = [[], [], [], []];
  for (const r of bodyRows) {
    const { times } = extractTimesWithX(r.words, undertimeMaxX);
    if (times.length === 4) {
      for (let c = 0; c < 4; c++) fourColSamples[c].push(times[c].xMid);
    }
  }
  const colCenters =
    fourColSamples[0].length >= 2
      ? fourColSamples.map((arr) => {
          const s = [...arr].sort((a, b) => a - b);
          return s[Math.floor(s.length / 2)];
        })
      : null;

  // Find clean day-number anchors in the left Day column to infer exact vertical row spacing
  const dayColMaxX = colCenters ? colCenters[0] - 35 : canvasWidth * 0.22;
  const cleanAnchors: { day: number; yMid: number }[] = [];

  for (const r of bodyRows) {
    const leftTokens = r.words
      .filter((w) => w.x0 < dayColMaxX && !/^\|+$/.test(w.text))
      .map((w) => w.text.replace(/[.)|]/g, '').trim())
      .filter(Boolean);
    if (leftTokens.length === 0) continue;
    const first = leftTokens[0];
    if (/^\d{1,2}$/.test(first)) {
      const d = Number(first);
      if (d >= 1 && d <= 31) {
        cleanAnchors.push({ day: d, yMid: r.yMid });
      }
    }
  }

  // Compute median stepY and Day-1 baseline Y from increasing anchor pairs
  const stepEstimates: number[] = [];
  for (let i = 0; i < cleanAnchors.length; i++) {
    for (let j = i + 1; j < cleanAnchors.length; j++) {
      const dd = cleanAnchors[j].day - cleanAnchors[i].day;
      const dy = cleanAnchors[j].yMid - cleanAnchors[i].yMid;
      if (dd >= 1 && dd <= 10 && dy > 20 * dd) {
        stepEstimates.push(dy / dd);
      }
    }
  }
  stepEstimates.sort((a, b) => a - b);
  const stepY =
    stepEstimates.length > 0 ? stepEstimates[Math.floor(stepEstimates.length / 2)] : 0;

  let yDay1 = 0;
  if (stepY > 0 && cleanAnchors.length >= 2) {
    const y1Candidates = cleanAnchors
      .map((a) => a.yMid - (a.day - 1) * stepY)
      .sort((a, b) => a - b);
    yDay1 = y1Candidates[Math.floor(y1Candidates.length / 2)];
  }

  const entriesByDay = new Map<number, ParsedDtrEntryFromApi>();

  for (const r of bodyRows) {
    if (HEADER_NOISE_RE.test(r.text) || FOOTER_LINE_RE.test(r.text)) continue;

    // Resolve day number cleanly (direct integer match or spatial row-grid snap)
    let resolvedDay: number | null = null;
    const leftWords = r.words.filter((w) => w.x0 < dayColMaxX);
    for (const lw of leftWords) {
      const cleanToken = lw.text.replace(/[.)|[\]]/g, '').trim();
      if (/^\d{1,2}$/.test(cleanToken)) {
        const d = Number(cleanToken);
        if (d >= 1 && d <= 31) {
          if (stepY > 0 && yDay1 > 0) {
            const predicted = Math.round(1 + (r.yMid - yDay1) / stepY);
            if (Math.abs(d - predicted) <= 1) {
              resolvedDay = d;
              break;
            }
          } else {
            resolvedDay = d;
            break;
          }
        }
      }
    }

    if (resolvedDay === null && stepY > 0 && yDay1 > 0) {
      const predicted = Math.round(1 + (r.yMid - yDay1) / stepY);
      const expectedY = yDay1 + (predicted - 1) * stepY;
      if (predicted >= 1 && predicted <= 31 && Math.abs(r.yMid - expectedY) <= stepY * 0.42) {
        resolvedDay = predicted;
      }
    }

    if (resolvedDay === null || resolvedDay < 1 || resolvedDay > 31) continue;

    // Ignore day-column words and right-edge undertime column when extracting punches & remarks
    const contentWords = r.words.filter((w) => w.x0 >= dayColMaxX * 0.78);
    const { times, remainderWords } = extractTimesWithX(contentWords, undertimeMaxX);

    const cleanRemark = sanitizeDtrRemark(
      remainderWords.map((w) => w.text).join(' ')
    );

    if (times.length === 0 && (!cleanRemark || DAY_NAME_RE.test(cleanRemark))) {
      continue;
    }
    if (times.length === 0 && HEADER_NOISE_RE.test(cleanRemark)) {
      continue;
    }

    const punches = assignTimesByColumnsOrOrder(times, colCenters);
    if (!entriesByDay.has(resolvedDay)) {
      entriesByDay.set(resolvedDay, {
        day: resolvedDay,
        ...punches,
        rawRemark: cleanRemark,
      });
    }
  }

  const entries = Array.from(entriesByDay.values()).sort((a, b) => a.day - b.day);
  if (entries.length === 0) return null;

  return {
    employeeName,
    empNo,
    month,
    year,
    note: 'Parsed with built-in offline OCR',
    entries,
  };
}

function collectWordsFromResult(data: unknown): OcrWord[] {
  const words: OcrWord[] = [];
  const blocks = (data as { blocks?: Array<{ paragraphs?: Array<{ lines?: Array<{ words?: Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } }> }> }> }> } | null)?.blocks;
  if (!Array.isArray(blocks)) return words;

  for (const block of blocks) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        for (const w of line.words || []) {
          const text = (w.text || '').trim();
          const bbox = w.bbox;
          if (!text || !bbox) continue;
          words.push({
            text,
            x0: bbox.x0,
            y0: bbox.y0,
            x1: bbox.x1,
            y1: bbox.y1,
            xMid: (bbox.x0 + bbox.x1) / 2,
            yMid: (bbox.y0 + bbox.y1) / 2,
            h: Math.max(1, bbox.y1 - bbox.y0),
          });
        }
      }
    }
  }
  return words;
}

function normalizeRecordNameKey(name: string): string {
  return name
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

function mergeRecordEntries(
  target: ParsedDtrRecordFromApi,
  incoming: ParsedDtrRecordFromApi
): boolean {
  const existingByDay = new Map(target.entries.map((e) => [e.day, e]));
  let overlapCount = 0;
  let addedCount = 0;
  for (const entry of incoming.entries) {
    if (existingByDay.has(entry.day)) {
      overlapCount += 1;
    } else {
      existingByDay.set(entry.day, entry);
      addedCount += 1;
    }
  }
  if (addedCount === 0 || overlapCount >= incoming.entries.length * 0.7) {
    return false;
  }
  target.entries = Array.from(existingByDay.values()).sort((a, b) => a.day - b.day);
  if (!target.empNo && incoming.empNo) target.empNo = incoming.empNo;
  if (!target.employeeName && incoming.employeeName) target.employeeName = incoming.employeeName;
  return true;
}

/**
 * Offline OCR parser for scanned/image PDFs and camera photos using bundled Tesseract WASM.
 * Requires zero internet connection and zero GEMINI_API_KEY on any PC.
 */
export async function parseDtrFileWithLocalOcr(
  file: File,
  defaultMonth: number,
  defaultYear: number
): Promise<ParsedDtrRecordFromApi[]> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  const fileMonthMatch = file.name.match(MONTH_YEAR_RE);
  const fileMonthNum = fileMonthMatch
    ? MONTH_LOOKUP.get(fileMonthMatch[1].slice(0, 3).toLowerCase())
    : undefined;
  const fileYearNum = fileMonthMatch ? Number(fileMonthMatch[2]) : undefined;
  const effectiveDefaultMonth =
    fileMonthNum && fileMonthNum >= 1 && fileMonthNum <= 12 ? fileMonthNum : defaultMonth;
  const effectiveDefaultYear =
    fileYearNum && fileYearNum >= 2000 && fileYearNum <= 2100 ? fileYearNum : defaultYear;

  const records: ParsedDtrRecordFromApi[] = [];
  const recordIndexByKey = new Map<string, number>();

  const worker = await acquireWorker();
  try {
    if (isPdf) {
      const data = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data) });
      const pdf = await loadingTask.promise;
      try {
        for (let p = 1; p <= pdf.numPages; p += 1) {
          const canvas = await renderPdfPageToOcrCanvas(pdf, p);
          const result = await worker.recognize(canvas, {}, { text: true, blocks: true });
          const words = collectWordsFromResult(result.data);
          const rec = parseForm48FromOcrWords(
            words,
            canvas.width,
            effectiveDefaultMonth,
            effectiveDefaultYear
          );
          if (!rec) continue;

          const normName = normalizeRecordNameKey(rec.employeeName);
          if (normName) {
            const key = `${normName}_${rec.month}_${rec.year}`;
            const existingIdx = recordIndexByKey.get(key);
            if (existingIdx !== undefined) {
              mergeRecordEntries(records[existingIdx], rec);
            } else {
              recordIndexByKey.set(key, records.length);
              records.push(rec);
            }
          } else if (records.length > 0) {
            const prev = records[records.length - 1];
            const prevMaxDay =
              prev.entries.length > 0 ? Math.max(...prev.entries.map((e) => e.day)) : 0;
            const currMinDay =
              rec.entries.length > 0 ? Math.min(...rec.entries.map((e) => e.day)) : 0;
            if (prevMaxDay <= 18 && currMinDay >= 15 && currMinDay > prevMaxDay) {
              if (mergeRecordEntries(prev, rec)) continue;
            }
            records.push(rec);
          } else {
            records.push(rec);
          }
        }
      } finally {
        await pdf.cleanup();
        await loadingTask.destroy();
      }
    } else {
      const canvas = await renderImageFileToOcrCanvas(file);
      const result = await worker.recognize(canvas, {}, { text: true, blocks: true });
      const words = collectWordsFromResult(result.data);
      const rec = parseForm48FromOcrWords(
        words,
        canvas.width,
        effectiveDefaultMonth,
        effectiveDefaultYear
      );
      if (rec) {
        records.push(rec);
      }
    }
  } finally {
    releaseWorker(worker);
  }

  return records;
}
