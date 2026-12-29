import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import {
  CivilStatus,
  ComputedEmployeeSummary,
  Department,
  EmployeeMonthlySheet,
  Gender,
  PersonnelCategory,
  SchoolEmployee,
  SchoolSettings,
  WeeklySchedule,
} from '../types/dtr';
import { resolvePersonnelCategory } from './cscLeaveRules';
import {
  compareByOldestEmpNo,
  ensureUniqueTabName,
  FLEX_DEFAULTS,
  formatTime12h,
  getShortDedCode,
  MONTH_NAMES,
  normalizeTimeString,
  resolvePayrollGroup,
  resolveScheduleType,
} from './dtrEngine';
import { loadDepEdSealDataUrl } from './depedSeal';
import { isSafeRasterLogoDataUrl } from './logoImage';

/**
 * Import the user's existing DataSet sheet (or full Form 7 workbook) directly into the app roster.
 * Supports both the updated Classification layout:
 * A: NAME | B: Emp. No. | C: Position Title | D: Classification (Teaching/Non-Teaching) | E: Dept. (JHS/SHS)
 * F: Basic Monthly Salary | G: DOB | H: Sex | I: Civil Status | J: Email Address | K-AD: Mon-Fri Teaching Schedule
 * AND the legacy A..AA layout without Classification/Sex/Civil Status in the main columns.
 */
export interface DataSetImportOptions {
  startRow?: number; // 1-based Excel row number (default 5 -> DataSet!A5:A)
  endRow?: number | null; // optional 1-based inclusive row cap; null/undefined reads all rows to the bottom
}

export async function importDataSetFromExcel(
  file: File,
  defaultPeraAca = 2000,
  options: DataSetImportOptions = {}
): Promise<{
  employees: SchoolEmployee[];
  sheetFound: string;
  importedLogsCount: number;
  startRowUsed: number;
  endRowUsed: number;
}> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Excel DataSet file is too large (maximum 15 MB).');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false, raw: true });

  const dataSetName =
    wb.SheetNames.find((n) => n.toLowerCase().replace(/\s+/g, '') === 'dataset') ||
    wb.SheetNames.find((n) => n.toLowerCase().includes('data')) ||
    wb.SheetNames[0];

  const ws = wb.Sheets[dataSetName];
  const origRange = ws?.['!ref']
    ? XLSX.utils.decode_range(ws['!ref'])
    : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    blankrows: true,
    raw: true,
    range: { s: { r: 0, c: 0 }, e: { r: origRange.e.r, c: origRange.e.c } },
  });

  // Helper to read raw value + formatted display string directly from the worksheet cell
  const getCellMeta = (rIdx: number, cIdx: number): { v: unknown; w: string } => {
    if (cIdx < 0) return { v: '', w: '' };
    const addr = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
    const cell = ws?.[addr] as XLSX.CellObject | undefined;
    if (!cell) return { v: rows[rIdx]?.[cIdx] ?? '', w: '' };
    return {
      v: cell.v ?? rows[rIdx]?.[cIdx] ?? '',
      w: typeof cell.w === 'string' ? cell.w.trim() : '',
    };
  };

  // Locate header row containing individual cells for "NAME" and "Emp." / "Position" / "Dept." / "Salary"
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cells = (rows[i] || []).map((c) => String(c || '').trim().toLowerCase());
    const hasNameCell = cells.some(
      (c) => c === 'name' || /\bname\s*of\s*employee\b|\bemployee\s*name\b|\bfull\s*name\b/.test(c)
    );
    const hasIdentityCell = cells.some((c) =>
      /\bemp\.?\s*(no|num|number|id)?\b|\bposition(\s*title)?\b|\bclassification\b|\bdept\.?\b|\bdepartment\b|\bsalary\b/.test(
        c
      )
    );
    if (hasNameCell && hasIdentityCell) {
      headerIdx = i;
      break;
    }
  }

  const startRow1Based = Math.max(1, options.startRow ?? 5);
  const startIdx = startRow1Based - 1;
  const hasExplicitEnd = typeof options.endRow === 'number' && options.endRow >= startRow1Based;
  const maxIdxExclusive = hasExplicitEnd
    ? Math.min(rows.length, options.endRow as number)
    : rows.length;

  const headerScanRows =
    headerIdx >= 0
      ? Array.from(new Set([headerIdx, headerIdx - 1, headerIdx + 1, headerIdx + 2])).filter(
          (idx) => idx >= 0 && idx < startIdx
        )
      : Array.from({ length: Math.min(startIdx, 6) }, (_, i) => i);

  // Detect columns dynamically from header row(s)
  const findColIdx = (patterns: RegExp[]): number => {
    for (const rIdx of headerScanRows) {
      const r = rows[rIdx];
      if (!r) continue;
      for (let c = 0; c < r.length; c++) {
        const text = String(r[c] ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!text) continue;
        if (patterns.some((p) => p.test(text))) return c;
      }
    }
    return -1;
  };

  // Detect weekday schedule column blocks dynamically (handles shifted columns & merged headers)
  const weekdayPatterns: { key: keyof WeeklySchedule; regex: RegExp }[] = [
    { key: 'mon', regex: /\bmon(day)?\b/i },
    { key: 'tue', regex: /\btue(s|sday)?\b/i },
    { key: 'wed', regex: /\bwed(nesday)?\b/i },
    { key: 'thu', regex: /\bthu(r|rs|rsday)?\b/i },
    { key: 'fri', regex: /\bfri(day)?\b/i },
  ];

  const dayStartCols: Partial<Record<keyof WeeklySchedule, number>> = {};
  for (const rIdx of headerScanRows) {
    const r = rows[rIdx];
    if (!r) continue;
    for (let c = 0; c < r.length; c++) {
      const text = String(r[c] ?? '').trim();
      if (!text) continue;
      for (const wp of weekdayPatterns) {
        if (dayStartCols[wp.key] === undefined && wp.regex.test(text)) {
          dayStartCols[wp.key] = c;
        }
      }
    }
  }

  const nameCol = findColIdx([
    /^name$/,
    /\bname\s*of\s*employee\b/,
    /\bemployee\s*name\b/,
    /\bfull\s*name\b/,
  ]);
  const empNoCol = findColIdx([
    /\bemp\.?\s*(no\.?|num\.?|number|id)\b/,
    /\bemployee\s*(no\.?|number|id)\b/,
  ]);
  const positionCol = findColIdx([
    /\bposition(\s*title)?\b/,
    /\bdesignation\b/,
    /\bjob\s*title\b/,
  ]);
  const categoryCol = findColIdx([
    /\bclassification\b/,
    /\bpersonnel\s*(cat|type|class)/,
    /^category$/,
    /^class\.?$/,
  ]);
  const deptCol = findColIdx([
    /^dept\.?$/,
    /\bdepartment\b/,
    /\bdivision\/?dept\b/,
    /\bunit\b/,
  ]);
  const salaryCol = findColIdx([
    /\bbasic\s*(monthly\s*)?salary\b/,
    /\bmonthly\s*salary\b/,
    /\bsalary\b/,
  ]);
  const dobCol = findColIdx([
    /^dob$/,
    /\bdate\s*of\s*birth\b/,
    /\bbirth\s*date\b/,
    /\bbirthday\b/,
  ]);
  const genderCol = findColIdx([/\bsex\b/, /\bgender\b/]);
  const civilCol = findColIdx([/\bcivil\s*status\b/, /\bmarital\s*status\b/, /^civil$/]);
  const emailCol = findColIdx([
    /\bdeped\s*e-?mail\b/,
    /\be-?mail\s*add(ress)?\b/,
    /\be-?mail\b/,
    /\bgmail\b/,
  ]);
  const soloParentLeaveCol = findColIdx([
    /\bsolo\s*parent\s*(leave|credit)/,
    /\bsppl\b/,
  ]);
  const soloParentCol = findColIdx([
    /^solo\s*parent(\s*\(.*\))?$/,
    /\bsolo\s*parent\b(?!.*\b(leave|credit)\b)/,
    /\bsoloparent\b(?!.*\b(leave|credit)\b)/,
  ]);
  const scheduleTypeCol = findColIdx([
    /\bschedule\s*type\b/,
    /\bsched(ule)?\s*mode\b/,
    /\bwork\s*sched(ule)?\b/,
  ]);
  const vscCol = findColIdx([/\bvsc\b/, /vacation\s*service\s*credit/, /service\s*credit/]);
  const vlCol = findColIdx([/\bvl\s*credit/, /\bvacation\s*leave\s*credit/, /^vl$/]);
  const slCol = findColIdx([/\bsl\s*credit/, /\bsick\s*leave\s*credit/, /^sl$/]);
  const wellnessCol = findColIdx([/\bwellness\b/, /\bwl\s*credit/]);
  const splCol = findColIdx([/\bspl\b/, /special\s*privilege/]);

  const hasNewSoloParentLayout =
    soloParentCol === 9 || emailCol === 10 || dayStartCols.mon === 11;
  const hasNewClassificationLayout =
    !hasNewSoloParentLayout && (categoryCol === 3 || deptCol === 4);
  const resolvedNameCol = nameCol >= 0 ? nameCol : 0;
  const resolvedEmpNoCol = empNoCol >= 0 ? empNoCol : 1;
  const resolvedPositionCol = positionCol >= 0 ? positionCol : 2;
  const resolvedDeptCol =
    deptCol >= 0 ? deptCol : hasNewSoloParentLayout || hasNewClassificationLayout ? 4 : 3;
  const resolvedSalaryCol =
    salaryCol >= 0 ? salaryCol : hasNewSoloParentLayout || hasNewClassificationLayout ? 5 : 4;
  const resolvedDobCol =
    dobCol >= 0 ? dobCol : hasNewSoloParentLayout || hasNewClassificationLayout ? 6 : 5;
  const resolvedEmailFallbackCol = hasNewSoloParentLayout
    ? 10
    : hasNewClassificationLayout
    ? 9
    : 6;

  const scheduleFallbackOffset = hasNewSoloParentLayout
    ? 11
    : hasNewClassificationLayout
    ? 10
    : 7;
  const resolvedDayCols: Record<keyof WeeklySchedule, number> = {
    mon: dayStartCols.mon ?? scheduleFallbackOffset,
    tue: dayStartCols.tue ?? scheduleFallbackOffset + 4,
    wed: dayStartCols.wed ?? scheduleFallbackOffset + 8,
    thu: dayStartCols.thu ?? scheduleFallbackOffset + 12,
    fri: dayStartCols.fri ?? scheduleFallbackOffset + 16,
  };

  const parseCreditNum = (raw: unknown): number | undefined => {
    if (raw === undefined || raw === null) return undefined;
    const str = String(raw).trim();
    if (!str) return undefined;
    const num = Number(str.replace(/,/g, ''));
    if (!Number.isFinite(num) || num < 0) return undefined;
    return Math.round(num * 1000) / 1000;
  };

  const EMAIL_EXTRACT_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const extractEmailFromCell = (rIdx: number, cIdx: number): string => {
    if (cIdx < 0) return '';
    const addr = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
    const cell = ws?.[addr] as (XLSX.CellObject & { l?: { Target?: string } }) | undefined;
    const candidates: string[] = [];
    if (cell?.l?.Target) {
      candidates.push(
        String(cell.l.Target)
          .replace(/^mailto:/i, '')
          .split('?')[0]
      );
    }
    if (cell?.w) candidates.push(String(cell.w));
    if (cell?.v !== undefined && cell?.v !== null) candidates.push(String(cell.v));
    if (rows[rIdx]?.[cIdx] !== undefined && rows[rIdx]?.[cIdx] !== null) {
      candidates.push(String(rows[rIdx][cIdx]));
    }
    for (const raw of candidates) {
      const cleaned = raw.replace(/\u00A0/g, ' ').trim();
      if (!cleaned) continue;
      const match = cleaned.match(EMAIL_EXTRACT_RE);
      if (match) return match[0].trim();
    }
    return '';
  };

  const parseGender = (raw: unknown): Gender | undefined => {
    const v = String(raw ?? '').trim().toUpperCase();
    if (!v) return undefined;
    if (v === 'F' || v === 'FEMALE' || v === 'WOMAN') return 'female';
    if (v === 'M' || v === 'MALE' || v === 'MAN') return 'male';
    return undefined;
  };

  const parseCivilStatus = (raw: unknown): CivilStatus | undefined => {
    const v = String(raw ?? '').trim().toUpperCase();
    if (!v) return undefined;
    if (v === 'S' || v.startsWith('SING')) return 'single';
    if (v === 'M' || v.startsWith('MARR')) return 'married';
    if (v === 'W' || v.startsWith('WIDOW')) return 'widowed';
    if (v.startsWith('SEP') || v.startsWith('ANNUL')) return 'separated';
    return undefined;
  };

  const parseSoloParent = (raw: unknown): boolean | undefined => {
    const v = String(raw ?? '').trim().toUpperCase();
    if (!v) return undefined;
    if (v === 'YES' || v === 'Y' || v === 'TRUE' || v === '1' || v === 'SP' || v.includes('SOLO')) {
      return true;
    }
    if (v === 'NO' || v === 'N' || v === 'FALSE' || v === '0') return false;
    return undefined;
  };

  const parseCategory = (raw: unknown): PersonnelCategory | undefined => {
    const v = String(raw ?? '').trim().toUpperCase();
    if (!v) return undefined;
    if (v.includes('NON') || v === 'NTP' || v === 'NT' || v.includes('RELATED')) {
      return 'non_teaching';
    }
    if (v.includes('TEACH')) return 'teaching';
    return undefined;
  };

  const parseDepartment = (raw: unknown): Department => {
    const v = String(raw ?? '').trim().toUpperCase();
    if (v === 'SHS' || v.includes('SENIOR')) return 'SHS';
    if (v === 'NTP' || v.includes('NON-TEACH') || v.includes('NON TEACH')) return 'NTP';
    return 'JHS';
  };

  const parseScheduleTypeText = (raw: unknown): 'flextime' | 'fixed' | undefined => {
    const v = String(raw ?? '').trim().toUpperCase();
    if (!v) return undefined;
    if (v.includes('FLEX')) return 'flextime';
    if (v.includes('FIX') || v.includes('REG') || v.includes('STRICT')) return 'fixed';
    return undefined;
  };

  const parseScheduleSlot = (
    rIdx: number,
    cIdx: number,
    slot: 'amIn' | 'amOut' | 'pmIn' | 'pmOut'
  ): { time: string; isFlex: boolean } => {
    const { v, w } = getCellMeta(rIdx, cIdx);
    const textHint = `${w} ${typeof v === 'string' ? v : ''}`.trim().toUpperCase();
    if (textHint.includes('FLEX')) {
      return { time: '', isFlex: true };
    }

    // Prefer formatted display text only when raw value is empty or non-numeric
    let norm = normalizeTimeString(v);
    if (!norm && w) {
      norm = normalizeTimeString(w);
    }
    if (!norm) return { time: '', isFlex: false };

    // In PM IN / PM OUT columns, treat bare 1:00–7:59 without an explicit AM marker as 13:00–19:59
    const hasExplicitAm = /\b(AM|A\.M\.?)(?=$|\s)/i.test(textHint);
    const hasExplicitPm = /\b(PM|P\.M\.?)(?=$|\s)/i.test(textHint);
    if ((slot === 'pmIn' || slot === 'pmOut') && !hasExplicitAm && !hasExplicitPm) {
      const [hStr, mStr] = norm.split(':');
      const hh = parseInt(hStr, 10);
      if (hh >= 1 && hh <= 7) {
        norm = `${String(hh + 12).padStart(2, '0')}:${mStr}`;
      }
    }

    return { time: norm, isFlex: false };
  };

  const formatExcelDate = (raw: unknown): string => {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed && parsed.y >= 1900 && parsed.m >= 1 && parsed.d >= 1) {
        return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
      }
    }
    if (raw instanceof Date && !isNaN(raw.getTime())) {
      return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(raw.getDate()).padStart(2, '0')}`;
    }
    return raw ? String(raw).trim() : '';
  };

  const existingTabs = new Set<string>();
  const employees: SchoolEmployee[] = [];

  let lastEmployeeRow1Based = startRow1Based;

  for (let r = startIdx; r < maxIdxExclusive; r++) {
    const row = rows[r] || [];
    const name = String(row[resolvedNameCol] ?? '').trim();
    const upperName = name.toUpperCase();
    if (
      !name ||
      upperName === 'NAME' ||
      upperName === 'NAME OF EMPLOYEE' ||
      upperName === 'EMPLOYEE NAME' ||
      upperName === 'TOTAL' ||
      upperName === 'TOTALS' ||
      upperName === 'SUBTOTAL' ||
      upperName === 'GRAND TOTAL' ||
      /^(PREPARED|CERTIFIED|CHECKED|NOTED|APPROVED|SUBMITTED|VERIFIED)\s+BY\b/.test(upperName)
    ) {
      continue;
    }
    lastEmployeeRow1Based = r + 1;

    const empNoRaw = row[resolvedEmpNoCol];
    const empNo =
      typeof empNoRaw === 'number'
        ? String(Math.round(empNoRaw))
        : String(empNoRaw ?? '').trim();
    const positionTitle = String(row[resolvedPositionCol] ?? '').trim() || 'Teacher I';
    const department: Department = parseDepartment(row[resolvedDeptCol]);

    const salaryRaw = row[resolvedSalaryCol];
    const basicMonthlySalary =
      typeof salaryRaw === 'number'
        ? salaryRaw
        : Number(String(salaryRaw ?? '').replace(/[₱$,\s]/g, '')) || 0;

    const dobMeta = getCellMeta(r, resolvedDobCol);
    const dob = formatExcelDate(dobMeta.v || dobMeta.w || row[resolvedDobCol]);
    let email = extractEmailFromCell(r, emailCol);
    if (!email && emailCol < 0) {
      email = extractEmailFromCell(r, resolvedEmailFallbackCol);
    }
    if (!email) {
      for (let c = 0; c < row.length; c++) {
        if (c === emailCol || c === resolvedEmailFallbackCol) continue;
        const found = extractEmailFromCell(r, c);
        if (found) {
          email = found;
          break;
        }
      }
    }

    let foundFlexMarker = false;
    let foundAnyScheduleTime = false;

    const readDay = (startCol: number) => {
      const amIn = parseScheduleSlot(r, startCol, 'amIn');
      const amOut = parseScheduleSlot(r, startCol + 1, 'amOut');
      const pmIn = parseScheduleSlot(r, startCol + 2, 'pmIn');
      const pmOut = parseScheduleSlot(r, startCol + 3, 'pmOut');
      if (amIn.isFlex || amOut.isFlex || pmIn.isFlex || pmOut.isFlex) {
        foundFlexMarker = true;
      }
      if (amIn.time || amOut.time || pmIn.time || pmOut.time) {
        foundAnyScheduleTime = true;
      }
      return {
        amIn: amIn.time,
        amOut: amOut.time,
        pmIn: pmIn.time,
        pmOut: pmOut.time,
      };
    };

    const parsedSchedule: WeeklySchedule = {
      mon: readDay(resolvedDayCols.mon),
      tue: readDay(resolvedDayCols.tue),
      wed: readDay(resolvedDayCols.wed),
      thu: readDay(resolvedDayCols.thu),
      fri: readDay(resolvedDayCols.fri),
    };

    // Use the exact DataSet schedule whenever ANY schedule cell is populated (never overwrite blank slots with hardcoded defaults).
    // Fall back to default weekday hours only when the entire row has zero schedule data and no FLEX marker.
    const defaultDay = { amIn: '07:00', amOut: '11:15', pmIn: '12:15', pmOut: '16:15' };
    const schedule: WeeklySchedule =
      foundAnyScheduleTime || foundFlexMarker
        ? parsedSchedule
        : {
            mon: { ...defaultDay },
            tue: { ...defaultDay },
            wed: { ...defaultDay },
            thu: { ...defaultDay },
            fri: { ...defaultDay },
          };

    const tabName = ensureUniqueTabName(name, existingTabs);
    existingTabs.add(tabName);

    const explicitScheduleType =
      scheduleTypeCol >= 0 ? parseScheduleTypeText(row[scheduleTypeCol]) : undefined;
    const scheduleType =
      explicitScheduleType ||
      (foundFlexMarker ? 'flextime' : foundAnyScheduleTime ? 'fixed' : resolveScheduleType({ name }));
    const explicitCategory = categoryCol >= 0 ? parseCategory(row[categoryCol]) : undefined;
    const personnelCategory =
      explicitCategory || resolvePersonnelCategory({ department, positionTitle });
    const gender = genderCol >= 0 ? parseGender(row[genderCol]) : undefined;
    const civilStatus = civilCol >= 0 ? parseCivilStatus(row[civilCol]) : undefined;
    const isSoloParent = soloParentCol >= 0 ? parseSoloParent(row[soloParentCol]) : undefined;
    const vscCredits = vscCol >= 0 ? parseCreditNum(row[vscCol]) : undefined;
    const vlCredits = vlCol >= 0 ? parseCreditNum(row[vlCol]) : undefined;
    const slCredits = slCol >= 0 ? parseCreditNum(row[slCol]) : undefined;
    const wellnessCredits = wellnessCol >= 0 ? parseCreditNum(row[wellnessCol]) : undefined;
    const splCredits = splCol >= 0 ? parseCreditNum(row[splCol]) : undefined;
    const soloParentCredits =
      soloParentLeaveCol >= 0 ? parseCreditNum(row[soloParentLeaveCol]) : undefined;

    employees.push({
      id: `emp_${Date.now()}_${r}`,
      sheetTabName: tabName,
      name,
      empNo,
      positionTitle,
      department,
      payrollGroup: resolvePayrollGroup({ name, positionTitle, department }),
      personnelCategory,
      ...(gender ? { gender } : {}),
      ...(civilStatus ? { civilStatus } : {}),
      ...(isSoloParent !== undefined ? { isSoloParent } : {}),
      ...(vscCredits !== undefined ? { vscCredits } : {}),
      ...(vlCredits !== undefined ? { vlCredits } : {}),
      ...(slCredits !== undefined ? { slCredits } : {}),
      ...(wellnessCredits !== undefined ? { wellnessCredits } : {}),
      ...(splCredits !== undefined ? { splCredits } : {}),
      ...(soloParentCredits !== undefined ? { soloParentCredits } : {}),
      status: 'P',
      basicMonthlySalary,
      peraAca: defaultPeraAca,
      dob,
      email,
      scheduleType,
      ...(scheduleType === 'flextime' ? FLEX_DEFAULTS : {}),
      schedule,
    });
  }

  if (employees.length === 0) {
    const rangeLabel = hasExplicitEnd
      ? `A${startRow1Based}:A${options.endRow}`
      : `A${startRow1Based}:A`;
    throw new Error(
      `No employee rows found in "${dataSetName}" (${rangeLabel}).`
    );
  }

  return {
    employees,
    sheetFound: dataSetName,
    importedLogsCount: 0,
    startRowUsed: startRow1Based,
    endRowUsed: lastEmployeeRow1Based,
  };
}

// Shared styling constants matching the 13" x 8.5" landscape DepEd Form 7 reference sheet
const THIN_BLACK: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } };
const MEDIUM_BLACK: Partial<ExcelJS.Border> = { style: 'medium', color: { argb: 'FF000000' } };
const HEADER_BLUE_ARGB = 'FF0070C0';
const BLACK_ARGB = 'FF000000';
const REPORT_FONT = 'Calibri';

function applyFolioLandscapeSetup(ws: ExcelJS.Worksheet, fitToSinglePageTall = false): void {
  ws.pageSetup = {
    paperSize: 14 as ExcelJS.PaperSize, // Folio: 8.5" x 13" -> Landscape = 13" x 8.5"
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: fitToSinglePageTall ? 1 : 0,
    horizontalCentered: true,
    verticalCentered: false,
    margins: {
      left: 0.2,
      right: 0.2,
      top: 0.2,
      bottom: 0.2,
      header: 0.1,
      footer: 0.1,
    },
  };
}

function applyFolioPortraitSetup(ws: ExcelJS.Worksheet): void {
  ws.pageSetup = {
    paperSize: 14 as ExcelJS.PaperSize, // Folio: 8"x13" / 8.5"x13" Portrait
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    verticalCentered: false,
    margins: {
      left: 0.2,
      right: 0.2,
      top: 0.2,
      bottom: 0.2,
      header: 0.1,
      footer: 0.1,
    },
  };
}

function estimateWrappedLineCount(text: string, colWidthChars: number): number {
  if (!text) return 1;
  const eff = Math.max(8, colWidthChars - 2);
  return Math.max(1, Math.ceil(String(text).length / eff));
}

function triggerExcelDownload(buffer: ExcelJS.Buffer, fileName: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function applyThinGridBorders(ws: ExcelJS.Worksheet, startRow: number, endRow: number, startCol: number, endCol: number): void {
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      ws.getCell(r, c).border = {
        top: r === startRow ? MEDIUM_BLACK : THIN_BLACK,
        bottom: r === endRow ? MEDIUM_BLACK : THIN_BLACK,
        left: c === startCol ? MEDIUM_BLACK : THIN_BLACK,
        right: c === endCol ? MEDIUM_BLACK : THIN_BLACK,
      };
    }
  }
}

export type OfficialReportType = 'jhs_form7' | 'shs_form7' | 'jhs_mpwrs' | 'shs_mpwrs';

function buildOfficialReportWorksheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  reportType: OfficialReportType,
  list: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  monthLabel: string
): void {
  const isJhs = reportType === 'jhs_form7' || reportType === 'jhs_mpwrs';
  const isForm7 = reportType === 'jhs_form7' || reportType === 'shs_form7';
  const hasNoCol = reportType === 'shs_form7';
  const totalCols = hasNoCol ? 14 : 13;
  const splitColStart = hasNoCol ? 8 : 7; // 1-based ExcelJS column for "A" / "T/U" label
  const splitColEnd = splitColStart + 1; // 1-based column for dates
  const dedColIdx = hasNoCol ? 13 : 12; // 1-based column for DEDUCTIONS
  const divActionColLetter = hasNoCol ? 'L' : 'K';

  const ws = wb.addWorksheet(sheetName, {
    views: [{ showGridLines: false }],
  });

  // 13" x 8.5" landscape, 0.20" margins all sides
  const fitSinglePage = isForm7 ? list.length <= 16 : list.length <= 14;
  applyFolioLandscapeSetup(ws, fitSinglePage);

  const colWidths = hasNoCol
    ? [5, 11, 25, 19.5, 6.5, 13.5, 10, 4.8, 25, 10, 18, 17, 13, 18]
    : [11, 26, 19.5, 6.5, 13.5, 10, 4.8, 25, 10, 18, 17, 13, 18];
  ws.columns = colWidths.map((width) => ({ width }));

  // Title / Header block (matching reference image_355d4af0.png)
  if (isForm7) {
    const titleLines = [
      'DEPARTMENT OF EDUCATION',
      settings.regionDivision,
      'Implementation of Programs for Basic Education',
      'Monthly Payroll Worksheet Report of Service',
    ];
    titleLines.forEach((text, i) => {
      const r = i + 1;
      ws.mergeCells(r, 1, r, totalCols);
      const cell = ws.getCell(r, 1);
      cell.value = text;
      cell.font = { name: REPORT_FONT, size: 9.5, bold: true, color: { argb: BLACK_ARGB } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(r).height = 14;
    });

    // Row 5: "For the Month of"  |  underlined bold Month Year centered symmetrically
    ws.mergeCells(5, 1, 5, 3);
    const forMonthCell = ws.getCell(5, 1);
    forMonthCell.value = 'For the Month of';
    forMonthCell.font = { name: REPORT_FONT, size: 9, bold: true, color: { argb: BLACK_ARGB } };
    forMonthCell.alignment = { horizontal: 'left', vertical: 'middle' };

    ws.mergeCells(5, 4, 5, totalCols - 3);
    const monthCell = ws.getCell(5, 4);
    monthCell.value = monthLabel;
    monthCell.font = { name: REPORT_FONT, size: 11.5, bold: true, underline: true, color: { argb: BLACK_ARGB } };
    monthCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(5).height = 18;

    // Row 6 spacer
    ws.getRow(6).height = 6;

    // Row 7: Station / Station Code
    const stationLabelCol = hasNoCol ? 2 : 1;
    const stationLbl = ws.getCell(7, stationLabelCol);
    stationLbl.value = isJhs ? 'Station Code:' : 'Station:';
    stationLbl.font = { name: REPORT_FONT, size: 9, bold: false, underline: true, color: { argb: HEADER_BLUE_ARGB } };
    stationLbl.alignment = { horizontal: 'right', vertical: 'middle' };

    ws.mergeCells(7, stationLabelCol + 1, 7, totalCols);
    const stationVal = ws.getCell(7, stationLabelCol + 1);
    stationVal.value = isJhs
      ? `${settings.stationCode}   ${settings.schoolName}`
      : `${settings.schoolName} - SENIOR HIGH SCHOOL`;
    stationVal.font = { name: REPORT_FONT, size: 9.5, bold: true, color: { argb: BLACK_ARGB } };
    stationVal.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    ws.getRow(7).height = 15;
  } else {
    const MPWRS_RED_ARGB = 'FFB91C1C';
    ws.mergeCells(1, 1, 1, totalCols);
    const mpRow1 = ws.getCell(1, 1);
    mpRow1.value = 'DEPARTMENT OF EDUCATION (DepEd)';
    mpRow1.font = { name: REPORT_FONT, size: 9.5, bold: true, color: { argb: BLACK_ARGB } };
    mpRow1.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getRow(1).height = 14;

    ws.mergeCells(2, 1, 2, totalCols);
    const mpRow2 = ws.getCell(2, 1);
    mpRow2.value = settings.regionDivision;
    mpRow2.font = { name: REPORT_FONT, size: 9.5, bold: false, color: { argb: BLACK_ARGB } };
    mpRow2.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getRow(2).height = 14;

    ws.mergeCells(3, 1, 3, totalCols);
    const mpRow3 = ws.getCell(3, 1);
    mpRow3.value = {
      richText: [
        {
          text: 'Implementation of Programs for Basic Education - ',
          font: { name: REPORT_FONT, size: 9, bold: true, color: { argb: BLACK_ARGB } },
        },
        {
          text: 'MONTHLY PAYROLL WORKSHEET AND REPORT OF SERVICE (MPWRS) SUMMARY',
          font: { name: REPORT_FONT, size: 9, bold: true, color: { argb: MPWRS_RED_ARGB } },
        },
      ],
    };
    mpRow3.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getRow(3).height = 15;

    ws.mergeCells(4, 1, 4, 8);
    const mpMonthCell = ws.getCell(4, 1);
    mpMonthCell.value = {
      richText: [
        {
          text: 'For the MONTH/YEAR OF: ',
          font: { name: REPORT_FONT, size: 9, bold: false, color: { argb: BLACK_ARGB } },
        },
        {
          text: monthLabel,
          font: { name: REPORT_FONT, size: 9, bold: true, color: { argb: BLACK_ARGB } },
        },
      ],
    };
    mpMonthCell.alignment = { horizontal: 'left', vertical: 'middle' };

    const stationBase = (
      (settings.transmittalSchoolLabel || '')
        .replace(/\s+(NHS|SHS|ES|IS)\b.*$/i, '')
        .trim() ||
      settings.schoolName
        .replace(/\s+(NATIONAL\s+HIGH\s+SCHOOL|HIGH\s+SCHOOL|NHS|SHS)\b.*$/i, '')
        .trim() ||
      settings.schoolName
    ).toUpperCase();
    ws.mergeCells(4, 9, 4, totalCols);
    const mpStationCell = ws.getCell(4, 9);
    mpStationCell.value = {
      richText: [
        {
          text: 'STATION: ',
          font: { name: REPORT_FONT, size: 9, bold: false, color: { argb: BLACK_ARGB } },
        },
        {
          text: isJhs ? stationBase : `${stationBase} - SHS`,
          font: { name: REPORT_FONT, size: 9, bold: true, color: { argb: BLACK_ARGB } },
        },
      ],
    };
    mpStationCell.alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(4).height = 15;

    ws.mergeCells(5, 9, 5, totalCols);
    const mpCodeCell = ws.getCell(5, 9);
    mpCodeCell.value = {
      richText: [
        {
          text: 'Station CODE: ',
          font: { name: REPORT_FONT, size: 9, bold: false, color: { argb: BLACK_ARGB } },
        },
        {
          text: settings.stationCode,
          font: { name: REPORT_FONT, size: 9, bold: true, color: { argb: MPWRS_RED_ARGB } },
        },
      ],
    };
    mpCodeCell.alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(5).height = 14;

    ws.getRow(6).height = 6;
  }

  // Table header row
  const headerRowIdx = isForm7 ? 8 : 7;
  const colHeaders = hasNoCol
    ? [
        'No.', 'EMP. NUM.', 'EMPLOYEE NAME', 'POSITION\nTITLE', 'STA\nTUS',
        'BASIC SALARY', 'PERA/ACA', 'ABSENCES/UNDERTIME INCLUSIVE\nDATES', '',
        'Dy/Hr/Mi', 'CAUSE', 'DIVISION\nACTION', 'DEDUCTIONS', 'REMARKS',
      ]
    : [
        'EMP. NUM.', 'EMPLOYEE NAME', 'POSITION\nTITLE', 'STA\nTUS',
        'BASIC SALARY', 'PERA/ACA', 'ABSENCES/UNDERTIME INCLUSIVE\nDATES', '',
        'Dy/Hr/Mi', 'CAUSE', 'DIVISION\nACTION', 'DEDUCTIONS', 'REMARKS',
      ];

  const hdrRow = ws.getRow(headerRowIdx);
  hdrRow.height = 34;
  ws.mergeCells(headerRowIdx, splitColStart, headerRowIdx, splitColEnd);
  colHeaders.forEach((label, idx) => {
    const c = idx + 1;
    if (c === splitColEnd) return;
    const cell = ws.getCell(headerRowIdx, c);
    cell.value = label;
    cell.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: HEADER_BLUE_ARGB } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  // Data rows (2 stacked rows per employee for A and T/U)
  const dataStartRow = headerRowIdx + 1;
  let lastDataRow = headerRowIdx;
  const empRowRanges: Array<{ r0: number; r1: number; heightPts: number }> = [];

  if (list.length === 0) {
    // Keep a single clean blank bordered row so empty Form 7 / MPWRS templates
    // stay ready for future roster uploads with signatories directly underneath.
    const emptyRow = dataStartRow;
    ws.getRow(emptyRow).height = 24;
    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(emptyRow, c);
      cell.font = { name: REPORT_FONT, size: 8.5, color: { argb: BLACK_ARGB } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }
    lastDataRow = emptyRow;
  } else {
    list.forEach((s, idx) => {
      const r0 = dataStartRow + idx * 2;
      const r1 = r0 + 1;
      lastDataRow = r1;

      const values: (string | number)[] = hasNoCol
        ? [
            idx + 1,
            s.employee.empNo || '',
            s.employee.name,
            s.employee.positionTitle,
            s.employee.status || 'P',
            s.employee.basicMonthlySalary,
            s.employee.peraAca,
            'A',
            s.form7AbsenceDatesText,
            s.form7DyHrMi,
            s.reasonText,
            s.divisionActionText,
            s.form7DeductionsText,
            s.remarksText,
          ]
        : [
            s.employee.empNo || '',
            s.employee.name,
            s.employee.positionTitle,
            s.employee.status || 'P',
            s.employee.basicMonthlySalary,
            s.employee.peraAca,
            'A',
            s.form7AbsenceDatesText,
            s.form7DyHrMi,
            s.reasonText,
            s.divisionActionText,
            s.form7DeductionsText,
            s.remarksText,
          ];

      values.forEach((val, colIdx) => {
        ws.getCell(r0, colIdx + 1).value = val;
      });

      // Sub-row 2: T/U label and dates
      ws.getCell(r1, splitColStart).value = 'T/U';
      ws.getCell(r1, splitColEnd).value = s.form7TardinessDatesText;

      const statusNote = s.statusNote;
      const causeColIdx = dedColIdx - 2;
      const divColIdx = dedColIdx - 1;

      if (statusNote?.mergeSpan === 'cause_div_ded') {
        ws.getCell(r0, causeColIdx).value = statusNote.text;
        ws.getCell(r0, divColIdx).value = null;
        ws.getCell(r0, dedColIdx).value = null;
        ws.mergeCells(r0, causeColIdx, r1, dedColIdx);
      } else if (statusNote) {
        ws.getCell(r0, divColIdx).value = statusNote.text;
        ws.getCell(r0, dedColIdx).value = null;
        ws.mergeCells(r0, divColIdx, r1, dedColIdx);
      } else {
        // Live Excel formula for DEDUCTIONS matching the reference sheet
        ws.getCell(r0, dedColIdx).value = {
          formula: `IF(ISNUMBER(SEARCH("With Deduction",${divActionColLetter}${r0})),"With Deduction","NONE")`,
          result: s.form7DeductionsText,
        };
      }

      // Merge every column except split A / T/U label & dates columns (and already-merged statusNote block)
      for (let c = 1; c <= totalCols; c++) {
        if (c === splitColStart || c === splitColEnd) continue;
        if (statusNote?.mergeSpan === 'cause_div_ded' && c >= causeColIdx && c <= dedColIdx) continue;
        if (statusNote && statusNote.mergeSpan !== 'cause_div_ded' && c >= divColIdx && c <= dedColIdx) continue;
        ws.mergeCells(r0, c, r1, c);
      }

      // Style master cells in the employee's 2-row block (skip merged slave columns so ExcelJS preserves master styles)
      const base = hasNoCol ? 1 : 0;
      const hasDeduction = !statusNote && /with\s+deduction/i.test(s.form7DeductionsText);
      for (let c = 1; c <= totalCols; c++) {
        if (
          statusNote?.mergeSpan === 'cause_div_ded' &&
          (c === divColIdx || c === dedColIdx)
        ) {
          continue;
        }
        if (statusNote && statusNote.mergeSpan !== 'cause_div_ded' && c === dedColIdx) {
          continue;
        }

        const cellTop = ws.getCell(r0, c);
        const isEmpName = c === base + 2;
        const isSalary = c === base + 5 || c === base + 6;
        const isSplitLabel = c === splitColStart;
        const isDedCell = c === dedColIdx && hasDeduction;

        cellTop.font = {
          name: REPORT_FONT,
          size: 8.5,
          bold: isEmpName || isDedCell,
          italic: isSplitLabel,
          color: { argb: BLACK_ARGB },
        };
        cellTop.alignment = {
          horizontal: isEmpName ? 'left' : isSalary ? 'right' : 'center',
          vertical: 'middle',
          wrapText: true,
        };
        if (isSalary) {
          cellTop.numFmt = '#,##0.00';
        }
      }

      // Style bottom sub-row T/U cells
      const tuLbl = ws.getCell(r1, splitColStart);
      tuLbl.font = { name: REPORT_FONT, size: 8.5, italic: true, color: { argb: BLACK_ARGB } };
      tuLbl.alignment = { horizontal: 'center', vertical: 'middle' };

      const tuDates = ws.getCell(r1, splitColEnd);
      tuDates.font = { name: REPORT_FONT, size: 8.5, color: { argb: BLACK_ARGB } };
      tuDates.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      // Dynamic row height so wrapped lists (and merged status notes) never clip
      const causeLines = statusNote?.mergeSpan === 'cause_div_ded'
        ? estimateWrappedLineCount(
            statusNote.text,
            colWidths[causeColIdx - 1] + colWidths[divColIdx - 1] + colWidths[dedColIdx - 1]
          )
        : estimateWrappedLineCount(s.reasonText, colWidths[causeColIdx - 1]);
      const divLines = statusNote && statusNote.mergeSpan !== 'cause_div_ded'
        ? estimateWrappedLineCount(
            statusNote.text,
            colWidths[divColIdx - 1] + colWidths[dedColIdx - 1]
          )
        : statusNote?.mergeSpan === 'cause_div_ded'
        ? 1
        : estimateWrappedLineCount(s.divisionActionText, colWidths[divColIdx - 1]);
      const remLines = estimateWrappedLineCount(s.remarksText, colWidths[totalCols - 1]);
      const aLines = estimateWrappedLineCount(s.form7AbsenceDatesText, colWidths[splitColEnd - 1]);
      const tuLines = estimateWrappedLineCount(s.form7TardinessDatesText, colWidths[splitColEnd - 1]);
      const mergedMaxLines = Math.max(2, causeLines, divLines, remLines);
      const minTotalPts = mergedMaxLines * 11.5 + 4;
      const r0Height = Math.max(15, aLines * 11.5 + 3, minTotalPts / 2);
      const r1Height = Math.max(15, tuLines * 11.5 + 3, minTotalPts / 2);
      ws.getRow(r0).height = r0Height;
      ws.getRow(r1).height = r1Height;
      empRowRanges.push({ r0, r1, heightPts: r0Height + r1Height });
    });
  }

  // Repeat table header row across printed pages (like Page 1 / Page 2 in MPWRS template)
  ws.pageSetup.printTitlesRow = `${headerRowIdx}:${headerRowIdx}`;

  // Apply crisp black cell borders across the entire table (medium outer box, thin inner grid)
  applyThinGridBorders(ws, headerRowIdx, lastDataRow, 1, totalCols);

  if (!isForm7) {
    // Compute exact printed page count for 13" x 8.5" landscape (0.2" margins) and insert clean page breaks
    let mpwrsPageCount = 1;
    if (!fitSinglePage && empRowRanges.length > 0) {
      const totalColPts = colWidths.reduce((sum, w) => sum + (w * 7 + 5) * 0.75, 0);
      const printableWidthPts = (13 - 0.4) * 72; // 907.2pt
      const printableHeightPts = (8.5 - 0.4) * 72; // 583.2pt
      const widthScale = Math.min(1, printableWidthPts / totalColPts);
      const pageRawCapacityPts = printableHeightPts / widthScale;

      const titleRowsPts = 14 + 14 + 14 + 15 + 14 + 6; // rows 1..6
      const tableHeaderPts = 30; // row 7 (repeats via printTitlesRow)
      let usedPts = titleRowsPts + tableHeaderPts;
      let pages = 1;

      for (let i = 0; i < empRowRanges.length; i++) {
        const emp = empRowRanges[i];
        if (i > 0 && usedPts + emp.heightPts > pageRawCapacityPts) {
          ws.getRow(empRowRanges[i - 1].r1).addPageBreak();
          pages += 1;
          usedPts = tableHeaderPts + emp.heightPts;
        } else {
          usedPts += emp.heightPts;
        }
      }

      const mpwrsFooterPts = 14 + 6 + 14 + 66 + 42 + 18 + 36; // 196pt
      if (usedPts + mpwrsFooterPts > pageRawCapacityPts) {
        ws.getRow(lastDataRow).addPageBreak();
        pages += 1;
      }
      mpwrsPageCount = pages;
    }

    const pageUnitLabel = mpwrsPageCount === 1 ? 'page' : 'pages';
    const mpwrsEmployeeCountText = String(list.length);

    // Exact MPWRS template distribution note + 2-column bordered certification box
    const RED_ARGB = 'FFDC2626';
    const distRowIdx = lastDataRow + 1;
    ws.mergeCells(distRowIdx, 1, distRowIdx, totalCols);
    const distCell = ws.getCell(distRowIdx, 1);
    distCell.value = {
      richText: [
        { text: 'To be prepared in ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: '4 copies', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' and distributed: ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'Original', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' - attached to Payroll/DV to be submitted to COA thru the Div. Accountant; ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'Copy 2', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' - PSU File copy; ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'Copy 3', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' - RPSU File; ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'Copy 4', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' - HRMO File copy', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
      ],
    };
    distCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    ws.getRow(distRowIdx).height = 14;

    ws.getRow(distRowIdx + 1).height = 6;

    const certTitleRow = distRowIdx + 2;
    ws.mergeCells(certTitleRow, 1, certTitleRow, totalCols);
    const certTitleCell = ws.getCell(certTitleRow, 1);
    certTitleCell.value = 'PROPOSED / RECOMMENDED CERTIFICATIONS IN THE MPWRS SUMMARY.';
    certTitleCell.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: RED_ARGB } };
    certTitleCell.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getRow(certTitleRow).height = 14;

    const boxTop = certTitleRow + 1;
    const leftEndCol = 8;
    const rightStartCol = 9;
    const boxBot = boxTop + 3;

    // Left box (School Head / Principal certification)
    ws.mergeCells(boxTop, 1, boxTop + 1, leftEndCol);
    const leftBody = ws.getCell(boxTop, 1);
    leftBody.value = {
      richText: [
        { text: 'I hereby CERTIFY that the foregoing entries in this ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'MPWRS-Summary', font: { name: REPORT_FONT, size: 7.5, bold: true, underline: true, color: { argb: RED_ARGB } } },
        { text: ' consisting of ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: String(mpwrsPageCount), font: { name: REPORT_FONT, size: 7.5, bold: true, underline: true, color: { argb: BLACK_ARGB } } },
        { text: ` ${pageUnitLabel}, are the TRUE, CORRECT & COMPLETE records of `, font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'service rendered, absences/leaves, undertimes, separation from the service, transfers of office, etc.,', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' incurred by the above-listed employees totaling ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: mpwrsEmployeeCountText, font: { name: REPORT_FONT, size: 7.5, bold: true, underline: true, color: { argb: BLACK_ARGB } } },
        { text: `, for the month/year ${monthLabel.toUpperCase()}, based on the entries/information in the accompanying MPWRS, & original copies of Daily Time Records (DTRs) duly certified by them & verified by their immediate supervisor; said DTRs are systematically & securely filed / stored in this Office for a period of at least 10 years, & shall be made available to DepEd / Schools Division Office officials, COA Audit Team & other govt. oversight offices for verification/validation.\n\nFurther, I hereby hold myself responsible / accountable `, font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'administratively and/or criminally,', font: { name: REPORT_FONT, size: 7.5, bold: true, italic: true, color: { argb: RED_ARGB } } },
        { text: ' for any misrepresentation in this document as may be determined by the officials of the DepEd - Schools Division Office, the COA Audit Team, or any government oversight offices, that resulted or may result in the irregular, unnecessary, excessive, extravagant, or unconscionable public expenditures of government funds.', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
      ],
    };
    leftBody.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

    ws.mergeCells(boxTop + 2, 1, boxTop + 3, leftEndCol);
    const leftSig = ws.getCell(boxTop + 2, 1);
    leftSig.value = {
      richText: [
        { text: settings.certifiedByName, font: { name: REPORT_FONT, size: 8, bold: true, color: { argb: BLACK_ARGB } } },
        { text: `      Date: _______________\n${settings.certifiedByTitle}`, font: { name: REPORT_FONT, size: 8, bold: false, color: { argb: BLACK_ARGB } } },
      ],
    };
    leftSig.alignment = { horizontal: 'center', vertical: 'bottom', wrapText: true };

    // Top-right box (HRMO certification)
    ws.mergeCells(boxTop, rightStartCol, boxTop, totalCols);
    const hrmoBody = ws.getCell(boxTop, rightStartCol);
    hrmoBody.value = {
      richText: [
        { text: 'I hereby certify that the foregoing information in the above MPWRS-SUMMARY, consisting of ', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: String(mpwrsPageCount), font: { name: REPORT_FONT, size: 7.5, bold: true, underline: true, color: { argb: BLACK_ARGB } } },
        { text: ` ${pageUnitLabel} are the true, correct & complete records of `, font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
        { text: 'service rendered, absences, undertimes, separation from the service, transfers of office, etc.,', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: RED_ARGB } } },
        { text: ' based on the review conducted hereof by the undersigned, and as certified herein by the District / School Head.', font: { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } } },
      ],
    };
    hrmoBody.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

    ws.mergeCells(boxTop + 1, rightStartCol, boxTop + 1, totalCols);
    const hrmoSig = ws.getCell(boxTop + 1, rightStartCol);
    hrmoSig.value = {
      richText: [
        { text: 'Date: ________          ', font: { name: REPORT_FONT, size: 7.5, bold: false, color: { argb: BLACK_ARGB } } },
        { text: settings.hrmoName || '______________________', font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: BLACK_ARGB } } },
        { text: `\n                                   ${settings.hrmoTitle || ''}`, font: { name: REPORT_FONT, size: 7.5, bold: false, color: { argb: BLACK_ARGB } } },
      ],
    };
    hrmoSig.alignment = { horizontal: 'center', vertical: 'bottom', wrapText: true };

    // Bottom-right box (ASDS approval)
    ws.mergeCells(boxTop + 2, rightStartCol, boxTop + 2, totalCols);
    const apprHdr = ws.getCell(boxTop + 2, rightStartCol);
    apprHdr.value = 'Approved, based on the herein certifications:';
    apprHdr.font = { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: BLACK_ARGB } };
    apprHdr.alignment = { horizontal: 'left', vertical: 'top' };

    ws.mergeCells(boxTop + 3, rightStartCol, boxTop + 3, totalCols);
    const apprSig = ws.getCell(boxTop + 3, rightStartCol);
    apprSig.value = {
      richText: [
        { text: settings.approvedByName, font: { name: REPORT_FONT, size: 7.5, bold: true, color: { argb: BLACK_ARGB } } },
        { text: `        Date: ________\n${settings.approvedByTitle}`, font: { name: REPORT_FONT, size: 7.5, bold: false, color: { argb: BLACK_ARGB } } },
      ],
    };
    apprSig.alignment = { horizontal: 'center', vertical: 'bottom', wrapText: true };

    ws.getRow(boxTop).height = 66;
    ws.getRow(boxTop + 1).height = 42;
    ws.getRow(boxTop + 2).height = 18;
    ws.getRow(boxTop + 3).height = 36;

    // Apply crisp borders around the 2-column MPWRS certification boxes
    for (let r = boxTop; r <= boxBot; r++) {
      for (let c = 1; c <= totalCols; c++) {
        ws.getCell(r, c).border = {
          top:
            r === boxTop
              ? MEDIUM_BLACK
              : r === boxTop + 2 && c >= rightStartCol
              ? THIN_BLACK
              : undefined,
          bottom:
            r === boxBot
              ? MEDIUM_BLACK
              : r === boxTop + 1 && c >= rightStartCol
              ? THIN_BLACK
              : undefined,
          left:
            c === 1
              ? MEDIUM_BLACK
              : c === rightStartCol
              ? THIN_BLACK
              : undefined,
          right:
            c === totalCols
              ? MEDIUM_BLACK
              : c === leftEndCol
              ? THIN_BLACK
              : undefined,
        };
      }
    }
    return;
  }

  // Standard DepEd Form 7 Signatory block (no borders, clean spacing across the 13" landscape sheet)
  const sigStart = lastDataRow + 2;
  const col1End = hasNoCol ? 4 : 3;
  const col2Start = col1End + 2;
  const col2End = hasNoCol ? 9 : 8;
  const col3Start = col2End + 2;

  ws.mergeCells(sigStart, 1, sigStart, col1End);
  const prepHdr = ws.getCell(sigStart, 1);
  prepHdr.value = 'Prepared by:';
  prepHdr.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: BLACK_ARGB } };
  prepHdr.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells(sigStart, col2Start, sigStart, col2End);
  const certHdr = ws.getCell(sigStart, col2Start);
  certHdr.value = 'CERTIFIED TRUE AND CORRECT:';
  certHdr.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: BLACK_ARGB } };
  certHdr.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells(sigStart, col3Start, sigStart, totalCols);
  const apprLabelHdr = ws.getCell(sigStart, col3Start);
  apprLabelHdr.value = 'APPROVED BY:';
  apprLabelHdr.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: BLACK_ARGB } };
  apprLabelHdr.alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(sigStart).height = 14;

  const certRow = sigStart + 1;
  ws.mergeCells(certRow, 1, certRow, col1End);
  const prepText = ws.getCell(certRow, 1);
  prepText.value =
    'I hereby certify that foregoing information is the true, correct and complete records of absences, undertimes, separation from service, transfers, etc., incurred by the above-listed personnel, based on / taken from the entries in the accompanying MPWRS.';
  prepText.font = { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } };
  prepText.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

  ws.mergeCells(certRow, col3Start, certRow, totalCols);
  const apprText = ws.getCell(certRow, col3Start);
  apprText.value =
    'I hereby certify that foregoing information is the true, correct and complete records of absences, undertimes, separation from service, transfers, etc., based on the review vis-à-vis, the corresponding MPWRS.';
  apprText.font = { name: REPORT_FONT, size: 7.5, color: { argb: BLACK_ARGB } };
  apprText.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
  ws.getRow(certRow).height = 66;

  // Signature whitespace
  ws.getRow(certRow + 1).height = 24;

  const nameRow = certRow + 2;
  ws.mergeCells(nameRow, 1, nameRow, col1End);
  const prepName = ws.getCell(nameRow, 1);
  prepName.value = settings.preparedByName;
  prepName.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: BLACK_ARGB } };
  prepName.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells(nameRow, col2Start, nameRow, col2End);
  const certName = ws.getCell(nameRow, col2Start);
  certName.value = settings.certifiedByName;
  certName.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: BLACK_ARGB } };
  certName.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells(nameRow, col3Start, nameRow, totalCols);
  const apprName = ws.getCell(nameRow, col3Start);
  apprName.value = settings.approvedByName;
  apprName.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: BLACK_ARGB } };
  apprName.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(nameRow).height = 14;

  const titleRow = nameRow + 1;
  ws.mergeCells(titleRow, 1, titleRow, col1End);
  const prepTitle = ws.getCell(titleRow, 1);
  prepTitle.value = settings.preparedByTitle;
  prepTitle.font = { name: REPORT_FONT, size: 8.5, color: { argb: BLACK_ARGB } };
  prepTitle.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells(titleRow, col2Start, titleRow, col2End);
  const certTitle = ws.getCell(titleRow, col2Start);
  certTitle.value = settings.certifiedByTitle;
  certTitle.font = { name: REPORT_FONT, size: 8.5, color: { argb: BLACK_ARGB } };
  certTitle.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.mergeCells(titleRow, col3Start, titleRow, totalCols);
  const apprTitle = ws.getCell(titleRow, col3Start);
  apprTitle.value = settings.approvedByTitle;
  apprTitle.font = { name: REPORT_FONT, size: 8.5, italic: true, color: { argb: BLACK_ARGB } };
  apprTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(titleRow).height = 14;
}

const DOUBLE_BLACK: Partial<ExcelJS.Border> = { style: 'double', color: { argb: 'FF000000' } };
const TRANSMITTAL_FONT = 'Times New Roman';

function formatSchoolDisplayLineExcel(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';
  const keepUpper = new Set(['NHS', 'SHS', 'ES', 'IS', 'MEM', 'CS']);
  return trimmed
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (keepUpper.has(upper)) return upper;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
}

function extractRegionFilipinoExcel(regionDivision: string): string {
  const match = (regionDivision || '').match(/\bREGION\s+([IVXLCDM]+|\d+)\b/i);
  if (match) return `Rehiyon ${match[1].toUpperCase()}`;
  return '';
}

function applyBoxBorders(
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  startCol: number,
  endCol: number
): void {
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      ws.getCell(r, c).border = {
        top: r === startRow ? MEDIUM_BLACK : undefined,
        bottom: r === endRow ? MEDIUM_BLACK : undefined,
        left: c === startCol ? MEDIUM_BLACK : undefined,
        right: c === endCol ? MEDIUM_BLACK : undefined,
      };
    }
  }
}

function buildTransmittalWorksheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  group: 'JHS' | 'SHS',
  list: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  monthLabel: string,
  depedSealDataUrl: string | null = null
): void {
  const isShs = group === 'SHS';
  const totalCols = 6;
  const ws = wb.addWorksheet(sheetName, {
    views: [{ showGridLines: false }],
  });

  // 8" x 13" portrait folio with 0.2" margins on all sides
  applyFolioPortraitSetup(ws);

  const colWidths = [5, 16, 27, 13.5, 17, 19.5];
  ws.columns = colWidths.map((width) => ({ width }));

  const sealDataUrl =
    depedSealDataUrl ||
    (isSafeRasterLogoDataUrl(settings.schoolLogoDataUrl) ? settings.schoolLogoDataUrl : null);
  const sealMatch = sealDataUrl?.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);

  ws.getRow(1).height = sealMatch ? 44 : 10;
  if (sealMatch) {
    const ext = sealMatch[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
    const imgId = wb.addImage({
      base64: sealDataUrl!,
      extension: ext,
    });
    ws.addImage(imgId, {
      tl: { col: 2.6, row: 0.06 },
      ext: { width: 48, height: 48 },
    });
  }

  const districtValue = (settings.districtName || '').trim();
  const divisionLine = (settings.divisionHeaderLine || '').trim();
  const defaultSchoolAssign = (
    settings.transmittalSchoolLabel || settings.schoolName || ''
  ).trim();
  const regionLine = extractRegionFilipinoExcel(settings.regionDivision);
  const psdsName = (settings.psdsName || '').trim();
  const psdsTitle = (settings.psdsTitle || '').trim();
  const psdsDistrict = (
    settings.psdsDistrict || (districtValue ? `${districtValue} District` : '')
  ).trim();

  // Official Filipino DepEd Letterhead
  ws.mergeCells(2, 1, 2, totalCols);
  ws.getCell(2, 1).value = 'Republika ng Pilipinas';
  ws.getCell(2, 1).font = { name: TRANSMITTAL_FONT, size: 10, color: { argb: BLACK_ARGB } };
  ws.getCell(2, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 14;

  ws.mergeCells(3, 1, 3, totalCols);
  ws.getCell(3, 1).value = 'Kagawaran ng Edukasyon';
  ws.getCell(3, 1).font = { name: 'Old English Text MT', size: 15, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(3, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(3).height = 20;

  ws.mergeCells(4, 1, 4, totalCols);
  ws.getCell(4, 1).value = regionLine;
  ws.getCell(4, 1).font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(4, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(4).height = 14;

  ws.mergeCells(5, 1, 5, totalCols);
  ws.getCell(5, 1).value = divisionLine;
  ws.getCell(5, 1).font = { name: TRANSMITTAL_FONT, size: 10.5, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(5, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(5).height = 16;
  for (let c = 1; c <= totalCols; c++) {
    ws.getCell(5, c).border = { bottom: DOUBLE_BLACK };
  }

  ws.getRow(6).height = 6;

  // Title
  ws.mergeCells(7, 1, 7, totalCols);
  ws.getCell(7, 1).value = isShs
    ? 'Transmittal of Summary List of SHS Teaching and Non-Teaching Personnel'
    : 'Transmittal of Summary List of Teaching and Non-Teaching Personnel';
  ws.getCell(7, 1).font = { name: TRANSMITTAL_FONT, size: 11, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(7, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(7).height = 18;

  ws.getRow(8).height = 6;

  // District & Month/Period Covered
  ws.mergeCells(9, 1, 9, 2);
  const distLbl = ws.getCell(9, 1);
  distLbl.value = 'District:';
  distLbl.font = { name: TRANSMITTAL_FONT, size: 10, color: { argb: BLACK_ARGB } };
  distLbl.alignment = { horizontal: 'left', vertical: 'middle' };
  const distVal = ws.getCell(9, 3);
  distVal.value = districtValue;
  distVal.font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  distVal.alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(9).height = 15;

  ws.mergeCells(10, 1, 10, 2);
  const perLbl = ws.getCell(10, 1);
  perLbl.value = 'Month/Period Covered:';
  perLbl.font = { name: TRANSMITTAL_FONT, size: 10, color: { argb: BLACK_ARGB } };
  perLbl.alignment = { horizontal: 'left', vertical: 'middle' };
  const perVal = ws.getCell(10, 3);
  perVal.value = monthLabel;
  perVal.font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  perVal.alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(10).height = 15;

  ws.getRow(11).height = 6;

  // Table header row
  const headerRowIdx = 12;
  const headers = [
    'No.',
    'CORRECT EMPLOYEE NUMBER\n(Sequential Order)',
    'Name of Employee',
    'Position',
    'School/Assignment',
    isShs ? 'Remark:' : 'Remarks',
  ];
  ws.getRow(headerRowIdx).height = 46;
  headers.forEach((h, idx) => {
    const cell = ws.getCell(headerRowIdx, idx + 1);
    cell.value = h;
    cell.font = { name: TRANSMITTAL_FONT, size: 9.5, bold: true, color: { argb: BLACK_ARGB } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  // Table data rows
  const dataStartRow = headerRowIdx + 1;
  let lastTableRow = headerRowIdx;

  if (list.length === 0) {
    ws.getRow(dataStartRow).height = 24;
    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(dataStartRow, c);
      cell.font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
      cell.alignment = { horizontal: c === 3 ? 'left' : 'center', vertical: 'middle', wrapText: true };
    }
    lastTableRow = dataStartRow;
  } else {
    list.forEach((s, idx) => {
      const r = dataStartRow + idx;
      lastTableRow = r;
      const assignment = s.schoolAssignment?.trim() || defaultSchoolAssign;
      const rowVals: (string | number)[] = [
        idx + 1,
        s.employee.empNo || '',
        s.employee.name,
        s.employee.positionTitle,
        assignment,
        s.remarksText,
      ];
      rowVals.forEach((val, cIdx) => {
        const cell = ws.getCell(r, cIdx + 1);
        cell.value = val;
        cell.font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
        cell.alignment = {
          horizontal: cIdx === 2 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: true,
        };
      });
      const maxLines = Math.max(
        1,
        estimateWrappedLineCount(s.employee.name, colWidths[2]),
        estimateWrappedLineCount(s.employee.positionTitle, colWidths[3]),
        estimateWrappedLineCount(assignment, colWidths[4]),
        estimateWrappedLineCount(s.remarksText, colWidths[5])
      );
      ws.getRow(r).height = Math.max(16, maxLines * 12.5 + 3);
    });
  }

  ws.pageSetup.printTitlesRow = `${headerRowIdx}:${headerRowIdx}`;
  applyThinGridBorders(ws, headerRowIdx, lastTableRow, 1, totalCols);

  // Two stacked bordered CERTIFICATION boxes matching the DepEd Transmittal layout
  const box1Top = lastTableRow + 2;
  ws.getRow(lastTableRow + 1).height = 8;

  ws.mergeCells(box1Top, 1, box1Top, totalCols);
  ws.getCell(box1Top, 1).value = 'CERTIFICATION';
  ws.getCell(box1Top, 1).font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(box1Top, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(box1Top).height = 18;

  ws.mergeCells(box1Top + 1, 1, box1Top + 1, totalCols);
  ws.getCell(box1Top + 1, 1).value =
    'I hereby certify that the foregoing information is the true, correct, and complete record of absences, undertime, separation from the service, transfers, and other personnel actions, if any, incurred by the above-listed personnel, based on and taken from the entries in the accompanying Monthly Payroll Worksheet and Report of Service.';
  ws.getCell(box1Top + 1, 1).font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
  ws.getCell(box1Top + 1, 1).alignment = { horizontal: 'justify', vertical: 'middle', wrapText: true };
  ws.getRow(box1Top + 1).height = 42;

  ws.mergeCells(box1Top + 2, 1, box1Top + 2, totalCols);
  ws.getCell(box1Top + 2, 1).value = 'Prepared by:';
  ws.getCell(box1Top + 2, 1).font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
  ws.getCell(box1Top + 2, 1).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(box1Top + 2).height = 22;

  ws.getRow(box1Top + 3).height = 22;

  ws.mergeCells(box1Top + 4, 1, box1Top + 4, totalCols);
  ws.getCell(box1Top + 4, 1).value = settings.preparedByName.toUpperCase();
  ws.getCell(box1Top + 4, 1).font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(box1Top + 4, 1).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(box1Top + 4).height = 14;

  ws.mergeCells(box1Top + 5, 1, box1Top + 5, totalCols);
  ws.getCell(box1Top + 5, 1).value = `${settings.preparedByTitle}\n${formatSchoolDisplayLineExcel(settings.schoolName)}`;
  ws.getCell(box1Top + 5, 1).font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
  ws.getCell(box1Top + 5, 1).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
  ws.getRow(box1Top + 5).height = 28;

  const box1Bot = box1Top + 5;
  applyBoxBorders(ws, box1Top, box1Bot, 1, totalCols);

  // Block 2: Certified Correct (PSDS)
  const box2Top = box1Bot + 1;
  ws.mergeCells(box2Top, 1, box2Top, totalCols);
  ws.getCell(box2Top, 1).value = 'CERTIFICATION';
  ws.getCell(box2Top, 1).font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(box2Top, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(box2Top).height = 18;

  ws.mergeCells(box2Top + 1, 1, box2Top + 1, totalCols);
  ws.getCell(box2Top + 1, 1).value =
    'I hereby certify that the foregoing information is the true, correct, and complete record of absences, undertime, separation from the service, transfers, and other personnel actions, if any, based on the above-listed personnel review conducted vis-a-vis the corresponding Monthly Payroll Worksheet and Report of Service (MPWRS).';
  ws.getCell(box2Top + 1, 1).font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
  ws.getCell(box2Top + 1, 1).alignment = { horizontal: 'justify', vertical: 'middle', wrapText: true };
  ws.getRow(box2Top + 1).height = 42;

  ws.mergeCells(box2Top + 2, 1, box2Top + 2, totalCols);
  ws.getCell(box2Top + 2, 1).value = 'Certified Correct:';
  ws.getCell(box2Top + 2, 1).font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
  ws.getCell(box2Top + 2, 1).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(box2Top + 2).height = 22;

  ws.getRow(box2Top + 3).height = 22;

  ws.mergeCells(box2Top + 4, 1, box2Top + 4, totalCols);
  ws.getCell(box2Top + 4, 1).value = psdsName.toUpperCase();
  ws.getCell(box2Top + 4, 1).font = { name: TRANSMITTAL_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
  ws.getCell(box2Top + 4, 1).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(box2Top + 4).height = 14;

  ws.mergeCells(box2Top + 5, 1, box2Top + 5, totalCols);
  ws.getCell(box2Top + 5, 1).value = `${psdsTitle}\n${psdsDistrict}`;
  ws.getCell(box2Top + 5, 1).font = { name: TRANSMITTAL_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
  ws.getCell(box2Top + 5, 1).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
  ws.getRow(box2Top + 5).height = 28;

  const box2Bot = box2Top + 5;
  applyBoxBorders(ws, box2Top, box2Bot, 1, totalCols);
}

/**
 * Export complete DepEd Form 7 Excel workbook with 13" x 8.5" landscape setup,
 * 0.20" margins all sides, and crisp black cell borders on every sheet:
 * DASHBOARD | DataSet | <Employee Surname Sheets> | JHS Payroll | SHS Payroll | JHS-MPWRS | SHS-MPWRS
 */
export function exportDepEdWorkbook(
  summaries: ComputedEmployeeSummary[],
  _sheets: Record<string, EmployeeMonthlySheet>,
  settings: SchoolSettings,
  month: number,
  year: number
): void {
  void (async () => {
    const depedSealDataUrl = await loadDepEdSealDataUrl();
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll Reports Generator';
    wb.created = new Date();
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;

    // 1. DASHBOARD sheet
    const wsDash = wb.addWorksheet('DASHBOARD', { views: [{ showGridLines: false }] });
    applyFolioLandscapeSetup(wsDash, false);
    wsDash.columns = [
      { width: 28 }, { width: 10 }, { width: 14 }, { width: 16 },
      { width: 18 }, { width: 16 }, { width: 24 }, { width: 24 },
    ];
    const dashTitleRow = wsDash.addRow([settings.schoolName.toUpperCase()]);
    dashTitleRow.font = { name: REPORT_FONT, size: 12, bold: true, color: { argb: BLACK_ARGB } };
    dashTitleRow.alignment = { horizontal: 'left', vertical: 'middle' };
    const dashSubRow = wsDash.addRow(['MONTHLY INDIVIDUAL WORK ATTENDANCE REPORT']);
    dashSubRow.font = { name: REPORT_FONT, size: 10, bold: true, color: { argb: BLACK_ARGB } };
    dashSubRow.alignment = { horizontal: 'left', vertical: 'middle' };
    const dashMetaRow = wsDash.addRow([settings.regionDivision, `Station Code: ${settings.stationCode}`, `Month: ${monthLabel}`]);
    dashMetaRow.font = { name: REPORT_FONT, size: 9, color: { argb: BLACK_ARGB } };
    dashMetaRow.alignment = { horizontal: 'left', vertical: 'middle' };
    wsDash.addRow([]);
    const totalDedMins = summaries.reduce((s, r) => s + r.totalDedMins, 0);
    const metricStart = 5;
    [
      ['Summary Metric', 'Value'],
      ['Total Employees', summaries.length],
      ['DTRs Imported', summaries.filter((s) => s.hasAnyDtrLog).length],
      ['With Deductions / Absences', summaries.filter((s) => s.totalDedMins > 0).length],
      ['Total Absences (Days)', summaries.reduce((s, r) => s + r.totalAbsentDaysCount, 0)],
      ['Total Tardiness (mins)', summaries.reduce((s, r) => s + r.totalLateMins, 0)],
      ['Total Undertime (mins)', summaries.reduce((s, r) => s + r.totalUtMins, 0)],
      ['Aggregate Deduction Minutes', totalDedMins],
    ].forEach((row, i) => {
      const added = wsDash.addRow(row);
      added.font = { name: REPORT_FONT, size: 9, bold: i === 0, color: { argb: i === 0 ? HEADER_BLUE_ARGB : BLACK_ARGB } };
      added.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
      added.getCell(2).alignment = { horizontal: i === 0 ? 'center' : 'right', vertical: 'middle' };
    });
    applyThinGridBorders(wsDash, metricStart, metricStart + 7, 1, 2);
    wsDash.addRow([]);
    const dashHdrRow = wsDash.addRow([
      'Employee Name', 'Dept', 'Emp No.', 'Monthly Salary', 'Dy/Hr/Mi', 'Est. Deduction', 'Cause', 'Remarks',
    ]);
    dashHdrRow.height = 22;
    dashHdrRow.font = { name: REPORT_FONT, size: 9, bold: true, color: { argb: HEADER_BLUE_ARGB } };
    dashHdrRow.alignment = { horizontal: 'center', vertical: 'middle' };
    const dashTableStart = dashHdrRow.number;
    summaries.forEach((s) => {
      const row = wsDash.addRow([
        s.employee.name,
        s.employee.department,
        s.employee.empNo,
        s.employee.basicMonthlySalary,
        s.form7DyHrMi,
        s.estimatedSalaryDeduction,
        s.reasonText,
        s.remarksText,
      ]);
      row.font = { name: REPORT_FONT, size: 9, color: { argb: BLACK_ARGB } };
      row.getCell(1).font = { name: REPORT_FONT, size: 9, bold: true, color: { argb: BLACK_ARGB } };
      row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(4).numFmt = '#,##0.00';
      row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(6).numFmt = '#,##0.00';
      row.getCell(7).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      row.getCell(8).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
    applyThinGridBorders(wsDash, dashTableStart, wsDash.rowCount, 1, 8);

    // 2. DataSet sheet (columns A..K profile + L..AE schedule + AF..AL Schedule Type & CSC Leave Credits)
    const wsDataSet = wb.addWorksheet('DataSet', { views: [{ showGridLines: false }] });
    applyFolioLandscapeSetup(wsDataSet, false);
    wsDataSet.columns = [
      { width: 26 }, { width: 12 }, { width: 18 }, { width: 15 }, { width: 8 }, { width: 16 },
      { width: 12 }, { width: 10 }, { width: 12 }, { width: 14 }, { width: 26 },
      ...Array.from({ length: 20 }, () => ({ width: 10 })),
      { width: 13 },
      { width: 12 }, { width: 12 }, { width: 12 }, { width: 14 }, { width: 12 }, { width: 16 },
    ];
    const dsH1 = wsDataSet.addRow([
      'NAME', 'Emp. No.', 'Position Title', 'Classification', 'Dept.', 'Basic Monthly Salary',
      'DOB', 'Sex', 'Civil Status', 'Solo Parent (Yes/No)', 'Email Address',
      'Monday', '', '', '', 'Tuesday', '', '', '', 'Wednesday', '', '', '', 'Thursday', '', '', '', 'Friday', '', '', '',
      'Schedule Type',
      'VSC Credits', 'VL Credits', 'SL Credits', 'Wellness Leave', 'SPL Credits', 'Solo Parent Leave',
    ]);
    const dsH2 = wsDataSet.addRow([
      '', '', '', '', '', '', '', '', '', '', '',
      'AM IN', 'AM OUT', 'PM IN', 'PM OUT',
      'AM IN', 'AM OUT', 'PM IN', 'PM OUT',
      'AM IN', 'AM OUT', 'PM IN', 'PM OUT',
      'AM IN', 'AM OUT', 'PM IN', 'PM OUT',
      'AM IN', 'AM OUT', 'PM IN', 'PM OUT',
      '',
      '', '', '', '', '', '',
    ]);
    dsH1.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: HEADER_BLUE_ARGB } };
    dsH2.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: HEADER_BLUE_ARGB } };
    dsH1.alignment = { horizontal: 'center', vertical: 'middle' };
    dsH2.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let d = 0; d < 5; d++) {
      wsDataSet.mergeCells(1, 12 + d * 4, 1, 15 + d * 4);
    }
    summaries.forEach(({ employee: e }) => {
      const isNT = resolvePersonnelCategory(e) === 'non_teaching';
      const row = wsDataSet.addRow([
        e.name,
        e.empNo,
        e.positionTitle,
        isNT ? 'Non-Teaching' : 'Teaching',
        e.department === 'NTP' ? resolvePayrollGroup(e) : e.department,
        e.basicMonthlySalary,
        e.dob,
        e.gender && e.gender !== 'unspecified' ? e.gender.charAt(0).toUpperCase() + e.gender.slice(1) : '',
        e.civilStatus && e.civilStatus !== 'unspecified' ? e.civilStatus.charAt(0).toUpperCase() + e.civilStatus.slice(1) : '',
        e.isSoloParent ? 'Yes' : 'No',
        e.email,
        formatTime12h(e.schedule.mon.amIn), formatTime12h(e.schedule.mon.amOut), formatTime12h(e.schedule.mon.pmIn), formatTime12h(e.schedule.mon.pmOut),
        formatTime12h(e.schedule.tue.amIn), formatTime12h(e.schedule.tue.amOut), formatTime12h(e.schedule.tue.pmIn), formatTime12h(e.schedule.tue.pmOut),
        formatTime12h(e.schedule.wed.amIn), formatTime12h(e.schedule.wed.amOut), formatTime12h(e.schedule.wed.pmIn), formatTime12h(e.schedule.wed.pmOut),
        formatTime12h(e.schedule.thu.amIn), formatTime12h(e.schedule.thu.amOut), formatTime12h(e.schedule.thu.pmIn), formatTime12h(e.schedule.thu.pmOut),
        formatTime12h(e.schedule.fri.amIn), formatTime12h(e.schedule.fri.amOut), formatTime12h(e.schedule.fri.pmIn), formatTime12h(e.schedule.fri.pmOut),
        resolveScheduleType(e) === 'flextime' ? 'Flextime' : 'Fixed',
        e.vscCredits ?? '',
        e.vlCredits ?? '',
        e.slCredits ?? '',
        e.wellnessCredits ?? 5,
        isNT ? (e.splCredits ?? 3) : '',
        e.isSoloParent ? (e.soloParentCredits ?? 7) : '',
      ]);
      row.font = { name: REPORT_FONT, size: 8.5 };
      row.getCell(6).numFmt = '#,##0.00';
    });
    applyThinGridBorders(wsDataSet, 1, wsDataSet.rowCount, 1, 38);

    // 3. Dedicated worksheet per employee
    const usedNames = new Set<string>([
      'DASHBOARD', 'DataSet', 'JHS Payroll', 'SHS Payroll',
      'JHS-MPWRS', 'SHS-MPWRS', 'JHS TRANSMITTAL', 'SHS TRANSMITTAL',
    ]);
    for (const summary of summaries) {
      const tabName = ensureUniqueTabName(summary.employee.sheetTabName || summary.employee.name, usedNames);
      usedNames.add(tabName);

      const wsEmp = wb.addWorksheet(tabName, { views: [{ showGridLines: false }] });
      applyFolioLandscapeSetup(wsEmp, true);
      wsEmp.columns = [
        { width: 12 }, { width: 6 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 13 },
        { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 28 },
      ];
      wsEmp.addRow(['Name of Employee:', summary.employee.name, '', '', '', '', '', 'Dy/Hr/Mi', summary.form7DyHrMi]).font = { name: REPORT_FONT, size: 9, bold: true };
      wsEmp.addRow(['For the Month of:', monthLabel, '', '', '', '', '', 'Cause:', summary.reasonText]).font = { name: REPORT_FONT, size: 9 };
      wsEmp.addRow([
        'A:', summary.form7AbsenceDatesText || 'NONE', '', '',
        'T/U:', summary.form7TardinessDatesText || 'NONE',
      ]).font = { name: REPORT_FONT, size: 9 };
      const empHdr = wsEmp.addRow([
        'Day', 'Date', 'AM IN', 'AM OUT', 'PM IN', 'PM OUT', 'DED',
        'Sched AM IN', 'Sched AM OUT', 'Sched PM IN', 'Sched PM OUT', 'Comparison / Notes',
      ]);
      empHdr.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: HEADER_BLUE_ARGB } };
      empHdr.alignment = { horizontal: 'center', vertical: 'middle' };

      const isFlex = resolveScheduleType(summary.employee) === 'flextime';
      summary.days.forEach((d) => {
        const row = wsEmp.addRow([
          d.weekdayLabel,
          d.day,
          d.status === 'absent' && d.entry.rawRemark ? d.entry.rawRemark.toUpperCase() : formatTime12h(d.entry.amIn),
          formatTime12h(d.entry.amOut),
          formatTime12h(d.entry.pmIn),
          formatTime12h(d.entry.pmOut),
          getShortDedCode(d),
          d.schedule ? (isFlex ? `Flex ${formatTime12h(summary.employee.flexStart || FLEX_DEFAULTS.flexStart)}` : formatTime12h(d.schedule.amIn)) : '',
          d.schedule ? (isFlex ? formatTime12h(summary.employee.flexEnd || FLEX_DEFAULTS.flexEnd) : formatTime12h(d.schedule.amOut)) : '',
          d.schedule ? (isFlex ? 'Out ≥' : formatTime12h(d.schedule.pmIn)) : '',
          d.schedule ? (isFlex && d.effectiveRequiredOut ? formatTime12h(d.effectiveRequiredOut) : formatTime12h(d.schedule.pmOut)) : '',
          d.note || (d.status === 'full_present' ? 'Matches schedule' : ''),
        ]);
        row.font = { name: REPORT_FONT, size: 8.5, color: { argb: BLACK_ARGB } };
        for (let c = 1; c <= 12; c++) {
          row.getCell(c).alignment = {
            horizontal: c === 12 ? 'left' : 'center',
            vertical: 'middle',
            wrapText: c === 12,
          };
        }
      });
      applyThinGridBorders(wsEmp, 4, wsEmp.rowCount, 1, 12);
    }

    // 4. Exact DepEd Form 7 & MPWRS sheets (13" x 8.5" landscape, 0.20" margins, black borders)
    const jhsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'JHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));
    const shsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'SHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

    buildOfficialReportWorksheet(wb, 'JHS Payroll', 'jhs_form7', jhsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'SHS Payroll', 'shs_form7', shsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'JHS-MPWRS', 'jhs_mpwrs', jhsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'SHS-MPWRS', 'shs_mpwrs', shsList, settings, monthLabel);
    buildTransmittalWorksheet(wb, 'JHS TRANSMITTAL', 'JHS', jhsList, settings, monthLabel, depedSealDataUrl);
    buildTransmittalWorksheet(wb, 'SHS TRANSMITTAL', 'SHS', shsList, settings, monthLabel, depedSealDataUrl);

    const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
    const buffer = await wb.xlsx.writeBuffer();
    triggerExcelDownload(buffer, `Form7_DTR_Report_${safeMonth}.xlsx`);
  })();
}

export function exportSingleReportExcel(
  reportType: OfficialReportType,
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number,
  hideNoneRows = false
): void {
  void (async () => {
    const isJhs = reportType === 'jhs_form7' || reportType === 'jhs_mpwrs';
    const filtered = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === (isJhs ? 'JHS' : 'SHS'))
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee))
      .filter((s) =>
        hideNoneRows
          ? s.form7TotalMins > 0 ||
            s.reasonText.toUpperCase() !== 'NONE' ||
            s.divisionActionText.toUpperCase() !== 'NONE' ||
            Boolean(s.statusNote)
          : true
      );

    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
    const sheetName =
      reportType === 'jhs_form7'
        ? 'JHS Payroll'
        : reportType === 'shs_form7'
        ? 'SHS Payroll'
        : reportType === 'jhs_mpwrs'
        ? 'JHS-MPWRS'
        : 'SHS-MPWRS';

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll Reports Generator';
    wb.created = new Date();
    buildOfficialReportWorksheet(wb, sheetName, reportType, filtered, settings, monthLabel);

    const safeName = sheetName.replace(/\s+/g, '_');
    const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
    const buffer = await wb.xlsx.writeBuffer();
    triggerExcelDownload(buffer, `${safeName}_${safeMonth}.xlsx`);
  })();
}

/**
 * Export ONLY the Form 7 (JHS/SHS Payroll) and MPWRS (JHS/SHS-MPWRS) sheets
 * using the exact 13" x 8.5" landscape, 0.20" margins, crisp black border format.
 */
export function exportForm7AndMpwrsExcel(
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number,
  hideNoneRowsForMpwrs = false
): void {
  void (async () => {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll Reports Generator';
    wb.created = new Date();
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;

    const jhsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'JHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));
    const shsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'SHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

    const filterMpwrs = (list: ComputedEmployeeSummary[]) =>
      hideNoneRowsForMpwrs
        ? list.filter(
            (s) =>
              s.form7TotalMins > 0 ||
              s.reasonText.toUpperCase() !== 'NONE' ||
              s.divisionActionText.toUpperCase() !== 'NONE' ||
              Boolean(s.statusNote)
          )
        : list;

    buildOfficialReportWorksheet(wb, 'JHS Payroll', 'jhs_form7', jhsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'SHS Payroll', 'shs_form7', shsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'JHS-MPWRS', 'jhs_mpwrs', filterMpwrs(jhsList), settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'SHS-MPWRS', 'shs_mpwrs', filterMpwrs(shsList), settings, monthLabel);

    const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
    const buffer = await wb.xlsx.writeBuffer();
    triggerExcelDownload(buffer, `Form7_MPWRS_${safeMonth}.xlsx`);
  })();
}

/**
 * Export ALL 6 official DepEd reports in a single formatted workbook (.xlsx):
 * JHS Payroll | SHS Payroll | JHS-MPWRS | SHS-MPWRS | JHS TRANSMITTAL | SHS TRANSMITTAL
 * Preserves exact folio page setup (13"x8.5" landscape / 8"x13" portrait), margins, borders,
 * formulas, school logo, and signatories.
 */
export function exportAllReportsExcel(
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number,
  hideNoneRowsForMpwrs = false
): void {
  void (async () => {
    const depedSealDataUrl = await loadDepEdSealDataUrl();
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll Reports Generator';
    wb.created = new Date();
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;

    const jhsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'JHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));
    const shsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'SHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

    const filterMpwrs = (list: ComputedEmployeeSummary[]) =>
      hideNoneRowsForMpwrs
        ? list.filter(
            (s) =>
              s.form7TotalMins > 0 ||
              s.reasonText.toUpperCase() !== 'NONE' ||
              s.divisionActionText.toUpperCase() !== 'NONE' ||
              Boolean(s.statusNote)
          )
        : list;

    buildOfficialReportWorksheet(wb, 'JHS Payroll', 'jhs_form7', jhsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'SHS Payroll', 'shs_form7', shsList, settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'JHS-MPWRS', 'jhs_mpwrs', filterMpwrs(jhsList), settings, monthLabel);
    buildOfficialReportWorksheet(wb, 'SHS-MPWRS', 'shs_mpwrs', filterMpwrs(shsList), settings, monthLabel);
    buildTransmittalWorksheet(wb, 'JHS TRANSMITTAL', 'JHS', jhsList, settings, monthLabel, depedSealDataUrl);
    buildTransmittalWorksheet(wb, 'SHS TRANSMITTAL', 'SHS', shsList, settings, monthLabel, depedSealDataUrl);

    const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
    const buffer = await wb.xlsx.writeBuffer();
    triggerExcelDownload(buffer, `All_Reports_${safeMonth}.xlsx`);
  })();
}

/**
 * Export single Transmittal (JHS or SHS) formatted for 8" x 13" portrait folio, 0.2" margins all sides.
 */
export function exportSingleTransmittalExcel(
  group: 'JHS' | 'SHS',
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number
): void {
  void (async () => {
    const depedSealDataUrl = await loadDepEdSealDataUrl();
    const filtered = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === group)
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
    const sheetName = `${group} TRANSMITTAL`;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll Reports Generator';
    wb.created = new Date();
    buildTransmittalWorksheet(wb, sheetName, group, filtered, settings, monthLabel, depedSealDataUrl);

    const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
    const buffer = await wb.xlsx.writeBuffer();
    triggerExcelDownload(buffer, `${group}_Transmittal_${safeMonth}.xlsx`);
  })();
}

/**
 * Export both JHS TRANSMITTAL and SHS TRANSMITTAL sheets in a single workbook (8" x 13" portrait, 0.2" margins).
 */
export function exportBothTransmittalsExcel(
  summaries: ComputedEmployeeSummary[],
  settings: SchoolSettings,
  month: number,
  year: number
): void {
  void (async () => {
    const depedSealDataUrl = await loadDepEdSealDataUrl();
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll Reports Generator';
    wb.created = new Date();
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;

    const jhsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'JHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));
    const shsList = summaries
      .filter((s) => resolvePayrollGroup(s.employee) === 'SHS')
      .sort((a, b) => compareByOldestEmpNo(a.employee, b.employee));

    buildTransmittalWorksheet(wb, 'JHS TRANSMITTAL', 'JHS', jhsList, settings, monthLabel, depedSealDataUrl);
    buildTransmittalWorksheet(wb, 'SHS TRANSMITTAL', 'SHS', shsList, settings, monthLabel, depedSealDataUrl);

    const safeMonth = `${MONTH_NAMES[month - 1]}_${year}`;
    const buffer = await wb.xlsx.writeBuffer();
    triggerExcelDownload(buffer, `Transmittal_JHS_SHS_${safeMonth}.xlsx`);
  })();
}

/**
 * Generates and downloads a clean, ready-to-fill Employees DataSet Template.xlsx
 * completely offline (starting employee entries at Row 5 -> DataSet!A5:A),
 * matching the exact modified layout:
 * A: NAME | B: Emp. No. | C: Position Title | D: Classification | E: Dept. |
 * F: Basic Monthly Salary | G: DOB | H: Sex | I: Civil Status | J: Solo Parent (Yes/No) |
 * K: Email Address | L-AE: Mon-Fri Teaching Schedule | AF: Schedule Type |
 * AG: VSC | AH: VL | AI: SL | AJ: Wellness Leave | AK: SPL | AL: Solo Parent Leave
 */
export async function exportDataSetTemplateExcel(): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Payroll Reports Generator';
  wb.created = new Date();

  const ws = wb.addWorksheet('DataSet', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 4, showGridLines: true }],
  });
  applyFolioLandscapeSetup(ws, false);

  ws.columns = [
    { width: 28 }, // A: NAME
    { width: 13 }, // B: Emp. No.
    { width: 20 }, // C: Position Title
    { width: 15 }, // D: Classification
    { width: 9 },  // E: Dept.
    { width: 18 }, // F: Basic Monthly Salary
    { width: 13 }, // G: DOB
    { width: 10 }, // H: Sex
    { width: 13 }, // I: Civil Status
    { width: 15 }, // J: Solo Parent (Yes/No)
    { width: 28 }, // K: Email Address
    ...Array.from({ length: 20 }, () => ({ width: 10 })), // L..AE: Mon-Fri AM/PM IN/OUT
    { width: 14 }, // AF: Schedule Type
    { width: 13 }, // AG: VSC Credits (Teaching)
    { width: 13 }, // AH: VL Credits (Non-Teaching)
    { width: 13 }, // AI: SL Credits (Non-Teaching)
    { width: 15 }, // AJ: Wellness Leave (All · 5/yr)
    { width: 14 }, // AK: SPL Credits (Non-Teaching · 3/yr)
    { width: 17 }, // AL: Solo Parent Leave (If Yes · 7/yr)
  ];

  // Row 1: Top banner + Teaching Schedule group header + CSC Leave Credits group header
  const row1 = ws.addRow([
    'EMPLOYEES DATASET TEMPLATE — Type your school staff starting at Row 5, save this file, then upload it in Step 01 (DataSet).',
    '', '', '', '', '', '', '', '', '', '',
    'Teaching Schedule',
    '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
    'CSC Leave Credits (Optional Balances — Defaults Apply if Blank)',
    '', '', '', '', '', '',
  ]);
  ws.mergeCells(1, 1, 1, 11);
  ws.mergeCells(1, 12, 1, 31);
  ws.mergeCells(1, 32, 1, 38);
  row1.height = 24;
  row1.font = { name: REPORT_FONT, size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
  row1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  row1.getCell(12).alignment = { horizontal: 'center', vertical: 'middle' };
  row1.getCell(32).alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = 1; c <= 38; c++) {
    row1.getCell(c).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF115E59' },
    };
  }

  // Row 2: Helpful column hints (A..K, AF..AL) + Weekday names (L..AE)
  const row2 = ws.addRow([
    'LAST, FIRST M.',
    '7-digit ID',
    'e.g., Teacher I',
    'Teaching / Non-Teaching',
    'JHS / SHS',
    'Numbers only',
    'MM/DD/YYYY',
    'Male / Female',
    'Single / Married',
    'Yes / No',
    'name@deped.gov.ph',
    'Monday', '', '', '',
    'Tuesday', '', '', '',
    'Wednesday', '', '', '',
    'Thursday', '', '', '',
    'Friday', '', '', '',
    'Fixed / Flextime',
    'Teaching',
    'Non-Teaching',
    'Non-Teaching',
    'All · Max 5/yr',
    'Non-Teaching · 3/yr',
    'If Solo Parent · 7/yr',
  ]);
  for (let d = 0; d < 5; d++) {
    ws.mergeCells(2, 12 + d * 4, 2, 15 + d * 4);
  }
  row2.height = 22;
  for (let c = 1; c <= 38; c++) {
    const isWeekday = c >= 12 && c <= 31;
    const cell = row2.getCell(c);
    cell.font = isWeekday
      ? { name: REPORT_FONT, size: 9, bold: true, color: { argb: BLACK_ARGB } }
      : { name: REPORT_FONT, size: 8, italic: true, color: { argb: 'FF475569' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isWeekday ? 'FFE2E8F0' : 'FFF1F5F9' },
    };
  }

  // Row 3 & Row 4: Official DataSet Headers matching the modified layout
  const row3 = ws.addRow([
    'NAME',
    'Emp. No.',
    'Position Title',
    'Classification',
    'Dept.',
    'Basic Monthly Salary',
    'DOB',
    'Sex',
    'Civil Status',
    'Solo Parent (Yes/No)',
    'Email Address',
    'AM', '', 'PM', '',
    'AM', '', 'PM', '',
    'AM', '', 'PM', '',
    'AM', '', 'PM', '',
    'AM', '', 'PM', '',
    'Schedule Type',
    'VSC Credits',
    'VL Credits',
    'SL Credits',
    'Wellness Leave',
    'SPL Credits',
    'Solo Parent Leave',
  ]);
  const row4 = ws.addRow([
    '', '', '', '', '', '', '', '', '', '', '',
    'IN', 'OUT', 'IN', 'OUT',
    'IN', 'OUT', 'IN', 'OUT',
    'IN', 'OUT', 'IN', 'OUT',
    'IN', 'OUT', 'IN', 'OUT',
    'IN', 'OUT', 'IN', 'OUT',
    '', '', '', '', '', '', '',
  ]);

  row3.height = 26;
  row4.height = 18;
  row3.font = { name: REPORT_FONT, size: 9, bold: true, color: { argb: HEADER_BLUE_ARGB } };
  row4.font = { name: REPORT_FONT, size: 8.5, bold: true, color: { argb: HEADER_BLUE_ARGB } };
  row3.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  row4.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

  for (const c of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 32, 33, 34, 35, 36, 37, 38]) {
    ws.mergeCells(3, c, 4, c);
  }
  for (let d = 0; d < 5; d++) {
    ws.mergeCells(3, 12 + d * 4, 3, 13 + d * 4);
    ws.mergeCells(3, 14 + d * 4, 3, 15 + d * 4);
  }

  for (let r = 3; r <= 4; r++) {
    for (let c = 1; c <= 38; c++) {
      ws.getCell(r, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
      };
    }
  }

  // Rows 5..54: Clean ready-to-fill employee entry rows
  const totalTemplateRows = 50;
  for (let i = 0; i < totalTemplateRows; i++) {
    const row = ws.addRow(new Array(38).fill(''));
    row.height = 20;
    row.font = { name: REPORT_FONT, size: 9.5, color: { argb: BLACK_ARGB } };
    row.alignment = { vertical: 'middle' };
    row.getCell(2).numFmt = '@'; // Preserve leading zeros in Emp No.
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(7).numFmt = '@'; // Preserve DOB formatting
    for (const c of [33, 34, 35, 36, 37, 38]) {
      row.getCell(c).numFmt = '0.##';
    }

    row.getCell(4).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Teaching,Non-Teaching"'],
    };
    row.getCell(5).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"JHS,SHS"'],
    };
    row.getCell(8).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Male,Female"'],
    };
    row.getCell(9).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Single,Married,Widowed,Separated"'],
    };
    row.getCell(10).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Yes,No"'],
    };
    row.getCell(32).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Fixed,Flextime"'],
    };
  }

  applyThinGridBorders(ws, 2, 4 + totalTemplateRows, 1, 38);

  const buffer = await wb.xlsx.writeBuffer();
  triggerExcelDownload(buffer, 'Employees DataSet Template.xlsx');
}
