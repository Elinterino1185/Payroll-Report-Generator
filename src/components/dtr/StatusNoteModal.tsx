import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  ComputedEmployeeSummary,
  PersonnelStatusAction,
  PersonnelStatusNote,
} from '../../types/dtr';
import { MONTH_NAMES } from '../../utils/dtrEngine';

interface StatusNoteModalProps {
  open: boolean;
  summary: ComputedEmployeeSummary | null;
  onClose: () => void;
  onSave: (employeeId: string, note: PersonnelStatusNote | undefined) => void;
}

const ACTION_PRESETS: {
  value: PersonnelStatusAction;
  label: string;
  detailLabel: string;
  detailPlaceholder: string;
  defaultMerge: 'div_ded' | 'cause_div_ded';
}[] = [
  {
    value: 'transferred',
    label: 'Transferred to...',
    detailLabel: 'Receiving School / Office',
    detailPlaceholder: 'e.g., Nabua National High School',
    defaultMerge: 'div_ded',
  },
  {
    value: 'deployed_out',
    label: 'Deployed out to...',
    detailLabel: 'Station / School Deployed To',
    detailPlaceholder: 'e.g., Sta. Cruz NHS',
    defaultMerge: 'div_ded',
  },
  {
    value: 'deployed_in',
    label: 'Deployed in from...',
    detailLabel: 'Originating School / Station',
    detailPlaceholder: 'e.g., San Isidro NHS',
    defaultMerge: 'div_ded',
  },
  {
    value: 'reassigned',
    label: 'Reassigned to...',
    detailLabel: 'New School / Assignment',
    detailPlaceholder: 'e.g., Pili National High School',
    defaultMerge: 'div_ded',
  },
  {
    value: 'promoted',
    label: 'Promoted as...',
    detailLabel: 'New Position Title',
    detailPlaceholder: 'e.g., Principal I',
    defaultMerge: 'cause_div_ded',
  },
  {
    value: 'resigned',
    label: 'Resigned',
    detailLabel: 'Additional Details (optional)',
    detailPlaceholder: 'e.g., Per DepEd Special Order No. ...',
    defaultMerge: 'div_ded',
  },
  {
    value: 'retired',
    label: 'Retired',
    detailLabel: 'Retirement Type / Details (optional)',
    detailPlaceholder: 'e.g., Optional / Compulsory retirement',
    defaultMerge: 'div_ded',
  },
  {
    value: 'deceased',
    label: 'Deceased',
    detailLabel: 'Additional Details (optional)',
    detailPlaceholder: 'e.g., Last day of service ...',
    defaultMerge: 'div_ded',
  },
  {
    value: 'custom',
    label: 'Custom status / note',
    detailLabel: 'Specifics (optional)',
    detailPlaceholder: 'Enter specifics below',
    defaultMerge: 'div_ded',
  },
];

function formatDateReadable(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate.trim();
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return isoDate.trim();
  return `${MONTH_NAMES[monthIdx]} ${day}, ${year}`;
}

function buildStatusPhrase(
  type: PersonnelStatusAction,
  detail: string,
  effectiveDate: string
): string {
  const cleanDetail = detail.trim();
  const dateText = effectiveDate.trim() ? formatDateReadable(effectiveDate.trim()) : '';
  const effSuffix = dateText ? `, effective ${dateText}` : '';

  switch (type) {
    case 'transferred':
      return `Transferred to ${cleanDetail || '___'}${effSuffix}`;
    case 'deployed_out':
      return `Deployed out to ${cleanDetail || '___'}${effSuffix}`;
    case 'deployed_in':
      return `Deployed in from ${cleanDetail || '___'}${effSuffix}`;
    case 'reassigned':
      return `Reassigned to ${cleanDetail || '___'}${effSuffix}`;
    case 'promoted':
      return `Promoted as ${cleanDetail || '___'}${dateText ? `, ${dateText}` : ''}`;
    case 'resigned':
      return `Resigned${cleanDetail ? ` (${cleanDetail})` : ''}${effSuffix}`;
    case 'retired':
      return `Retired${cleanDetail ? ` — ${cleanDetail}` : ''}${effSuffix}`;
    case 'deceased':
      return `Deceased${dateText ? ` (${dateText})` : ''}${cleanDetail ? ` — ${cleanDetail}` : ''}`;
    case 'custom':
      return cleanDetail;
    default:
      return '';
  }
}

export function StatusNoteModal({
  open,
  summary,
  onClose,
  onSave,
}: StatusNoteModalProps) {
  const [actionType, setActionType] = useState<PersonnelStatusAction>('transferred');
  const [detail, setDetail] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [text, setText] = useState('');
  const [textManuallyEdited, setTextManuallyEdited] = useState(false);
  const [mergeSpan, setMergeSpan] = useState<'div_ded' | 'cause_div_ded'>('div_ded');
  const [remarksOverride, setRemarksOverride] = useState('');

  useEffect(() => {
    if (!open || !summary) return;
    const existing = summary.statusNote;
    if (existing && existing.type !== 'none') {
      setActionType(existing.type);
      setDetail(existing.detail || '');
      setEffectiveDate(existing.effectiveDate || '');
      setText(existing.text || '');
      setMergeSpan(existing.mergeSpan || 'div_ded');
      setRemarksOverride(existing.remarksOverride || '');
      setTextManuallyEdited(true);
    } else {
      setActionType('transferred');
      setDetail('');
      setEffectiveDate('');
      setText(buildStatusPhrase('transferred', '', ''));
      setMergeSpan('div_ded');
      setRemarksOverride('With Full Pay');
      setTextManuallyEdited(false);
    }
  }, [open, summary]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !summary) return null;

  const activePreset =
    ACTION_PRESETS.find((p) => p.value === actionType) || ACTION_PRESETS[0];

  const handleTypeChange = (nextType: PersonnelStatusAction) => {
    const preset = ACTION_PRESETS.find((p) => p.value === nextType);
    setActionType(nextType);
    if (preset) {
      setMergeSpan(preset.defaultMerge);
    }
    setTextManuallyEdited(false);
    setText(buildStatusPhrase(nextType, detail, effectiveDate));
  };

  const handleDetailChange = (nextDetail: string) => {
    setDetail(nextDetail);
    if (!textManuallyEdited) {
      setText(buildStatusPhrase(actionType, nextDetail, effectiveDate));
    }
  };

  const handleDateChange = (nextDate: string) => {
    setEffectiveDate(nextDate);
    if (!textManuallyEdited) {
      setText(buildStatusPhrase(actionType, detail, nextDate));
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    onSave(summary.employee.id, {
      type: actionType,
      detail: detail.trim(),
      effectiveDate: effectiveDate.trim(),
      text: cleaned,
      mergeSpan,
      remarksOverride: remarksOverride.trim() || undefined,
    });
    onClose();
  };

  const handleClear = () => {
    onSave(summary.employee.id, undefined);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-note-modal-title"
      className="no-print fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-5 py-4">
          <div className="min-w-0">
            <h3
              id="status-note-modal-title"
              className="text-base font-bold text-[var(--app-ink)]"
            >
              MPWRS Status &amp; Specifics
            </h3>
            <p className="mt-0.5 truncate text-xs text-[var(--app-ink-secondary)]">
              {summary.employee.name} · {summary.employee.positionTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <div>
            <label
              htmlFor="status-action-type"
              className="block font-semibold text-[var(--app-ink-secondary)]"
            >
              Personnel Action / Status
            </label>
            <select
              id="status-action-type"
              value={actionType}
              onChange={(e) => handleTypeChange(e.target.value as PersonnelStatusAction)}
              className="mt-1.5 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
            >
              {ACTION_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="status-detail"
                className="block font-semibold text-[var(--app-ink-secondary)]"
              >
                {activePreset.detailLabel}
              </label>
              <input
                id="status-detail"
                type="text"
                value={detail}
                onChange={(e) => handleDetailChange(e.target.value)}
                placeholder={activePreset.detailPlaceholder}
                className="mt-1.5 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="status-effective-date"
                className="block font-semibold text-[var(--app-ink-secondary)]"
              >
                Effective Date (optional)
              </label>
              <input
                id="status-effective-date"
                type="date"
                value={effectiveDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="status-merged-text"
                className="block font-semibold text-[var(--app-ink-secondary)]"
              >
                Exact Text in Merged Cell
              </label>
              {textManuallyEdited && (
                <button
                  type="button"
                  onClick={() => {
                    setTextManuallyEdited(false);
                    setText(buildStatusPhrase(actionType, detail, effectiveDate));
                  }}
                  className="text-[11px] font-medium text-teal-700 hover:underline dark:text-[#7fd4b8]"
                >
                  Auto-fill phrase
                </button>
              )}
            </div>
            <textarea
              id="status-merged-text"
              rows={2}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setTextManuallyEdited(true);
              }}
              placeholder="e.g., Transferred to Nabua NHS, effective November 1, 2026"
              className="mt-1.5 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
            />
          </div>

          <div>
            <div className="font-semibold text-[var(--app-ink-secondary)]">
              Merge Columns
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors ${
                  mergeSpan === 'div_ded'
                    ? 'border-teal-600 bg-teal-50/70 text-[var(--app-ink)] dark:border-teal-500 dark:bg-[#193028]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)]'
                }`}
              >
                <input
                  type="radio"
                  name="mergeSpan"
                  value="div_ded"
                  checked={mergeSpan === 'div_ded'}
                  onChange={() => setMergeSpan('div_ded')}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="block font-semibold text-[var(--app-ink)]">
                    Division Action + Deductions
                  </span>
                  <span className="text-[11px] text-[var(--app-ink-muted)]">
                    Keeps Cause separate (2 columns merged)
                  </span>
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors ${
                  mergeSpan === 'cause_div_ded'
                    ? 'border-teal-600 bg-teal-50/70 text-[var(--app-ink)] dark:border-teal-500 dark:bg-[#193028]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)]'
                }`}
              >
                <input
                  type="radio"
                  name="mergeSpan"
                  value="cause_div_ded"
                  checked={mergeSpan === 'cause_div_ded'}
                  onChange={() => setMergeSpan('cause_div_ded')}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="block font-semibold text-[var(--app-ink)]">
                    Cause + Division Action + Deductions
                  </span>
                  <span className="text-[11px] text-[var(--app-ink-muted)]">
                    Wide full-row note (3 columns merged)
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div>
            <label
              htmlFor="status-remarks-override"
              className="block font-semibold text-[var(--app-ink-secondary)]"
            >
              Remarks Column (optional)
            </label>
            <input
              id="status-remarks-override"
              list="mpwrs-remarks-presets"
              type="text"
              value={remarksOverride}
              onChange={(e) => setRemarksOverride(e.target.value)}
              placeholder="With Full Pay"
              className="mt-1.5 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
            />
            <datalist id="mpwrs-remarks-presets">
              <option value="With Full Pay" />
              <option value="Hold Salary" />
              <option value="With Deduction" />
              <option value="Dropped from Payroll" />
              <option value="For Final Pay" />
            </datalist>
          </div>

          {/* Live row preview */}
          <div className="overflow-hidden rounded-lg border border-black bg-white text-[10px] text-black">
            <div className="grid grid-cols-4 border-b border-black bg-slate-50 text-center font-bold text-[#0070c0]">
              <div className="border-r border-black px-2 py-1">CAUSE</div>
              <div className="border-r border-black px-2 py-1">DIVISION ACTION</div>
              <div className="border-r border-black px-2 py-1">DEDUCTIONS</div>
              <div className="px-2 py-1">REMARKS</div>
            </div>
            <div className="grid grid-cols-4 items-center text-center">
              {mergeSpan === 'cause_div_ded' ? (
                <div className="col-span-3 border-r border-black px-2 py-2 font-medium break-words">
                  {text.trim() || 'Status note preview'}
                </div>
              ) : (
                <>
                  <div className="border-r border-black px-2 py-2">
                    {summary.reasonText}
                  </div>
                  <div className="col-span-2 border-r border-black px-2 py-2 font-medium break-words">
                    {text.trim() || 'Status note preview'}
                  </div>
                </>
              )}
              <div className="px-2 py-2">
                {remarksOverride.trim() || 'With Full Pay'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--app-border)] pt-3">
            {summary.statusNote ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Status Note
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!text.trim()}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                Apply to MPWRS
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
