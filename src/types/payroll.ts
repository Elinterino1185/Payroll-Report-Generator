export type AppSection = 'payroll' | 'import' | 'rules' | 'payslips' | 'script' | 'history';

export type PayBasis = 'daily' | 'hourly' | 'monthly';

export type PayFrequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';

export type TaxMode = 'none' | 'flat' | 'column' | 'progressive';

export type CurrencyCode = 'USD' | 'PHP' | 'EUR' | 'GBP' | 'SGD' | 'AUD' | 'JPY';

export type ScriptLanguage = 'python' | 'apps_script' | 'nodejs' | 'excel_formulas';

export type RawCellValue = string | number | boolean | null | undefined;

export type RawRow = RawCellValue[];

export interface DetectedFormula {
  columnLetter: string;
  header: string;
  cellRef: string;
  formula: string;
}

export interface WorkbookSheetData {
  name: string;
  rows: RawRow[];
  formulas?: DetectedFormula[];
}

export interface ImportedWorkbook {
  fileName: string;
  fileSizeBytes: number;
  importedAt: string;
  isSample: boolean;
  sheets: WorkbookSheetData[];
  activeSheetName: string;
  headerRowIndex: number; // 0-based index into sheet.rows
}

export type PayrollFieldKey =
  | 'employeeId'
  | 'employeeName'
  | 'department'
  | 'role'
  | 'rate'
  | 'daysWorked'
  | 'hoursWorked'
  | 'overtimeHours'
  | 'restDayHours'
  | 'holidayHours'
  | 'nightDiffHours'
  | 'lateMinutes'
  | 'absentDays'
  | 'allowances'
  | 'bonus'
  | 'otherDeductions'
  | 'cashAdvance'
  | 'taxColumn';

export type ColumnMapping = Record<PayrollFieldKey, number | null>;

export interface FieldDefinition {
  key: PayrollFieldKey;
  label: string;
  description: string;
  group: 'identity' | 'earnings' | 'attendance' | 'deductions';
  required?: boolean;
  aliases: string[];
}

export interface DeductionRule {
  id: string;
  name: string;
  enabled: boolean;
  type: 'percent_gross' | 'percent_basic' | 'fixed';
  value: number;
  cap?: number | null; // Optional maximum deduction per period
  floor?: number | null; // Optional minimum deduction per period
  employerSharePercent?: number;
}

export interface TaxBracket {
  min: number;
  max: number | null; // null means no upper limit
  baseTax: number;
  rate: number; // decimal percent (e.g. 15 = 15%)
}

export interface PayrollRules {
  presetId: string;
  companyName: string;
  periodLabel: string;
  currency: CurrencyCode;
  payBasis: PayBasis;
  payFrequency: PayFrequency;
  workingDaysPerMonth: number;
  hoursPerDay: number;
  overtimeMultiplier: number;
  restDayMultiplier: number;
  holidayMultiplier: number;
  nightDiffPercent: number; // e.g. 10 means +10% of hourly rate per night hour
  autoLateDeduction: boolean;
  autoAbsentDeduction: boolean;
  taxMode: TaxMode;
  flatTaxPercent: number;
  taxBrackets: TaxBracket[];
  roundToDecimals: number;
  deductionRules: DeductionRule[];
}

export interface ComputedDeductionItem {
  id: string;
  name: string;
  amount: number;
  employerAmount: number;
}

export interface EmployeePayrollInput {
  rowIndex: number; // 0-based index relative to data rows (after header)
  sourceRowNumber: number; // 1-based Excel row number
  employeeId: string;
  employeeName: string;
  department: string;
  role: string;
  rate: number;
  daysWorked: number;
  hoursWorked: number;
  overtimeHours: number;
  restDayHours: number;
  holidayHours: number;
  nightDiffHours: number;
  lateMinutes: number;
  absentDays: number;
  allowances: number;
  bonus: number;
  otherDeductions: number;
  cashAdvance: number;
  taxColumn: number;
  extraColumns: Record<string, string | number>;
}

export interface ComputedPayrollRow {
  input: EmployeePayrollInput;
  derivedDailyRate: number;
  derivedHourlyRate: number;
  basicPay: number;
  overtimePay: number;
  restDayPay: number;
  holidayPay: number;
  nightDiffPay: number;
  allowancesPay: number;
  bonusPay: number;
  grossPay: number;
  lateDeduction: number;
  absentDeduction: number;
  taxableIncome: number;
  withholdingTax: number;
  statutoryDeductions: ComputedDeductionItem[];
  statutoryTotal: number;
  cashAdvanceDeduction: number;
  otherDeductionAmount: number;
  totalDeductions: number;
  netPay: number;
  totalEmployerContributions: number;
  warnings: string[];
}

export interface PayrollTotals {
  employeeCount: number;
  totalBasicPay: number;
  totalOvertimePay: number;
  totalRestDayPay: number;
  totalHolidayPay: number;
  totalNightDiffPay: number;
  totalAllowances: number;
  totalBonus: number;
  totalGrossPay: number;
  totalLateDeduction: number;
  totalAbsentDeduction: number;
  totalStatutory: number;
  totalTax: number;
  totalCashAdvance: number;
  totalOtherDeductions: number;
  totalDeductions: number;
  totalNetPay: number;
  totalEmployerContributions: number;
  warningCount: number;
}

export interface SavedPayrollSnapshot {
  id: string;
  savedAt: string;
  label: string;
  fileName: string;
  sheetName: string;
  currency: CurrencyCode;
  employeeCount: number;
  totalGrossPay: number;
  totalDeductions: number;
  totalNetPay: number;
  rules: PayrollRules;
  mapping: ColumnMapping;
  workbook: ImportedWorkbook;
}

export interface RowOverride {
  [field: string]: number | string;
}
