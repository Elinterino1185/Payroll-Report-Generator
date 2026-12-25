import { useState } from 'react';
import { Printer } from 'lucide-react';
import { ComputedPayrollRow, PayrollRules } from '../types/payroll';
import { formatMoney, formatNumber } from '../utils/payrollEngine';

interface PayslipsViewProps {
  rows: ComputedPayrollRow[];
  rules: PayrollRules;
  selectedRowIndex: number;
  onSelectRow: (rowIndex: number) => void;
}

function PayslipDocument({
  row,
  rules,
}: {
  row: ComputedPayrollRow;
  rules: PayrollRules;
}) {
  const money = (v: number) => formatMoney(v, rules.currency, rules.roundToDecimals);
  const earningsLines: { label: string; detail: string; amount: number }[] = [
    {
      label: 'Basic Pay',
      detail:
        rules.payBasis === 'daily'
          ? `${formatNumber(row.input.daysWorked)} days × ${money(row.input.rate)}`
          : rules.payBasis === 'hourly'
          ? `${formatNumber(
              row.input.hoursWorked > 0
                ? row.input.hoursWorked
                : row.input.daysWorked * rules.hoursPerDay
            )} hrs × ${money(row.input.rate)}`
          : `Monthly salary (${money(row.input.rate)})`,
      amount: row.basicPay,
    },
  ];

  if (row.overtimePay > 0) {
    earningsLines.push({
      label: 'Overtime Pay',
      detail: `${formatNumber(row.input.overtimeHours)} hrs × ${rules.overtimeMultiplier}×`,
      amount: row.overtimePay,
    });
  }
  if (row.restDayPay > 0) {
    earningsLines.push({
      label: 'Rest Day Pay',
      detail: `${formatNumber(row.input.restDayHours)} hrs × ${rules.restDayMultiplier}×`,
      amount: row.restDayPay,
    });
  }
  if (row.holidayPay > 0) {
    earningsLines.push({
      label: 'Holiday Pay',
      detail: `${formatNumber(row.input.holidayHours)} hrs × ${rules.holidayMultiplier}×`,
      amount: row.holidayPay,
    });
  }
  if (row.nightDiffPay > 0) {
    earningsLines.push({
      label: 'Night Differential',
      detail: `${formatNumber(row.input.nightDiffHours)} hrs × +${rules.nightDiffPercent}%`,
      amount: row.nightDiffPay,
    });
  }
  if (row.allowancesPay > 0) {
    earningsLines.push({
      label: 'Allowances',
      detail: 'Non-taxable / stipend',
      amount: row.allowancesPay,
    });
  }
  if (row.bonusPay > 0) {
    earningsLines.push({
      label: 'Bonus / Incentives',
      detail: 'Period adjustment',
      amount: row.bonusPay,
    });
  }
  if (row.lateDeduction > 0) {
    earningsLines.push({
      label: 'Late / Undertime',
      detail: `${formatNumber(row.input.lateMinutes)} min deducted`,
      amount: -row.lateDeduction,
    });
  }
  if (row.absentDeduction > 0) {
    earningsLines.push({
      label: 'Unpaid Absences',
      detail: `${formatNumber(row.input.absentDays)} day(s) deducted`,
      amount: -row.absentDeduction,
    });
  }

  const deductionLines: { label: string; detail: string; amount: number }[] = [];
  row.statutoryDeductions.forEach((d) => {
    deductionLines.push({
      label: d.name,
      detail: d.employerAmount > 0 ? `ER share: ${money(d.employerAmount)}` : 'Employee share',
      amount: d.amount,
    });
  });
  if (row.withholdingTax > 0 || rules.taxMode !== 'none') {
    deductionLines.push({
      label: 'Withholding Tax',
      detail: `Taxable: ${money(row.taxableIncome)}`,
      amount: row.withholdingTax,
    });
  }
  if (row.cashAdvanceDeduction > 0) {
    deductionLines.push({
      label: 'Cash Advance / Loan',
      detail: 'Scheduled repayment',
      amount: row.cashAdvanceDeduction,
    });
  }
  if (row.otherDeductionAmount > 0) {
    deductionLines.push({
      label: 'Other Deductions',
      detail: 'From spreadsheet',
      amount: row.otherDeductionAmount,
    });
  }

  return (
    <div className="print-avoid-break rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-start">
        <div>
          <div className="text-lg font-bold tracking-tight text-slate-900">
            {rules.companyName}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Employee Payslip · {rules.periodLabel}
          </div>
        </div>
        <div className="sm:text-right">
          <div className="text-xs text-slate-500">Net Pay</div>
          <div className="font-mono text-2xl font-semibold text-teal-800 tabular-nums">
            {money(row.netPay)}
          </div>
        </div>
      </div>

      {/* Employee Details */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-200 py-4 text-xs sm:grid-cols-4">
        <div>
          <div className="text-slate-500">Employee Name</div>
          <div className="mt-0.5 font-semibold text-slate-900">{row.input.employeeName}</div>
        </div>
        <div>
          <div className="text-slate-500">Employee ID</div>
          <div className="mt-0.5 font-mono font-medium text-slate-900">{row.input.employeeId}</div>
        </div>
        <div>
          <div className="text-slate-500">Department</div>
          <div className="mt-0.5 font-medium text-slate-900">{row.input.department}</div>
        </div>
        <div>
          <div className="text-slate-500">Position</div>
          <div className="mt-0.5 font-medium text-slate-900">{row.input.role}</div>
        </div>
      </div>

      {/* Earnings & Deductions Columns */}
      <div className="grid grid-cols-1 gap-8 py-5 md:grid-cols-2">
        <div>
          <h3 className="border-b border-slate-200 pb-2 text-xs font-semibold text-slate-700">
            Earnings &amp; Adjustments
          </h3>
          <div className="divide-y divide-slate-100">
            {earningsLines.map((item, idx) => (
              <div key={idx} className="flex items-start justify-between gap-3 py-2 text-xs">
                <div>
                  <div className="font-medium text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.detail}</div>
                </div>
                <div
                  className={`font-mono tabular-nums whitespace-nowrap ${
                    item.amount < 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {money(item.amount)}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs font-semibold text-slate-900">
            <span>Gross Pay</span>
            <span className="font-mono tabular-nums">{money(row.grossPay)}</span>
          </div>
        </div>

        <div>
          <h3 className="border-b border-slate-200 pb-2 text-xs font-semibold text-slate-700">
            Deductions
          </h3>
          {deductionLines.length === 0 ? (
            <div className="py-4 text-xs text-slate-500">No deductions for this period.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {deductionLines.map((item, idx) => (
                <div key={idx} className="flex items-start justify-between gap-3 py-2 text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.detail}</div>
                  </div>
                  <div className="font-mono text-rose-700 tabular-nums whitespace-nowrap">
                    {money(item.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs font-semibold text-slate-900">
            <span>Total Deductions</span>
            <span className="font-mono text-rose-700 tabular-nums">
              -{money(row.totalDeductions)}
            </span>
          </div>
        </div>
      </div>

      {/* Net Summary Strip */}
      <div className="flex flex-col justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500 sm:flex-row sm:items-center">
        <div>
          Daily rate: <span className="font-mono tabular-nums text-slate-700">{money(row.derivedDailyRate)}</span>
          {' · '}
          Hourly rate: <span className="font-mono tabular-nums text-slate-700">{money(row.derivedHourlyRate)}</span>
        </div>
        <div className="text-sm font-semibold text-slate-900">
          Net Take-Home Pay:{' '}
          <span className="font-mono text-teal-800 tabular-nums">{money(row.netPay)}</span>
        </div>
      </div>
    </div>
  );
}

export function PayslipsView({
  rows,
  rules,
  selectedRowIndex,
  onSelectRow,
}: PayslipsViewProps) {
  const [printAllMode, setPrintAllMode] = useState(false);

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-600">
        Import a payroll spreadsheet to preview and print individual employee payslips.
      </div>
    );
  }

  const activeRow =
    rows.find((r) => r.input.rowIndex === selectedRowIndex) || rows[0];

  const handlePrintAll = () => {
    setPrintAllMode(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintAllMode(false), 300);
    }, 80);
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Printable Payslips</h2>
          <p className="text-xs text-slate-500">
            Select an employee to review line-item earnings, deductions, and net take-home pay.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Current
          </button>
          <button
            type="button"
            onClick={handlePrintAll}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print All ({rows.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Employee selector list */}
        <div className="no-print max-h-[640px] overflow-y-auto rounded-lg border border-slate-200 bg-white lg:col-span-4 xl:col-span-3">
          <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">
            Employees ({rows.length})
          </div>
          <div className="divide-y divide-slate-100">
            {rows.map((r) => {
              const selected = r.input.rowIndex === activeRow.input.rowIndex;
              return (
                <button
                  key={r.input.rowIndex}
                  type="button"
                  onClick={() => onSelectRow(r.input.rowIndex)}
                  className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors ${
                    selected
                      ? 'bg-teal-50/80 text-teal-950'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">{r.input.employeeName}</div>
                    <div className="truncate text-[11px] text-slate-500">
                      {r.input.employeeId} · {r.input.department}
                    </div>
                  </div>
                  <div className="font-mono text-xs font-medium tabular-nums shrink-0">
                    {formatMoney(r.netPay, rules.currency, rules.roundToDecimals)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Payslip preview */}
        <div className="lg:col-span-8 xl:col-span-9">
          {!printAllMode ? (
            <PayslipDocument row={activeRow} rules={rules} />
          ) : (
            <div className="space-y-6">
              {rows.map((r, i) => (
                <div
                  key={r.input.rowIndex}
                  className={i < rows.length - 1 ? 'print-page-break' : ''}
                >
                  <PayslipDocument row={r} rules={rules} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
