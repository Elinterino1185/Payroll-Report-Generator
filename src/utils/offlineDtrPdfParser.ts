import * as pdfjsLib from 'pdfjs-dist';
import type { ParsedDtrRecordFromApi } from '../types/dtr';
import { MONTH_NAMES, normalizeTimeString } from './dtrEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).href;

interface TextSpan {
  x: number;
  y: number;
  str: string;
}

const MONTH_LOOKUP = new Map<string, number>(
  MONTH_NAMES.flatMap((name, idx) => [
    [name.toLowerCase(), idx + 1],
    [name.slice(0, 3).toLowerCase(), idx + 1],
  ])
);

function parseTimeTokensFromRow(text: string): {
  times: string[];
  cleanedRemainder: string;
} {
  const timeRe = /(^|[^\d:])(\d{1,2}:\d{2}(?::\d{2})?\s*(?:A\.?\s*M\.?|P\.?\s*M\.?)?)(?![\d:])/gi;
  const times: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = timeRe.exec(text)) !== null) {
    const token = match[2].replace(/\s+/g, ' ').replace(/([AP])\.\s*M\.?/i, '$1M').trim();
    const norm = normalizeTimeString(token);
    if (norm) times.push(norm);
  }
  const cleanedRemainder = text
    .replace(/\d{1,2}:\d{2}(?::\d{2})?\s*(?:A\.?\s*M\.?|P\.?\s*M\.?)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { times, cleanedRemainder };
}

function assignFourPunches(
  times: string[],
  rawLine: string
): { amIn: string; amOut: string; pmIn: string; pmOut: string } {
  if (times.length === 0) {
    return { amIn: '', amOut: '', pmIn: '', pmOut: '' };
  }
  // If raw times contain explicit PM/AM hints or 24h hours, infer slots cleanly
  const toMins = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  // In biometric DTRs without AM/PM markers, bare 01:00–06:59 after midday punches are afternoon PM
  const adjusted = [...times];
  let sawMiddayOrAfternoon = false;
  for (let i = 0; i < adjusted.length; i++) {
    const mins = toMins(adjusted[i]);
    if (mins >= 11 * 60 + 30) {
      sawMiddayOrAfternoon = true;
    } else if (sawMiddayOrAfternoon && mins >= 60 && mins < 7 * 60 && !/\bAM\b/i.test(rawLine)) {
      const [h, m] = adjusted[i].split(':').map(Number);
      adjusted[i] = `${String(h + 12).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  if (adjusted.length >= 4) {
    return {
      amIn: adjusted[0],
      amOut: adjusted[1],
      pmIn: adjusted[2],
      pmOut: adjusted[3],
    };
  }
  if (adjusted.length === 3) {
    const m0 = toMins(adjusted[0]);
    const m2 = toMins(adjusted[2]);
    if (m0 >= 11 * 60 + 30) {
      return { amIn: '', amOut: adjusted[0], pmIn: adjusted[1], pmOut: adjusted[2] };
    }
    if (m2 >= 13 * 60) {
      return { amIn: adjusted[0], amOut: adjusted[1], pmIn: '', pmOut: adjusted[2] };
    }
    return { amIn: adjusted[0], amOut: adjusted[1], pmIn: adjusted[2], pmOut: '' };
  }
  if (adjusted.length === 2) {
    const m0 = toMins(adjusted[0]);
    const m1 = toMins(adjusted[1]);
    if (m0 >= 12 * 60) {
      return { amIn: '', amOut: '', pmIn: adjusted[0], pmOut: adjusted[1] };
    }
    if (m1 < 12 * 60 + 30) {
      return { amIn: adjusted[0], amOut: adjusted[1], pmIn: '', pmOut: '' };
    }
    return { amIn: adjusted[0], amOut: '', pmIn: '', pmOut: adjusted[1] };
  }
  const m0 = toMins(adjusted[0]);
  return m0 >= 12 * 60
    ? { amIn: '', amOut: '', pmIn: adjusted[0], pmOut: '' }
    : { amIn: adjusted[0], amOut: '', pmIn: '', pmOut: '' };
}

function groupSpansIntoLines(spans: TextSpan[]): string[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextSpan[][] = [];
  const Y_TOLERANCE = 4.5;

  for (const span of sorted) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine[0].y - span.y) <= Y_TOLERANCE) {
      lastLine.push(span);
    } else {
      lines.push([span]);
    }
  }

  return lines
    .map((line) =>
      line
        .sort((a, b) => a.x - b.x)
        .map((s) => s.str.trim())
        .filter(Boolean)
        .join(' ')
        .trim()
    )
    .filter(Boolean);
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

  const entries: ParsedDtrRecordFromApi['entries'] = [];
  const seenDays = new Set<number>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Detect Month & Year ("For the month of NOVEMBER, 2026" or "November 2026")
    const monthMatch = line.match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b[\s,.\-]*(\d{4})/i
    );
    if (monthMatch) {
      const mNum = MONTH_LOOKUP.get(monthMatch[1].slice(0, 3).toLowerCase());
      const yNum = Number(monthMatch[2]);
      if (mNum) month = mNum;
      if (yNum >= 2000 && yNum <= 2100) year = yNum;
    }

    // Detect Employee Number
    if (!empNo) {
      const idMatch = line.match(
        /\b(?:EMP(?:LOYEE)?\s*(?:NO\.?|NUM\.?|ID)|ID\s*(?:NO\.?|#)?)\s*[:\-]?\s*([0-9]{4,12})\b/i
      );
      if (idMatch) empNo = idMatch[1];
    }

    // Detect Employee Name
    if (!employeeName) {
      const labeledName = line.match(
        /\b(?:NAME|EMPLOYEE\s*NAME)\s*[:\-]\s*([A-Z][A-Z\s,.'-]{3,60})/i
      );
      if (labeledName && !/CIVIL SERVICE|FORM\s*NO|DEPARTMENT/i.test(labeledName[1])) {
        employeeName = labeledName[1].replace(/\bID\s*[:#].*$/i, '').trim();
      } else if (
        i < 12 &&
        /^[A-ZÑ][A-ZÑ\s.'-]{2,},\s*[A-ZÑ][A-ZÑ\s.'-]+$/.test(line) &&
        !/REPUBLIC|DEPARTMENT|EDUCATION|CAMARINES|TINAWAGAN|SERVICE\s+FORM/i.test(line)
      ) {
        employeeName = line.trim();
      }
    }

    // Parse Day Row (starts with 1..31, optionally prefixed by | or followed by . / ))
    const dayMatch = line.match(/^[\s|]*(\d{1,2})[.)]?(?:\s+|\|)(.*)$/);
    if (!dayMatch) continue;
    const day = Number(dayMatch[1]);
    if (!Number.isInteger(day) || day < 1 || day > 31 || seenDays.has(day)) continue;

    // Ignore header lines like "48" or date lines like "1 to 30"
    if (/^\s*(?:to|-\s*\d{1,2}|of)\b/i.test(dayMatch[2])) continue;

    const rest = dayMatch[2].trim();
    const { times, cleanedRemainder } = parseTimeTokensFromRow(rest);

    const cleanRemark = cleanedRemainder
      .replace(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:day|sday|nesday|rsday|urday)?\.?\b/gi, '')
      .replace(/^[\s|\-–—:,]+|[\s|\-–—:,]+$/g, '')
      .trim();

    const isPureWeekend =
      times.length === 0 && /^(?:sat(?:urday)?|sun(?:day)?)\.?$/i.test(cleanedRemainder);
    if (isPureWeekend || (times.length === 0 && !cleanRemark)) continue;

    const punches = assignFourPunches(times, rest);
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
  const seenKeys = new Set<string>();

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const allSpans: TextSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      totalTextItems += 1;
      allSpans.push({
        x: item.transform[4],
        y: item.transform[5],
        str: item.str,
      });
    }

    // Check if the page is two-up side-by-side (duplicated left/right Form 48 copies)
    const leftSpans = allSpans.filter((s) => s.x < viewport.width * 0.52);
    const rightSpans = allSpans.filter((s) => s.x >= viewport.width * 0.52);
    const leftLines = groupSpansIntoLines(leftSpans);
    const rightLines = groupSpansIntoLines(rightSpans);

    const dayWithTimeRe = /^[\s|]*([1-9]|[12]\d|3[01])[.)]?(?:\s+|\|).*\d{1,2}:\d{2}/;
    const leftDayRows = leftLines.filter((l) => dayWithTimeRe.test(l)).length;
    const rightDayRows = rightLines.filter((l) => dayWithTimeRe.test(l)).length;
    const isTwoUp = leftDayRows >= 3 && rightDayRows >= 3;

    const spansToParse = isTwoUp ? leftSpans : allSpans;
    const lines = groupSpansIntoLines(spansToParse);
    const rec = extractRecordFromLines(lines, defaultMonth, defaultYear);
    if (rec) {
      const normName = rec.employeeName.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const key = normName
        ? `${normName}_${rec.month}_${rec.year}`
        : `page_${p}_${rec.month}_${rec.year}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        records.push(rec);
      }
    }
  }

  return {
    hasSelectableText: totalTextItems >= 12,
    records,
  };
}
