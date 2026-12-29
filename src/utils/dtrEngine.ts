import {
  ComputedDayResult,
  ComputedEmployeeSummary,
  DailyAttendanceEntry,
  Department,
  EmployeeMonthlySheet,
  HolidayEntry,
  HolidayTargetGroup,
  PayrollGroup,
  ScheduleType,
  SchoolEmployee,
  SchoolSettings,
  WeekdayKey,
} from '../types/dtr';
import {
  CSC_ANNUAL_ENTITLEMENTS,
  getWellnessLeaveWarnings,
  matchCscLeaveByRemark,
  resolvePersonnelCategory,
} from './cscLeaveRules';

export const HOLIDAY_TARGET_GROUP_LABELS: Record<HolidayTargetGroup, string> = {
  all: 'All Employees',
  teachers: 'All Teachers Only',
  non_teaching: 'All Non-Teaching Personnel',
  jhs: 'JHS Personnel Only',
  shs: 'SHS Personnel Only',
};

export function getHolidayTargetGroupLabel(group?: HolidayTargetGroup): string {
  return HOLIDAY_TARGET_GROUP_LABELS[group || 'all'] || 'All Employees';
}

export function roundCreditValue(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function formatCreditValue(val?: number): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '—';
  return String(roundCreditValue(val));
}

function buildCreditSnapshot(
  baseBeginningRaw: number | undefined,
  deducted: number,
  meta?: {
    entitled?: boolean;
    annualCap?: number;
    isNonCumulative?: boolean;
    isDefaulted?: boolean;
    priorDeducted?: number;
  }
) {
  const cleanDed = roundCreditValue(Math.max(0, deducted));
  const cleanPrior = roundCreditValue(Math.max(0, meta?.priorDeducted || 0));
  if (meta?.entitled === false) {
    return {
      baseBeginning: undefined,
      priorDeducted: 0,
      beginning: undefined,
      deducted: cleanDed,
      remaining: undefined,
      shortfall: 0,
      entitled: false,
      ...(meta.annualCap !== undefined ? { annualCap: meta.annualCap } : {}),
      ...(meta.isNonCumulative ? { isNonCumulative: true } : {}),
      isDefaulted: false,
    };
  }
  const hasBeginning =
    typeof baseBeginningRaw === 'number' &&
    Number.isFinite(baseBeginningRaw) &&
    baseBeginningRaw >= 0;
  if (!hasBeginning) {
    return {
      baseBeginning: undefined,
      priorDeducted: cleanPrior,
      beginning: undefined,
      deducted: cleanDed,
      remaining: undefined,
      shortfall: 0,
      entitled: true,
      ...(meta?.annualCap !== undefined ? { annualCap: meta.annualCap } : {}),
      ...(meta?.isNonCumulative ? { isNonCumulative: true } : {}),
      isDefaulted: false,
    };
  }
  const cleanBase = roundCreditValue(baseBeginningRaw);
  const cleanBeg = roundCreditValue(Math.max(0, cleanBase - cleanPrior));
  const diff = roundCreditValue(cleanBeg - cleanDed);
  return {
    baseBeginning: cleanBase,
    priorDeducted: cleanPrior,
    beginning: cleanBeg,
    deducted: cleanDed,
    remaining: diff >= 0 ? diff : 0,
    shortfall: diff < 0 ? roundCreditValue(Math.abs(diff)) : 0,
    entitled: true,
    ...(meta?.annualCap !== undefined ? { annualCap: meta.annualCap } : {}),
    ...(meta?.isNonCumulative ? { isNonCumulative: true } : {}),
    isDefaulted: Boolean(meta?.isDefaulted),
  };
}

export function doesHolidayApplyToEmployee(
  holiday: HolidayEntry,
  employee: SchoolEmployee
): boolean {
  const target = holiday.appliesTo || 'all';
  if (target === 'all') return true;
  if (target === 'teachers') return resolvePersonnelCategory(employee) === 'teaching';
  if (target === 'non_teaching') return resolvePersonnelCategory(employee) === 'non_teaching';
  if (target === 'jhs') return resolvePayrollGroup(employee) === 'JHS';
  if (target === 'shs') return resolvePayrollGroup(employee) === 'SHS';
  return true;
}

export const FLEX_DEFAULTS = {
  flexStart: '07:00',
  flexEnd: '09:00',
  flexOutStart: '16:00',
  flexOutEnd: '18:00',
} as const;

/**
 * Determine whether an employee follows a fixed Mon–Fri schedule or Full Flextime (7–9 AM / 4–6 PM).
 * Interino defaults to Full Flextime automatically even on existing saved rosters.
 */
export function resolveScheduleType(employee: {
  name: string;
  scheduleType?: ScheduleType;
}): ScheduleType {
  if (employee.scheduleType === 'flextime' || employee.scheduleType === 'fixed') {
    return employee.scheduleType;
  }
  if (employee.name.toUpperCase().includes('INTERINO')) {
    return 'flextime';
  }
  return 'fixed';
}

/**
 * Determine which Form 7 & MPWRS sheet an employee belongs to:
 * - IBARRIENTOS -> always JHS (matching school workbook)
 * - INTERINO -> always SHS (matching school workbook)
 * - Otherwise respect department/explicit payrollGroup, with Principal -> JHS
 *   and non-Principal Admin -> SHS for NTP personnel.
 */
export function resolvePayrollGroup(employee: {
  name: string;
  positionTitle: string;
  department: Department;
  payrollGroup?: PayrollGroup;
}): PayrollGroup {
  const upperName = (employee.name || '').toUpperCase();
  const upperPos = (employee.positionTitle || '').toUpperCase();

  if (employee.payrollGroup === 'SHS' || employee.payrollGroup === 'JHS') {
    return employee.payrollGroup;
  }
  if (employee.department === 'SHS') return 'SHS';
  if (employee.department === 'JHS') return 'JHS';
  if (upperName.includes('IBARRIENTOS')) {
    return 'JHS';
  }
  if (upperName.includes('INTERINO')) {
    return 'SHS';
  }
  if (upperPos.includes('ADMIN') && !upperPos.includes('PRINCIPAL')) {
    return 'SHS';
  }
  if (upperPos.includes('PRINCIPAL')) {
    return 'JHS';
  }
  return 'JHS';
}

/**
 * Sort employees by oldest (lowest numeric) DepEd employee number first.
 * Employees without a numeric employee number are placed at the end, sorted by name.
 */
export function compareByOldestEmpNo(
  a: { empNo?: string; name: string },
  b: { empNo?: string; name: string }
): number {
  const digitsA = (a.empNo || '').replace(/\D/g, '');
  const digitsB = (b.empNo || '').replace(/\D/g, '');

  if (digitsA && digitsB) {
    try {
      const numA = BigInt(digitsA);
      const numB = BigInt(digitsB);
      if (numA < numB) return -1;
      if (numA > numB) return 1;
    } catch {
      const cmp = digitsA.localeCompare(digitsB);
      if (cmp !== 0) return cmp;
    }
  } else if (digitsA && !digitsB) {
    return -1;
  } else if (!digitsA && digitsB) {
    return 1;
  }

  return (a.name || '').localeCompare(b.name || '');
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getWeekdayKey(dow: number): WeekdayKey | null {
  switch (dow) {
    case 1:
      return 'mon';
    case 2:
      return 'tue';
    case 3:
      return 'wed';
    case 4:
      return 'thu';
    case 5:
      return 'fri';
    default:
      return null;
  }
}

/**
 * Parse various time formats ("7:05 AM", "07:05", "16:15", "4:15 PM", "12:00 NN",
 * JS Date objects, Excel decimal 0.29166) into normalized 24-hour "HH:MM" string.
 * Returns "" if empty or invalid.
 */
export function normalizeTimeString(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';

  // Handle JS Date objects (e.g. if a parser returns cellDates: true)
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const hh = raw.getHours();
    const mm = raw.getMinutes();
    if (hh === 0 && mm === 0) return '';
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  // Handle Excel serial time fraction (0..1 or date+time serial)
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const frac = raw >= 1 ? raw % 1 : raw;
    if (frac === 0) return ''; // 12:00 AM placeholder in Excel template = blank
    const totalMins = Math.round(frac * 24 * 60) % (24 * 60);
    if (totalMins === 0) return '';
    const hh = Math.floor(totalMins / 60);
    const mm = totalMins % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  const text = String(raw)
    .trim()
    .toUpperCase()
    .replace(/\bA\.?M\.?(?=$|\s)/g, 'AM')
    .replace(/\bP\.?M\.?(?=$|\s)/g, 'PM')
    .replace(/\b(NN|NOON)\b/g, 'PM');
  if (
    !text ||
    text === '-' ||
    text === '--' ||
    text === '—' ||
    text === 'N/A' ||
    text === 'NONE' ||
    text === '12:00 AM' ||
    text === '00:00'
  ) {
    return '';
  }

  // Match HH:MM[:SS] [AM|PM]
  const match = text.match(/^(\d{1,2})[:.;](\d{2})(?::\d{2})?\s*(AM|PM|A|P)?$/);
  if (!match) return '';

  let hh = parseInt(match[1], 10);
  const mm = parseInt(match[2], 10);
  const meridiem = match[3];

  if (mm < 0 || mm > 59 || hh < 0 || hh > 23) return '';

  if (meridiem === 'PM' || meridiem === 'P') {
    if (hh < 12) hh += 12;
  } else if (meridiem === 'AM' || meridiem === 'A') {
    if (hh === 12) hh = 0;
  }

  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Convert "HH:MM" (24h) into minutes since midnight. Returns null if blank.
 */
export function timeToMinutes(hhmm: string): number | null {
  if (!hhmm || !hhmm.trim()) return null;
  const norm = normalizeTimeString(hhmm);
  if (!norm) return null;
  const [hStr, mStr] = norm.split(':');
  return parseInt(hStr, 10) * 60 + parseInt(mStr, 10);
}

/**
 * Guard against column-shifted daytime Form 48 DTR rows (e.g. when a shaded A.M. Arrival
 * cell causes parsers to emit [amOut, pmIn, pmOut, amIn] instead of [amIn, amOut, pmIn, pmOut]).
 * Rows whose filled punches are already chronological, or genuine overnight shifts, are untouched.
 */
export function repairOutOfOrderDtrPunches(punches: {
  amIn: string;
  amOut: string;
  pmIn: string;
  pmOut: string;
}): { amIn: string; amOut: string; pmIn: string; pmOut: string } {
  const slots = [
    punches.amIn || '',
    punches.amOut || '',
    punches.pmIn || '',
    punches.pmOut || '',
  ];
  const occupied: { time: string; mins: number }[] = [];
  for (const s of slots) {
    const m = timeToMinutes(s);
    if (s && m !== null) {
      occupied.push({ time: s, mins: m });
    }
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

const VALID_SHORT_DTR_CODES = new Set([
  'OB', 'TO', 'CTO', 'SL', 'VL', 'FL', 'ML', 'PL', 'SPL', 'VSC',
  'LWOP', 'HO', 'HD', 'WFH', 'SUS', 'WP', 'NP', 'OT', 'ABS', 'HOL',
  'AWOL', 'LV', 'SLBW', 'VAWC', 'DOC', 'MED', 'REST', 'OFF', 'DAY',
  'SICK', 'VAC', 'WL', 'WOP', 'SWP',
]);

/**
 * Remove OCR artifacts produced by vertical table borders, dashes, and circular watermark seals
 * on blank Form 48 rows (e.g. "iiiITiiii", "iiiiii", "iiiBRTiiii", "iiiCo»iiii", "Bi", "Cs", "C2", "IE")
 * while keeping legitimate DepEd/CSC leave codes, OB/CTO tags, and holiday descriptions.
 */
export function sanitizeDtrRemark(raw: string): string {
  const trimmed = (raw || '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';

  // Remove tokens that are pure dashes/punctuation, standalone digits, vertical-bar lookalikes, or OCR watermark specks
  const cleanedTokens = trimmed
    .split(/\s+/)
    .map((tok) => tok.replace(/^[\s|»«•·~^_]+|[\s|»«•·~^_]+$/g, ''))
    .filter((tok) => {
      if (!tok) return false;
      if (/^[-–—_|.:;,»«•·~^`'"\\\/()[\]{}]+$/.test(tok)) return false;
      if (/^\d{1,2}$/.test(tok)) return false;
      // Vertical border / dash misreads like "iiiITiiii", "iiiiii", "iiiBRTiiii", "iiiCo»iiii"
      if (/(?:[iIl|!]{3,}|[|»«•·~^])/.test(tok)) return false;
      // Classic Tesseract read of Form 48 "- - - -" dashes over shaded rows
      if (/^(?:Bi|Bl|B1|li|il|ll|II|ii)$/i.test(tok)) return false;
      return true;
    });

  if (cleanedTokens.length === 0) return '';

  const joined = cleanedTokens
    .join(' ')
    .replace(/^[\s\-–—:,.;]+|[\s\-–—:,.;]+$/g, '')
    .trim();
  if (!joined) return '';

  // Reject single short unknown tokens like "Cs", "C2", "IE", "Co", "T", "BRT"
  if (cleanedTokens.length === 1) {
    const upper = joined.toUpperCase();
    const parts = upper.split(/[\-\/]+/).filter(Boolean);
    const hasValidCode = parts.some((p) => VALID_SHORT_DTR_CODES.has(p));
    if (!hasValidCode) {
      // Single non-code token shorter than 4 letters (or containing digits like "C2") is watermark noise
      if (joined.length <= 3 || /\d/.test(joined)) return '';
    }
    return joined;
  }

  // Multi-token remark must contain either a whitelisted code or at least one real 4+ letter word
  const hasRealWord = cleanedTokens.some((tok) => /^[A-Za-zÑñÁáÉéÍíÓóÚúÜü.'-]{4,}$/.test(tok));
  const hasKnownCode = cleanedTokens.some((tok) =>
    tok
      .toUpperCase()
      .split(/[\-\/]+/)
      .some((p) => VALID_SHORT_DTR_CODES.has(p))
  );
  if (!hasRealWord && !hasKnownCode) return '';

  // Collapse exact duplicate half-phrases (e.g. "Regular Holiday - Rizal Day Regular Holiday - Rizal Day")
  const halfDup = joined.match(/^(.{8,}?)\s+\1$/i);
  if (halfDup) return halfDup[1].trim();

  return joined;
}

/**
 * Format "HH:MM" (24h) into readable 12-hour format e.g. "7:05 AM" or "4:15 PM".
 */
export function formatTime12h(hhmm: string): string {
  const mins = timeToMinutes(hhmm);
  if (mins === null) return '';
  const hh24 = Math.floor(mins / 60) % 24;
  const mm = mins % 60;
  const period = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${String(hh12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
}

/**
 * Normalize a DTR punch into 24-hour "HH:MM:SS" when seconds are present,
 * or "HH:MM" otherwise. Returns "" if empty or invalid.
 */
export function normalizePunchString(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number') return normalizeTimeString(raw);

  const text = String(raw)
    .trim()
    .toUpperCase()
    .replace(/\bA\.?\s*M\.?(?=$|\s)/g, 'AM')
    .replace(/\bP\.?\s*M\.?(?=$|\s)/g, 'PM')
    .replace(/\b(NN|NOON)\b/g, 'PM');
  if (!text || text === '-' || text === '--' || text === '—' || text === 'N/A' || text === 'NONE' || text === '12:00 AM' || text === '00:00' || text === '00:00:00') {
    return '';
  }

  const match = text.match(/^(\d{1,2})[:.;](\d{2})(?:[:.;](\d{2}))?\s*(AM|PM|A|P)?$/);
  if (!match) return normalizeTimeString(raw);

  let hh = parseInt(match[1], 10);
  const mm = parseInt(match[2], 10);
  const ss = match[3] !== undefined ? parseInt(match[3], 10) : null;
  const meridiem = match[4];

  if (mm < 0 || mm > 59 || hh < 0 || hh > 23 || (ss !== null && (ss < 0 || ss > 59))) {
    return '';
  }

  if (meridiem === 'PM' || meridiem === 'P') {
    if (hh < 12) hh += 12;
  } else if (meridiem === 'AM' || meridiem === 'A') {
    if (hh === 12) hh = 0;
  }

  const base = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  return ss !== null ? `${base}:${String(ss).padStart(2, '0')}` : base;
}

/**
 * Format an actual DTR punch into 12-hour format preserving seconds when present
 * (e.g. "06:43:00 AM" or "11:18:15 AM", or "06:43 AM" if no seconds).
 */
export function formatPunch12h(raw: string): string {
  const norm = normalizePunchString(raw);
  if (!norm) return '';
  const parts = norm.split(':');
  const hh24 = parseInt(parts[0], 10);
  const mm = parseInt(parts[1], 10);
  const period = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  const base = `${String(hh12).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  return parts.length === 3 ? `${base}:${parts[2]} ${period}` : `${base} ${period}`;
}

/**
 * Format minutes into DepEd Form 7 D/HH/MM format (e.g. "0/00/00", "1/02/15").
 */
export function formatDHM(totalMins: number, minutesPerDay = 480): string {
  const safe = Math.max(0, Math.round(totalMins));
  const perDay = Math.max(60, minutesPerDay);
  const days = Math.floor(safe / perDay);
  const remAfterDays = safe % perDay;
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;
  return `${days}/${String(hours).padStart(2, '0')}/${String(mins).padStart(2, '0')}`;
}

export function formatHM(totalMins: number): string {
  const safe = Math.max(0, Math.round(totalMins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Short Excel-style status code for the employee worksheet DED column
 * (e.g., "OK", "0:02", "SL-WP", "SL", "VL", "OB", "CTO", "HOL", "ABS").
 */
export function getShortDedCode(d: ComputedDayResult): string {
  if (d.status === 'weekend' || d.status === 'blank_unimported') return '';
  if (d.status === 'holiday') return 'HO';
  const matchedLeave = matchCscLeaveByRemark(d.entry.rawRemark);
  if (d.status === 'excused') {
    const upper = (d.entry.rawRemark || '').trim().toUpperCase();
    if (upper.includes('POWER INTERRUPTION')) return 'NP';
    if (d.entry.excuseType === 'custom') return 'CUSTOM';
    if (matchedLeave) return matchedLeave.shortCode;
    if (upper.includes('CTO') || d.entry.excuseType === 'cto') return 'CTO';
    return 'OB';
  }
  if (d.status === 'absent') {
    if (matchedLeave) return matchedLeave.shortCode;
    if (d.entry.excuseType === 'leave') return 'LV';
    return 'ABS';
  }
  if (d.totalDedMins > 0) return formatHM(d.totalDedMins);
  return 'OK';
}

/**
 * Compact tardiness / undertime / absence computation breakdown for the worksheet DED column.
 */
export function getDedBreakdown(d: ComputedDayResult): {
  main: string;
  detail: string;
  tooltip: string;
} {
  const main = getShortDedCode(d);
  if (d.status === 'weekend' || d.status === 'blank_unimported') {
    return { main: '', detail: '', tooltip: '' };
  }
  if (d.status === 'holiday') {
    return { main, detail: '', tooltip: d.note || 'Holiday — no deduction' };
  }
  if (d.status === 'excused') {
    return { main, detail: '', tooltip: d.note || 'Excused — no deduction' };
  }
  if (d.status === 'absent') {
    return {
      main,
      detail: formatHM(d.absentMins),
      tooltip: `${d.note || 'Absent'} — ${formatHM(d.absentMins)} (${d.absentMins} min) = ${d.dedFormatted} (D/HH/MM)`,
    };
  }

  const lateTotal = d.amLateMins + d.pmLateMins;
  const utTotal = d.amUtMins + d.pmUtMins;
  const detailParts: string[] = [];
  const tipParts: string[] = [];

  if (d.absentMins > 0) {
    if (d.note.includes('AM Absent')) detailParts.push('AM Abs');
    else if (d.note.includes('PM Absent')) detailParts.push('PM Abs');
    else detailParts.push('0.5d Abs');
    tipParts.push(`Half-day absent: ${formatHM(d.absentMins)}`);
  }
  if (d.amLateMins > 0) tipParts.push(`AM Late: ${d.amLateMins}m`);
  if (d.amUtMins > 0) tipParts.push(`AM UT: ${d.amUtMins}m`);
  if (d.pmLateMins > 0) tipParts.push(`PM Late: ${d.pmLateMins}m`);
  if (d.pmUtMins > 0) tipParts.push(`PM UT: ${d.pmUtMins}m`);

  if (lateTotal > 0) detailParts.push(`L:${lateTotal}m`);
  if (utTotal > 0) detailParts.push(`UT:${utTotal}m`);

  if (d.totalDedMins > 0) {
    return {
      main,
      detail: detailParts.join(' + '),
      tooltip: `${tipParts.join(' + ')} = ${formatHM(d.totalDedMins)} (${d.totalDedMins} min)`,
    };
  }
  if (d.status === 'incomplete') {
    return { main: 'INC', detail: 'Check', tooltip: d.note || 'Missing punch — check timestamps' };
  }
  return { main, detail: '', tooltip: 'On time — 0 min deduction' };
}

export function formatPHP(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function extractSurnameTab(fullName: string): string {
  const clean = fullName.trim().toUpperCase();
  const base = clean.includes(',') ? clean.split(',')[0] : clean.split(/\s+/).pop() || clean;
  // Excel sheet name rules: max 31 chars, strip invalid chars
  return base.replace(/[:\\/?*\[\]]/g, '').trim().slice(0, 28) || 'EMPLOYEE';
}

export function ensureUniqueTabName(desired: string, existingNames: Set<string>): string {
  let base = extractSurnameTab(desired);
  if (!existingNames.has(base)) return base;
  let counter = 2;
  while (existingNames.has(`${base.slice(0, 26)}_${counter}`)) {
    counter += 1;
  }
  return `${base.slice(0, 26)}_${counter}`;
}

const NAME_SUFFIXES = new Set(['JR', 'SR', 'II', 'III', 'IV', 'V']);

const FILENAME_NOISE_WORDS = new Set([
  'DTR',
  'FORM',
  'FORM48',
  'CS',
  'CSC',
  'DEPED',
  'TNHS',
  'BIOMETRIC',
  'BIOMETRICS',
  'SCAN',
  'SCANNED',
  'COPY',
  'SIGNED',
  'FINAL',
  'UPDATED',
  'NEW',
  'OLD',
  'PRINT',
  'PDF',
  'PNG',
  'JPG',
  'JPEG',
  'WEBP',
  'IMAGE',
  'IMG',
  'PAGE',
  'PART',
  'LEFT',
  'RIGHT',
  'JAN',
  'JANUARY',
  'FEB',
  'FEBRUARY',
  'MAR',
  'MARCH',
  'APR',
  'APRIL',
  'MAY',
  'JUN',
  'JUNE',
  'JUL',
  'JULY',
  'AUG',
  'AUGUST',
  'SEP',
  'SEPT',
  'SEPTEMBER',
  'OCT',
  'OCTOBER',
  'NOV',
  'NOVEMBER',
  'DEC',
  'DECEMBER',
]);

function normalizePersonText(raw: string): string {
  const cleaned = raw
    .replace(/\(\s*\d{1,8}\s*\)/g, ' ')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  // Fix common OCR digit-for-letter confusions inside alphabetic name tokens (e.g. ABELL0N -> ABELLON)
  return cleaned
    .split(' ')
    .map((tok) => {
      if (/[A-Z]/.test(tok) && /[015]/.test(tok)) {
        return tok.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S');
      }
      return tok;
    })
    .join(' ');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function isTokenSimilar(a: string, b: string): boolean {
  if (a === b) return true;
  if ((a === 'MA' && b === 'MARIA') || (a === 'MARIA' && b === 'MA')) return true;
  if (Math.min(a.length, b.length) < 5) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  return levenshteinDistance(a, b) <= 1;
}

function expandJoinedTokenSet(tokens: string[]): Set<string> {
  const out = new Set<string>(tokens);
  for (let i = 0; i < tokens.length - 1; i += 1) {
    out.add(tokens[i] + tokens[i + 1]);
  }
  return out;
}

export function cleanFileNameForMatch(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const tokens = withoutExt
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Separate letters and digits (e.g. "DEC2026" -> "DEC 2026", "FORM48" -> "FORM 48")
    .replace(/([A-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Z])/g, '$1 $2')
    .replace(/[^A-Z0-9]+/g, ' ')
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !FILENAME_NOISE_WORDS.has(t));
  return tokens.join(' ');
}

interface ParsedPersonName {
  fullNorm: string;
  surnameTokens: string[];
  givenTokens: string[];
  middleInitials: string[];
  suffixes: string[];
  allAlphaTokens: string[];
}

function parsePersonName(raw: string, fallbackSurnameTab = ''): ParsedPersonName {
  const hasComma = raw.includes(',');
  const norm = normalizePersonText(raw);
  const allRawTokens = norm ? norm.split(' ').filter(Boolean) : [];
  const suffixes = allRawTokens.filter((t) => NAME_SUFFIXES.has(t));
  const coreTokens = allRawTokens.filter((t) => !NAME_SUFFIXES.has(t));

  let surnameTokens: string[] = [];
  let givenTokens: string[] = [];
  let middleInitials: string[] = [];

  if (hasComma) {
    const [lastPart = '', restPart = ''] = raw.split(',');
    surnameTokens = normalizePersonText(lastPart)
      .split(' ')
      .filter((t) => t.length >= 2 && !NAME_SUFFIXES.has(t));
    const restToks = normalizePersonText(restPart)
      .split(' ')
      .filter((t) => !NAME_SUFFIXES.has(t));
    restToks.forEach((t, idx) => {
      if (t.length === 1) {
        middleInitials.push(t);
      } else if (idx === restToks.length - 1 && restToks.length >= 2 && fallbackSurnameTab) {
        givenTokens.push(t);
      } else {
        givenTokens.push(t);
      }
    });
  } else {
    const tabTokens = normalizePersonText(fallbackSurnameTab)
      .split(' ')
      .filter((t) => t.length >= 2 && !NAME_SUFFIXES.has(t));
    if (tabTokens.length > 0 && coreTokens.some((t) => tabTokens.includes(t))) {
      surnameTokens = tabTokens;
      coreTokens.forEach((t) => {
        if (tabTokens.includes(t)) return;
        if (t.length === 1) middleInitials.push(t);
        else givenTokens.push(t);
      });
    } else {
      coreTokens.forEach((t) => {
        if (t.length === 1) middleInitials.push(t);
        else givenTokens.push(t);
      });
      if (givenTokens.length >= 2) {
        surnameTokens = [givenTokens[givenTokens.length - 1]];
        givenTokens = givenTokens.slice(0, -1);
      } else if (tabTokens.length > 0) {
        surnameTokens = tabTokens;
      }
    }
  }

  return {
    fullNorm: norm,
    surnameTokens: surnameTokens.filter((t) => !/^\d+$/.test(t)),
    givenTokens: givenTokens.filter((t) => !/^\d+$/.test(t)),
    middleInitials,
    suffixes,
    allAlphaTokens: coreTokens.filter((t) => t.length >= 2 && !/^\d+$/.test(t)),
  };
}

function scoreNameMatch(
  targetRaw: string,
  roster: SchoolEmployee[]
): { employeeId: string | null; confidence: 'exact' | 'surname' | 'unmatched' } {
  const targetNorm = normalizePersonText(targetRaw);
  if (!targetNorm) return { employeeId: null, confidence: 'unmatched' };

  const targetSuffixes = new Set(targetNorm.split(' ').filter((t) => NAME_SUFFIXES.has(t)));
  const targetTokensRaw = targetNorm.split(' ').filter((t) => t.length > 0 && !NAME_SUFFIXES.has(t));
  const targetAlphaTokens = targetTokensRaw.filter((t) => t.length >= 2 && !/^\d+$/.test(t));
  const targetSingleInitials = new Set(targetTokensRaw.filter((t) => t.length === 1 && /[A-Z]/.test(t)));
  const targetTokenSet = new Set(targetAlphaTokens);
  const targetJoinedSet = expandJoinedTokenSet(targetAlphaTokens);

  if (targetAlphaTokens.length === 0) {
    return { employeeId: null, confidence: 'unmatched' };
  }

  // Exact normalized full-name match
  const exactMatches = roster.filter((e) => normalizePersonText(e.name) === targetNorm);
  if (exactMatches.length === 1) {
    return { employeeId: exactMatches[0].id, confidence: 'exact' };
  }

  // Precompute surname frequency so unique surnames with surname-only DTRs remain matchable
  const parsedRoster = roster.map((emp) => ({
    emp,
    parsed: parsePersonName(emp.name, emp.sheetTabName),
  }));

  const surnameCount = new Map<string, number>();
  for (const item of parsedRoster) {
    const key = item.parsed.surnameTokens.join(' ');
    if (key) surnameCount.set(key, (surnameCount.get(key) || 0) + 1);
  }

  const scored: {
    emp: SchoolEmployee;
    score: number;
    surnameHits: number;
    givenHits: number;
    exactAllTokens: boolean;
  }[] = [];

  for (const { emp, parsed } of parsedRoster) {
    const empAllCoreSet = new Set(parsed.allAlphaTokens);
    const exactAllTokens =
      empAllCoreSet.size >= 2 &&
      targetTokenSet.size === empAllCoreSet.size &&
      [...empAllCoreSet].every((t) => targetTokenSet.has(t));

    const empJoinedSet = expandJoinedTokenSet(parsed.allAlphaTokens);

    // Whole-word surname matching (exact, joined compound, MA/MARIA, or 1-char OCR typo tolerant)
    let surnameScore = 0;
    let surnameHits = 0;
    const joinedSurname = parsed.surnameTokens.join('');
    for (const sTok of parsed.surnameTokens) {
      if (targetTokenSet.has(sTok) || targetJoinedSet.has(sTok)) {
        surnameHits += 1;
        surnameScore += 5;
      } else if (targetAlphaTokens.some((tt) => isTokenSimilar(sTok, tt))) {
        surnameHits += 1;
        surnameScore += 4;
      }
    }
    if (
      surnameHits < parsed.surnameTokens.length &&
      parsed.surnameTokens.length > 1 &&
      targetJoinedSet.has(joinedSurname)
    ) {
      surnameHits = parsed.surnameTokens.length;
      surnameScore = parsed.surnameTokens.length * 5;
    }

    const fullSurnameMatched =
      parsed.surnameTokens.length > 0 && surnameHits === parsed.surnameTokens.length;
    if (parsed.surnameTokens.length > 1 && !fullSurnameMatched) {
      // Partial multi-word surname (e.g. "CRUZ" vs "DELA CRUZ") carries weaker weight
      surnameScore = Math.max(0, surnameScore - 3);
    }

    // Given-name token matching (handles exact, MA<->MARIA, joined spaces, and 1-char typo)
    let givenScore = 0;
    let givenHits = 0;
    const matchedTargetTokens = new Set<string>(
      targetAlphaTokens.filter((tt) =>
        parsed.surnameTokens.some((sTok) => sTok === tt || isTokenSimilar(sTok, tt)) ||
        (parsed.surnameTokens.length > 1 && tt === joinedSurname)
      )
    );

    for (const gTok of parsed.givenTokens) {
      const exactTok = targetAlphaTokens.find((tt) => tt === gTok && !matchedTargetTokens.has(tt));
      if (exactTok) {
        givenHits += 1;
        givenScore += 3;
        matchedTargetTokens.add(exactTok);
        continue;
      }
      if (targetJoinedSet.has(gTok)) {
        givenHits += 1;
        givenScore += 3;
        for (let i = 0; i < targetAlphaTokens.length - 1; i += 1) {
          if (targetAlphaTokens[i] + targetAlphaTokens[i + 1] === gTok) {
            matchedTargetTokens.add(targetAlphaTokens[i]);
            matchedTargetTokens.add(targetAlphaTokens[i + 1]);
          }
        }
        continue;
      }
      const fuzzyTok = targetAlphaTokens.find(
        (tt) => !matchedTargetTokens.has(tt) && isTokenSimilar(gTok, tt)
      );
      if (fuzzyTok) {
        givenHits += 1;
        givenScore += 2;
        matchedTargetTokens.add(fuzzyTok);
      }
    }

    // Also count if two adjacent emp given tokens match one joined target token (e.g. GERRY LYEE vs GERRYLYEE)
    if (givenHits < parsed.givenTokens.length) {
      for (const tt of targetAlphaTokens) {
        if (matchedTargetTokens.has(tt) || !empJoinedSet.has(tt)) continue;
        if (parsed.givenTokens.length >= 2) {
          for (let i = 0; i < parsed.givenTokens.length - 1; i += 1) {
            if (parsed.givenTokens[i] + parsed.givenTokens[i + 1] === tt) {
              givenHits += 1;
              givenScore += 3;
              matchedTargetTokens.add(tt);
            }
          }
        }
      }
    }

    // Tie-breaker bonuses (only when surname also matches)
    let bonus = 0;
    if (surnameHits > 0) {
      for (const mi of parsed.middleInitials) {
        if (targetSingleInitials.has(mi)) bonus += 1;
      }
      for (const suf of parsed.suffixes) {
        if (targetSuffixes.has(suf)) bonus += 1;
      }
      if (parsed.suffixes.length > 0 && targetSuffixes.size > 0) {
        const hasMatchingSuffix = parsed.suffixes.some((suf) => targetSuffixes.has(suf));
        if (!hasMatchingSuffix) bonus -= 2;
      }
      if (exactAllTokens) bonus += 4;
    }

    // Conflict guard: if the target explicitly includes non-surname name tokens (e.g., "SANTOS, JUAN")
    // and NONE of them match this employee's given names (e.g., "SANTOS, PEDRO"), reject to avoid misplacement.
    const extraTargetTokens = targetAlphaTokens.filter((tt) => !matchedTargetTokens.has(tt));
    if (surnameHits > 0 && givenHits === 0 && extraTargetTokens.length > 0) {
      continue;
    }

    const totalScore = surnameScore + givenScore + bonus;
    if (totalScore > 0) {
      scored.push({ emp, score: totalScore, surnameHits, givenHits, exactAllTokens });
    }
  }

  if (scored.length === 0) return { employeeId: null, confidence: 'unmatched' };

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const second = scored[1];

  // Strict tie between two distinct employees -> do not guess / misplace
  if (second && second.score === top.score) {
    return { employeeId: null, confidence: 'unmatched' };
  }

  if (top.exactAllTokens || (top.surnameHits > 0 && top.givenHits > 0 && top.score >= 8)) {
    return { employeeId: top.emp.id, confidence: 'exact' };
  }

  // Unique surname-only match (e.g. DTR or filename just says "ABELLON")
  if (top.surnameHits > 0 && top.score >= 5) {
    const parsedTop = parsePersonName(top.emp.name, top.emp.sheetTabName);
    const key = parsedTop.surnameTokens.join(' ');
    if (key && (surnameCount.get(key) || 0) === 1 && targetAlphaTokens.length <= parsedTop.surnameTokens.length) {
      return { employeeId: top.emp.id, confidence: 'surname' };
    }
    if (top.givenHits > 0) {
      return { employeeId: top.emp.id, confidence: 'surname' };
    }
  }

  // Strong given-name + surname partial match
  if (top.givenHits >= 2 && top.score >= 6) {
    return { employeeId: top.emp.id, confidence: 'surname' };
  }

  return { employeeId: null, confidence: 'unmatched' };
}

export function matchEmployeeToRoster(
  rawName: string,
  rawEmpNo: string,
  roster: SchoolEmployee[],
  fileNameHint?: string
): { employeeId: string | null; confidence: 'exact' | 'surname' | 'empno' | 'unmatched' } {
  const cleanEmpNo = (rawEmpNo || '').replace(/\D/g, '').replace(/^0+/, '');
  const rawNameNorm = normalizePersonText(rawName || '');
  const rawNameTokens = rawNameNorm.split(' ').filter((t) => t.length >= 2 && !/^\d+$/.test(t));

  // Emp No. match: require >= 5 non-zero-padded digits and verify no blatant name contradiction
  if (cleanEmpNo.length >= 5) {
    const byNoMatches = roster.filter(
      (e) => (e.empNo || '').replace(/\D/g, '').replace(/^0+/, '') === cleanEmpNo
    );
    if (byNoMatches.length === 1) {
      const candidate = byNoMatches[0];
      if (rawNameTokens.length < 2) {
        return { employeeId: candidate.id, confidence: 'empno' };
      }
      const candParsed = parsePersonName(candidate.name, candidate.sheetTabName);
      const hasTokenOverlap = rawNameTokens.some((rt) =>
        candParsed.allAlphaTokens.some((ct) => ct === rt || isTokenSimilar(ct, rt))
      );
      if (hasTokenOverlap) {
        return { employeeId: candidate.id, confidence: 'empno' };
      }
    }
  }

  // Primary match using extracted DTR name
  const nameMatch = scoreNameMatch(rawName || '', roster);
  if (nameMatch.employeeId) return nameMatch;

  // Secondary fallback using cleaned filename (only when OCR name/empNo couldn't match)
  if (fileNameHint) {
    const cleanedFile = cleanFileNameForMatch(fileNameHint);
    if (cleanedFile) {
      const fileMatch = scoreNameMatch(cleanedFile, roster);
      if (fileMatch.employeeId) {
        return {
          employeeId: fileMatch.employeeId,
          confidence: fileMatch.confidence,
        };
      }
    }
  }

  return { employeeId: null, confidence: 'unmatched' };
}

function detectExcuseFromRemark(remark: string): DailyAttendanceEntry['excuseType'] {
  const r = remark.trim().toUpperCase();
  if (!r) return 'none';
  if (/\b(OB|OFFICIAL BUSINESS|TRAVEL|TO|SEMINAR|TRAINING|WORKSHOP|DEPED)\b/.test(r)) {
    return 'ob';
  }
  if (/\b(CTO|COMPENSATORY)\b/.test(r)) {
    return 'cto';
  }
  if (/\b(POWER INTERRUPTION|NO POWER)\b/.test(r)) {
    return 'custom';
  }
  if (/\b(HOLIDAY|SUSPENDED|NO CLASS|TYPHOON)\b/.test(r)) {
    return 'holiday';
  }
  if (matchCscLeaveByRemark(r)) {
    return 'leave';
  }
  if (/\b(MATERNITY|PATERNITY|LEAVE|SPL|LWOP)\b/.test(r)) {
    return 'leave';
  }
  return 'none';
}

export function computeEmployeeAttendance(
  employee: SchoolEmployee,
  sheet: EmployeeMonthlySheet | undefined,
  month: number,
  year: number,
  settings: SchoolSettings,
  allSheetsByMonth?: Record<string, Record<string, EmployeeMonthlySheet>>
): ComputedEmployeeSummary {
  const daysInMonth = getDaysInMonth(year, month);
  const monthKey = getMonthKey(year, month);
  const holidayMap = new Map<number, string>();
  (settings.holidaysByMonth[monthKey] || []).forEach((h) => {
    if (doesHolidayApplyToEmployee(h, employee)) {
      holidayMap.set(h.day, h.label);
    }
  });

  const entriesMap = sheet?.entries || {};
  const hasAnyDtrLog = Object.values(entriesMap).some(
    (e) => e.amIn || e.amOut || e.pmIn || e.pmOut || e.rawRemark
  );

  const days: ComputedDayResult[] = [];
  const absentDayDates: number[] = [];
  const leaveDayDates: number[] = [];
  const paidLeaveCodeCounts = new Map<string, number>();
  const unpaidLeaveCodeCounts = new Map<string, number>();
  let slWithPayDays = 0;
  let vlWithPayDays = 0;
  let forcedLeaveDays = 0;
  let wellnessDays = 0;
  let splDays = 0;
  let soloParentDays = 0;
  const empCategory = resolvePersonnelCategory(employee);
  const empIsSoloParent = Boolean(employee.isSoloParent);
  const tardinessDates: { day: number; mins: number; label: string }[] = [];
  const incompleteDates: number[] = [];

  let totalAbsentDaysCount = 0;
  let unexcusedAbsentDaysCount = 0;
  let totalLateMins = 0;
  let totalUtMins = 0;
  let totalAbsentMins = 0;
  let totalDedMins = 0;

  // Pre-collect last actual punched/leave day once (avoids scanning entriesMap on every day iteration)
  const isIgnoredCalendarRemark = (remark: string) => {
    const r = (remark || '').trim().toUpperCase();
    return !r || /\b(SATURDAY|SUNDAY|HOLIDAY|CHRISTMAS|RIZAL|NEW YEAR|IMMACULATE)\b/.test(r);
  };
  const loggedDays = Object.values(entriesMap)
    .filter((e) => e.amIn || e.amOut || e.pmIn || e.pmOut || !isIgnoredCalendarRemark(e.rawRemark))
    .map((e) => e.day);
  const maxLoggedDay = loggedDays.length > 0 ? Math.max(...loggedDays) : 0;

  // Pre-collect Wellness Leave days to enforce DO 002 s. 2026 caps (5 days/yr, max 3 consecutive)
  const wellnessDaysSorted = Object.values(entriesMap)
    .filter((e) => matchCscLeaveByRemark(e.rawRemark)?.id === 'wellness')
    .map((e) => e.day)
    .sort((a, b) => a - b);
  const wellnessWarnings = getWellnessLeaveWarnings(wellnessDaysSorted);

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    const dow = dt.getDay();
    const weekdayLabel = WEEKDAY_NAMES[dow];
    const weekdayKey = getWeekdayKey(dow);
    const sched = weekdayKey ? employee.schedule[weekdayKey] : null;
    const rawEntry: DailyAttendanceEntry = entriesMap[d] || {
      day: d,
      amIn: '',
      amOut: '',
      pmIn: '',
      pmOut: '',
      rawRemark: '',
      excuseType: 'none',
    };

    const effectiveExcuse =
      rawEntry.excuseType && rawEntry.excuseType !== 'none'
        ? rawEntry.excuseType
        : detectExcuseFromRemark(rawEntry.rawRemark);

    // Rest days (Sat/Sun)
    if (!weekdayKey || !sched) {
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey: null,
        schedule: null,
        entry: rawEntry,
        status: 'weekend',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins: 0,
        totalDedMins: 0,
        dedFormatted: '',
        note: 'Rest day',
        isIncompletePunch: false,
      });
      continue;
    }

    // Holidays (configured or marked per row)
    if (holidayMap.has(d) || effectiveExcuse === 'holiday') {
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey,
        schedule: sched,
        entry: rawEntry,
        status: 'holiday',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins: 0,
        totalDedMins: 0,
        dedFormatted: '',
        note: holidayMap.get(d) || rawEntry.rawRemark || 'Holiday',
        isIncompletePunch: false,
      });
      continue;
    }

    // Excused non-deductible duty (OB, Travel Order, CTO, Custom)
    if (effectiveExcuse === 'ob' || effectiveExcuse === 'cto' || effectiveExcuse === 'custom') {
      const defaultLabel =
        effectiveExcuse === 'ob'
          ? 'Official Business'
          : effectiveExcuse === 'cto'
          ? 'CTO'
          : 'Custom';
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey,
        schedule: sched,
        entry: rawEntry,
        status: 'excused',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins: 0,
        totalDedMins: 0,
        dedFormatted: '',
        note: rawEntry.rawRemark || defaultLabel,
        isIncompletePunch: false,
      });
      continue;
    }

    // Paid CSC / DepEd leaves (Wellness, SL-WP/VSC, VL, FL, SPL, Maternity, Paternity, Solo Parent, SLBW, VAWC, Calamity)
    if (effectiveExcuse === 'leave') {
      const matchedLeave = matchCscLeaveByRemark(rawEntry.rawRemark);
      if (matchedLeave && matchedLeave.withPay) {
        leaveDayDates.push(d);
        if (matchedLeave.id === 'sl_paid') {
          slWithPayDays += 1;
        } else if (matchedLeave.id === 'vl_paid') {
          vlWithPayDays += 1;
        } else if (matchedLeave.id === 'fl') {
          forcedLeaveDays += 1;
        } else if (matchedLeave.id === 'wellness') {
          wellnessDays += 1;
        } else if (matchedLeave.id === 'spl') {
          splDays += 1;
        } else if (matchedLeave.id === 'solo_parent') {
          soloParentDays += 1;
        }
        paidLeaveCodeCounts.set(
          matchedLeave.shortCode,
          (paidLeaveCodeCounts.get(matchedLeave.shortCode) || 0) + 1
        );
        const wlWarning = wellnessWarnings.get(d);
        let cscNote = wlWarning || '';
        if (!cscNote && matchedLeave.id === 'spl' && empCategory !== 'non_teaching') {
          cscNote = 'SPL is Non-Teaching only (CSC Rule XVI Sec. 21)';
        } else if (!cscNote && matchedLeave.id === 'fl' && empCategory !== 'non_teaching') {
          cscNote = 'Forced Leave applies to Non-Teaching only (CSC Rule XVI Sec. 25)';
        } else if (!cscNote && matchedLeave.id === 'vl_paid' && empCategory !== 'non_teaching') {
          cscNote = 'Teachers use VSC instead of VL (CSC Rule XVI)';
        } else if (!cscNote && matchedLeave.id === 'solo_parent' && !empIsSoloParent) {
          cscNote = 'Enable Solo Parent status in DataSet (RA 8972 / RA 11861)';
        }
        days.push({
          day: d,
          weekdayLabel,
          weekdayKey,
          schedule: sched,
          entry: rawEntry,
          status: 'excused',
          amLateMins: 0,
          amUtMins: 0,
          pmLateMins: 0,
          pmUtMins: 0,
          absentMins: 0,
          totalDedMins: 0,
          dedFormatted: '',
          note: cscNote
            ? `${rawEntry.rawRemark || matchedLeave.remarkValue} — ${cscNote}`
            : rawEntry.rawRemark || matchedLeave.remarkValue,
          isIncompletePunch: false,
        });
        continue;
      }
    }

    const sAmIn = timeToMinutes(sched.amIn);
    const sAmOut = timeToMinutes(sched.amOut);
    const sPmIn = timeToMinutes(sched.pmIn);
    const sPmOut = timeToMinutes(sched.pmOut);

    const aAmIn = timeToMinutes(rawEntry.amIn);
    const aAmOut = timeToMinutes(rawEntry.amOut);
    const aPmIn = timeToMinutes(rawEntry.pmIn);
    const aPmOut = timeToMinutes(rawEntry.pmOut);

    const isFlextime = resolveScheduleType(employee) === 'flextime';
    const flexStartMins = timeToMinutes(employee.flexStart || FLEX_DEFAULTS.flexStart) ?? 420; // 7:00 AM
    const flexEndMins = timeToMinutes(employee.flexEnd || FLEX_DEFAULTS.flexEnd) ?? 540; // 9:00 AM
    const flexOutStartMins = timeToMinutes(employee.flexOutStart || FLEX_DEFAULTS.flexOutStart) ?? 960; // 4:00 PM
    const flexOutEndMins = timeToMinutes(employee.flexOutEnd || FLEX_DEFAULTS.flexOutEnd) ?? 1080; // 6:00 PM
    const lunchStandardMins = 60;
    const minRequiredSpan = settings.minutesPerDay + lunchStandardMins; // 480 + 60 = 540 mins (9 hrs)

    const amSchedMins =
      sAmIn !== null && sAmOut !== null && sAmOut > sAmIn ? sAmOut - sAmIn : 240;
    const pmSchedMins =
      sPmIn !== null && sPmOut !== null && sPmOut > sPmIn ? sPmOut - sPmIn : 240;

    const anyPunch =
      aAmIn !== null || aAmOut !== null || aPmIn !== null || aPmOut !== null;

    // No DTR uploaded yet for this employee and row is empty
    if (!hasAnyDtrLog && !anyPunch && !rawEntry.rawRemark) {
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey,
        schedule: sched,
        entry: rawEntry,
        status: 'blank_unimported',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins: 0,
        totalDedMins: 0,
        dedFormatted: '',
        note: '',
        isIncompletePunch: false,
      });
      continue;
    }

    // If employee has DTR logs for this month, skip blank days after the last actual punched/leave day
    // so printed future holidays (e.g. Dec 25/30) or weekends never cause future blank days to be marked absent.
    if (!anyPunch && !rawEntry.rawRemark && d > maxLoggedDay) {
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey,
        schedule: sched,
        entry: rawEntry,
        status: 'blank_unimported',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins: 0,
        totalDedMins: 0,
        dedFormatted: '',
        note: '',
        isIncompletePunch: false,
      });
      continue;
    }

    const hasAmSchedule = sAmIn !== null && sAmOut !== null;
    const hasPmSchedule = sPmIn !== null && sPmOut !== null;

    // If this employee has no scheduled hours at all on this weekday in the DataSet
    // (and no explicit leave/absence remark or punches), treat it as an unscheduled day.
    if (!isFlextime && !hasAmSchedule && !hasPmSchedule && !anyPunch && !rawEntry.rawRemark) {
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey,
        schedule: sched,
        entry: rawEntry,
        status: 'blank_unimported',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins: 0,
        totalDedMins: 0,
        dedFormatted: '',
        note: 'No scheduled hours',
        isIncompletePunch: false,
      });
      continue;
    }

    // Full-day absence (no punches on a workday within the DTR range, or explicitly marked absent/leave)
    if (!anyPunch) {
      const absentMins = settings.minutesPerDay; // 1 full day = 480 mins (8h)
      absentDayDates.push(d);
      totalAbsentDaysCount += 1;
      if (effectiveExcuse === 'leave') {
        const matchedUnpaid = matchCscLeaveByRemark(rawEntry.rawRemark);
        const label =
          matchedUnpaid?.shortCode ||
          (rawEntry.rawRemark.trim() ? rawEntry.rawRemark.trim() : 'LWOP');
        unpaidLeaveCodeCounts.set(label, (unpaidLeaveCodeCounts.get(label) || 0) + 1);
      } else {
        unexcusedAbsentDaysCount += 1;
      }
      totalAbsentMins += absentMins;
      totalDedMins += absentMins;
      days.push({
        day: d,
        weekdayLabel,
        weekdayKey,
        schedule: sched,
        entry: rawEntry,
        status: 'absent',
        amLateMins: 0,
        amUtMins: 0,
        pmLateMins: 0,
        pmUtMins: 0,
        absentMins,
        totalDedMins: absentMins,
        dedFormatted: formatDHM(absentMins, settings.minutesPerDay),
        note: rawEntry.rawRemark || 'Absent',
        isIncompletePunch: false,
      });
      continue;
    }

    // Evaluate AM & PM sessions against schedule (Fixed or Full Flextime 7-9 AM / 4-6 PM)
    let amLateMins = 0;
    let amUtMins = 0;
    let pmLateMins = 0;
    let pmUtMins = 0;
    let absentMins = 0;
    let isIncompletePunch = false;
    let effectiveRequiredOut: string | undefined;
    const notes: string[] = [];

    if (isFlextime) {
      const amPresent = aAmIn !== null || aAmOut !== null;
      const pmPresent = aPmIn !== null || aPmOut !== null;
      const amIncomplete = (aAmIn === null) !== (aAmOut === null);
      const pmIncomplete = (aPmIn === null) !== (aPmOut === null);

      if (!amPresent) {
        if (!pmIncomplete) {
          absentMins += settings.halfDayRule === 'fixed_240' ? 240 : amSchedMins;
          notes.push('AM Absent');
        }
      }
      if (!pmPresent) {
        if (!amIncomplete) {
          absentMins += settings.halfDayRule === 'fixed_240' ? 240 : pmSchedMins;
          notes.push('PM Absent');
        }
      }

      if (amIncomplete) {
        isIncompletePunch = true;
        notes.push('Missing AM punch');
      }
      if (pmIncomplete) {
        isIncompletePunch = true;
        notes.push('Missing PM punch');
      }

      // Calculate effective start clamped to [flexStart, flexEnd] (e.g. 7:00 AM .. 9:00 AM)
      let effectiveStart = flexStartMins;
      if (aAmIn !== null) {
        if (aAmIn < flexStartMins) {
          effectiveStart = flexStartMins;
        } else if (aAmIn <= flexEndMins) {
          effectiveStart = aAmIn;
        } else {
          effectiveStart = flexEndMins;
          const lateRaw = aAmIn - flexEndMins;
          if (lateRaw > settings.graceMinutes) {
            amLateMins = lateRaw;
            notes.push(`AM Late ${formatHM(amLateMins)} (after ${formatTime12h(employee.flexEnd || FLEX_DEFAULTS.flexEnd)})`);
          }
        }
      }

      // Required PM departure = effectiveStart + 9 hrs (clamped to [flexOutStart, flexOutEnd] = 4:00–6:00 PM)
      const rawReqOut = Math.min(flexOutEndMins, Math.max(flexOutStartMins, effectiveStart + minRequiredSpan));
      const reqOutHH = Math.floor(rawReqOut / 60) % 24;
      const reqOutMM = rawReqOut % 60;
      effectiveRequiredOut = `${String(reqOutHH).padStart(2, '0')}:${String(reqOutMM).padStart(2, '0')}`;

      // Excess lunch break over 60 minutes (when both AM OUT and PM IN exist)
      if (aAmOut !== null && aPmIn !== null && aPmIn > aAmOut) {
        const lunchTaken = aPmIn - aAmOut;
        if (lunchTaken - lunchStandardMins > settings.graceMinutes) {
          pmLateMins = lunchTaken - lunchStandardMins;
          notes.push(`Lunch +${formatHM(pmLateMins)}`);
        }
      }

      // Undertime if leaving before required departure (4:00–6:00 PM based on AM IN)
      if (aPmOut !== null && aAmIn !== null && aPmOut < rawReqOut) {
        pmUtMins = rawReqOut - aPmOut;
        notes.push(`PM UT ${formatHM(pmUtMins)} (req ${formatTime12h(effectiveRequiredOut)})`);
      } else if (aAmIn !== null && aPmOut !== null && amLateMins === 0 && pmLateMins === 0 && pmUtMins === 0 && !isIncompletePunch) {
        notes.push(`Flex OK (Out ≥ ${formatTime12h(effectiveRequiredOut)})`);
      }
    } else {
      if (hasAmSchedule) {
        if (aAmIn === null && aAmOut === null) {
          const halfMins =
            settings.halfDayRule === 'fixed_240' ? 240 : amSchedMins;
          absentMins += halfMins;
          notes.push('AM Absent');
        } else if (aAmIn === null || aAmOut === null) {
          isIncompletePunch = true;
          notes.push('Missing AM punch');
        } else {
          const lateRaw = aAmIn - sAmIn;
          if (lateRaw > settings.graceMinutes) {
            amLateMins = lateRaw;
            notes.push(`AM Late ${formatHM(amLateMins)}`);
          }
          const utRaw = sAmOut - aAmOut;
          if (utRaw > 0) {
            amUtMins = utRaw;
            notes.push(`AM UT ${formatHM(amUtMins)}`);
          }
        }
      }

      if (hasPmSchedule) {
        if (aPmIn === null && aPmOut === null) {
          const halfMins =
            settings.halfDayRule === 'fixed_240' ? 240 : pmSchedMins;
          absentMins += halfMins;
          notes.push('PM Absent');
        } else if (aPmIn === null || aPmOut === null) {
          isIncompletePunch = true;
          notes.push('Missing PM punch');
        } else {
          const lateRaw = aPmIn - sPmIn;
          if (lateRaw > settings.graceMinutes) {
            pmLateMins = lateRaw;
            notes.push(`PM Late ${formatHM(pmLateMins)}`);
          }
          const utRaw = sPmOut - aPmOut;
          if (utRaw > 0) {
            pmUtMins = utRaw;
            notes.push(`PM UT ${formatHM(pmUtMins)}`);
          }
        }
      }

      // Do not charge a phantom half-day absence when the opposite session only has a single incomplete punch
      const amIncomplete = hasAmSchedule && ((aAmIn === null) !== (aAmOut === null));
      const pmIncomplete = hasPmSchedule && ((aPmIn === null) !== (aPmOut === null));
      if (amIncomplete || pmIncomplete) {
        absentMins = 0;
      }
    }

    // Cap single-day deduction at 1 full working day
    const dayLateUt = amLateMins + amUtMins + pmLateMins + pmUtMins;
    const rawTotal = Math.min(settings.minutesPerDay, absentMins + dayLateUt);

    totalLateMins += amLateMins + pmLateMins;
    totalUtMins += amUtMins + pmUtMins;
    totalAbsentMins += absentMins;
    totalDedMins += rawTotal;

    let status: ComputedDayResult['status'] = 'full_present';
    if (isIncompletePunch && dayLateUt === 0) {
      status = 'incomplete';
      incompleteDates.push(d);
    } else if (absentMins > 0) {
      status = 'half_day_absent';
      absentDayDates.push(d);
      totalAbsentDaysCount += 0.5;
      unexcusedAbsentDaysCount += 0.5;
    } else if (dayLateUt > 0) {
      status = 'late_or_ut';
      if (isIncompletePunch) {
        incompleteDates.push(d);
      }
      tardinessDates.push({
        day: d,
        mins: dayLateUt,
        label: `${MONTH_NAMES[month - 1].slice(0, 3)} ${d} (${formatHM(dayLateUt)})`,
      });
    }

    if (rawEntry.rawRemark && notes.length === 0) {
      notes.push(rawEntry.rawRemark);
    }

    days.push({
      day: d,
      weekdayLabel,
      weekdayKey,
      schedule: sched,
      entry: rawEntry,
      status,
      amLateMins,
      amUtMins,
      pmLateMins,
      pmUtMins,
      absentMins,
      totalDedMins: rawTotal,
      dedFormatted: rawTotal > 0 ? formatDHM(rawTotal, settings.minutesPerDay) : '',
      note: notes.join(', '),
      isIncompletePunch,
      effectiveRequiredOut,
    });
  }

  const totalDedFormatted = formatDHM(totalDedMins, settings.minutesPerDay);
  const totalTuMins = totalLateMins + totalUtMins;

  // Form 7 A / T/U inclusive dates: day numbers ONLY (no month, no per-day durations)
  const sortedLeaveDays = Array.from(new Set(leaveDayDates)).sort((a, b) => a - b);
  const form7AbsenceDates = Array.from(
    new Set([...absentDayDates, ...sortedLeaveDays])
  ).sort((a, b) => a - b);
  const form7AbsenceDatesText = form7AbsenceDates.join(',');
  const form7TardinessDatesText = Array.from(
    new Set(tardinessDates.map((t) => t.day))
  )
    .sort((a, b) => a - b)
    .join(',');

  // Keep alias fields aligned with day-only format for all reports
  const absenceDatesText = form7AbsenceDatesText;
  const tardinessDatesText = form7TardinessDatesText;

  const parts: string[] = [];
  if (form7AbsenceDatesText) {
    parts.push(`A: ${form7AbsenceDatesText}`);
  }
  if (form7TardinessDatesText) {
    parts.push(`T/U: ${form7TardinessDatesText}`);
  }
  const inclusiveDatesText = parts.length > 0 ? parts.join(' | ') : 'NONE';

  // Form 7 Dy/Hr/Mi includes paid leave days + absent days + T/U minutes (matching SHS/JHS Payroll)
  const form7TotalMins =
    totalAbsentMins + sortedLeaveDays.length * settings.minutesPerDay + totalTuMins;
  const form7DyHrMi = formatDHM(form7TotalMins, settings.minutesPerDay);

  const dailyRate =
    settings.workingDaysPerMonth > 0
      ? employee.basicMonthlySalary / settings.workingDaysPerMonth
      : 0;
  const perMinuteRate =
    settings.minutesPerDay > 0 ? dailyRate / settings.minutesPerDay : 0;
  const estimatedSalaryDeduction =
    Math.round(totalDedMins * perMinuteRate * 100) / 100;

  // Auto-generate CAUSE matching DepEd Form 7 format (e.g. "3 Days WL, 2 Days SL-WP, T/U (1 hr 56 min)")
  const formatDayWord = (count: number) => (count === 1 ? 'Day' : 'Days');
  const formatTuDuration = (mins: number) => {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    if (hrs === 0) return `${rem} min`;
    const hrLabel = hrs === 1 ? 'hr' : 'hrs';
    return rem > 0 ? `${hrs} ${hrLabel} ${rem} min` : `${hrs} ${hrLabel}`;
  };
  const causeParts: string[] = [];
  paidLeaveCodeCounts.forEach((count, code) => {
    causeParts.push(`${count} ${formatDayWord(count)} ${code}`);
  });
  unpaidLeaveCodeCounts.forEach((count, code) => {
    causeParts.push(`${count} ${formatDayWord(count)} ${code}`);
  });
  if (unexcusedAbsentDaysCount > 0) {
    causeParts.push(
      `${unexcusedAbsentDaysCount} ${formatDayWord(unexcusedAbsentDaysCount)} Absent`
    );
  }
  if (totalTuMins > 0) {
    causeParts.push(`T/U (${formatTuDuration(totalTuMins)})`);
  }
  const autoReasonText = causeParts.length > 0 ? causeParts.join(', ') : 'NONE';

  const hasCustomReason =
    sheet?.reasonOverride &&
    sheet.reasonOverride.trim() !== '' &&
    sheet.reasonOverride.trim().toUpperCase() !== 'NONE';
  const reasonText = hasCustomReason ? sheet!.reasonOverride.trim() : autoReasonText;

  // Auto DIVISION ACTION matching Form 7 Payroll screenshot
  const hasUnpaidAbsence = totalAbsentMins > 0;
  const hasTu = totalTuMins > 0;
  const autoDivisionAction = hasUnpaidAbsence
    ? 'With Deduction'
    : hasTu
    ? 'With Deduction for T/U Only'
    : 'NONE';

  const hasCustomDivisionAction =
    sheet?.divisionAction &&
    sheet.divisionAction.trim() !== '' &&
    sheet.divisionAction.trim().toLowerCase() !== 'n/a';
  const divisionActionText = hasCustomDivisionAction
    ? sheet!.divisionAction.trim()
    : autoDivisionAction;

  // Mirrors exact Form 7 formula: =IF(ISNUMBER(SEARCH("With Deduction",L)),"With Deduction","NONE")
  const form7DeductionsText = /with\s+deduction/i.test(divisionActionText)
    ? 'With Deduction'
    : 'NONE';

  const activeStatusNote =
    sheet?.statusNote &&
    sheet.statusNote.type !== 'none' &&
    sheet.statusNote.text.trim() !== ''
      ? sheet.statusNote
      : undefined;

  // Mirrors Form 7 REMARKS: "With Full Pay" when no deduction, else DIVISION ACTION (or explicit statusNote override)
  const remarksText = activeStatusNote?.remarksOverride?.trim()
    ? activeStatusNote.remarksOverride.trim()
    : activeStatusNote
    ? 'With Full Pay'
    : divisionActionText.trim().toUpperCase() === 'NONE'
    ? 'With Full Pay'
    : divisionActionText;

  const schoolAssignment = sheet?.schoolAssignment?.trim() || undefined;

  const hasCustomWellness =
    typeof employee.wellnessCredits === 'number' &&
    Number.isFinite(employee.wellnessCredits) &&
    employee.wellnessCredits >= 0;
  const hasCustomSpl =
    typeof employee.splCredits === 'number' &&
    Number.isFinite(employee.splCredits) &&
    employee.splCredits >= 0;
  const hasCustomSolo =
    typeof employee.soloParentCredits === 'number' &&
    Number.isFinite(employee.soloParentCredits) &&
    employee.soloParentCredits >= 0;

  // Sum prior-month paid leave deductions across allSheetsByMonth so balances run dynamically:
  // - Cumulative earned credits (VSC, VL, SL, FL->VL): all strictly earlier months across years
  // - Non-cumulative annual leaves (WL, SPL, Solo Parent): strictly earlier months within the SAME calendar year only (reset Jan 1)
  let priorSlWithPayDays = 0;
  let priorVlWithPayDays = 0;
  let priorForcedLeaveDays = 0;
  let priorWellnessDays = 0;
  let priorSplDays = 0;
  let priorSoloParentDays = 0;

  if (allSheetsByMonth) {
    for (const [key, mSheets] of Object.entries(allSheetsByMonth)) {
      const mMatch = key.match(/^(\d{4})-(\d{2})$/);
      if (!mMatch) continue;
      const y = Number(mMatch[1]);
      const m = Number(mMatch[2]);
      if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) continue;
      const isBeforeCurrent = y < year || (y === year && m < month);
      if (!isBeforeCurrent) continue;

      const priorSheet = mSheets?.[employee.id];
      const priorEntries = priorSheet?.entries;
      if (!priorEntries) continue;

      const priorHolidaySet = new Set<number>();
      (settings.holidaysByMonth[key] || []).forEach((h) => {
        if (doesHolidayApplyToEmployee(h, employee)) {
          priorHolidaySet.add(h.day);
        }
      });

      const priorDaysInMonth = getDaysInMonth(y, m);
      const isSameYear = y === year;

      for (const [dayKey, rawEntry] of Object.entries(priorEntries)) {
        const d = Number(dayKey);
        if (!Number.isInteger(d) || d < 1 || d > priorDaysInMonth || !rawEntry) continue;
        const dow = new Date(y, m - 1, d).getDay();
        if (dow === 0 || dow === 6) continue;
        if (priorHolidaySet.has(d)) continue;

        const effectiveExcuse =
          rawEntry.excuseType && rawEntry.excuseType !== 'none'
            ? rawEntry.excuseType
            : detectExcuseFromRemark(rawEntry.rawRemark || '');
        if (effectiveExcuse !== 'leave') continue;

        const matchedLeave = matchCscLeaveByRemark(rawEntry.rawRemark || '');
        if (!matchedLeave || !matchedLeave.withPay) continue;

        if (matchedLeave.id === 'sl_paid') {
          priorSlWithPayDays += 1;
        } else if (matchedLeave.id === 'vl_paid') {
          priorVlWithPayDays += 1;
        } else if (matchedLeave.id === 'fl') {
          priorForcedLeaveDays += 1;
        } else if (isSameYear) {
          if (matchedLeave.id === 'wellness') {
            priorWellnessDays += 1;
          } else if (matchedLeave.id === 'spl') {
            priorSplDays += 1;
          } else if (matchedLeave.id === 'solo_parent') {
            priorSoloParentDays += 1;
          }
        }
      }
    }
  }

  const isNonTeaching = empCategory === 'non_teaching';
  const leaveCredits = {
    category: empCategory,
    isSoloParent: empIsSoloParent,
    slWithPayDays,
    vlWithPayDays,
    forcedLeaveDays,
    wellnessDays,
    splDays,
    soloParentDays,
    vsc: buildCreditSnapshot(
      employee.vscCredits,
      !isNonTeaching ? slWithPayDays : 0,
      {
        entitled: !isNonTeaching,
        priorDeducted: !isNonTeaching ? priorSlWithPayDays : 0,
      }
    ),
    // Per CSC Rule XVI Sec. 25, Forced Leave (FL) is deducted from Vacation Leave credits
    vl: buildCreditSnapshot(
      employee.vlCredits,
      isNonTeaching ? vlWithPayDays + forcedLeaveDays : 0,
      {
        entitled: isNonTeaching,
        priorDeducted: isNonTeaching ? priorVlWithPayDays + priorForcedLeaveDays : 0,
      }
    ),
    sl: buildCreditSnapshot(
      employee.slCredits,
      isNonTeaching ? slWithPayDays : 0,
      {
        entitled: isNonTeaching,
        priorDeducted: isNonTeaching ? priorSlWithPayDays : 0,
      }
    ),
    // CSC MC 01 s. 2026 / DepEd DO 002 s. 2026: 5 days/yr for ALL personnel (non-cumulative, resets Jan 1)
    wellness: buildCreditSnapshot(
      hasCustomWellness ? employee.wellnessCredits : CSC_ANNUAL_ENTITLEMENTS.wellness,
      wellnessDays,
      {
        entitled: true,
        annualCap: CSC_ANNUAL_ENTITLEMENTS.wellness,
        isNonCumulative: true,
        isDefaulted: !hasCustomWellness,
        priorDeducted: priorWellnessDays,
      }
    ),
    // CSC Rule XVI Sec. 21: 3 days/yr non-cumulative, Non-Teaching only (separate from VL/SL, resets Jan 1)
    spl: buildCreditSnapshot(
      isNonTeaching
        ? hasCustomSpl
          ? employee.splCredits
          : CSC_ANNUAL_ENTITLEMENTS.spl
        : undefined,
      splDays,
      {
        entitled: isNonTeaching,
        annualCap: CSC_ANNUAL_ENTITLEMENTS.spl,
        isNonCumulative: true,
        isDefaulted: isNonTeaching && !hasCustomSpl,
        priorDeducted: isNonTeaching ? priorSplDays : 0,
      }
    ),
    // RA 8972 / RA 11861: 7 working days/yr non-cumulative, Solo Parent ID holders only (resets Jan 1)
    soloParent: buildCreditSnapshot(
      empIsSoloParent
        ? hasCustomSolo
          ? employee.soloParentCredits
          : CSC_ANNUAL_ENTITLEMENTS.soloParent
        : undefined,
      soloParentDays,
      {
        entitled: empIsSoloParent,
        annualCap: CSC_ANNUAL_ENTITLEMENTS.soloParent,
        isNonCumulative: true,
        isDefaulted: empIsSoloParent && !hasCustomSolo,
        priorDeducted: empIsSoloParent ? priorSoloParentDays : 0,
      }
    ),
  };

  return {
    employee,
    month,
    year,
    hasAnyDtrLog,
    days,
    absentDayDates,
    leaveDayDates: sortedLeaveDays,
    form7AbsenceDates,
    tardinessDates,
    incompleteDates,
    totalAbsentDaysCount,
    totalLateMins,
    totalUtMins,
    totalAbsentMins,
    totalDedMins,
    totalDedFormatted,
    form7TotalMins,
    form7DyHrMi,
    absenceDatesText,
    tardinessDatesText,
    form7AbsenceDatesText,
    form7TardinessDatesText,
    inclusiveDatesText,
    estimatedSalaryDeduction,
    reasonText,
    divisionActionText,
    form7DeductionsText,
    remarksText,
    ...(schoolAssignment ? { schoolAssignment } : {}),
    ...(activeStatusNote ? { statusNote: activeStatusNote } : {}),
    leaveCredits,
    sourceFileName: sheet?.sourceFileName,
    sourceFileDataUrl: sheet?.sourceFileDataUrl,
    importedAt: sheet?.importedAt,
  };
}
