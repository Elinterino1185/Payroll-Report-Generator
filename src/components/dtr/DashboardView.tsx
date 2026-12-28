import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FileUp,
  History,
  Loader2,
  Mail,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ComputedEmployeeSummary,
  Department,
  DtrAppSection,
  ParsedDtrRecordFromApi,
  PersonnelCategory,
  ReportHistorySnapshot,
  SchoolSettings,
} from '../../types/dtr';
import { resolvePersonnelCategory } from '../../utils/cscLeaveRules';
import {
  formatDHM,
  formatPHP,
  matchEmployeeToRoster,
  MONTH_NAMES,
} from '../../utils/dtrEngine';
import {
  deduplicateSelectedFiles,
  parseDtrFilesBatch,
} from '../../utils/dtrUpload';
import { isValidEmailAddress } from '../../utils/gmailDtr';
import { EmailDtrModal } from './EmailDtrModal';
import {
  UploadModalSummary,
  UploadProgressModal,
} from './UploadProgressModal';

interface DashboardViewProps {
  settings: SchoolSettings;
  summaries: ComputedEmployeeSummary[];
  month: number;
  year: number;
  dataSetStartRow: number;
  dataSetEndRow: number | null;
  effectiveOnline?: boolean;
  defaultSenderEmail?: string;
  onSwitchOnline?: () => void;
  onChangeMonthYear: (month: number, year: number) => void;
  onNavigate: (section: DtrAppSection) => void;
  onOpenWorksheet: (employeeId: string) => void;
  onOpenReport: (
    tab:
      | 'jhs_form7'
      | 'shs_form7'
      | 'jhs_mpwrs'
      | 'shs_mpwrs'
      | 'jhs_transmittal'
      | 'shs_transmittal'
  ) => void;
  onExportForm7AndMpwrs: () => void;
  onExportAllReportsPdf?: () => void;
  onExportAllReportsExcel?: () => void;
  onExportWorkbook: () => void;
  onTriggerDataSetUpload: () => void;
  onImportDataSetFile: (
    file: File,
    options?: { stayOnPage?: boolean }
  ) => Promise<{ ok: true; message: string } | { ok: false; error: string }>;
  onApplyParsedDtrs: (
    items: {
      employeeId: string;
      fileName: string;
      record: ParsedDtrRecordFromApi;
    }[],
    options?: { stayOnImport?: boolean; autoSwitchPeriod?: boolean }
  ) => void;
  onClearAllLogs: () => void;
  onClearRoster: () => void;
  historyItems?: ReportHistorySnapshot[];
  otherPeriodsWithDtrs?: { month: number; year: number; count: number }[];
  onRestoreSnapshot?: (
    snapshot: ReportHistorySnapshot,
    destination: DtrAppSection,
    saveCurrentFirst: boolean
  ) => void;
  onOpenRulesAndHolidays?: () => void;
  onOpenEventHistory?: () => void;
  eventHistoryCount?: number;
  onAttachDtrFile?: (employeeId: string, fileName: string, dataUrl: string) => void;
  onToast?: (msg: string) => void;
}

export function DashboardView({
  settings,
  summaries,
  month,
  year,
  dataSetStartRow,
  dataSetEndRow,
  effectiveOnline = true,
  defaultSenderEmail = '',
  onSwitchOnline,
  onChangeMonthYear,
  onNavigate,
  onOpenWorksheet,
  onOpenReport,
  onExportForm7AndMpwrs,
  onExportAllReportsPdf,
  onExportAllReportsExcel,
  onExportWorkbook,
  onTriggerDataSetUpload,
  onImportDataSetFile,
  onApplyParsedDtrs,
  onClearAllLogs,
  onClearRoster,
  historyItems = [],
  otherPeriodsWithDtrs = [],
  onRestoreSnapshot,
  onOpenRulesAndHolidays,
  onOpenEventHistory,
  eventHistoryCount = 0,
  onAttachDtrFile,
  onToast,
}: DashboardViewProps) {
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    summaries[0]?.employee.id || ''
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmClearRoster, setConfirmClearRoster] = useState(false);
  const [restoreMenuOpen, setRestoreMenuOpen] = useState(false);
  const restoreMenuRef = useRef<HTMLDivElement>(null);
  const [allReportsMenuOpen, setAllReportsMenuOpen] = useState(false);
  const allReportsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!restoreMenuOpen && !allReportsMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (restoreMenuRef.current && !restoreMenuRef.current.contains(e.target as Node)) {
        setRestoreMenuOpen(false);
      }
      if (allReportsMenuRef.current && !allReportsMenuRef.current.contains(e.target as Node)) {
        setAllReportsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRestoreMenuOpen(false);
        setAllReportsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [restoreMenuOpen, allReportsMenuOpen]);

  const sortedRestoreSnapshots = useMemo(() => {
    const matching = historyItems.filter((h) => h.month === month && h.year === year);
    const others = historyItems.filter((h) => h.month !== month || h.year !== year);
    return { matching, others };
  }, [historyItems, month, year]);

  // Email DTR modal state
  const [emailTargets, setEmailTargets] = useState<ComputedEmployeeSummary[] | null>(null);

  // Upload lock pop-out modal state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadModalTitle, setUploadModalTitle] = useState('');
  const [uploadModalCountLabel, setUploadModalCountLabel] = useState('');
  const [uploadModalSummary, setUploadModalSummary] = useState<UploadModalSummary | null>(null);

  // Table search, department & classification filter
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<'all' | Department>('all');
  const [classFilter, setClassFilter] = useState<'all' | PersonnelCategory>('all');

  // DataSet dropzone state
  const dataSetDropRef = useRef<HTMLInputElement>(null);
  const [isDraggingDataSet, setIsDraggingDataSet] = useState(false);
  const [isImportingDataSet, setIsImportingDataSet] = useState(false);
  const [dataSetStatus, setDataSetStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Bulk DTR dropzone state
  const dtrDropRef = useRef<HTMLInputElement>(null);
  const [isDraggingDtr, setIsDraggingDtr] = useState(false);
  const [isParsingDtr, setIsParsingDtr] = useState(false);
  const [dtrProgress, setDtrProgress] = useState('');
  const [dtrProgressRatio, setDtrProgressRatio] = useState(0);
  const [dtrStatus, setDtrStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
    skipped: { fileName: string; reason: string }[];
  } | null>(null);

  const selected =
    summaries.find((s) => s.employee.id === selectedEmployeeId) || summaries[0];

  const importedCount = summaries.filter((s) => s.hasAnyDtrLog).length;
  const importedRatio =
    summaries.length > 0 ? Math.min(1, importedCount / summaries.length) : 0;
  const withDeductionCount = summaries.filter((s) => s.totalDedMins > 0).length;
  const totalAbsentDays = summaries.reduce((s, r) => s + r.totalAbsentDaysCount, 0);
  const totalDedMins = summaries.reduce((s, r) => s + r.totalDedMins, 0);
  const totalEstSalaryDed = summaries.reduce(
    (s, r) => s + r.estimatedSalaryDeduction,
    0
  );
  const jhsCount = summaries.filter((s) => s.employee.department === 'JHS').length;
  const shsCount = summaries.filter((s) => s.employee.department === 'SHS').length;
  const ntpCount = summaries.filter((s) => s.employee.department === 'NTP').length;
  const nonTeachingCount = summaries.filter(
    (s) => resolvePersonnelCategory(s.employee) === 'non_teaching'
  ).length;
  const emailableCount = summaries.filter((s) =>
    isValidEmailAddress(s.employee.email)
  ).length;

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaries.filter((s) => {
      if (deptFilter !== 'all' && s.employee.department !== deptFilter) return false;
      if (classFilter !== 'all' && resolvePersonnelCategory(s.employee) !== classFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.employee.name.toLowerCase().includes(q) ||
        s.employee.positionTitle.toLowerCase().includes(q) ||
        s.employee.sheetTabName.toLowerCase().includes(q) ||
        s.employee.empNo.toLowerCase().includes(q)
      );
    });
  }, [summaries, searchQuery, deptFilter, classFilter]);

  const handleDataSetDrop = async (fileList: FileList | File[]) => {
    const file = Array.from(fileList).find((f) =>
      /\.(xlsx|xlsm|xls|csv)$/i.test(f.name)
    );
    if (!file) {
      setDataSetStatus({
        type: 'error',
        text: 'Please drop an Excel (.xlsx, .xlsm, .xls) or CSV DataSet file.',
      });
      return;
    }
    setIsImportingDataSet(true);
    setDataSetStatus(null);
    setUploadModalOpen(true);
    setUploadModalTitle('Uploading DataSet Excel');
    setUploadModalCountLabel(`Reading ${file.name}...`);
    setUploadModalSummary(null);
    const result = await onImportDataSetFile(file, { stayOnPage: true });
    setIsImportingDataSet(false);
    if (result.ok) {
      setDataSetStatus({ type: 'success', text: result.message });
      setUploadModalSummary({
        type: 'success',
        headline: result.message,
        detail: 'Employee roster, schedules, Form 7, and MPWRS have been updated.',
      });
    } else {
      setDataSetStatus({ type: 'error', text: result.error });
      setUploadModalSummary({
        type: 'error',
        headline: 'Could not import DataSet file',
        detail: result.error,
      });
    }
  };

  const handleBulkDtrDrop = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        f.type === 'application/pdf' ||
        f.type.startsWith('image/') ||
        /\.(pdf|png|jpg|jpeg|webp)$/.test(lower)
      );
    });
    if (files.length === 0) {
      setDtrStatus({
        type: 'error',
        text: 'Please drop PDF DTR files (or PNG/JPG/WebP scans).',
        skipped: [],
      });
      return;
    }
    if (summaries.length === 0) {
      setDtrStatus({
        type: 'error',
        text: 'Upload your DataSet file first so DTRs can be matched to employees.',
        skipped: [],
      });
      return;
    }

    const { uniqueFiles, duplicateFiles } = deduplicateSelectedFiles(files);
    const roster = summaries.map((s) => s.employee);
    setIsParsingDtr(true);
    setDtrStatus(null);
    setDtrProgressRatio(0.08);
    const initialMsg =
      uniqueFiles.length === 1
        ? `Reading ${uniqueFiles[0].name}...`
        : `Reading 0 of ${uniqueFiles.length} files (up to 4 in parallel)...`;
    setDtrProgress(initialMsg);
    setUploadModalOpen(true);
    setUploadModalTitle('Uploading Bulk DTR Files');
    setUploadModalCountLabel(`0 of ${uniqueFiles.length} files processed`);
    setUploadModalSummary(null);

    let appliedCount = 0;
    const periodCounts = new Map<string, { m: number; y: number; count: number }>();
    const skipped: { fileName: string; reason: string }[] = duplicateFiles.map((f) => ({
      fileName: f.name,
      reason: 'Duplicate file skipped',
    }));
    const seenKeys = new Set<string>();

    try {
      await parseDtrFilesBatch(uniqueFiles, {
        defaultMonth: month,
        defaultYear: year,
        concurrency: 4,
        allowCloudFallback: effectiveOnline,
        onProgress: (done, total) => {
          setDtrProgressRatio(total > 0 ? Math.max(0.08, done / total) : 1);
          setUploadModalCountLabel(`${done} of ${total} files processed · ${appliedCount} loaded`);
          setDtrProgress(
            total === 1
              ? `Finishing ${uniqueFiles[0].name}...`
              : `Reading ${done} of ${total} done · ${appliedCount} loaded...`
          );
        },
        onItemComplete: (result) => {
          if (!result.ok) {
            skipped.push({
              fileName: result.fileName,
              reason: result.error || 'Could not read file',
            });
            return;
          }
          if (result.records.length === 0) {
            skipped.push({
              fileName: result.fileName,
              reason: 'No readable DTR rows found',
            });
            return;
          }
          const itemsForFile: {
            employeeId: string;
            fileName: string;
            record: ParsedDtrRecordFromApi;
          }[] = [];
          for (const rec of result.records) {
            const match = matchEmployeeToRoster(
              rec.employeeName,
              rec.empNo,
              roster,
              result.fileName
            );
            if (!match.employeeId) {
              skipped.push({
                fileName: result.fileName,
                reason: rec.employeeName
                  ? `"${rec.employeeName}" not in roster or ambiguous`
                  : 'Unmatched or ambiguous employee',
              });
              continue;
            }
            const recMonth = rec.month >= 1 && rec.month <= 12 ? rec.month : month;
            const recYear = rec.year >= 2000 && rec.year <= 2100 ? rec.year : year;
            const key = `${match.employeeId}:${recMonth}:${recYear}`;
            if (seenKeys.has(key)) {
              skipped.push({
                fileName: result.fileName,
                reason: 'Duplicate DTR copy skipped',
              });
              continue;
            }
            seenKeys.add(key);
            const pKey = `${recYear}-${recMonth}`;
            const prevP = periodCounts.get(pKey);
            if (prevP) prevP.count += 1;
            else periodCounts.set(pKey, { m: recMonth, y: recYear, count: 1 });
            itemsForFile.push({
              employeeId: match.employeeId,
              fileName: result.fileName,
              record: rec,
            });
          }
          if (itemsForFile.length > 0) {
            appliedCount += itemsForFile.length;
            onApplyParsedDtrs(itemsForFile, {
              stayOnImport: true,
              autoSwitchPeriod: uniqueFiles.length === 1 && result.records.length === 1,
            });
          }
        },
      });

      // Resolve dominant imported period so bulk uploads (e.g. November PDFs while viewing December)
      // switch the Dashboard immediately instead of leaving DTRs Recorded at 0 / N.
      let dominantMonth = month;
      let dominantYear = year;
      let bestCount = -1;
      for (const entry of periodCounts.values()) {
        if (entry.count > bestCount) {
          bestCount = entry.count;
          dominantMonth = entry.m;
          dominantYear = entry.y;
        }
      }
      const periodChanged =
        appliedCount > 0 && (dominantMonth !== month || dominantYear !== year);
      if (periodChanged) {
        onChangeMonthYear(dominantMonth, dominantYear);
      }
      const targetPeriodLabel = `${MONTH_NAMES[dominantMonth - 1]} ${dominantYear}`;

      if (appliedCount > 0 && skipped.length === 0) {
        const msg = `Loaded ${appliedCount} DTR${appliedCount === 1 ? '' : 's'} into ${targetPeriodLabel}.`;
        setDtrStatus({ type: 'success', text: msg, skipped: [] });
        setUploadModalSummary({
          type: 'success',
          headline: msg,
          detail: periodChanged
            ? `Switched view to ${targetPeriodLabel} so all loaded DTRs are shown immediately.`
            : 'All matched files were saved into their employee worksheets.',
        });
      } else if (appliedCount > 0) {
        const msg = `Loaded ${appliedCount} DTR${appliedCount === 1 ? '' : 's'} into ${targetPeriodLabel}; ${skipped.length} file${skipped.length === 1 ? '' : 's'} skipped.`;
        setDtrStatus({ type: 'warning', text: msg, skipped });
        setUploadModalSummary({
          type: 'warning',
          headline: msg,
          detail: periodChanged
            ? `Switched view to ${targetPeriodLabel}. Only DTRs matching employees in your DataSet roster were loaded.`
            : 'Only DTRs matching employees in your DataSet roster were loaded.',
          skipped,
        });
      } else {
        const msg =
          skipped[0]?.reason ||
          'No DTRs matched employees in your DataSet roster.';
        setDtrStatus({ type: 'error', text: msg, skipped });
        setUploadModalSummary({
          type: 'error',
          headline: msg,
          detail:
            'Only DTRs matching employees in your DataSet roster can be loaded. Please verify your DataSet roster or re-upload readable files.',
          skipped,
        });
      }
    } finally {
      setIsParsingDtr(false);
      setDtrProgress('');
      setDtrProgressRatio(0);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unboxed Workspace Header Band */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          {(settings.regionDivision || settings.stationCode) ? (
            <div className="text-xs font-medium text-[var(--app-ink-muted)]">
              {[
                settings.regionDivision,
                settings.stationCode ? `Station ${settings.stationCode}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          ) : (
            <div className="text-xs font-medium text-[var(--app-ink-muted)]">
              School Profile Not Configured — Fill in School Settings
            </div>
          )}
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--app-ink)]">
            {settings.schoolName || 'Payroll Reports Workspace'}
          </h2>
          <p className="mt-1 text-sm text-[var(--app-ink-secondary)]">
            Monthly Individual Work Attendance &amp; Payroll Report for{' '}
            <span className="font-semibold text-[var(--app-ink)]">
              {MONTH_NAMES[month - 1]} {year}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]" aria-label="Select Period">
            <span className="hidden rounded-l-lg border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-2 text-[11px] font-medium text-[var(--app-ink-muted)] sm:inline">
              Period
            </span>
            <select
              value={month}
              aria-label="Month"
              onChange={(e) => onChangeMonthYear(Number(e.target.value), year)}
              className="rounded-l-lg border-r border-[var(--app-border)] bg-transparent px-3 py-2 text-xs font-semibold text-[var(--app-ink)] focus:bg-[var(--app-surface-muted)] focus:outline-none sm:rounded-none"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                  {m}
                </option>
              ))}
            </select>
            <select
              value={year}
              aria-label="Year"
              onChange={(e) => onChangeMonthYear(month, Number(e.target.value))}
              className={`bg-transparent px-3 py-2 font-mono text-xs font-semibold text-[var(--app-ink)] tabular-nums focus:bg-[var(--app-surface-muted)] focus:outline-none ${
                onRestoreSnapshot ? '' : 'rounded-r-lg'
              }`}
            >
              {[2024, 2025, 2026, 2027, 2028].map((y) => (
                <option key={y} value={y} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                  {y}
                </option>
              ))}
            </select>
            {onRestoreSnapshot && (
              <div ref={restoreMenuRef} className="relative border-l border-[var(--app-border)]">
                <button
                  type="button"
                  onClick={() => setRestoreMenuOpen((v) => !v)}
                  title="Restore a previously saved worksheet for this or another period"
                  className="inline-flex items-center gap-1 rounded-r-lg px-2.5 py-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-[var(--app-surface-muted)] dark:text-[#7fd4b8] whitespace-nowrap"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>Restore</span>
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </button>
                {restoreMenuOpen && (
                  <div className="absolute right-0 z-40 mt-1.5 w-80 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xl">
                    <div className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/70 px-3.5 py-2.5">
                      <div className="text-xs font-semibold text-[var(--app-ink)]">
                        Restore Previous Worksheet
                      </div>
                      <div className="text-[11px] text-[var(--app-ink-muted)]">
                        Saves a backup of your current work first.
                      </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[var(--app-border)]/60">
                      {historyItems.length === 0 ? (
                        <div className="px-3.5 py-5 text-center text-xs text-[var(--app-ink-muted)]">
                          No saved snapshots yet. Click <strong>Save History</strong> or export Excel to save one.
                        </div>
                      ) : (
                        <>
                          {sortedRestoreSnapshots.matching.length > 0 && (
                            <div className="bg-teal-50/50 px-3 py-1.5 text-[10px] font-semibold tracking-wider text-teal-800 uppercase dark:bg-[#193028]/60 dark:text-[#7fd4b8]">
                              {MONTH_NAMES[month - 1]} {year}
                            </div>
                          )}
                          {[...sortedRestoreSnapshots.matching, ...sortedRestoreSnapshots.others]
                            .slice(0, 8)
                            .map((snap) => (
                              <button
                                key={snap.id}
                                type="button"
                                onClick={() => {
                                  setRestoreMenuOpen(false);
                                  onRestoreSnapshot(snap, 'worksheets', true);
                                }}
                                className="flex w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-[var(--app-ink)]">
                                    {snap.title}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-[var(--app-ink-muted)]">
                                    {MONTH_NAMES[snap.month - 1]} {snap.year} · {snap.employees.length} staff ·{' '}
                                    {new Date(snap.updatedAt || snap.createdAt).toLocaleDateString()}
                                  </div>
                                </div>
                                <span className="mt-0.5 shrink-0 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 dark:bg-[#193028] dark:text-[#7fd4b8]">
                                  Restore
                                </span>
                              </button>
                            ))}
                        </>
                      )}
                    </div>
                    <div className="border-t border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRestoreMenuOpen(false);
                          onNavigate('history');
                        }}
                        className="flex w-full items-center justify-center gap-1 rounded-md py-1 text-xs font-semibold text-teal-800 hover:bg-[var(--app-surface-muted)] dark:text-[#7fd4b8]"
                      >
                        Open Full Report History
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={summaries.length === 0}
            onClick={() => setEmailTargets(summaries)}
            title="Send each employee their individual DTR via Gmail"
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/35 bg-teal-50/80 px-3.5 py-2 text-xs font-semibold text-teal-900 transition-colors hover:border-teal-700/60 hover:bg-teal-100/80 disabled:cursor-not-allowed disabled:opacity-45 dark:border-teal-500/40 dark:bg-[#193028] dark:text-[#b7e8d6] dark:hover:bg-[#203c32] whitespace-nowrap shrink-0"
          >
            <Mail className="h-3.5 w-3.5" />
            Email DTRs{emailableCount > 0 ? ` (${emailableCount})` : ''}
          </button>
          <div ref={allReportsMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setAllReportsMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              All Reports
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </button>
            {allReportsMenuOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-68 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xl">
                <div className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/70 px-3.5 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--app-ink)]">
                    Generate All Reports
                  </div>
                  <div className="text-[11px] text-[var(--app-ink-muted)]">
                    Form 7, MPWRS &amp; Transmittals ({MONTH_NAMES[month - 1]} {year})
                  </div>
                </div>
                <div className="p-1.5 space-y-0.5">
                  {onExportAllReportsPdf && (
                    <button
                      type="button"
                      onClick={() => {
                        setAllReportsMenuOpen(false);
                        onExportAllReportsPdf();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                    >
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-[#e58c94]" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--app-ink)]">
                          PDF Package (.pdf)
                        </div>
                        <div className="text-[11px] text-[var(--app-ink-muted)]">
                          All 6 reports with exact folio sizes
                        </div>
                      </div>
                    </button>
                  )}
                  {onExportAllReportsExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        setAllReportsMenuOpen(false);
                        onExportAllReportsExcel();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                    >
                      <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--app-ink)]">
                          Excel Package (.xlsx)
                        </div>
                        <div className="text-[11px] text-[var(--app-ink-muted)]">
                          All 6 formatted sheets in one file
                        </div>
                      </div>
                    </button>
                  )}
                  <div className="my-1 border-t border-[var(--app-border)]/70" />
                  <button
                    type="button"
                    onClick={() => {
                      setAllReportsMenuOpen(false);
                      onExportForm7AndMpwrs();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)]"
                  >
                    <FileCheck2 className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
                    Form 7 &amp; MPWRS Only (.xlsx)
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onExportWorkbook}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
            Full Workbook
          </button>
        </div>
      </div>

      {/* Single-Surface 4-Column KPI Strip */}
      <div className="grid grid-cols-1 divide-y divide-[var(--app-border)] overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="px-5 py-4.5">
          <div className="text-xs font-medium text-[var(--app-ink-muted)]">Roster Loaded</div>
          <div className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-[var(--app-ink)] tabular-nums">
            {summaries.length}
          </div>
          <div className="mt-2 text-xs text-[var(--app-ink-muted)] tabular-nums">
            {jhsCount} JHS · {shsCount} SHS
            {ntpCount > 0 ? ` · ${ntpCount} NTP` : ` · ${nonTeachingCount} Non-Teaching`}
          </div>
        </div>

        <div className="border-t border-[var(--app-border)] px-5 py-4.5 sm:border-t-0 sm:border-l lg:border-l-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-[var(--app-ink-muted)]">DTRs Recorded</span>
            <span className="font-mono text-[11px] font-medium text-teal-700 dark:text-[#7fd4b8] tabular-nums">
              {Math.round(importedRatio * 100)}%
            </span>
          </div>
          <div className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-teal-800 dark:text-[#7fd4b8] tabular-nums">
            {importedCount}
            <span className="text-base font-normal text-[var(--app-ink-muted)]">
              {' '}
              / {summaries.length}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
            <div
              className="h-full origin-left bg-teal-600 transition-transform duration-300 dark:bg-[#5eb89b]"
              style={{ transform: `scaleX(${importedRatio})` }}
            />
          </div>
        </div>

        <div className="border-t border-[var(--app-border)] px-5 py-4.5 lg:border-t-0">
          <div className="text-xs font-medium text-[var(--app-ink-muted)]">
            Total Deductions (D/HH/MM)
          </div>
          <div
            className={`mt-1.5 font-mono text-[26px] leading-none font-semibold tabular-nums ${
              totalDedMins > 0
                ? 'text-rose-700 dark:text-[#e58c94]'
                : 'text-[var(--app-ink)]'
            }`}
          >
            {formatDHM(totalDedMins, settings.minutesPerDay)}
          </div>
          <div className="mt-2 text-xs text-[var(--app-ink-muted)] tabular-nums">
            {totalAbsentDays} absent day{totalAbsentDays === 1 ? '' : 's'} ·{' '}
            {withDeductionCount} staff affected
          </div>
        </div>

        <div className="border-t border-[var(--app-border)] px-5 py-4.5 sm:border-l lg:border-t-0 lg:border-l-0">
          <div className="text-xs font-medium text-[var(--app-ink-muted)]">
            Est. Salary Deduction
          </div>
          <div className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-[var(--app-ink)] tabular-nums">
            {formatPHP(totalEstSalaryDed)}
          </div>
          <div className="mt-2 text-xs text-[var(--app-ink-muted)] tabular-nums">
            {settings.workingDaysPerMonth} working days / month
          </div>
        </div>
      </div>

      {/* Rules, Holidays & Event History Bar */}
      {(onOpenRulesAndHolidays || onOpenEventHistory) && (() => {
        const currentMonthKey = `${year}-${String(month).padStart(2, '0')}`;
        const scheduledEvents = settings.holidaysByMonth?.[currentMonthKey] || [];
        return (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-surface-muted)] text-teal-700 dark:text-[#7fd4b8]">
                <CalendarDays className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--app-ink)]">
                  Rules &amp; Holidays — {MONTH_NAMES[month - 1]} {year}
                </div>
                <div className="truncate text-[11px] text-[var(--app-ink-muted)]">
                  {scheduledEvents.length === 0
                    ? 'No holidays or suspensions scheduled for this period yet.'
                    : `${scheduledEvents.length} event${scheduledEvents.length === 1 ? '' : 's'} scheduled: ${scheduledEvents
                        .slice(0, 3)
                        .map((e) => `${MONTH_NAMES[month - 1].slice(0, 3)} ${e.day} (${e.label})`)
                        .join(', ')}${scheduledEvents.length > 3 ? ` +${scheduledEvents.length - 3} more` : ''}`}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenEventHistory && (
                <button
                  type="button"
                  onClick={onOpenEventHistory}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--app-ink)] transition-colors hover:border-teal-600/50 hover:text-teal-800 dark:hover:text-[#7fd4b8] whitespace-nowrap"
                >
                  <History className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
                  Event History{eventHistoryCount > 0 ? ` (${eventHistoryCount})` : ''}
                </button>
              )}
              {onOpenRulesAndHolidays && (
                <button
                  type="button"
                  onClick={onOpenRulesAndHolidays}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/35 bg-teal-50/80 px-3.5 py-1.5 text-xs font-semibold text-teal-900 transition-colors hover:border-teal-700/60 hover:bg-teal-100/80 dark:border-teal-500/40 dark:bg-[#193028] dark:text-[#b7e8d6] dark:hover:bg-[#203c32] whitespace-nowrap"
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Rules &amp; Holidays
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {importedCount === 0 && otherPeriodsWithDtrs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
            <span>
              No DTRs recorded for <strong>{MONTH_NAMES[month - 1]} {year}</strong> yet, but{' '}
              <strong>
                {otherPeriodsWithDtrs[0].count} DTR{otherPeriodsWithDtrs[0].count === 1 ? '' : 's'}
              </strong>{' '}
              already exist under{' '}
              <strong>
                {MONTH_NAMES[otherPeriodsWithDtrs[0].month - 1]} {otherPeriodsWithDtrs[0].year}
              </strong>
              .
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {otherPeriodsWithDtrs.slice(0, 3).map((p) => (
              <button
                key={`${p.year}-${p.month}`}
                type="button"
                onClick={() => onChangeMonthYear(p.month, p.year)}
                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                View {MONTH_NAMES[p.month - 1]} {p.year} ({p.count})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2-Step Upload Workflow Band */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
        {/* Step 01: DataSet Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingDataSet(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingDataSet(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingDataSet(false);
            if (!isImportingDataSet && e.dataTransfer.files?.length) {
              void handleDataSetDrop(e.dataTransfer.files);
            }
          }}
          className={`flex flex-col justify-between rounded-xl border-2 border-dashed p-5 transition-colors ${
            isDraggingDataSet
              ? 'border-teal-600 bg-teal-50/80 dark:border-[#5eb89b] dark:bg-[#1e352d]'
              : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-teal-500/70'
          }`}
        >
          <input
            ref={dataSetDropRef}
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleDataSetDrop(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--app-surface-muted)] text-teal-700 dark:text-[#7fd4b8]">
              {isImportingDataSet ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--app-ink-muted)] uppercase">
                  Step 01 · Roster &amp; Schedules
                </div>
                <span className="font-mono text-[11px] text-[var(--app-ink-muted)] tabular-nums">
                  DataSet!A{dataSetStartRow}:A{dataSetEndRow ?? ''}
                </span>
              </div>
              <h3 className="mt-0.5 text-[15px] font-semibold text-[var(--app-ink)]">
                Upload DataSet Excel
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                Drag and drop your `.xlsx`, `.xlsm`, `.xls`, or `.csv` workbook to populate Form 7 and MPWRS with employee profiles and teaching schedules.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isImportingDataSet}
                onClick={() => dataSetDropRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-2 text-xs font-semibold text-[var(--app-ink)] transition-colors hover:border-teal-600/50 disabled:opacity-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                {isImportingDataSet ? 'Reading DataSet...' : 'Choose DataSet File'}
              </button>
              {!confirmClearRoster ? (
                <button
                  type="button"
                  disabled={summaries.length === 0 || isImportingDataSet}
                  onClick={() => {
                    setConfirmClearRoster(true);
                    setConfirmClear(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:border-rose-800 dark:hover:bg-[#301b1e] dark:hover:text-[#f0b4ba] whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Roster
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearRoster();
                      setConfirmClearRoster(false);
                      setDataSetStatus(null);
                    }}
                    className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearRoster(false)}
                    className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('dataset')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 transition-colors hover:text-teal-900 dark:text-[#7fd4b8] dark:hover:text-[#a2e4ce] whitespace-nowrap"
            >
              Manage Roster
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {dataSetStatus && (
            <div
              className={`mt-3.5 flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                dataSetStatus.type === 'success'
                  ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                  : 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]'
              }`}
            >
              <div className="flex min-w-0 items-start gap-2">
                {dataSetStatus.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700 dark:text-[#e58c94]" />
                )}
                <span>{dataSetStatus.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setDataSetStatus(null)}
                aria-label="Dismiss DataSet message"
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Step 02: Bulk DTR Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingDtr(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingDtr(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingDtr(false);
            if (!isParsingDtr && e.dataTransfer.files?.length) {
              void handleBulkDtrDrop(e.dataTransfer.files);
            }
          }}
          className={`flex flex-col justify-between rounded-xl border-2 border-dashed p-5 transition-colors ${
            isDraggingDtr
              ? 'border-teal-600 bg-teal-50/80 dark:border-[#5eb89b] dark:bg-[#1e352d]'
              : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-teal-500/70'
          }`}
        >
          <input
            ref={dtrDropRef}
            type="file"
            multiple
            accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleBulkDtrDrop(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              {isParsingDtr ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileUp className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-[11px] font-semibold tracking-wider text-teal-700 dark:text-[#7fd4b8] uppercase">
                  Step 02 · Form 48 Time Logs
                </div>
                <span className="font-mono text-[11px] text-[var(--app-ink-muted)] tabular-nums">
                  Auto-detects Month &amp; Year
                </span>
              </div>
              <h3 className="mt-0.5 text-[15px] font-semibold text-[var(--app-ink)]">
                Drop Bulk DTR PDFs
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                {isParsingDtr
                  ? dtrProgress || 'Extracting DTR time logs...'
                  : 'Drop multiple PDF DTRs or scans (PNG/JPG/WebP) to read timestamps in parallel and place them directly into each employee worksheet.'}
              </p>
              {isParsingDtr && (
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-teal-100 dark:bg-[#1d352d]">
                  <div
                    className="h-full origin-left bg-teal-600 transition-transform duration-300 dark:bg-[#5eb89b]"
                    style={{ transform: `scaleX(${dtrProgressRatio})` }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isParsingDtr}
                onClick={() => dtrDropRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 whitespace-nowrap"
              >
                <FileUp className="h-3.5 w-3.5" />
                {isParsingDtr ? 'Reading DTRs...' : 'Select Bulk DTR Files'}
              </button>
              {!confirmClear ? (
                <button
                  type="button"
                  disabled={isParsingDtr}
                  onClick={() => {
                    setConfirmClear(true);
                    setConfirmClearRoster(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:border-rose-800 dark:hover:bg-[#301b1e] dark:hover:text-[#f0b4ba] whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear Worksheets
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllLogs();
                      setConfirmClear(false);
                      setDtrStatus(null);
                    }}
                    className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('import-dtr')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 transition-colors hover:text-teal-900 dark:text-[#7fd4b8] dark:hover:text-[#a2e4ce] whitespace-nowrap"
            >
              Full Import View
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {dtrStatus && (
            <div
              className={`mt-3.5 rounded-lg border px-3 py-2 text-xs ${
                dtrStatus.type === 'success'
                  ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                  : dtrStatus.type === 'warning'
                  ? 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]'
                  : 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  {dtrStatus.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="font-medium">{dtrStatus.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDtrStatus(null)}
                  aria-label="Dismiss DTR upload message"
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {dtrStatus.skipped.length > 0 && (
                <ul className="mt-1.5 max-h-24 space-y-0.5 overflow-y-auto border-t border-current/15 pt-1.5 text-[11px] opacity-90">
                  {dtrStatus.skipped.map((sk, idx) => (
                    <li key={`${sk.fileName}-${idx}`} className="truncate">
                      <span className="font-mono font-medium">{sk.fileName}</span> — {sk.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Split: Attendance Summary Table (8 cols) + Secondary Rail (4 cols) */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Primary Attendance Summary Table */}
        <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] lg:col-span-8">
          <div className="flex flex-col justify-between gap-3 border-b border-[var(--app-border)] px-5 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-[var(--app-ink)]">
                Attendance Summary
              </h3>
              <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
                {summaries.length === 0
                  ? `${MONTH_NAMES[month - 1]} ${year} · Waiting for DataSet upload`
                  : `${filteredSummaries.length} of ${summaries.length} staff · Click any row to open worksheet`}
              </p>
            </div>

            {summaries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search staff..."
                    className="w-44 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                  />
                </div>
                <div className="inline-flex items-center rounded-lg bg-[var(--app-surface-muted)] p-0.5">
                  {([
                    { id: 'all', label: 'All' },
                    { id: 'teaching', label: 'Teaching' },
                    { id: 'non_teaching', label: 'Non-Teaching' },
                  ] as const).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setClassFilter(c.id)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        classFilter === c.id
                          ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                          : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center rounded-lg bg-[var(--app-surface-muted)] p-0.5">
                  {(ntpCount > 0 ? (['all', 'JHS', 'SHS', 'NTP'] as const) : (['all', 'JHS', 'SHS'] as const)).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDeptFilter(d)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        deptFilter === d
                          ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                          : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                      }`}
                    >
                      {d === 'all' ? 'All' : d}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {summaries.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--app-surface-muted)] text-[var(--app-ink-muted)]">
                <Users className="h-6 w-6" />
              </div>
              <h4 className="mt-4 text-sm font-semibold text-[var(--app-ink)]">
                No employees loaded yet
              </h4>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--app-ink-muted)]">
                Upload your school&apos;s DataSet Excel file above to generate employee worksheets, populate Form 7 and MPWRS, and begin matching Form 48 PDFs.
              </p>
              <button
                type="button"
                onClick={onTriggerDataSetUpload}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#1a2c25] px-4 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-[#243d33] dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Upload DataSet Excel
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[11px] font-semibold text-[var(--app-ink-muted)]">
                    <th className="px-5 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Dept</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Abs.</th>
                    <th className="px-3 py-2.5 text-right">Late/UT</th>
                    <th className="px-3 py-2.5 text-right">D/HH/MM</th>
                    <th className="px-3 py-2.5 text-right">Est. Ded.</th>
                    <th className="px-4 py-2.5">Remarks</th>
                    <th className="px-3 py-2.5 text-center">Email</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)]/70">
                  {filteredSummaries.map((s) => (
                    <tr
                      key={s.employee.id}
                      onClick={() => {
                        setSelectedEmployeeId(s.employee.id);
                        onOpenWorksheet(s.employee.id);
                      }}
                      className="cursor-pointer transition-colors hover:bg-teal-50/55 dark:hover:bg-[#1e3129]"
                    >
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="font-semibold text-[var(--app-ink)]">
                          {s.employee.name}
                        </div>
                        <div className="text-[11px] text-[var(--app-ink-muted)]">
                          {s.employee.positionTitle} ·{' '}
                          {resolvePersonnelCategory(s.employee) === 'non_teaching'
                            ? 'Non-Teaching'
                            : 'Teaching'}{' '}
                          · {s.employee.sheetTabName}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-medium text-[var(--app-ink-secondary)] whitespace-nowrap">
                        {s.employee.department}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {!s.hasAnyDtrLog ? (
                          <span className="text-[var(--app-ink-muted)]">No DTR yet</span>
                        ) : s.incompleteDates.length > 0 ? (
                          <span className="font-medium text-amber-700 dark:text-[#e2b45d]">
                            {s.incompleteDates.length} incomplete
                          </span>
                        ) : (
                          <span className="font-medium text-teal-700 dark:text-[#7fd4b8]">
                            Imported
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                        {s.totalAbsentDaysCount > 0 ? `${s.totalAbsentDaysCount}d` : '0'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                        {s.totalLateMins + s.totalUtMins > 0
                          ? `${s.totalLateMins + s.totalUtMins}m`
                          : '0m'}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          s.totalDedMins > 0
                            ? 'text-rose-700 dark:text-[#e58c94]'
                            : 'text-teal-800 dark:text-[#7fd4b8]'
                        }`}
                      >
                        {s.totalDedFormatted}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[var(--app-ink)] tabular-nums whitespace-nowrap">
                        {formatPHP(s.estimatedSalaryDeduction)}
                      </td>
                      <td className="px-4 py-3 text-[var(--app-ink-secondary)] whitespace-nowrap">
                        {s.remarksText}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEmailTargets([s]);
                          }}
                          title={
                            isValidEmailAddress(s.employee.email)
                              ? `Email DTR to ${s.employee.email}`
                              : 'No valid email address on file'
                          }
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                            isValidEmailAddress(s.employee.email)
                              ? 'border-[var(--app-border)] bg-[var(--app-surface)] text-teal-700 hover:border-teal-600 hover:bg-teal-50 dark:text-[#7fd4b8] dark:hover:bg-[#1e352d]'
                              : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-muted)] opacity-60 hover:opacity-100'
                          }`}
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredSummaries.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-5 py-10 text-center text-xs text-[var(--app-ink-muted)]"
                      >
                        No employees match &ldquo;{searchQuery}&rdquo; in this department.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Secondary Right Rail */}
        <div className="space-y-5 lg:col-span-4">
          {/* Employee Spotlight */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
            <div className="border-b border-[var(--app-border)] px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-[var(--app-ink)]">
                  Employee Spotlight
                </h3>
                {selected && (
                  <span className="font-mono text-[11px] text-[var(--app-ink-muted)]">
                    {selected.employee.department}
                  </span>
                )}
              </div>
              {summaries.length > 0 && (
                <select
                  value={selected?.employee.id || ''}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  aria-label="Select employee"
                  className="mt-2.5 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                >
                  {summaries.map((s) => (
                    <option key={s.employee.id} value={s.employee.id} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                      {s.employee.name} ({s.employee.department})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {selected ? (
              <div className="p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[var(--app-ink)]">
                      {selected.employee.name}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--app-ink-muted)]">
                      {selected.employee.positionTitle}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-[var(--app-ink-muted)] shrink-0 tabular-nums">
                    {selected.employee.empNo || '—'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-y border-[var(--app-border)] py-3.5 text-xs">
                  <div>
                    <div className="text-[var(--app-ink-muted)]">Gross Salary</div>
                    <div className="mt-0.5 font-mono font-semibold text-[var(--app-ink)] tabular-nums">
                      {formatPHP(selected.employee.basicMonthlySalary)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--app-ink-muted)]">Deduction (D/HH/MM)</div>
                    <div
                      className={`mt-0.5 font-mono font-semibold tabular-nums ${
                        selected.totalDedMins > 0
                          ? 'text-rose-700 dark:text-[#e58c94]'
                          : 'text-teal-800 dark:text-[#7fd4b8]'
                      }`}
                    >
                      {selected.totalDedFormatted}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--app-ink-muted)]">Reason</div>
                    <div className="mt-0.5 truncate font-medium text-[var(--app-ink-secondary)]">
                      {selected.reasonText}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--app-ink-muted)]">Form 7 Remark</div>
                    <div className="mt-0.5 truncate font-medium text-[var(--app-ink-secondary)]">
                      {selected.remarksText}
                    </div>
                  </div>
                </div>

                <div className="mt-3 text-[11px] text-[var(--app-ink-muted)] truncate">
                  {selected.sourceFileName
                    ? `Source: ${selected.sourceFileName}`
                    : 'No PDF DTR imported yet for this month.'}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenWorksheet(selected.employee.id)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1a2c25] px-3.5 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-[#243d33] dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                  >
                    Open Employee Worksheet
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmailTargets([selected])}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-2 text-xs font-semibold text-[var(--app-ink)] transition-colors hover:border-teal-600/60 hover:bg-teal-50/70 hover:text-teal-900 dark:hover:bg-[#1e352d] dark:hover:text-[#9ce0ca] whitespace-nowrap"
                  >
                    <Mail className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                    Email Individual DTR
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-5 py-8 text-center text-xs text-[var(--app-ink-muted)]">
                Select an employee here once your DataSet roster is loaded.
              </div>
            )}
          </div>

          {/* Official Reports */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
            <div className="border-b border-[var(--app-border)] px-5 py-4">
              <h3 className="text-[15px] font-semibold text-[var(--app-ink)]">
                Official Reports
              </h3>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { tab: 'jhs_form7', label: 'JHS Form 7', icon: FileText },
                    { tab: 'shs_form7', label: 'SHS Form 7', icon: FileText },
                    { tab: 'jhs_mpwrs', label: 'JHS-MPWRS', icon: FileSpreadsheet },
                    { tab: 'shs_mpwrs', label: 'SHS-MPWRS', icon: FileSpreadsheet },
                    { tab: 'jhs_transmittal', label: 'JHS Transmittal', icon: FileCheck2 },
                    { tab: 'shs_transmittal', label: 'SHS Transmittal', icon: FileCheck2 },
                  ] as const
                ).map(({ tab, label, icon: Icon }) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => onOpenReport(tab)}
                    className="group flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2.5 text-left text-xs font-semibold text-[var(--app-ink)] transition-colors hover:border-teal-500/70 hover:bg-teal-50/70 hover:text-teal-900 dark:hover:bg-[#1e352d] dark:hover:text-[#9ce0ca] whitespace-nowrap"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--app-ink-muted)] group-hover:text-teal-700 dark:group-hover:text-[#7fd4b8]" />
                      <span className="truncate">{label}</span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--app-ink-muted)] opacity-50 group-hover:text-teal-600 group-hover:opacity-100 dark:group-hover:text-[#7fd4b8]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <UploadProgressModal
        open={uploadModalOpen}
        isBusy={isImportingDataSet || isParsingDtr}
        title={uploadModalTitle}
        statusText={
          isParsingDtr
            ? dtrProgress || 'Extracting DTR time logs...'
            : 'Importing employee roster and schedules...'
        }
        progressRatio={isParsingDtr ? dtrProgressRatio : undefined}
        countLabel={uploadModalCountLabel}
        summary={uploadModalSummary}
        onDismiss={() => {
          setUploadModalOpen(false);
          setUploadModalSummary(null);
        }}
      />

      <EmailDtrModal
        open={emailTargets !== null}
        targets={emailTargets || []}
        settings={settings}
        month={month}
        year={year}
        effectiveOnline={effectiveOnline}
        defaultSenderEmail={defaultSenderEmail}
        onSwitchOnline={onSwitchOnline}
        onAttachDtrFile={onAttachDtrFile}
        onClose={() => setEmailTargets(null)}
        onSentSummary={(sentCount, failedCount) => {
          if (failedCount === 0 && sentCount > 0) {
            onToast?.(`Sent ${sentCount} individual DTR email${sentCount === 1 ? '' : 's'} via Gmail`);
          } else if (sentCount > 0) {
            onToast?.(`Sent ${sentCount} email${sentCount === 1 ? '' : 's'} (${failedCount} failed)`);
          }
        }}
      />
    </div>
  );
}
