import { Plus, Trash2 } from 'lucide-react';
import { CURRENCY_META, RULE_PRESETS } from '../data/presets';
import {
  CurrencyCode,
  DeductionRule,
  PayBasis,
  PayFrequency,
  PayrollRules,
  TaxBracket,
  TaxMode,
} from '../types/payroll';

interface RulesViewProps {
  rules: PayrollRules;
  onUpdateRules: (updater: (prev: PayrollRules) => PayrollRules) => void;
  onApplyPreset: (presetId: string) => void;
}

export function RulesView({
  rules,
  onUpdateRules,
  onApplyPreset,
}: RulesViewProps) {
  const updateField = <K extends keyof PayrollRules>(key: K, value: PayrollRules[K]) => {
    onUpdateRules((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddDeduction = () => {
    const newRule: DeductionRule = {
      id: `custom_${Date.now()}`,
      name: 'Custom Deduction',
      enabled: true,
      type: 'percent_gross',
      value: 2,
      cap: null,
      floor: null,
      employerSharePercent: 0,
    };
    onUpdateRules((prev) => ({
      ...prev,
      deductionRules: [...prev.deductionRules, newRule],
    }));
  };

  const handleUpdateDeduction = (
    id: string,
    patch: Partial<DeductionRule>
  ) => {
    onUpdateRules((prev) => ({
      ...prev,
      deductionRules: prev.deductionRules.map((d) =>
        d.id === id ? { ...d, ...patch } : d
      ),
    }));
  };

  const handleRemoveDeduction = (id: string) => {
    onUpdateRules((prev) => ({
      ...prev,
      deductionRules: prev.deductionRules.filter((d) => d.id !== id),
    }));
  };

  const handleAddBracket = () => {
    const lastMax = rules.taxBrackets[rules.taxBrackets.length - 1]?.max ?? 0;
    const newBracket: TaxBracket = {
      min: lastMax,
      max: null,
      baseTax: 0,
      rate: 15,
    };
    onUpdateRules((prev) => ({
      ...prev,
      taxBrackets: [...prev.taxBrackets, newBracket],
    }));
  };

  const handleUpdateBracket = (index: number, patch: Partial<TaxBracket>) => {
    onUpdateRules((prev) => ({
      ...prev,
      taxBrackets: prev.taxBrackets.map((b, i) =>
        i === index ? { ...b, ...patch } : b
      ),
    }));
  };

  const handleRemoveBracket = (index: number) => {
    onUpdateRules((prev) => ({
      ...prev,
      taxBrackets: prev.taxBrackets.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Presets */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3">
          <h2 className="text-base font-semibold text-slate-900">Quick Payroll Presets</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Start with a common regional structure, then tailor any rate, multiplier, or deduction below.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {RULE_PRESETS.map((preset) => {
            const active = rules.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset.id)}
                className={`rounded-md border px-4 py-3 text-left transition-colors ${
                  active
                    ? 'border-teal-700 bg-teal-50/70'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">{preset.label}</div>
                <div className="mt-1 text-xs text-slate-600">{preset.summary}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* General & Schedule Settings */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Company &amp; Pay Basis</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="rule-company" className="block text-xs font-medium text-slate-600">
              Company Name (for payslips &amp; exports)
            </label>
            <input
              id="rule-company"
              type="text"
              value={rules.companyName}
              onChange={(e) => updateField('companyName', e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rule-period" className="block text-xs font-medium text-slate-600">
              Pay Period Label
            </label>
            <input
              id="rule-period"
              type="text"
              value={rules.periodLabel}
              onChange={(e) => updateField('periodLabel', e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          <div>
            <label htmlFor="rule-currency" className="block text-xs font-medium text-slate-600">
              Currency
            </label>
            <select
              id="rule-currency"
              value={rules.currency}
              onChange={(e) => updateField('currency', e.target.value as CurrencyCode)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            >
              {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {code} ({CURRENCY_META[code].symbol}) — {CURRENCY_META[code].name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rule-basis" className="block text-xs font-medium text-slate-600">
              Pay Rate Basis
            </label>
            <select
              id="rule-basis"
              value={rules.payBasis}
              onChange={(e) => updateField('payBasis', e.target.value as PayBasis)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            >
              <option value="daily">Daily Rate (Rate × Days)</option>
              <option value="hourly">Hourly Rate (Rate × Hours)</option>
              <option value="monthly">Monthly Fixed (Salary ÷ Periods)</option>
            </select>
          </div>

          <div>
            <label htmlFor="rule-frequency" className="block text-xs font-medium text-slate-600">
              Pay Frequency
            </label>
            <select
              id="rule-frequency"
              value={rules.payFrequency}
              onChange={(e) => updateField('payFrequency', e.target.value as PayFrequency)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            >
              <option value="weekly">Weekly (4× / month)</option>
              <option value="biweekly">Bi-Weekly (2× / month)</option>
              <option value="semimonthly">Semi-Monthly (2× / month)</option>
              <option value="monthly">Monthly (1× / month)</option>
            </select>
          </div>

          <div>
            <label htmlFor="rule-decimals" className="block text-xs font-medium text-slate-600">
              Rounding Decimals
            </label>
            <select
              id="rule-decimals"
              value={rules.roundToDecimals}
              onChange={(e) => updateField('roundToDecimals', Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            >
              <option value={2}>2 decimals (0.00)</option>
              <option value={0}>Whole numbers (0)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Overtime, Premiums & Attendance */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Overtime &amp; Time Multipliers</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="block text-xs font-medium text-slate-600">Work Days / Month</label>
            <input
              type="number"
              min={1}
              max={31}
              step={1}
              value={rules.workingDaysPerMonth}
              onChange={(e) => updateField('workingDaysPerMonth', Number(e.target.value) || 22)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Hours / Day</label>
            <input
              type="number"
              min={1}
              max={24}
              step={0.5}
              value={rules.hoursPerDay}
              onChange={(e) => updateField('hoursPerDay', Number(e.target.value) || 8)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Overtime (×)</label>
            <input
              type="number"
              min={0}
              step={0.05}
              value={rules.overtimeMultiplier}
              onChange={(e) => updateField('overtimeMultiplier', Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Rest Day (×)</label>
            <input
              type="number"
              min={0}
              step={0.05}
              value={rules.restDayMultiplier}
              onChange={(e) => updateField('restDayMultiplier', Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Holiday (×)</label>
            <input
              type="number"
              min={0}
              step={0.05}
              value={rules.holidayMultiplier}
              onChange={(e) => updateField('holidayMultiplier', Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Night Diff (%)</label>
            <input
              type="number"
              min={0}
              step={1}
              value={rules.nightDiffPercent}
              onChange={(e) => updateField('nightDiffPercent', Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-6 border-t border-slate-100 pt-4 text-sm text-slate-700">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={rules.autoLateDeduction}
              onChange={(e) => updateField('autoLateDeduction', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Deduct late / undertime minutes automatically from hourly rate</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={rules.autoAbsentDeduction}
              onChange={(e) => updateField('autoAbsentDeduction', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Deduct absent days automatically (applies to monthly fixed salary)</span>
          </label>
        </div>
      </div>

      {/* Statutory & Custom Deductions */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Statutory &amp; Custom Deductions</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Configure recurring contributions such as Social Security, Medicare, SSS, PhilHealth, Pag-IBIG, or union dues.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddDeduction}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Deduction Rule
          </button>
        </div>

        {rules.deductionRules.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            No statutory deductions configured. Click Add Deduction Rule to include recurring contributions.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="px-4 py-2.5">Active</th>
                  <th className="px-3 py-2.5">Deduction Name</th>
                  <th className="px-3 py-2.5">Calculation Type</th>
                  <th className="px-3 py-2.5 text-right">Value (% or flat)</th>
                  <th className="px-3 py-2.5 text-right">Min Floor</th>
                  <th className="px-3 py-2.5 text-right">Max Cap</th>
                  <th className="px-3 py-2.5 text-right">Employer %</th>
                  <th className="px-4 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.deductionRules.map((ded) => (
                  <tr key={ded.id}>
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={ded.enabled}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, { enabled: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={ded.name}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, { name: e.target.value })
                        }
                        className="w-44 rounded border border-slate-300 px-2 py-1 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={ded.type}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, {
                            type: e.target.value as DeductionRule['type'],
                          })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                      >
                        <option value="percent_gross">% of Gross Pay</option>
                        <option value="percent_basic">% of Basic Pay</option>
                        <option value="fixed">Fixed Amount</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        step="0.05"
                        value={ded.value}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, { value: Number(e.target.value) })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono tabular-nums focus:border-teal-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        step="1"
                        placeholder="—"
                        value={ded.floor ?? ''}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, {
                            floor: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono tabular-nums focus:border-teal-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        step="1"
                        placeholder="—"
                        value={ded.cap ?? ''}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, {
                            cap: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono tabular-nums focus:border-teal-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        step="0.05"
                        value={ded.employerSharePercent ?? 0}
                        onChange={(e) =>
                          handleUpdateDeduction(ded.id, {
                            employerSharePercent: Number(e.target.value),
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono tabular-nums focus:border-teal-600 focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveDeduction(ded.id)}
                        title="Remove deduction rule"
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Withholding Tax Configuration */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Withholding Tax</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Taxable income is calculated as Gross Pay minus enabled statutory deductions and allowances.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center rounded-md bg-slate-100 p-0.5">
            {(
              [
                { id: 'none', label: 'None' },
                { id: 'flat', label: 'Flat %' },
                { id: 'progressive', label: 'Brackets' },
                { id: 'column', label: 'From Sheet' },
              ] as { id: TaxMode; label: string }[]
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => updateField('taxMode', mode.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  rules.taxMode === mode.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {rules.taxMode === 'flat' && (
          <div className="mt-4 max-w-xs">
            <label htmlFor="flat-tax-pct" className="block text-xs font-medium text-slate-600">
              Flat Withholding Tax Rate (%)
            </label>
            <input
              id="flat-tax-pct"
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={rules.flatTaxPercent}
              onChange={(e) => updateField('flatTaxPercent', Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
        )}

        {rules.taxMode === 'column' && (
          <p className="mt-4 text-sm text-slate-600">
            Using the <span className="font-medium text-slate-900">Tax (From Sheet)</span> column mapped in Import &amp; Map. Any unmapped tax column defaults to 0.
          </p>
        )}

        {rules.taxMode === 'progressive' && (
          <div className="mt-4 space-y-3">
            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2">Min Taxable ({rules.currency})</th>
                    <th className="px-3 py-2">Max Taxable ({rules.currency})</th>
                    <th className="px-3 py-2">Base Tax ({rules.currency})</th>
                    <th className="px-3 py-2">Marginal Rate (%)</th>
                    <th className="px-3 py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rules.taxBrackets.map((b, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          value={b.min}
                          onChange={(e) => handleUpdateBracket(i, { min: Number(e.target.value) })}
                          className="w-28 rounded border border-slate-300 px-2 py-1 font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          placeholder="No limit"
                          value={b.max ?? ''}
                          onChange={(e) =>
                            handleUpdateBracket(i, {
                              max: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-28 rounded border border-slate-300 px-2 py-1 font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.01"
                          value={b.baseTax}
                          onChange={(e) => handleUpdateBracket(i, { baseTax: Number(e.target.value) })}
                          className="w-28 rounded border border-slate-300 px-2 py-1 font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.5"
                          value={b.rate}
                          onChange={(e) => handleUpdateBracket(i, { rate: Number(e.target.value) })}
                          className="w-20 rounded border border-slate-300 px-2 py-1 font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveBracket(i)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={handleAddBracket}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Tax Bracket
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
