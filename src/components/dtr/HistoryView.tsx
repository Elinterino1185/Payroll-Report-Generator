import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  FolderOpen,
  History,
  Plus,
  Save,
  Search,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ComputedEmployeeSummary,
  DtrAppSection,
  EmployeeMonthlySheet,
  ReportHistorySnapshot,
  SchoolSettings,
} from '../../types/dtr';
import { formatPHP, MONTH_NAMES } from '../../utils/dtrEngine';
import {
  exportBothTransmittalsExcel,
  exportDepEdWorkbook,
  exportForm7AndMpwrsExcel,
} from '../../utils/dtrExcelIO';
import {
  buildHistoryStats,
  computeSnapshotSummaries,
  formatSnapshotTimestamp,
  parseHistoryBackupJson,
} from '../../utils/reportHistory';
import { formatDbSize, SqliteDbStats } from '../../utils/sqliteClient';

interface HistoryViewProps {
  historyItems: ReportHistorySnapshot[];
  activeHistoryId: string | null;
  hasUnsavedWorkspaceChanges: boolean;
  month: number;
  year: number;
  summaries: ComputedEmployeeSummary[];
  settings: SchoolSettings;
  sheetsByMonth: Record<string, Record<string, EmployeeMonthlySheet>>;
  dbStats?: SqliteDbStats | null;
  onDownloadSqliteDb?: () => Promise<void>;
  onSaveNewSnapshot: (title: string, note: string) => void;
  onUpdateLoadedSnapshot: (id: string) => void;
  onDetachLoadedSnapshot: () => void;
  onRestoreSnapshot: (
    snapshot: ReportHistorySnapshot,
    destination: DtrAppSection,
    saveCurrentFirst: boolean
  ) => void;
  onUpdateSnapshotMeta: (id: string, title: string, note: string) => void;
  onDuplicateSnapshot: (id: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onImportHistorySnapshots: (snapshots: ReportHistorySnapshot[]) => void;
  onSwitchMonthYear: (month: number, year: number, destination?: DtrAppSection) => void;
  onSaveMonthPeriodSnapshot: (month: number, year: number) => void;
  onToast: (msg: string) => void;
}

export function HistoryView({
  historyItems,
  activeHistoryId,
  hasUnsavedWorkspaceChanges,
  month,
  year,
  summaries,
  settings,
  sheetsByMonth,
  dbStats = null,
  onDownloadSqliteDb,
  onSaveNewSnapshot,
  onUpdateLoadedSnapshot,
  onDetachLoadedSnapshot,
  onRestoreSnapshot,
  onUpdateSnapshotMeta,
  onDuplicateSnapshot,
  onDeleteSnapshot,
  onImportHistorySnapshots,
  onSwitchMonthYear,
  onSaveMonthPeriodSnapshot,
  onToast,
}: HistoryViewProps) {
  const [titleInput, setTitleInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    snapshot: ReportHistorySnapshot;
    destination: DtrAppSection;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [sqliteDownloading, setSqliteDownloading] = useState(false);

  const backupInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadSqlite = async () => {
    if (!onDownloadSqliteDb) return;
    setSqliteDownloading(true);
    try {
      await onDownloadSqliteDb();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Unable to download SQLite database.'
      );
    } finally {
      setSqliteDownloading(false);
    }
  };

  const currentStats = useMemo(() => buildHistoryStats(summaries), [summaries]);
  const activeSnapshot = useMemo(
    () => historyItems.find((h) => h.id === activeHistoryId) || null,
    [historyItems, activeHistoryId]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const item of historyItems) yrs.add(item.year);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [historyItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return historyItems.filter((item) => {
      if (yearFilter !== 'all' && String(item.year) !== yearFilter) return false;
      if (!q) return true;
      const periodText = `${MONTH_NAMES[item.month - 1] || ''} ${item.year}`.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q) ||
        periodText.includes(q) ||
        (item.settingsSnapshot.schoolName || '').toLowerCase().includes(q)
      );
    });
  }, [historyItems, searchQuery, yearFilter]);

  const recordedMonthEntries = useMemo(() => {
    const out: {
      key: string;
      year: number;
      month: number;
      recordedEmployees: number;
    }[] = [];
    for (const [key, map] of Object.entries(sheetsByMonth)) {
      const m = key.match(/^(\d{4})-(\d{2})$/);
      if (!m || !map) continue;
      const count = Object.values(map).filter(
        (sheet) => sheet && Object.keys(sheet.entries || {}).length > 0
      ).length;
      if (count === 0) continue;
      out.push({
        key,
        year: Number(m[1]),
        month: Number(m[2]),
        recordedEmployees: count,
      });
    }
    return out.sort((a, b) => b.year - a.year || b.month - a.month);
  }, [sheetsByMonth]);

  const handleSaveFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const defaultTitle = `${MONTH_NAMES[month - 1]} ${year} — Payroll Report`;
    onSaveNewSnapshot(titleInput.trim() || defaultTitle, noteInput.trim());
    setTitleInput('');
    setNoteInput('');
  };

  const handleRequestRestore = (
    snapshot: ReportHistorySnapshot,
    destination: DtrAppSection
  ) => {
    if (hasUnsavedWorkspaceChanges && currentStats.totalEmployees > 0) {
      setPendingRestore({ snapshot, destination });
      return;
    }
    onRestoreSnapshot(snapshot, destination, false);
  };

  const handleSnapshotExcelExport = (
    snapshot: ReportHistorySnapshot,
    kind: 'form7_mpwrs' | 'workbook' | 'transmittal'
  ) => {
    const { effectiveSettings, summaries: snapSummaries } =
      computeSnapshotSummaries(snapshot, settings);
    const mName = MONTH_NAMES[snapshot.month - 1] || String(snapshot.month);
    if (kind === 'form7_mpwrs') {
      exportForm7AndMpwrsExcel(
        snapSummaries,
        effectiveSettings,
        snapshot.month,
        snapshot.year,
        false
      );
      onToast(`Exported Form 7 & MPWRS from "${snapshot.title}" (${mName} ${snapshot.year})`);
    } else if (kind === 'workbook') {
      exportDepEdWorkbook(
        snapSummaries,
        snapshot.monthSheets,
        effectiveSettings,
        snapshot.month,
        snapshot.year
      );
      onToast(`Exported full workbook from "${snapshot.title}" (${mName} ${snapshot.year})`);
    } else {
      exportBothTransmittalsExcel(
        snapSummaries,
        effectiveSettings,
        snapshot.month,
        snapshot.year
      );
      onToast(`Exported JHS/SHS Transmittal from "${snapshot.title}" (${mName} ${snapshot.year})`);
    }
  };

  const handleExportJsonBackup = () => {
    if (historyItems.length === 0) return;
    const payload = JSON.stringify(
      {
        app: 'Payroll Reports Generator',
        exportedAt: new Date().toISOString(),
        snapshots: historyItems,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Payroll_Report_History_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast(`Downloaded history backup (${historyItems.length} saved report${historyItems.length === 1 ? '' : 's'})`);
  };

  const handleImportJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const imported = parseHistoryBackupJson(text);
      onImportHistorySnapshots(imported);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Unable to import that history backup file.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => void handleImportJsonBackup(e)}
        className="hidden"
      />

      {/* Page Title & Backup Utilities */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--app-ink)]">
            Report History &amp; Saved Periods
          </h2>
          <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
            {dbStats
              ? `Saved automatically in SQLite (${dbStats.dbFileName}, ${formatDbSize(dbStats.sizeBytes)}) so you can reopen any previous report for review, editing, or re-export offline.`
              : 'Save snapshots of your DataSet, DTR worksheets, Form 7, MPWRS, and Transmittals so you can reopen any previous report for review, editing, or re-export offline.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onDownloadSqliteDb && (
            <button
              type="button"
              disabled={!dbStats || sqliteDownloading}
              onClick={() => void handleDownloadSqlite()}
              title="Download full SQLite database (.db)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
              {sqliteDownloading ? 'Downloading...' : 'SQLite (.db)'}
            </button>
          )}
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Backup (.json)
          </button>
          <button
            type="button"
            disabled={historyItems.length === 0}
            onClick={handleExportJsonBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Backup ({historyItems.length})
          </button>
        </div>
      </div>

      {importError && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="text-[11px] font-medium hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Currently Loaded Historical Snapshot Banner */}
      {activeSnapshot && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-teal-300 bg-teal-50/80 px-5 py-3.5 sm:flex-row sm:items-center dark:border-teal-800 dark:bg-[#193028]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-900 dark:text-[#b7e8d6]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
              <span>
                Currently editing saved report: &ldquo;{activeSnapshot.title}&rdquo; (
                {MONTH_NAMES[activeSnapshot.month - 1]} {activeSnapshot.year})
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-teal-800/90 dark:text-[#98cbb8]">
              Any edits made in Worksheets, Form 7, MPWRS, or Transmittals can be saved back into this snapshot or saved as a new version.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateLoadedSnapshot(activeSnapshot.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              Save Changes to This Snapshot
            </button>
            <button
              type="button"
              onClick={onDetachLoadedSnapshot}
              className="rounded-lg border border-teal-300 bg-white/80 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-white dark:border-teal-700 dark:bg-black/25 dark:text-[#b7e8d6] whitespace-nowrap"
            >
              Detach
            </button>
          </div>
        </div>
      )}

      {/* Save Current Workspace Snapshot Card */}
      <form
        onSubmit={handleSaveFormSubmit}
        className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5"
      >
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--app-border)] pb-3.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <Archive className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--app-ink)]">
                Save Current Workspace to History
              </h3>
              <p className="text-[11px] text-[var(--app-ink-muted)]">
                Active period:{' '}
                <strong className="text-[var(--app-ink-secondary)]">
                  {MONTH_NAMES[month - 1]} {year}
                </strong>{' '}
                · {currentStats.recordedCount}/{currentStats.totalEmployees} DTRs loaded ·{' '}
                {currentStats.totalAbsentDays} absent day(s) · Est.{' '}
                {formatPHP(currentStats.estimatedTotalDeduction)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
              Report Title
            </label>
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder={`${MONTH_NAMES[month - 1]} ${year} — Payroll Report`}
              className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
              Notes / Remarks (optional)
            </label>
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g., Submitted to SDO Division Office, Final JHS/SHS"
              className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={currentStats.totalEmployees === 0 && currentStats.recordedCount === 0}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Snapshot
            </button>
          </div>
        </div>
      </form>

      {/* Pending Unsaved Workspace Prompt Before Loading Another Snapshot */}
      {pendingRestore && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 px-5 py-3.5 text-xs text-amber-950 sm:flex-row sm:items-center dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-[#ebd090]" />
            <div>
              <div className="font-semibold">
                Save your current {MONTH_NAMES[month - 1]} {year} workspace before opening &ldquo;
                {pendingRestore.snapshot.title}&rdquo;?
              </div>
              <div className="mt-0.5 text-[11px] opacity-90">
                Loading a saved snapshot replaces the active DataSet and settings with that snapshot&apos;s version. Saving first keeps a checkpoint of your current work.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const { snapshot, destination } = pendingRestore;
                setPendingRestore(null);
                onRestoreSnapshot(snapshot, destination, true);
              }}
              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Save Current &amp; Open
            </button>
            <button
              type="button"
              onClick={() => {
                const { snapshot, destination } = pendingRestore;
                setPendingRestore(null);
                onRestoreSnapshot(snapshot, destination, false);
              }}
              className="rounded-lg border border-amber-400 bg-white/80 px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-white dark:border-amber-700 dark:bg-black/25 dark:text-[#ebd090] whitespace-nowrap"
            >
              Open Without Saving
            </button>
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium opacity-80 hover:opacity-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Saved Report Snapshots */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-semibold text-[var(--app-ink)]">
              Saved Reports ({filteredItems.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
              Exports automatically create a saved entry here, along with any manual snapshots you save.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved reports..."
                className="w-48 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] py-1.5 pr-3 pl-8 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none sm:w-56"
              />
            </div>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              aria-label="Filter by year"
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 px-6 py-10 text-center">
            <History className="mx-auto h-8 w-8 text-[var(--app-ink-muted)]" />
            <div className="mt-2 text-sm font-semibold text-[var(--app-ink)]">
              {historyItems.length === 0
                ? 'No saved report snapshots yet'
                : 'No saved reports match your search'}
            </div>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--app-ink-muted)]">
              {historyItems.length === 0
                ? 'Save your current report above or export Form 7, MPWRS, or Transmittals to record your first history snapshot.'
                : 'Try clearing your search filter or selecting All Years.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[var(--app-border)] border-t border-[var(--app-border)]">
            {filteredItems.map((item) => {
              const isLoaded = item.id === activeHistoryId;
              const isEditing = editingId === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              const periodLabel = `${MONTH_NAMES[item.month - 1] || `Month ${item.month}`} ${item.year}`;

              return (
                <div
                  key={item.id}
                  className={`py-4 transition-colors ${
                    isLoaded
                      ? ' -mx-5 border-l-4 border-l-teal-600 bg-teal-50/40 px-5 dark:bg-[#193028]/35'
                      : ''
                  }`}
                >
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              placeholder="Report title"
                              className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="Notes / remarks"
                              className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateSnapshotMeta(
                                  item.id,
                                  editTitle.trim() || item.title,
                                  editNote.trim()
                                );
                                setEditingId(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                            >
                              <Check className="h-3 w-3" />
                              Save Details
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)]"
                            >
                              <X className="h-3 w-3" />
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                            <h4 className="text-sm font-semibold text-[var(--app-ink)]">
                              {item.title}
                            </h4>
                            <span className="font-mono text-xs font-semibold text-teal-700 dark:text-[#7fd4b8]">
                              {periodLabel}
                            </span>
                            {isLoaded && (
                              <span className="text-[11px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                                · Currently Loaded
                              </span>
                            )}
                            {item.autoSaved && (
                              <span className="text-[11px] text-[var(--app-ink-muted)]">
                                · Auto-saved
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--app-ink-muted)] tabular-nums">
                            <span>Saved {formatSnapshotTimestamp(item.createdAt)}</span>
                            {item.updatedAt !== item.createdAt && (
                              <span>Updated {formatSnapshotTimestamp(item.updatedAt)}</span>
                            )}
                            <span>·</span>
                            <span>
                              {item.stats.recordedCount}/{item.stats.totalEmployees} DTRs (
                              {item.stats.jhsCount} JHS / {item.stats.shsCount} SHS)
                            </span>
                            <span>·</span>
                            <span>
                              {item.stats.totalAbsentDays} absent day(s) ·{' '}
                              <strong className="text-[var(--app-ink-secondary)]">
                                {formatPHP(item.stats.estimatedTotalDeduction)}
                              </strong>
                            </span>
                          </div>

                          {item.note && (
                            <p className="mt-1.5 text-xs text-[var(--app-ink-secondary)]">
                              {item.note}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    {/* Snapshot Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRequestRestore(item, 'jhs-form7')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Review Reports
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRequestRestore(item, 'worksheets')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-ink)] hover:border-teal-600/50 hover:bg-[var(--app-surface-muted)] whitespace-nowrap"
                      >
                        <Table2 className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                        Modify DTRs
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSnapshotExcelExport(item, 'form7_mpwrs')}
                        title="Download Form 7 & MPWRS Excel from this snapshot"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        Form 7/MPWRS
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSnapshotExcelExport(item, 'transmittal')}
                        title="Download JHS & SHS Transmittals from this snapshot"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Transmittal
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSnapshotExcelExport(item, 'workbook')}
                        title="Download Complete Workbook Excel from this snapshot"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Full .xlsx
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditTitle(item.title);
                          setEditNote(item.note || '');
                        }}
                        title="Rename or edit note"
                        className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateSnapshot(item.id)}
                        title="Duplicate snapshot"
                        className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      {!isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          title="Delete snapshot"
                          className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 text-[var(--app-ink-muted)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800 dark:hover:bg-[#301b1e] dark:hover:text-[#f0b4ba]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSnapshot(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-md bg-rose-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 whitespace-nowrap"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)]"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Auto-tracked Monthly Attendance Periods */}
      {recordedMonthEntries.length > 0 && (
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
            <h3 className="text-base font-semibold text-[var(--app-ink)]">
              Recorded Monthly Attendance Periods
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
            Every month with imported or edited DTR logs stays saved automatically in your local workspace.
          </p>

          <div className="mt-4 divide-y divide-[var(--app-border)] border-t border-[var(--app-border)]">
            {recordedMonthEntries.map((entry) => {
              const isCurrent = entry.month === month && entry.year === year;
              const label = `${MONTH_NAMES[entry.month - 1] || `Month ${entry.month}`} ${entry.year}`;
              return (
                <div
                  key={entry.key}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div className="text-xs">
                    <span className="font-semibold text-[var(--app-ink)]">{label}</span>
                    {isCurrent && (
                      <span className="ml-2 font-medium text-teal-700 dark:text-[#7fd4b8]">
                        (Active Month)
                      </span>
                    )}
                    <div className="mt-0.5 text-[11px] text-[var(--app-ink-muted)]">
                      {entry.recordedEmployees} employee sheet(s) with DTR logs
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSwitchMonthYear(entry.month, entry.year, 'jhs-form7')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink)] hover:border-teal-600/50 hover:bg-[var(--app-surface-muted)] whitespace-nowrap"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                      Open Reports
                    </button>
                    <button
                      type="button"
                      onClick={() => onSwitchMonthYear(entry.month, entry.year, 'worksheets')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      Worksheets
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveMonthPeriodSnapshot(entry.month, entry.year)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink)] hover:bg-teal-700 hover:text-white whitespace-nowrap"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save Snapshot
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
