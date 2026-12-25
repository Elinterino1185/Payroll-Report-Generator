import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import {
  ComputedPayrollRow,
  ImportedWorkbook,
  PayrollRules,
  PayrollTotals,
  RowOverride,
} from '../types/payroll';
import { formatMoney, formatNumber } from '../utils/payrollEngine';

interface PayrollGridViewProps {
  workbook: ImportedWorkbook;
  rows: ComputedPayrollRow[];
  totals: PayrollTotals;
  rules: PayrollRules;
  overrides: Record<number, RowOverride>;
  onOverrideCell: (rowIndex: number, field: string, value: number | string) => void;
  onResetOverrides: () => void;
  onOpenPayslip: (rowIndex: number) => void;
  onExportExcel: () => void;
  onExportCSV: () => void;
  onTriggerUpload: () => void;
  onNavigateImport: () => void;
  onGenerateScript: () => void;
}

type ColumnViewMode = 'summary' | 'earnings' | 'deductions' | 'all';
type SortField = 'name' | 'department' | 'grossPay' | 'totalDeductions' | 'netPay';

interface EditingCell {
  rowIndex: number;
  field: string;
  draft: string;
}

export function PayrollGridView({
  workbook,
  rows,
  totals,
  rules,
  overrides,
  onOverrideCell,
  onResetOverrides,
  onOpenPayslip,
  onExportExcel,
  onExportCSV,
  onTriggerUpload,
  onNavigateImport,
  onGenerateScript,
}: PayrollGridViewProps) {
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const [viewMode, setViewMode] = useState<ColumnViewMode>('summary');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [editing, setEditing] = useState<EditingCell | null>(null);

  const departments = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.input.department && r.input.department !== '—') {
        set.add(r.input.department);
      }
    });
    return Array.from(set).sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (onlyWarnings && r.warnings.length === 0) return false;
      if (departmentFilter !== 'all' && r.input.department !== departmentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.input.employeeName.toLowerCase().includes(q) ||
        r.input.employeeId.toLowerCase().includes(q) ||
        r.input.department.toLowerCase().includes(q) ||
        r.input.role.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.input.employeeName.localeCompare(b.input.employeeName);
      } else if (sortField === 'department') {
        cmp = a.input.department.localeCompare(b.input.department);
      } else {
        cmp = a[sortField] - b[sortField];
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [rows, search, departmentFilter, onlyWarnings, sortField, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name' || field === 'department');
    }
  };

  const commitEdit = () => {
    if (!editing) return;
    const numericVal = Number(editing.draft.replace(/[$,₱€£,\s]/g, ''));
    if (Number.isFinite(numericVal)) {
      onOverrideCell(editing.rowIndex, editing.field, numericVal);
    }
    setEditing(null);
  };

  const overrideCount = Object.keys(overrides).reduce(
    (sum, k) => sum + Object.keys(overrides[Number(k)] || {}).length,
    0
  );

  const money = (v: number) => formatMoney(v, rules.currency, rules.roundToDecimals);

  const renderEditableNumber = (
    row: ComputedPayrollRow,
    field: keyof ComputedPayrollRow['input'],
    value: number,
    isCurrency = false
  ) => {
    const isEditing =
      editing && editing.rowIndex === row.input.rowIndex && editing.field === field;
    const isOverridden =
      overrides[row.input.rowIndex] &&
      field in overrides[row.input.rowIndex];

    if (isEditing) {
      return (
        <input
          type="text"
          autoFocus
          value={editing.draft}
          onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitEdit();
            if (e.key === 'Escape') setEditing(null);
          }}
          className="w-20 rounded border border-teal-600 bg-white px-1.5 py-0.5 text-right font-mono text-xs text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        />
      );
    }

    return (
      <button
        type="button"
        onClick={() =>
          setEditing({
            rowIndex: row.input.rowIndex,
            field,
            draft: String(value),
          })
        }
        title="Click to edit value"
        className={`group inline-flex items-center justify-end gap-1 rounded px-1 py-0.5 font-mono text-xs tabular-nums transition-colors hover:bg-slate-100 ${
          isOverridden ? 'font-semibold text-teal-800 underline decoration-dotted' : 'text-slate-700'
        }`}
      >
        <span>{isCurrency ? money(value) : formatNumber(value)}</span>
        <Pencil className="h-2.5 w-2.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100" />
      </button>
    );
  };

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-400" strokeWidth={1.5} />
        <h2 className="mt-4 text-lg font-semibold text-slate-900">No payroll rows loaded</h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
          Upload your Excel (.xlsx, .xls) or CSV workbook to inspect columns, compute pay, and generate a matching automation script.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            Upload Excel File
          </button>
          <button
            type="button"
            onClick={onNavigateImport}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Paste from Spreadsheet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Source File Strip */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-4 lg:flex-row lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-medium text-slate-800">
              {workbook.isSample ? 'Sample Workbook' : 'Uploaded Workbook'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate font-mono text-slate-700">{workbook.fileName}</span>
            <span aria-hidden="true">·</span>
            <span>Sheet: {workbook.activeSheetName}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{rules.payBasis} basis</span>
            <span aria-hidden="true">·</span>
            <span>{rules.periodLabel}</span>
          </div>
          {workbook.isSample && (
            <p className="mt-1 text-sm text-slate-600">
              Previewing sample payroll data. Drop your own Excel file anywhere on this window or click Upload Excel to build a script from your exact columns.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Excel
          </button>
          <button
            type="button"
            onClick={onNavigateImport}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Map Columns
          </button>
          <button
            type="button"
            onClick={onGenerateScript}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Generate Script
          </button>
        </div>
      </div>

      {/* Single-elevation 4-column Summary KPI Row */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Total Net Pay</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-teal-800 tabular-nums">
            {money(totals.totalNetPay)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {totals.employeeCount} employees · {rules.currency}
          </div>
        </div>
        <div className="border-t border-slate-200 px-5 py-4 sm:border-t-0 sm:border-l lg:border-l-0">
          <div className="text-xs font-medium text-slate-500">Total Gross Pay</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {money(totals.totalGrossPay)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            OT &amp; premiums: {money(totals.totalOvertimePay + totals.totalRestDayPay + totals.totalHolidayPay + totals.totalNightDiffPay)}
          </div>
        </div>
        <div className="border-t border-slate-200 px-5 py-4 lg:border-t-0">
          <div className="text-xs font-medium text-slate-500">Total Deductions</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {money(totals.totalDeductions)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Tax: {money(totals.totalTax)} · Statutory: {money(totals.totalStatutory)}
          </div>
        </div>
        <div className="border-t border-slate-200 px-5 py-4 sm:border-l lg:border-t-0 lg:border-l-0">
          <div className="text-xs font-medium text-slate-500">Employer Contributions</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {money(totals.totalEmployerContributions)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Total payroll cost: {money(totals.totalGrossPay + totals.totalEmployerContributions)}
          </div>
        </div>
      </div>

      {/* Data Grid Card */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {/* Table Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee or ID..."
                className="w-56 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>

            {departments.length > 0 && (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                aria-label="Filter by department"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              >
                <option value="all">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            )}

            {totals.warningCount > 0 && (
              <button
                type="button"
                onClick={() => setOnlyWarnings((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  onlyWarnings
                    ? 'border-amber-600 bg-amber-50 text-amber-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                {totals.warningCount} Check{totals.warningCount === 1 ? '' : 's'}
              </button>
            )}

            {overrideCount > 0 && (
              <button
                type="button"
                onClick={onResetOverrides}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset {overrideCount} Edit{overrideCount === 1 ? '' : 's'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Segmented Column View Switcher */}
            <div className="inline-flex items-center rounded-md bg-slate-100 p-0.5">
              {(
                [
                  { id: 'summary', label: 'Summary' },
                  { id: 'earnings', label: 'Earnings' },
                  { id: 'deductions', label: 'Deductions' },
                  { id: 'all', label: 'All' },
                ] as { id: ColumnViewMode; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onExportCSV}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={onExportExcel}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export Excel
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable High-Density Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                <th className="sticky left-0 z-10 bg-slate-50/95 px-4 py-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Employee
                    <ArrowUpDown className="h-3 w-3 text-slate-400" />
                  </button>
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('department')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Dept
                    <ArrowUpDown className="h-3 w-3 text-slate-400" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Rate</th>
                {rules.payBasis === 'daily' && (
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Days</th>
                )}
                {rules.payBasis === 'hourly' && (
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Hours</th>
                )}

                {(viewMode === 'summary' || viewMode === 'earnings' || viewMode === 'all') && (
                  <>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Basic</th>
                    {(viewMode === 'earnings' || viewMode === 'all') && (
                      <>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">OT Hrs</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">OT Pay</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">RD + Hol</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">Night Diff</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">Allow.</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">Bonus</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">Late (min)</th>
                      </>
                    )}
                    {viewMode === 'summary' && (
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">OT / Extra</th>
                    )}
                  </>
                )}

                <th className="px-3 py-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('grossPay')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Gross Pay
                    <ArrowUpDown className="h-3 w-3 text-slate-400" />
                  </button>
                </th>

                {(viewMode === 'deductions' || viewMode === 'all') && (
                  <>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Statutory</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Tax</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Cash Adv.</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Other Ded.</th>
                  </>
                )}

                <th className="px-3 py-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('totalDeductions')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Deductions
                    <ArrowUpDown className="h-3 w-3 text-slate-400" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('netPay')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Net Pay
                    <ArrowUpDown className="h-3 w-3 text-slate-400" />
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Payslip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.map((row) => {
                const extras =
                  row.overtimePay +
                  row.restDayPay +
                  row.holidayPay +
                  row.nightDiffPay +
                  row.allowancesPay +
                  row.bonusPay;
                return (
                  <tr
                    key={row.input.rowIndex}
                    className="transition-colors hover:bg-slate-50/90"
                  >
                    <td className="sticky left-0 z-10 bg-white px-4 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div>
                          <div className="font-medium text-slate-900">
                            {row.input.employeeName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {row.input.employeeId}
                            {row.warnings.length > 0 && (
                              <span className="ml-2 font-sans text-amber-700" title={row.warnings.join('; ')}>
                                · {row.warnings[0]}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                      {row.input.department}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {renderEditableNumber(row, 'rate', row.input.rate, true)}
                    </td>
                    {rules.payBasis === 'daily' && (
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {renderEditableNumber(row, 'daysWorked', row.input.daysWorked)}
                      </td>
                    )}
                    {rules.payBasis === 'hourly' && (
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {renderEditableNumber(row, 'hoursWorked', row.input.hoursWorked)}
                      </td>
                    )}

                    {(viewMode === 'summary' || viewMode === 'earnings' || viewMode === 'all') && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-800 tabular-nums whitespace-nowrap">
                          {money(row.basicPay)}
                        </td>
                        {(viewMode === 'earnings' || viewMode === 'all') && (
                          <>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {renderEditableNumber(row, 'overtimeHours', row.input.overtimeHours)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {money(row.overtimePay)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {money(row.restDayPay + row.holidayPay)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {money(row.nightDiffPay)}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {renderEditableNumber(row, 'allowances', row.input.allowances, true)}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {renderEditableNumber(row, 'bonus', row.input.bonus, true)}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {renderEditableNumber(row, 'lateMinutes', row.input.lateMinutes)}
                            </td>
                          </>
                        )}
                        {viewMode === 'summary' && (
                          <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {money(extras)}
                          </td>
                        )}
                      </>
                    )}

                    <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {money(row.grossPay)}
                    </td>

                    {(viewMode === 'deductions' || viewMode === 'all') && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {money(row.statutoryTotal)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {money(row.withholdingTax)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {renderEditableNumber(row, 'cashAdvance', row.input.cashAdvance, true)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {renderEditableNumber(row, 'otherDeductions', row.input.otherDeductions, true)}
                        </td>
                      </>
                    )}

                    <td className="px-3 py-2.5 text-right font-mono text-rose-700 tabular-nums whitespace-nowrap">
                      {row.totalDeductions > 0 ? `-${money(row.totalDeductions)}` : money(0)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        row.netPay < 0 ? 'text-rose-700' : 'text-teal-800'
                      }`}
                    >
                      {money(row.netPay)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenPayslip(row.input.rowIndex)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-teal-800"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredRows.length === 0 && (
                <tr>
                  <td
                    colSpan={16}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No employees match your current filter.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-xs text-slate-900">
                <td className="sticky left-0 z-10 bg-slate-50 px-4 py-3 whitespace-nowrap">
                  Totals ({filteredRows.length} shown)
                </td>
                <td className="px-3 py-3" />
                <td className="px-3 py-3" />
                {(rules.payBasis === 'daily' || rules.payBasis === 'hourly') && (
                  <td className="px-3 py-3" />
                )}
                {(viewMode === 'summary' || viewMode === 'earnings' || viewMode === 'all') && (
                  <>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(filteredRows.reduce((s, r) => s + r.basicPay, 0))}
                    </td>
                    {(viewMode === 'earnings' || viewMode === 'all') && (
                      <>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatNumber(filteredRows.reduce((s, r) => s + r.input.overtimeHours, 0))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {money(filteredRows.reduce((s, r) => s + r.overtimePay, 0))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {money(filteredRows.reduce((s, r) => s + r.restDayPay + r.holidayPay, 0))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {money(filteredRows.reduce((s, r) => s + r.nightDiffPay, 0))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {money(filteredRows.reduce((s, r) => s + r.allowancesPay, 0))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {money(filteredRows.reduce((s, r) => s + r.bonusPay, 0))}
                        </td>
                        <td className="px-3 py-3" />
                      </>
                    )}
                    {viewMode === 'summary' && (
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {money(
                          filteredRows.reduce(
                            (s, r) =>
                              s +
                              r.overtimePay +
                              r.restDayPay +
                              r.holidayPay +
                              r.nightDiffPay +
                              r.allowancesPay +
                              r.bonusPay,
                            0
                          )
                        )}
                      </td>
                    )}
                  </>
                )}
                <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                  {money(filteredRows.reduce((s, r) => s + r.grossPay, 0))}
                </td>
                {(viewMode === 'deductions' || viewMode === 'all') && (
                  <>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(filteredRows.reduce((s, r) => s + r.statutoryTotal, 0))}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(filteredRows.reduce((s, r) => s + r.withholdingTax, 0))}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(filteredRows.reduce((s, r) => s + r.cashAdvanceDeduction, 0))}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(filteredRows.reduce((s, r) => s + r.otherDeductionAmount, 0))}
                    </td>
                  </>
                )}
                <td className="px-3 py-3 text-right font-mono text-rose-700 tabular-nums whitespace-nowrap">
                  -{money(filteredRows.reduce((s, r) => s + r.totalDeductions, 0))}
                </td>
                <td className="px-3 py-3 text-right font-mono text-teal-800 tabular-nums whitespace-nowrap">
                  {money(filteredRows.reduce((s, r) => s + r.netPay, 0))}
                </td>
                <td className="px-3 py-3" />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/40 px-5 py-2.5 text-xs text-slate-500">
          Click any numeric cell (Rate, Days/Hours, OT Hours, Allowances, Bonus, Late, Cash Advance, Other Deductions) to adjust values inline.
        </div>
      </div>
    </div>
  );
}
