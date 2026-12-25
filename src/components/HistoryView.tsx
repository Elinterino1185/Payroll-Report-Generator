import { useState } from 'react';
import { FolderOpen, Save, Trash2 } from 'lucide-react';
import { PayrollRules, PayrollTotals, SavedPayrollSnapshot } from '../types/payroll';
import { formatMoney } from '../utils/payrollEngine';

interface HistoryViewProps {
  snapshots: SavedPayrollSnapshot[];
  currentTotals: PayrollTotals;
  currentRules: PayrollRules;
  currentFileName: string;
  onSaveSnapshot: (label: string) => void;
  onLoadSnapshot: (id: string) => void;
  onDeleteSnapshot: (id: string) => void;
}

export function HistoryView({
  snapshots,
  currentTotals,
  currentRules,
  currentFileName,
  onSaveSnapshot,
  onLoadSnapshot,
  onDeleteSnapshot,
}: HistoryViewProps) {
  const [label, setLabel] = useState(
    `${currentRules.periodLabel} (${currentTotals.employeeCount} staff)`
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = label.trim() || `${currentRules.periodLabel} Run`;
    onSaveSnapshot(trimmed);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Save Current Payroll Run</h2>
        <p className="mt-0.5 text-sm text-slate-600">
          Snapshots store the workbook data, column mapping, and pay rules in your browser so you can reopen past periods anytime.
        </p>

        <form onSubmit={handleSave} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="snapshot-label" className="block text-xs font-medium text-slate-600">
              Run Label
            </label>
            <input
              id="snapshot-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., Dec 1–15 Payroll Final"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <button
            type="submit"
            disabled={currentTotals.employeeCount === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="h-4 w-4" />
            Save Snapshot
          </button>
        </form>
        <div className="mt-3 text-xs text-slate-500 tabular-nums">
          Current draft: <span className="font-mono text-slate-700">{currentFileName}</span> ·{' '}
          {currentTotals.employeeCount} employees · Net total{' '}
          {formatMoney(currentTotals.totalNetPay, currentRules.currency, currentRules.roundToDecimals)}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Saved Runs ({snapshots.length})
          </h3>
        </div>
        {snapshots.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">
            No saved payroll snapshots yet. Save your active run above to keep a local archive.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="px-5 py-2.5">Label</th>
                  <th className="px-3 py-2.5">Source File</th>
                  <th className="px-3 py-2.5 text-right">Employees</th>
                  <th className="px-3 py-2.5 text-right">Gross Pay</th>
                  <th className="px-3 py-2.5 text-right">Net Pay</th>
                  <th className="px-3 py-2.5">Saved</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshots.map((snap) => (
                  <tr key={snap.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {snap.label}
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                      {snap.fileName}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {snap.employeeCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatMoney(snap.totalGrossPay, snap.currency)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-teal-800 tabular-nums whitespace-nowrap">
                      {formatMoney(snap.totalNetPay, snap.currency)}
                    </td>
                    <td className="px-3 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(snap.savedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadSnapshot(snap.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FolderOpen className="h-3 w-3" />
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSnapshot(snap.id)}
                          title="Delete snapshot"
                          className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
