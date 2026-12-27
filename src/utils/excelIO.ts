import * as XLSX from 'xlsx';
import {
  ComputedPayrollRow,
  DetectedFormula,
  ImportedWorkbook,
  PayrollRules,
  PayrollTotals,
  RawRow,
  WorkbookSheetData,
} from '../types/payroll';
import { columnIndexToLetter, detectHeaderRowIndex } from './payrollEngine';

export async function parseSpreadsheetFile(file: File): Promise<ImportedWorkbook> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Spreadsheet file is too large (maximum 15 MB).');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true, cellFormula: true, raw: true });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('The uploaded file contains no readable worksheets.');
  }

  const sheets: WorkbookSheetData[] = wb.SheetNames.map((sheetName) => {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: true,
    });
    // Convert Date objects into clean ISO date strings
    const normalizedRows: RawRow[] = rows.map((row) =>
      row.map((cell) => {
        if (cell instanceof Date && !isNaN(cell.getTime())) {
          return cell.toISOString().slice(0, 10);
        }
        if (
          typeof cell === 'string' ||
          typeof cell === 'number' ||
          typeof cell === 'boolean' ||
          cell === null ||
          cell === undefined
        ) {
          return cell;
        }
        return String(cell);
      })
    );

    // Extract one representative formula per column so users can inspect/share exact Excel logic
    const formulas: DetectedFormula[] = [];
    const seenCols = new Set<number>();
    const detectedHeaderIdx = detectHeaderRowIndex(normalizedRows);
    const headerRow = normalizedRows[detectedHeaderIdx] || [];
    const refRange = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null;
    if (refRange) {
      const maxRow = Math.min(refRange.e.r, refRange.s.r + 40);
      for (let r = refRange.s.r; r <= maxRow; r++) {
        for (let c = refRange.s.c; c <= refRange.e.c; c++) {
          if (seenCols.has(c)) continue;
          const cellAddr = XLSX.utils.encode_cell({ r, c });
          const cellObj = ws[cellAddr] as XLSX.CellObject | undefined;
          if (cellObj && cellObj.f) {
            seenCols.add(c);
            const colLetter = columnIndexToLetter(c);
            const hdrRaw = headerRow[c];
            formulas.push({
              columnLetter: colLetter,
              header: hdrRaw !== undefined && hdrRaw !== null && String(hdrRaw).trim() !== ''
                ? String(hdrRaw).trim()
                : `Column ${colLetter}`,
              cellRef: cellAddr,
              formula: `=${cellObj.f}`,
            });
          }
        }
      }
    }

    return {
      name: sheetName,
      rows: normalizedRows,
      formulas,
    };
  });

  // Pick the sheet with the most rows as default active sheet
  let activeSheet = sheets[0];
  for (const s of sheets) {
    if (s.rows.length > activeSheet.rows.length) {
      activeSheet = s;
    }
  }

  const headerRowIndex = detectHeaderRowIndex(activeSheet.rows);

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    importedAt: new Date().toISOString(),
    isSample: false,
    sheets,
    activeSheetName: activeSheet.name,
    headerRowIndex,
  };
}

export function parsePastedSpreadsheet(rawText: string, label = 'Pasted_Payroll.xlsx'): ImportedWorkbook {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('Please paste at least a header row and one data row.');
  }

  // Detect delimiter: tab (from Excel/Sheets) preferred, otherwise comma or semicolon
  const firstLine = lines[0];
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;

  let delimiter = '\t';
  if (tabCount === 0 && commaCount >= semiCount && commaCount > 0) {
    delimiter = ',';
  } else if (tabCount === 0 && semiCount > commaCount) {
    delimiter = ';';
  }

  const parseDelimitedLine = (line: string): string[] => {
    if (delimiter === '\t') {
      return line.split('\t').map((cell) => cell.trim());
    }
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const rows: RawRow[] = lines.map((line) => parseDelimitedLine(line));
  const headerRowIndex = detectHeaderRowIndex(rows);

  return {
    fileName: label,
    fileSizeBytes: new Blob([rawText]).size,
    importedAt: new Date().toISOString(),
    isSample: false,
    sheets: [{ name: 'Pasted Sheet', rows }],
    activeSheetName: 'Pasted Sheet',
    headerRowIndex,
  };
}

export function exportPayrollExcel(
  rows: ComputedPayrollRow[],
  totals: PayrollTotals,
  rules: PayrollRules,
  sourceFileName: string
): void {
  const wb = XLSX.utils.book_new();
  const activeStatutoryNames = rules.deductionRules
    .filter((d) => d.enabled)
    .map((d) => d.name);

  // Sheet 1: Payroll Summary
  const summaryHeaders = [
    'Employee ID',
    'Employee Name',
    'Department',
    'Position',
    `Base Rate (${rules.currency})`,
    'Days Worked',
    'Hours Worked',
    'Basic Pay',
    'OT Pay',
    'Rest Day Pay',
    'Holiday Pay',
    'Night Diff Pay',
    'Allowances',
    'Bonus',
    'Late Deduction',
    'Absent Deduction',
    'Gross Pay',
    ...activeStatutoryNames,
    'Withholding Tax',
    'Cash Advance / Loan',
    'Other Deductions',
    'Total Deductions',
    'Net Pay',
    'Employer Share',
  ];

  const summaryData: (string | number)[][] = [
    [`${rules.companyName} — Payroll Register`],
    [`Pay Period: ${rules.periodLabel}`, `Currency: ${rules.currency}`, `Basis: ${rules.payBasis}`, `Source: ${sourceFileName}`],
    [],
    summaryHeaders,
    ...rows.map((r) => [
      r.input.employeeId,
      r.input.employeeName,
      r.input.department,
      r.input.role,
      r.input.rate,
      r.input.daysWorked,
      r.input.hoursWorked,
      r.basicPay,
      r.overtimePay,
      r.restDayPay,
      r.holidayPay,
      r.nightDiffPay,
      r.allowancesPay,
      r.bonusPay,
      r.lateDeduction,
      r.absentDeduction,
      r.grossPay,
      ...activeStatutoryNames.map(
        (name) => r.statutoryDeductions.find((d) => d.name === name)?.amount ?? 0
      ),
      r.withholdingTax,
      r.cashAdvanceDeduction,
      r.otherDeductionAmount,
      r.totalDeductions,
      r.netPay,
      r.totalEmployerContributions,
    ]),
    [
      'TOTAL',
      `${totals.employeeCount} Employees`,
      '',
      '',
      '',
      '',
      '',
      totals.totalBasicPay,
      totals.totalOvertimePay,
      totals.totalRestDayPay,
      totals.totalHolidayPay,
      totals.totalNightDiffPay,
      totals.totalAllowances,
      totals.totalBonus,
      totals.totalLateDeduction,
      totals.totalAbsentDeduction,
      totals.totalGrossPay,
      ...activeStatutoryNames.map((name) =>
        rows.reduce(
          (sum, r) =>
            sum +
            (r.statutoryDeductions.find((d) => d.name === name)?.amount ?? 0),
          0
        )
      ),
      totals.totalTax,
      totals.totalCashAdvance,
      totals.totalOtherDeductions,
      totals.totalDeductions,
      totals.totalNetPay,
      totals.totalEmployerContributions,
    ],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary['!cols'] = summaryHeaders.map((h, i) => ({
    wch: i === 1 ? 24 : Math.max(13, Math.min(24, h.length + 3)),
  }));
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Payroll Summary');

  // Sheet 2: Rules & Configuration Audit
  const rulesRows: (string | number)[][] = [
    ['Setting', 'Value'],
    ['Company Name', rules.companyName],
    ['Pay Period', rules.periodLabel],
    ['Currency', rules.currency],
    ['Pay Basis', rules.payBasis],
    ['Pay Frequency', rules.payFrequency],
    ['Working Days / Month', rules.workingDaysPerMonth],
    ['Hours / Day', rules.hoursPerDay],
    ['Overtime Multiplier', rules.overtimeMultiplier],
    ['Rest Day Multiplier', rules.restDayMultiplier],
    ['Holiday Multiplier', rules.holidayMultiplier],
    ['Night Differential (%)', rules.nightDiffPercent],
    ['Auto Late Deduction', rules.autoLateDeduction ? 'Yes' : 'No'],
    ['Auto Absent Deduction (Monthly)', rules.autoAbsentDeduction ? 'Yes' : 'No'],
    ['Tax Mode', rules.taxMode],
    ['Flat Tax (%)', rules.flatTaxPercent],
    [],
    ['Deduction Rule', 'Enabled', 'Type', 'Rate / Amount', 'Cap', 'Floor', 'Employer %'],
    ...rules.deductionRules.map((d) => [
      d.name,
      d.enabled ? 'Yes' : 'No',
      d.type,
      d.value,
      d.cap ?? '',
      d.floor ?? '',
      d.employerSharePercent ?? 0,
    ]),
  ];
  const wsRules = XLSX.utils.aoa_to_sheet(rulesRows);
  wsRules['!cols'] = [{ wch: 30 }, { wch: 22 }, { wch: 18 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsRules, 'Rules & Rates');

  // Sheet 3: Bank Payout Register
  const bankRows: (string | number)[][] = [
    ['Employee ID', 'Employee Name', 'Department', 'Gross Pay', 'Total Deductions', 'Net Pay'],
    ...rows.map((r) => [
      r.input.employeeId,
      r.input.employeeName,
      r.input.department,
      r.grossPay,
      r.totalDeductions,
      r.netPay,
    ]),
    ['TOTAL', `${totals.employeeCount} Employees`, '', totals.totalGrossPay, totals.totalDeductions, totals.totalNetPay],
  ];
  const wsBank = XLSX.utils.aoa_to_sheet(bankRows);
  wsBank['!cols'] = [{ wch: 14 }, { wch: 24 }, { wch: 18 }, { wch: 14 }, { wch: 16 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsBank, 'Bank Payout');

  const safeSlug = rules.periodLabel
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  XLSX.writeFile(wb, `Payroll_Output_${safeSlug || 'Report'}.xlsx`);
}

export function exportPayrollCSV(
  rows: ComputedPayrollRow[],
  rules: PayrollRules
): void {
  const headers = [
    'Employee ID',
    'Employee Name',
    'Department',
    'Position',
    'Base Rate',
    'Days Worked',
    'Hours Worked',
    'Basic Pay',
    'OT Pay',
    'Rest Day Pay',
    'Holiday Pay',
    'Night Diff Pay',
    'Allowances',
    'Bonus',
    'Late Deduction',
    'Absent Deduction',
    'Gross Pay',
    'Statutory Deductions',
    'Withholding Tax',
    'Cash Advance',
    'Other Deductions',
    'Total Deductions',
    'Net Pay',
  ];

  const escape = (val: string | number) => {
    let str = String(val);
    if (typeof val === 'string' && /^[=+\-@\t\r]/.test(str) && !/^-?\d+(?:\.\d+)?$/.test(str.trim())) {
      str = `'${str}`;
    }
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const csvLines = [
    headers.map(escape).join(','),
    ...rows.map((r) =>
      [
        r.input.employeeId,
        r.input.employeeName,
        r.input.department,
        r.input.role,
        r.input.rate,
        r.input.daysWorked,
        r.input.hoursWorked,
        r.basicPay,
        r.overtimePay,
        r.restDayPay,
        r.holidayPay,
        r.nightDiffPay,
        r.allowancesPay,
        r.bonusPay,
        r.lateDeduction,
        r.absentDeduction,
        r.grossPay,
        r.statutoryTotal,
        r.withholdingTax,
        r.cashAdvanceDeduction,
        r.otherDeductionAmount,
        r.totalDeductions,
        r.netPay,
      ]
        .map(escape)
        .join(',')
    ),
  ];

  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeSlug = rules.periodLabel
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  link.download = `Payroll_Output_${safeSlug || 'Report'}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadBlankTemplate(rules: PayrollRules): void {
  const wb = XLSX.utils.book_new();
  const headers = [
    'Employee ID',
    'Employee Name',
    'Department',
    'Position',
    rules.payBasis === 'daily'
      ? 'Daily Rate'
      : rules.payBasis === 'hourly'
      ? 'Hourly Rate'
      : 'Monthly Salary',
    'Days Worked',
    'Hours Worked',
    'OT Hours',
    'Rest Day Hours',
    'Holiday Hours',
    'Night Diff Hours',
    'Late Mins',
    'Absent Days',
    'Allowances',
    'Bonus',
    'Cash Advance',
    'Other Deductions',
  ];
  const sampleRow = [
    'EMP-001',
    'Jane Doe',
    'Operations',
    'Associate',
    rules.payBasis === 'monthly' ? 3600 : rules.payBasis === 'daily' ? 650 : 28.5,
    10,
    80,
    4,
    0,
    0,
    0,
    0,
    0,
    100,
    0,
    0,
    0,
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 3) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Payroll Input');
  XLSX.writeFile(wb, `Payroll_Template_${rules.payBasis}_${rules.currency}.xlsx`);
}

export function buildTemplateSchemaText(
  workbook: ImportedWorkbook,
  maskValues = true
): string {
  const lines: string[] = [];
  lines.push(`File: ${workbook.fileName}`);
  lines.push(`Sheets (${workbook.sheets.length}): ${workbook.sheets.map((s) => s.name).join(', ')}`);
  lines.push('');

  for (const sheet of workbook.sheets) {
    const headerIdx =
      sheet.name === workbook.activeSheetName
        ? workbook.headerRowIndex
        : detectHeaderRowIndex(sheet.rows);
    const headerRow = sheet.rows[headerIdx] || [];
    const dataRows = sheet.rows.slice(headerIdx + 1, headerIdx + 3);
    let maxCols = headerRow.length;
    dataRows.forEach((r) => {
      if (r.length > maxCols) maxCols = r.length;
    });

    lines.push(`=== Sheet: "${sheet.name}" (${sheet.rows.length} rows, Header Row #${headerIdx + 1}) ===`);
    lines.push('Columns:');
    for (let c = 0; c < maxCols; c++) {
      const letter = columnIndexToLetter(c);
      const rawHeader = headerRow[c];
      const headerLabel =
        rawHeader !== undefined && rawHeader !== null && String(rawHeader).trim() !== ''
          ? String(rawHeader).trim()
          : `(blank)`;
      const sampleRaw = dataRows[0]?.[c];
      const sampleType =
        sampleRaw === undefined || sampleRaw === null || sampleRaw === ''
          ? 'empty'
          : typeof sampleRaw === 'number'
          ? 'number'
          : /^\d{4}-\d{2}-\d{2}$/.test(String(sampleRaw))
          ? 'date'
          : 'text';
      const samplePreview = maskValues
        ? sampleType
        : `${sampleType}: ${String(sampleRaw ?? '').slice(0, 30)}`;
      lines.push(`  ${letter}: ${headerLabel} [${samplePreview}]`);
    }

    if (sheet.formulas && sheet.formulas.length > 0) {
      lines.push('Detected Formulas:');
      sheet.formulas.forEach((f) => {
        lines.push(`  ${f.cellRef} (${f.header}): ${f.formula}`);
      });
    } else {
      lines.push('Detected Formulas: none');
    }

    if (!maskValues && headerIdx > 0) {
      lines.push('Top Rows Above Header:');
      sheet.rows.slice(0, headerIdx).forEach((r, i) => {
        const text = r.filter((c) => c !== '' && c !== null && c !== undefined).join(' | ');
        if (text) lines.push(`  Row ${i + 1}: ${text.slice(0, 120)}`);
      });
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
