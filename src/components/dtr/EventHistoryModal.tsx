import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  History,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  EventHistoryAction,
  EventHistoryLogEntry,
} from '../../types/dtr';
import {
  getHolidayTargetGroupLabel,
  MONTH_NAMES,
} from '../../utils/dtrEngine';

type HistoryFilter = 'all' | 'applied' | 'changes' | 'removed';

interface EventHistoryModalProps {
  open: boolean;
  entries: EventHistoryLogEntry[];
  onClose: () => void;
  onClearLog?: () => void;
  onOpenRulesAndHolidays?: () => void;
}

const ACTION_META: Record<
  EventHistoryAction,
  {
    label: string;
    icon: typeof Plus;
    className: string;
  }
> = {
  added: {
    label: 'Added',
    icon: Plus,
    className:
      'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-[#193028] dark:text-[#7fd4b8]',
  },
  updated: {
    label: 'Updated',
    icon: Pencil,
    className:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-[#182936] dark:text-[#8ec8ea]',
  },
  removed: {
    label: 'Removed',
    icon: Trash2,
    className:
      'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-[#321b1e] dark:text-[#f0a2a9]',
  },
  auto_filled: {
    label: 'Auto-Filled',
    icon: Sparkles,
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]',
  },
  applied: {
    label: 'Applied',
    icon: CheckCircle2,
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-[#183127] dark:text-[#81d9b5]',
  },
  cleared: {
    label: 'Cleared',
    icon: History,
    className:
      'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)]',
  },
};

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function EventHistoryModal({
  open,
  entries,
  onClose,
  onClearLog,
  onOpenRulesAndHolidays,
}: EventHistoryModalProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    if (filter === 'all') return entries;
    if (filter === 'applied') return entries.filter((e) => e.action === 'applied');
    if (filter === 'changes') {
      return entries.filter(
        (e) =>
          e.action === 'added' ||
          e.action === 'updated' ||
          e.action === 'auto_filled'
      );
    }
    return entries.filter((e) => e.action === 'removed' || e.action === 'cleared');
  }, [entries, filter]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-history-modal-title"
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <History className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="event-history-modal-title"
                className="text-base font-bold text-[var(--app-ink)]"
              >
                Event History Log
              </h3>
              <p className="text-xs text-[var(--app-ink-secondary)]">
                Complete audit trail of holidays, suspensions, group assignments, and Dashboard applications.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event history log"
            className="rounded-lg p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${entries.length})` },
                {
                  id: 'applied',
                  label: `Applied (${entries.filter((e) => e.action === 'applied').length})`,
                },
                {
                  id: 'changes',
                  label: `Added / Updated (${entries.filter(
                    (e) =>
                      e.action === 'added' ||
                      e.action === 'updated' ||
                      e.action === 'auto_filled'
                  ).length})`,
                },
                {
                  id: 'removed',
                  label: `Removed (${entries.filter(
                    (e) => e.action === 'removed' || e.action === 'cleared'
                  ).length})`,
                },
              ] as { id: HistoryFilter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {onClearLog && entries.length > 0 && (
            <div className="flex items-center gap-1.5">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-muted)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear Log
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClearLog();
                      setConfirmClear(false);
                    }}
                    className="rounded-md bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-md border border-[var(--app-border)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Entries List */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <History className="h-9 w-9 text-[var(--app-ink-muted)] opacity-50" />
              <div className="mt-3 text-sm font-semibold text-[var(--app-ink)]">
                {entries.length === 0
                  ? 'No event activity recorded yet'
                  : 'No entries match this filter'}
              </div>
              <p className="mt-1 max-w-sm text-xs text-[var(--app-ink-muted)]">
                {entries.length === 0
                  ? 'Every time you add, update, auto-fill, remove, or apply holidays and suspensions to the Dashboard, it will be recorded here.'
                  : 'Try switching to All to inspect the complete event history.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--app-border)]/70">
              {filtered.map((item) => {
                const meta = ACTION_META[item.action] || ACTION_META.updated;
                const Icon = meta.icon;
                const periodLabel =
                  item.periodMonth >= 1 && item.periodMonth <= 12
                    ? `${MONTH_NAMES[item.periodMonth - 1]} ${item.periodYear}`
                    : `${item.periodYear}`;
                return (
                  <li key={item.id} className="py-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.className}`}
                        >
                          <Icon className="h-2.5 w-2.5" />
                          {meta.label}
                        </span>
                        <span className="font-semibold text-[var(--app-ink)]">
                          {item.summary}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[10.5px] text-[var(--app-ink-muted)] tabular-nums">
                        {formatTimestamp(item.timestamp)}
                      </span>
                    </div>

                    {item.details && (
                      <p className="mt-1.5 leading-relaxed text-[var(--app-ink-secondary)]">
                        {item.details}
                      </p>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--app-ink-muted)]">
                      <span>Period: {periodLabel}</span>
                      {item.targetGroup && (
                        <span>
                          Applies to: {getHolidayTargetGroupLabel(item.targetGroup)}
                        </span>
                      )}
                      {typeof item.affectedDays === 'number' && (
                        <span className="font-mono tabular-nums">
                          {item.affectedDays} blank date{item.affectedDays === 1 ? '' : 's'} filled
                        </span>
                      )}
                      {typeof item.affectedEmployees === 'number' && (
                        <span className="font-mono tabular-nums">
                          {item.affectedEmployees} employee{item.affectedEmployees === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--app-border)] bg-[var(--app-surface-muted)] px-5 py-3">
          {onOpenRulesAndHolidays ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRulesAndHolidays();
              }}
              className="rounded-lg border border-teal-700/35 bg-teal-50/80 px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100/80 dark:border-teal-500/40 dark:bg-[#193028] dark:text-[#b7e8d6]"
            >
              Open Rules &amp; Holidays
            </button>
          ) : (
            <span className="text-[11px] text-[var(--app-ink-muted)]">
              Saved automatically in your SQLite database
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
