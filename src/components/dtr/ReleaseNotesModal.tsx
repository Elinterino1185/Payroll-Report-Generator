import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { isSafeUpdateUrl, ReleaseNoteRecord } from '../../utils/motherAdmin';

export interface ReleaseModalDesktopUpdateState {
  status: 'available' | 'downloading' | 'downloaded';
  version?: string;
  percent?: number;
  message: string;
}

interface ReleaseNotesModalProps {
  release: ReleaseNoteRecord | null;
  isDesktopShell?: boolean;
  desktopUpdateState?: ReleaseModalDesktopUpdateState | null;
  desktopUpdateChecking?: boolean;
  desktopUpdateFeedback?: string | null;
  onStartDesktopUpdate?: () => void;
  onDownloadDesktopUpdate?: () => void;
  onInstallDesktopUpdate?: () => void;
  onDismiss: (markAsSeen: boolean) => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ReleaseNotesModal({
  release,
  isDesktopShell = false,
  desktopUpdateState = null,
  desktopUpdateChecking = false,
  desktopUpdateFeedback = null,
  onStartDesktopUpdate,
  onDownloadDesktopUpdate,
  onInstallDesktopUpdate,
  onDismiss,
}: ReleaseNotesModalProps) {
  if (!release) return null;

  const safeUrl = isSafeUpdateUrl(release.updateUrl) ? release.updateUrl.trim() : '';
  const dateLabel = formatDate(release.updatedAt || release.createdAt);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-notes-title"
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={() => onDismiss(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Band */}
        <div className="flex items-start justify-between gap-3 bg-[var(--app-sidebar)] px-6 py-5 text-[#f2f7f4]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2e6b59] text-[#eef7f3]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wide text-[#9ce0ca] uppercase">
                <span>Release Notes · v{release.version}</span>
                {dateLabel && <span className="font-normal text-[var(--app-sidebar-muted)]">{dateLabel}</span>}
              </div>
              <h2
                id="release-notes-title"
                className="mt-1 text-base font-bold leading-snug text-[#f2f7f4]"
              >
                {release.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(false)}
            aria-label="Close release notes"
            className="rounded-lg p-1 text-[var(--app-sidebar-muted)] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[60vh] space-y-4 overflow-y-auto px-6 py-5 text-xs">
          <p className="leading-relaxed text-[var(--app-ink-secondary)]">
            {release.summary}
          </p>

          {release.highlights.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/70 p-4">
              <div className="text-[11px] font-semibold tracking-wide text-[var(--app-ink)] uppercase">
                What&apos;s New &amp; Improved
              </div>
              <ul className="space-y-2">
                {release.highlights.map((item, idx) => (
                  <li key={`${idx}-${item.slice(0, 16)}`} className="flex items-start gap-2 text-[var(--app-ink-secondary)]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isDesktopShell ? (
            <div className="space-y-2 rounded-xl border border-teal-700/25 bg-teal-50/70 p-3.5 dark:border-teal-500/35 dark:bg-[#193028]/70">
              {desktopUpdateState?.status === 'downloaded' ? (
                <button
                  type="button"
                  onClick={onInstallDesktopUpdate}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Restart &amp; Apply Build Update{desktopUpdateState.version ? ` v${desktopUpdateState.version}` : ''}
                </button>
              ) : desktopUpdateState?.status === 'downloading' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-teal-900 dark:text-[#b7e8d6]">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Downloading build update in background...
                    </span>
                    <span>{Math.max(0, Math.min(100, desktopUpdateState.percent || 0))}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-200/80 dark:bg-teal-900/80">
                    <div
                      className="h-full rounded-full bg-teal-700 transition-all duration-300 dark:bg-teal-400"
                      style={{
                        width: `${Math.max(4, Math.min(100, desktopUpdateState.percent || 0))}%`,
                      }}
                    />
                  </div>
                </div>
              ) : desktopUpdateState?.status === 'available' ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-teal-950 dark:text-[#d6f5ea]">
                    Update{desktopUpdateState.version ? ` v${desktopUpdateState.version}` : ''} is available. Do you want to download it now?
                  </p>
                  <button
                    type="button"
                    onClick={onDownloadDesktopUpdate}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Confirm &amp; Download Update{desktopUpdateState.version ? ` v${desktopUpdateState.version}` : ''}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={desktopUpdateChecking}
                  onClick={onStartDesktopUpdate}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {desktopUpdateChecking ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Checking for build updates...
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      Update Build Now (No Reinstall)
                    </>
                  )}
                </button>
              )}
              {desktopUpdateFeedback && (
                <p className="text-[11px] leading-snug text-teal-900/90 dark:text-[#b7e8d6]">
                  {desktopUpdateFeedback}
                </p>
              )}
            </div>
          ) : (
            safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-teal-700/35 bg-teal-50/80 px-4 py-2.5 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100/80 dark:border-teal-500/40 dark:bg-[#193028] dark:text-[#b7e8d6]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Update / Download Page
              </a>
            )
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--app-border)] bg-[var(--app-surface-muted)] px-6 py-3.5">
          <button
            type="button"
            onClick={() => onDismiss(false)}
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
          >
            Remind Me Later
          </button>
          <button
            type="button"
            onClick={() => onDismiss(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
