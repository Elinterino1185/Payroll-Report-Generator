import { FIELD_DEFINITIONS, CURRENCY_META } from '../data/presets';
import {
  ColumnMapping,
  ComputedDeductionItem,
  ComputedPayrollRow,
  CurrencyCode,
  EmployeePayrollInput,
  ImportedWorkbook,
  PayrollFieldKey,
  PayrollRules,
  PayrollTotals,
  RawCellValue,
  RowOverride,
  TaxBracket,
} from '../types/payroll';

export function parseNumber(value: RawCellValue): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const cleaned = String(value)
    .replace(/[₱$€£¥,\s]/g, '')
    .replace(/^(S\$|A\$|PHP|USD|EUR|GBP|SGD|AUD|JPY)/i, '')
    .trim();
  if (!cleaned) return 0;
  // Support parentheses for negative amounts e.g. (250.00)
  const negMatch = cleaned.match(/^\((.+)\)$/);
  const normalized = negMatch ? `-${negMatch[1]}` : cleaned;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

export function roundMoney(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatMoney(
  value: number,
  currency: CurrencyCode,
  decimals = 2
): string {
  const meta = CURRENCY_META[currency] || CURRENCY_META.USD;
  const safeVal = Number.isFinite(value) ? value : 0;
  const absFormatted = Math.abs(safeVal).toLocaleString(meta.locale, {
    minimumFractionDigits: currency === 'JPY' ? 0 : decimals,
    maximumFractionDigits: currency === 'JPY' ? 0 : decimals,
  });
  return safeVal < 0 ? `-${meta.symbol}${absFormatted}` : `${meta.symbol}${absFormatted}`;
}

export function formatNumber(value: number, decimals = 2): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return safeVal.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(safeVal) ? 0 : Math.min(decimals, 2),
    maximumFractionDigits: decimals,
  });
}

export function columnIndexToLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function getActiveSheet(workbook: ImportedWorkbook) {
  return (
    workbook.sheets.find((s) => s.name === workbook.activeSheetName) ||
    workbook.sheets[0]
  );
}

export function detectHeaderRowIndex(rows: RawCellValue[][]): number {
  let bestIndex = 0;
  let bestScore = -1;
  const maxScan = Math.min(rows.length, 12);
  const allAliases = FIELD_DEFINITIONS.flatMap((f) => f.aliases);

  for (let i = 0; i < maxScan; i++) {
    const row = rows[i] || [];
    const nonEmpty = row.filter((c) => c !== null && c !== undefined && String(c).trim() !== '');
    if (nonEmpty.length < 2) continue;
    let score = nonEmpty.length;
    for (const cell of nonEmpty) {
      const normalized = String(cell).toLowerCase().trim();
      if (allAliases.some((alias) => normalized === alias || normalized.includes(alias))) {
        score += 4;
      }
      // Prefer text headers over pure numbers
      if (isNaN(Number(normalized.replace(/[₱$€£¥,\s]/g, '')))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export function getSheetHeaders(workbook: ImportedWorkbook): string[] {
  const sheet = getActiveSheet(workbook);
  if (!sheet) return [];
  const headerRow = sheet.rows[workbook.headerRowIndex] || [];
  let maxCols = headerRow.length;
  for (let r = workbook.headerRowIndex + 1; r < Math.min(sheet.rows.length, workbook.headerRowIndex + 50); r++) {
    if ((sheet.rows[r]?.length || 0) > maxCols) {
      maxCols = sheet.rows[r].length;
    }
  }
  return Array.from({ length: maxCols }, (_, idx) => {
    const raw = headerRow[idx];
    const text = raw !== null && raw !== undefined ? String(raw).trim() : '';
    return text || `Column ${columnIndexToLetter(idx)}`;
  });
}

export function autoMapColumns(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    employeeId: null,
    employeeName: null,
    department: null,
    role: null,
    rate: null,
    daysWorked: null,
    hoursWorked: null,
    overtimeHours: null,
    restDayHours: null,
    holidayHours: null,
    nightDiffHours: null,
    lateMinutes: null,
    absentDays: null,
    allowances: null,
    bonus: null,
    otherDeductions: null,
    cashAdvance: null,
    taxColumn: null,
  };

  const usedIndices = new Set<number>();

  // Pass 1: exact normalized match
  for (const field of FIELD_DEFINITIONS) {
    const normalizedAliases = field.aliases.map((a) => a.toLowerCase());
    const idx = headers.findIndex((h, i) => {
      if (usedIndices.has(i)) return false;
      const clean = h.toLowerCase().replace(/[^a-z0-9\s/]/g, '').replace(/\s+/g, ' ').trim();
      return normalizedAliases.includes(clean);
    });
    if (idx !== -1) {
      mapping[field.key] = idx;
      usedIndices.add(idx);
    }
  }

  // Pass 2: substring match
  for (const field of FIELD_DEFINITIONS) {
    if (mapping[field.key] !== null) continue;
    const normalizedAliases = field.aliases.map((a) => a.toLowerCase());
    const idx = headers.findIndex((h, i) => {
      if (usedIndices.has(i)) return false;
      const clean = h.toLowerCase().replace(/[^a-z0-9\s/]/g, '').replace(/\s+/g, ' ').trim();
      return normalizedAliases.some(
        (alias) => alias.length >= 3 && (clean.includes(alias) || alias.includes(clean))
      );
    });
    if (idx !== -1) {
      mapping[field.key] = idx;
      usedIndices.add(idx);
    }
  }

  return mapping;
}

export function extractEmployeeInputs(
  workbook: ImportedWorkbook,
  mapping: ColumnMapping,
  overrides: Record<number, RowOverride> = {}
): EmployeePayrollInput[] {
  const sheet = getActiveSheet(workbook);
  if (!sheet) return [];
  const headers = getSheetHeaders(workbook);
  const mappedSet = new Set<number>(
    Object.values(mapping).filter((v): v is number => v !== null)
  );

  const inputs: EmployeePayrollInput[] = [];
  const startRow = workbook.headerRowIndex + 1;

  for (let r = startRow; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const hasContent = row.some(
      (cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''
    );
    if (!hasContent) continue;

    // Skip obvious Excel totals/summary rows at bottom
    const firstText = String(row[mapping.employeeName ?? 0] ?? row[0] ?? '')
      .trim()
      .toLowerCase();
    if (
      firstText === 'total' ||
      firstText === 'totals' ||
      firstText === 'grand total' ||
      firstText === 'summary'
    ) {
      continue;
    }

    const rowIdx = inputs.length;
    const rowOverride = overrides[rowIdx] || {};

    const readStr = (key: PayrollFieldKey, fallback = ''): string => {
      if (key in rowOverride) return String(rowOverride[key] ?? '');
      const col = mapping[key];
      if (col === null || col === undefined) return fallback;
      const v = row[col];
      return v === null || v === undefined ? fallback : String(v).trim();
    };

    const readNum = (key: PayrollFieldKey): number => {
      if (key in rowOverride) return parseNumber(rowOverride[key]);
      const col = mapping[key];
      if (col === null || col === undefined) return 0;
      return parseNumber(row[col]);
    };

    const extraColumns: Record<string, string | number> = {};
    headers.forEach((h, i) => {
      if (!mappedSet.has(i)) {
        const val = row[i];
        if (val !== null && val !== undefined && String(val).trim() !== '') {
          extraColumns[h] = typeof val === 'number' ? val : String(val).trim();
        }
      }
    });

    inputs.push({
      rowIndex: rowIdx,
      sourceRowNumber: r + 1,
      employeeId: readStr('employeeId', `EMP-${String(rowIdx + 1).padStart(3, '0')}`),
      employeeName: readStr('employeeName', `Employee ${rowIdx + 1}`),
      department: readStr('department', '—'),
      role: readStr('role', '—'),
      rate: readNum('rate'),
      daysWorked: readNum('daysWorked'),
      hoursWorked: readNum('hoursWorked'),
      overtimeHours: readNum('overtimeHours'),
      restDayHours: readNum('restDayHours'),
      holidayHours: readNum('holidayHours'),
      nightDiffHours: readNum('nightDiffHours'),
      lateMinutes: readNum('lateMinutes'),
      absentDays: readNum('absentDays'),
      allowances: readNum('allowances'),
      bonus: readNum('bonus'),
      otherDeductions: readNum('otherDeductions'),
      cashAdvance: readNum('cashAdvance'),
      taxColumn: readNum('taxColumn'),
      extraColumns,
    });
  }

  return inputs;
}

function getPeriodsPerMonth(frequency: PayrollRules['payFrequency']): number {
  switch (frequency) {
    case 'weekly':
      return 4;
    case 'biweekly':
      return 2;
    case 'semimonthly':
      return 2;
    case 'monthly':
    default:
      return 1;
  }
}

export function computeProgressiveTax(
  taxableIncome: number,
  brackets: TaxBracket[]
): number {
  if (taxableIncome <= 0 || brackets.length === 0) return 0;
  const sorted = [...brackets].sort((a, b) => a.min - b.min);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const b = sorted[i];
    if (taxableIncome >= b.min) {
      return Math.max(0, b.baseTax + (taxableIncome - b.min) * (b.rate / 100));
    }
  }
  return 0;
}

export function calculatePayrollRow(
  input: EmployeePayrollInput,
  rules: PayrollRules
): ComputedPayrollRow {
  const d = rules.roundToDecimals;
  const hoursPerDay = Math.max(1, rules.hoursPerDay);
  const workingDaysPerMonth = Math.max(1, rules.workingDaysPerMonth);
  const periodsPerMonth = getPeriodsPerMonth(rules.payFrequency);

  let derivedDailyRate = 0;
  let derivedHourlyRate = 0;
  let basicPay = 0;

  if (rules.payBasis === 'daily') {
    derivedDailyRate = input.rate;
    derivedHourlyRate = input.rate / hoursPerDay;
    basicPay = input.rate * input.daysWorked;
  } else if (rules.payBasis === 'hourly') {
    derivedHourlyRate = input.rate;
    derivedDailyRate = input.rate * hoursPerDay;
    const effectiveHours =
      input.hoursWorked > 0
        ? input.hoursWorked
        : input.daysWorked * hoursPerDay;
    basicPay = input.rate * effectiveHours;
  } else {
    // monthly fixed salary divided by pay frequency
    derivedDailyRate = input.rate / workingDaysPerMonth;
    derivedHourlyRate = derivedDailyRate / hoursPerDay;
    basicPay = input.rate / periodsPerMonth;
  }

  const overtimePay = roundMoney(
    input.overtimeHours * derivedHourlyRate * rules.overtimeMultiplier,
    d
  );
  const restDayPay = roundMoney(
    input.restDayHours * derivedHourlyRate * rules.restDayMultiplier,
    d
  );
  const holidayPay = roundMoney(
    input.holidayHours * derivedHourlyRate * rules.holidayMultiplier,
    d
  );
  const nightDiffPay = roundMoney(
    input.nightDiffHours * derivedHourlyRate * (rules.nightDiffPercent / 100),
    d
  );
  const allowancesPay = roundMoney(input.allowances, d);
  const bonusPay = roundMoney(input.bonus, d);
  basicPay = roundMoney(basicPay, d);

  const lateDeduction = rules.autoLateDeduction
    ? roundMoney((input.lateMinutes / 60) * derivedHourlyRate, d)
    : 0;
  // For daily/hourly basis where worked days already reflect absences, only auto-deduct on monthly basis
  // unless user explicitly enables it — here we apply absent deduction when monthly OR when absent days are explicitly tracked on monthly salary.
  const absentDeduction =
    rules.autoAbsentDeduction && rules.payBasis === 'monthly'
      ? roundMoney(input.absentDays * derivedDailyRate, d)
      : 0;

  const grossPay = roundMoney(
    Math.max(
      0,
      basicPay +
        overtimePay +
        restDayPay +
        holidayPay +
        nightDiffPay +
        allowancesPay +
        bonusPay -
        lateDeduction -
        absentDeduction
    ),
    d
  );

  // Statutory & custom deduction rules
  const statutoryDeductions: ComputedDeductionItem[] = [];
  let statutoryTotal = 0;
  let totalEmployerContributions = 0;

  for (const rule of rules.deductionRules) {
    if (!rule.enabled) continue;
    let amount = 0;
    let employerAmount = 0;

    if (rule.type === 'fixed') {
      amount = rule.value;
    } else if (rule.type === 'percent_gross') {
      amount = grossPay * (rule.value / 100);
      if (rule.employerSharePercent) {
        employerAmount = grossPay * (rule.employerSharePercent / 100);
      }
    } else {
      amount = basicPay * (rule.value / 100);
      if (rule.employerSharePercent) {
        employerAmount = basicPay * (rule.employerSharePercent / 100);
      }
    }

    if (rule.floor !== null && rule.floor !== undefined && amount < rule.floor && grossPay > 0) {
      amount = rule.floor;
    }
    if (rule.cap !== null && rule.cap !== undefined && amount > rule.cap) {
      amount = rule.cap;
    }

    amount = roundMoney(Math.max(0, amount), d);
    employerAmount = roundMoney(Math.max(0, employerAmount), d);

    statutoryDeductions.push({
      id: rule.id,
      name: rule.name,
      amount,
      employerAmount,
    });
    statutoryTotal += amount;
    totalEmployerContributions += employerAmount;
  }

  statutoryTotal = roundMoney(statutoryTotal, d);
  totalEmployerContributions = roundMoney(totalEmployerContributions, d);

  const taxableIncome = roundMoney(
    Math.max(0, grossPay - statutoryTotal - allowancesPay),
    d
  );

  let withholdingTax = 0;
  if (rules.taxMode === 'flat') {
    withholdingTax = roundMoney(taxableIncome * (rules.flatTaxPercent / 100), d);
  } else if (rules.taxMode === 'column') {
    withholdingTax = roundMoney(Math.max(0, input.taxColumn), d);
  } else if (rules.taxMode === 'progressive') {
    withholdingTax = roundMoney(
      computeProgressiveTax(taxableIncome, rules.taxBrackets),
      d
    );
  }

  const cashAdvanceDeduction = roundMoney(Math.max(0, input.cashAdvance), d);
  const otherDeductionAmount = roundMoney(Math.max(0, input.otherDeductions), d);

  const totalDeductions = roundMoney(
    statutoryTotal + withholdingTax + cashAdvanceDeduction + otherDeductionAmount,
    d
  );
  const netPay = roundMoney(grossPay - totalDeductions, d);

  const warnings: string[] = [];
  if (input.rate <= 0) warnings.push('Missing or zero pay rate');
  if (
    rules.payBasis === 'daily' &&
    input.daysWorked <= 0 &&
    input.hoursWorked <= 0
  ) {
    warnings.push('No days worked');
  }
  if (rules.payBasis === 'hourly' && input.hoursWorked <= 0 && input.daysWorked <= 0) {
    warnings.push('No hours worked');
  }
  if (netPay < 0) warnings.push('Negative net pay (deductions exceed gross)');

  return {
    input,
    derivedDailyRate: roundMoney(derivedDailyRate, d),
    derivedHourlyRate: roundMoney(derivedHourlyRate, d),
    basicPay,
    overtimePay,
    restDayPay,
    holidayPay,
    nightDiffPay,
    allowancesPay,
    bonusPay,
    grossPay,
    lateDeduction,
    absentDeduction,
    taxableIncome,
    withholdingTax,
    statutoryDeductions,
    statutoryTotal,
    cashAdvanceDeduction,
    otherDeductionAmount,
    totalDeductions,
    netPay,
    totalEmployerContributions,
    warnings,
  };
}

export function computePayrollTotals(rows: ComputedPayrollRow[]): PayrollTotals {
  return rows.reduce<PayrollTotals>(
    (acc, r) => ({
      employeeCount: acc.employeeCount + 1,
      totalBasicPay: roundMoney(acc.totalBasicPay + r.basicPay),
      totalOvertimePay: roundMoney(acc.totalOvertimePay + r.overtimePay),
      totalRestDayPay: roundMoney(acc.totalRestDayPay + r.restDayPay),
      totalHolidayPay: roundMoney(acc.totalHolidayPay + r.holidayPay),
      totalNightDiffPay: roundMoney(acc.totalNightDiffPay + r.nightDiffPay),
      totalAllowances: roundMoney(acc.totalAllowances + r.allowancesPay),
      totalBonus: roundMoney(acc.totalBonus + r.bonusPay),
      totalGrossPay: roundMoney(acc.totalGrossPay + r.grossPay),
      totalLateDeduction: roundMoney(acc.totalLateDeduction + r.lateDeduction),
      totalAbsentDeduction: roundMoney(acc.totalAbsentDeduction + r.absentDeduction),
      totalStatutory: roundMoney(acc.totalStatutory + r.statutoryTotal),
      totalTax: roundMoney(acc.totalTax + r.withholdingTax),
      totalCashAdvance: roundMoney(acc.totalCashAdvance + r.cashAdvanceDeduction),
      totalOtherDeductions: roundMoney(acc.totalOtherDeductions + r.otherDeductionAmount),
      totalDeductions: roundMoney(acc.totalDeductions + r.totalDeductions),
      totalNetPay: roundMoney(acc.totalNetPay + r.netPay),
      totalEmployerContributions: roundMoney(
        acc.totalEmployerContributions + r.totalEmployerContributions
      ),
      warningCount: acc.warningCount + (r.warnings.length > 0 ? 1 : 0),
    }),
    {
      employeeCount: 0,
      totalBasicPay: 0,
      totalOvertimePay: 0,
      totalRestDayPay: 0,
      totalHolidayPay: 0,
      totalNightDiffPay: 0,
      totalAllowances: 0,
      totalBonus: 0,
      totalGrossPay: 0,
      totalLateDeduction: 0,
      totalAbsentDeduction: 0,
      totalStatutory: 0,
      totalTax: 0,
      totalCashAdvance: 0,
      totalOtherDeductions: 0,
      totalDeductions: 0,
      totalNetPay: 0,
      totalEmployerContributions: 0,
      warningCount: 0,
    }
  );
}
