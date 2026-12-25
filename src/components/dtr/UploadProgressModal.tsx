import { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
} from 'lucide-react';

export interface UploadModalSummary {
  type: 'success' | 'warning' | 'error';
  headline: string;
  detail?: string;
  skipped?: { fileName: string; reason: string }[];
}

interface UploadProgressModalProps {
  open: boolean;
  isBusy: boolean;
  title: string;
  statusText: string;
  progressRatio?: number; // 0..1
  countLabel?: string;
  summary: UploadModalSummary | null;
  onDismiss: () => void;
}

/**
 * Non-interruptible pop-out modal displayed while uploading DataSet or DTR files.
 * Blocks backdrop click, Escape key, and warns on tab close/refresh until complete.
 */
export function UploadProgressModal({
  open,
  isBusy,
  title,
  statusText,
  progressRatio,
  countLabel,
  summary,
  onDismiss,
}: UploadProgressModalProps) {
  useEffect(() => {
    if (!isBusy) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isBusy]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isBusy) {
          e.preventDefault();
          e.stopPropagation();
        } else {
          onDismiss();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isBusy, onDismiss]);

  if (!open) return null;

  const clampedRatio =
    typeof progressRatio === 'number'
      ? Math.max(0.05, Math.min(1, progressRatio))
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-start gap-3.5 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-6 py-5">
          {isBusy ? (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : summary?.type === 'success' ? (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          ) : summary?.type === 'warning' ? (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-[#2c2516] dark:text-[#e2b45d]">
              <AlertTriangle className="h-5 w-5" />
            </div>
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-[#311c20] dark:text-[#e58c94]">
              <AlertCircle className="h-5 w-5" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h3
              id="upload-modal-title"
              className="text-base font-bold text-[var(--app-ink)]"
            >
              {isBusy
                ? title
                : summary?.type === 'success'
                ? 'Upload Complete'
                : summary?.type === 'warning'
                ? 'Upload Finished with Notes'
                : 'Upload Interrupted'}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--app-ink-secondary)]">
              {isBusy ? statusText : summary?.headline}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {isBusy ? (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--app-ink-muted)] tabular-nums">
                  <span>{countLabel || 'Processing...'}</span>
                  {clampedRatio !== null && (
                    <span className="font-mono font-semibold text-teal-700 dark:text-[#7fd4b8]">
                      {Math.round(clampedRatio * 100)}%
                    </span>
                  )}
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
                  {clampedRatio !== null ? (
                    <div
                      className="h-full origin-left rounded-full bg-teal-600 transition-transform duration-300 dark:bg-[#5eb89b]"
                      style={{ transform: `scaleX(${clampedRatio})` }}
                    />
                  ) : (
                    <div className="h-full w-1/2 animate-pulse rounded-full bg-teal-600 dark:bg-[#5eb89b]" />
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-800/80 dark:bg-[#2c2516] dark:text-[#ebd090]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#e2b45d]" />
                <span>
                  <strong>Do not close or refresh this tab.</strong> Navigation is paused until your upload finishes so no records are interrupted or lost.
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {summary?.detail && (
                <p className="text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                  {summary.detail}
                </p>
              )}

              {summary?.skipped && summary.skipped.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]">
                  <div className="border-b border-[var(--app-border)] px-3 py-1.5 text-[11px] font-semibold text-[var(--app-ink-secondary)]">
                    Skipped / Needs Review ({summary.skipped.length})
                  </div>
                  <ul className="max-h-36 divide-y divide-[var(--app-border)]/70 overflow-y-auto px-3 py-1 text-[11px]">
                    {summary.skipped.map((sk, idx) => (
                      <li key={`${sk.fileName}-${idx}`} className="py-1.5 text-[var(--app-ink-secondary)]">
                        <div className="truncate font-mono font-semibold text-[var(--app-ink)]">
                          {sk.fileName}
                        </div>
                        <div className="text-[var(--app-ink-muted)]">{sk.reason}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={onDismiss}
                className="inline-flex w-full items-center justify-center rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
