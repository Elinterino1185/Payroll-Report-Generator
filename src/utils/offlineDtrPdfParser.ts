import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ParsedDtrRecordFromApi } from '../types/dtr';
import {
  MONTH_NAMES,
  normalizeTimeString,
  repairOutOfOrderDtrPunches,
  sanitizeDtrRemark,
} from './dtrEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url
).href;

interface TextSpan {
  x: number;
  y: number;
  h: number;
  str: string;
}

interface ParsedTimeToken {
  normalized: string; // HH:MM (24h)
  hadExplicitMeridiem: boolean;
}

const MONTH_LOOKUP = new Map<string, number>(
  MONTH_NAMES.flatMap((name, idx) => [
    [name.toLowerCase(), idx + 1],
    [name.slice(0, 3).toLowerCase(), idx + 1],
  ])
);

const HEADER_NOISE_RE =
  /\b(?:REPUBLIC\s+OF\s+THE\s+PHILIPPINES|DEPARTMENT\s+OF\s+EDUCATION|DEPED|CIVIL\s+SERVICE|FORM\s+NO\.?\s*48|DAILY\s+TIME\s+RECORD|OFFICIAL\s+HOURS|ARRIVAL|DEPARTURE|UNDERTIME|SIGNATURE|VERIFIED\s+AS|IN\s+CHARGE|CERTIFIED\s+CORRECT|PRINT\s+NAME|REGULAR\s+DAYS|SATURDAYS?|SUNDAYS?|MONTH\s+OF|FOR\s+THE\s+MONTH|TIME\s+RECORD|EMPLOYEE\s+RECORD|BIOMETRIC\s+REPORT)\b/i;

const FOOTER_LINE_RE =
  /\b(?:PRINTED|DATE\s+PRINTED|GENERATED|TIMESTAMP|PAGE\s+\d+\s+OF\s+\d+|RUN\s+DATE|EXPORTED|TOTAL\s+HOURS|TOTAL\s+DAYS|UNDERTIME\s+HOURS|VERIFIED\s+BY|CERTIFIED\s+BY)\b/i;

const MONTH_YEAR_RE =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b[\s,.\-]*(\d{4})/i;

function normalizeMeridiemSuffix(raw: string): string {
  return raw
    .replace(/\bA\.?\s*M\.?(?=$|\s)/gi, 'AM')
    .replace(/\bP\.?\s*M\.?(?=$|\s)/gi, 'PM')
    .replace(/\b(NN|NOON)\b/gi, 'PM')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTimeTokensFromRow(text: string): {
  times: ParsedTimeToken[];
  cleanedRemainder: string;
} {
  // Matches HH:MM[:SS] or HH.MM with optional AM/PM/A.M./P.M./NN/NOON
  const timeRe =
    /(^|[^\d:.])(\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:A\.?\s*M\.?|P\.?\s*M\.?|NN|NOON)?)(?![\d:.])/gi;
  const times: ParsedTimeToken[] = [];
  let match: RegExpExecArray | null;
  while ((match = timeRe.exec(text)) !== null) {
    const rawToken = match[2];
    const cleanToken = normalizeMeridiemSuffix(rawToken).replace(/(\d)\.(\d{2})/, '$1:$2');
    const hadExplicitMeridiem = /(?:AM|PM|NN|NOON)/i.test(rawToken.replace(/\./g, ''));
    const norm = normalizeTimeString(cleanToken);
    if (norm) {
      times.push({
        normalized: norm,
        hadExplicitMeridiem,
      });
    }
  }
  const cleanedRemainder = text
    .replace(
      /\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:A\.?\s*M\.?|P\.?\s*M\.?|NN|NOON)?/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  return { times, cleanedRemainder };
}

function assignFourPunches(times: ParsedTimeToken[]): {
  amIn: string;
  amOut: string;
  pmIn: string;
  pmOut: string;
} {
  if (times.length === 0) {
    return { amIn: '', amOut: '', pmIn: '', pmOut: '' };
  }
  const toMins = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  // In biometric DTRs where afternoon punches omit AM/PM, convert bare 01:00–06:59
  // appearing after a midday/afternoon punch (or as the 3rd/4th punch) into 13:00–18:59.
  const adjusted = times.map((t) => t.normalized);
  let sawMiddayOrAfternoon = false;
  for (let i = 0; i < adjusted.length; i++) {
    const mins = toMins(adjusted[i]);
    if (mins >= 11 * 60 + 30) {
      sawMiddayOrAfternoon = true;
    } else if (
      !times[i].hadExplicitMeridiem &&
      mins >= 60 &&
      mins < 7 * 60 &&
      (sawMiddayOrAfternoon || (times.length >= 3 && i >= 2))
    ) {
      const [h, m] = adjusted[i].split(':').map(Number);
      adjusted[i] = `${String(h + 12).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      sawMiddayOrAfternoon = true;
    }
  }

  if (adjusted.length >= 4) {
    return repairOutOfOrderDtrPunches({
      amIn: adjusted[0],
      amOut: adjusted[1],
      pmIn: adjusted[2],
      pmOut: adjusted[3],
    });
  }
  if (adjusted.length === 3) {
    const m0 = toMins(adjusted[0]);
    const m2 = toMins(adjusted[2]);
    if (m0 >= 11 * 60 + 30) {
      return repairOutOfOrderDtrPunches({ amIn: '', amOut: adjusted[0], pmIn: adjusted[1], pmOut: adjusted[2] });
    }
    if (m2 >= 13 * 60) {
      return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: '', pmOut: adjusted[2] });
    }
    return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: adjusted[2], pmOut: '' });
  }
  if (adjusted.length === 2) {
    const m0 = toMins(adjusted[0]);
    const m1 = toMins(adjusted[1]);
    if (m0 >= 12 * 60) {
      return repairOutOfOrderDtrPunches({ amIn: '', amOut: '', pmIn: adjusted[0], pmOut: adjusted[1] });
    }
    if (m1 < 12 * 60 + 30) {
      return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: adjusted[1], pmIn: '', pmOut: '' });
    }
    return repairOutOfOrderDtrPunches({ amIn: adjusted[0], amOut: '', pmIn: '', pmOut: adjusted[1] });
  }
  const m0 = toMins(adjusted[0]);
  return m0 >= 12 * 60
    ? { amIn: '', amOut: '', pmIn: adjusted[0], pmOut: '' }
    : { amIn: adjusted[0], amOut: '', pmIn: '', pmOut: '' };
}

function computeMedianHeight(spans: TextSpan[]): number {
  const heights = spans
    .map((s) => s.h)
    .filter((h) => Number.isFinite(h) && h > 2 && h < 40)
    .sort((a, b) => a - b);
  if (heights.length === 0) return 8;
  return heights[Math.floor(heights.length / 2)];
}

/**
 * Group text spans into visual lines ordered top-to-bottom (viewport coordinates where y grows downward).
 */
function groupSpansIntoLines(spans: TextSpan[]): string[] {
  if (spans.length === 0) return [];
  const medianH = computeMedianHeight(spans);
  const yTolerance = Math.min(7, Math.max(3.5, medianH * 0.62));
  const sorted = [...spans].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { avgY: number; items: TextSpan[] }[] = [];

  for (const span of sorted) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine.avgY - span.y) <= yTolerance) {
      lastLine.items.push(span);
      lastLine.avgY =
        lastLine.items.reduce((sum, s) => sum + s.y, 0) / lastLine.items.length;
    } else {
      lines.push({ avgY: span.y, items: [span] });
    }
  }

  return lines
    .map((line) =>
      line.items
        .sort((a, b) => a.x - b.x)
        .map((s) => s.str.trim())
        .filter(Boolean)
        .join(' ')
        .trim()
    )
    .filter(Boolean);
}

function sanitizeDetectedName(raw: string): string {
  const cleaned = raw
    .replace(/\b(?:ID|EMP(?:LOYEE)?\s*(?:NO\.?|ID|#)|DEPT\.?|POSITION|OFFICE|STATION)\s*[:#\-].*$/i, '')
    .replace(/\((?:print\s*name|name|signature|in\s*charge|\s*\d{1,8}\s*)\)/gi, '')
    .replace(/[_]{2,}/g, ' ')
    .replace(/^[\s:,\-–—.]+|[\s:,\-–—.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3 || cleaned.length > 65) return '';
  if (HEADER_NOISE_RE.test(cleaned)) return '';
  if (FOOTER_LINE_RE.test(cleaned)) return '';
  if (/\d{3,}/.test(cleaned)) return '';
  if (MONTH_YEAR_RE.test(cleaned)) return '';
  return cleaned;
}

function isLikelyPersonNameLine(line: string): boolean {
  const clean = line.replace(/\s+/g, ' ').trim();
  if (clean.length < 4 || clean.length > 65) return false;
  if (HEADER_NOISE_RE.test(clean) || FOOTER_LINE_RE.test(clean) || MONTH_YEAR_RE.test(clean)) {
    return false;
  }
  if (/\d/.test(clean) || /:/.test(clean)) return false;
  // Pattern 1: "DELA CRUZ, JUAN M." or "NIÑO, MARIA"
  if (/^[A-ZÑÁÉÍÓÚÜ][A-ZÑÁÉÍÓÚÜ\s.'-]{1,35},\s*[A-ZÑÁÉÍÓÚÜ][A-ZÑÁÉÍÓÚÜ\s.'-]+$/i.test(clean)) {
    return true;
  }
  return false;
}

function normalizeRecordNameKey(name: string): string {
  return name
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

function detectTwoUpSplitX(spans: TextSpan[], pageWidth: number): number | null {
  if (spans.length < 20 || pageWidth <= 0) return null;
  // Look for the largest horizontal gap among x-coordinates in the middle band [35%, 65%]
  const xs = spans
    .map((s) => s.x)
    .filter((x) => x > pageWidth * 0.1 && x < pageWidth * 0.9)
    .sort((a, b) => a - b);
  if (xs.length < 10) return null;

  let bestGap = 0;
  let bestSplit = pageWidth * 0.5;
  for (let i = 1; i < xs.length; i++) {
    const prev = xs[i - 1];
    const curr = xs[i];
    const mid = (prev + curr) / 2;
    if (mid >= pageWidth * 0.38 && mid <= pageWidth * 0.62) {
      const gap = curr - prev;
      if (gap > bestGap) {
        bestGap = gap;
        bestSplit = mid;
      }
    }
  }
  return bestGap >= pageWidth * 0.03 ? bestSplit : pageWidth * 0.5;
}

function extractRecordFromLines(
  lines: string[],
  defaultMonth: number,
  defaultYear: number
): ParsedDtrRecordFromApi | null {
  let employeeName = '';
  let empNo = '';
  let month = defaultMonth;
  let year = defaultYear;
  let monthPriority = 0; // 2 = explicit "For the month of" header, 1 = generic header

  const entries: ParsedDtrRecordFromApi['entries'] = [];
  const seenDays = new Set<number>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isFooter = FOOTER_LINE_RE.test(line);

    // Detect Month & Year — strongly prefer explicit "For the Month of ..." header
    // and never let printed/generated footers overwrite an already detected header month.
    if (!isFooter) {
      const monthMatch = line.match(MONTH_YEAR_RE);
      if (monthMatch) {
        const isExplicitHeader = /\b(?:FOR\s+THE\s+MONTH\s+OF|MONTH\s+OF|PERIOD|COVERING|DTR\s+FOR)\b/i.test(
          line
        );
        const priority = isExplicitHeader ? 2 : i < 15 ? 1 : 0;
        if (priority > 0 && priority > monthPriority) {
          const mNum = MONTH_LOOKUP.get(monthMatch[1].slice(0, 3).toLowerCase());
          const yNum = Number(monthMatch[2]);
          if (mNum && yNum >= 2000 && yNum <= 2100) {
            month = mNum;
            year = yNum;
            monthPriority = priority;
          }
        }
      }
    }

    // Detect Employee Number
    if (!empNo && !isFooter) {
      const idMatch = line.match(
        /\b(?:EMP(?:LOYEE)?\s*(?:NO\.?|NUM\.?|ID)|ID\s*(?:NO\.?|#)?|BIOMETRIC\s*ID)\s*[:\-]?\s*([0-9]{4,12})\b/i
      );
      if (idMatch) empNo = idMatch[1];
    }

    // Detect Employee Name (inline label, next-line label, or comma-formatted name up to line 25)
    if (!employeeName && !isFooter) {
      const labelOnlyMatch = line.match(/^(?:EMPLOYEE\s*)?NAME\s*[:\-]?\s*$/i);
      if (labelOnlyMatch && i + 1 < lines.length) {
        const candidate = sanitizeDetectedName(lines[i + 1]);
        if (candidate) employeeName = candidate;
      } else {
        const labeledName = line.match(
          /\b(?:EMPLOYEE\s*NAME|NAME)\s*[:\-]\s*([A-ZÑÁÉÍÓÚÜ][A-ZÑÁÉÍÓÚÜ\s,.'-]{2,65})/i
        );
        if (labeledName) {
          const candidate = sanitizeDetectedName(labeledName[1]);
          if (candidate) employeeName = candidate;
        } else if (i < 25 && isLikelyPersonNameLine(line)) {
          const candidate = sanitizeDetectedName(line);
          if (candidate) employeeName = candidate;
        }
      }
    }

    // Skip footer/header lines before trying day-row parsing
    if (isFooter) continue;

    // Parse Day Row (starts with 1..31, optionally prefixed by | or followed by . / ))
    const dayMatch = line.match(/^[\s|]*(\d{1,2})[.)]?(?:\s+|\|)(.*)$/);
    if (!dayMatch) continue;
    const day = Number(dayMatch[1]);
    if (!Number.isInteger(day) || day < 1 || day > 31 || seenDays.has(day)) continue;

    // Ignore header ranges like "1 to 30", "48", or date strings like "25 Dec 2026"
    if (
      /^\s*(?:to|-\s*\d{1,2}|of|hrs?|hours?|days?)\b/i.test(dayMatch[2]) ||
      /^\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}/i.test(dayMatch[2])
    ) {
      continue;
    }

    const rest = dayMatch[2].trim();
    const { times, cleanedRemainder } = parseTimeTokensFromRow(rest);

    const cleanRemark = sanitizeDtrRemark(
      cleanedRemainder
        .replace(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:day|sday|nesday|rsday|urday)?\.?\b/gi, '')
        .replace(/^[\s|\-–—:,]+|[\s|\-–—:,]+$/g, '')
        .trim()
    );

    const isPureWeekend =
      times.length === 0 && /^(?:sat(?:urday)?|sun(?:day)?)\.?$/i.test(cleanedRemainder);
    if (isPureWeekend || (times.length === 0 && !cleanRemark)) continue;

    // Ignore stray non-row header numbers that have no times and only generic noise
    if (times.length === 0 && HEADER_NOISE_RE.test(cleanRemark)) continue;

    const punches = assignFourPunches(times);
    seenDays.add(day);
    entries.push({
      day,
      ...punches,
      rawRemark: cleanRemark,
    });
  }

  if (entries.length === 0) return null;
  entries.sort((a, b) => a.day - b.day);

  return {
    employeeName,
    empNo,
    month,
    year,
    note: 'Parsed locally offline',
    entries,
  };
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

  // Mostly overlapping -> treat as duplicate copy (skip)
  if (addedCount === 0 || overlapCount >= incoming.entries.length * 0.7) {
    return false;
  }

  target.entries = Array.from(existingByDay.values()).sort((a, b) => a.day - b.day);
  if (!target.empNo && incoming.empNo) target.empNo = incoming.empNo;
  if (!target.employeeName && incoming.employeeName) target.employeeName = incoming.employeeName;
  return true;
}

export async function parseDtrPdfLocallyOffline(
  file: File,
  defaultMonth: number,
  defaultYear: number
): Promise<{
  hasSelectableText: boolean;
  records: ParsedDtrRecordFromApi[];
}> {
  const data = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data) });
  const pdf = await loadingTask.promise;

  let totalTextItems = 0;
  const records: ParsedDtrRecordFromApi[] = [];
  const recordIndexByKey = new Map<string, number>();

  const fileMonthMatch = file.name.match(MONTH_YEAR_RE);
  const fileMonthNum = fileMonthMatch
    ? MONTH_LOOKUP.get(fileMonthMatch[1].slice(0, 3).toLowerCase())
    : undefined;
  const fileYearNum = fileMonthMatch ? Number(fileMonthMatch[2]) : undefined;
  const effectiveDefaultMonth =
    fileMonthNum && fileMonthNum >= 1 && fileMonthNum <= 12 ? fileMonthNum : defaultMonth;
  const effectiveDefaultYear =
    fileYearNum && fileYearNum >= 2000 && fileYearNum <= 2100 ? fileYearNum : defaultYear;

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const allSpans: TextSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      totalTextItems += 1;
      // Convert PDF user-space coordinates into upright viewport coordinates (handles rotated PDFs!)
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.max(
        4,
        Math.hypot(tx[2] || 0, tx[3] || 0) || Math.abs(item.height || 0) || 8
      );
      allSpans.push({
        x: tx[4],
        y: tx[5],
        h: fontHeight,
        str: item.str,
      });
    }

    // Check if the page is two-up side-by-side (duplicated left/right Form 48 copies)
    const splitX = detectTwoUpSplitX(allSpans, viewport.width);
    let spansToParse = allSpans;
    if (splitX !== null) {
      const leftSpans = allSpans.filter((s) => s.x < splitX);
      const rightSpans = allSpans.filter((s) => s.x >= splitX);
      const leftLines = groupSpansIntoLines(leftSpans);
      const rightLines = groupSpansIntoLines(rightSpans);

      const dayWithTimeRe =
        /^[\s|]*([1-9]|[12]\d|3[01])[.)]?(?:\s+|\|).*\d{1,2}[:.]\d{2}/;
      const leftDayRows = leftLines.filter((l) => dayWithTimeRe.test(l)).length;
      const rightDayRows = rightLines.filter((l) => dayWithTimeRe.test(l)).length;
      const isTwoUp = leftDayRows >= 3 && rightDayRows >= 3;
      if (isTwoUp) {
        spansToParse = leftSpans;
      }
    }

    const lines = groupSpansIntoLines(spansToParse);
    const rec = extractRecordFromLines(lines, effectiveDefaultMonth, effectiveDefaultYear);
    if (!rec) continue;

    const normName = normalizeRecordNameKey(rec.employeeName);
    if (normName) {
      const key = `${normName}_${rec.month}_${rec.year}`;
      const existingIdx = recordIndexByKey.get(key);
      if (existingIdx !== undefined) {
        // Merge days if this is a multi-page continuation (days 1–15 / 16–31); ignore duplicate copy
        mergeRecordEntries(records[existingIdx], rec);
      } else {
        recordIndexByKey.set(key, records.length);
        records.push(rec);
      }
    } else if (records.length > 0) {
      // Continuation page without repeated employee header? Merge if days don't heavily overlap
      const prev = records[records.length - 1];
      const prevMaxDay = prev.entries.length > 0 ? Math.max(...prev.entries.map((e) => e.day)) : 0;
      const currMinDay = rec.entries.length > 0 ? Math.min(...rec.entries.map((e) => e.day)) : 0;
      const looksLikeContinuation = prevMaxDay <= 18 && currMinDay >= 15 && currMinDay > prevMaxDay;
      if (looksLikeContinuation && mergeRecordEntries(prev, rec)) {
        continue;
      }
      records.push(rec);
    } else {
      records.push(rec);
    }
  }

  return {
    hasSelectableText: totalTextItems >= 12,
    records,
  };
}
