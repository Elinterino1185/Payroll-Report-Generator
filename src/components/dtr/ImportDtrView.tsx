import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  FileUp,
  Loader2,
  Search,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ComputedEmployeeSummary,
  Department,
  ParsedDtrRecordFromApi,
  SchoolEmployee,
  SchoolSettings,
  StagedDtrImportItem,
} from '../../types/dtr';
import {
  deduplicateSelectedFiles,
  parseDtrFilesBatch,
} from '../../utils/dtrUpload';
import {
  UploadModalSummary,
  UploadProgressModal,
} from './UploadProgressModal';
import {
  computeEmployeeAttendance,
  FLEX_DEFAULTS,
  formatDHM,
  formatHM,
  formatPHP,
  formatTime12h,
  getShortDedCode,
  matchEmployeeToRoster,
  MONTH_NAMES,
  normalizeTimeString,
  resolveScheduleType,
} from '../../utils/dtrEngine';

interface DisregardedDtrItem {
  id: string;
  fileName: string;
  employeeName: string;
  empNo: string;
  reason: string;
}

interface ImportDtrViewProps {
  employees: SchoolEmployee[];
  summaries?: ComputedEmployeeSummary[];
  settings: SchoolSettings;
  month: number;
  year: number;
  otherPeriodsWithDtrs?: { month: number; year: number; count: number }[];
  preselectedEmployeeId?: string | null;
  effectiveOnline?: boolean;
  onSwitchOnline?: () => void;
  onApplyRecords: (
    items: {
      employeeId: string;
      fileName: string;
      record: ParsedDtrRecordFromApi;
    }[],
    options?: { stayOnImport?: boolean; autoSwitchPeriod?: boolean }
  ) => void;
  onChangeMonthYear?: (month: number, year: number) => void;
  onOpenWorksheet?: (employeeId: string) => void;
}

type ReportStatusFilter =
  | 'uploaded'
  | 'all'
  | 'deductions'
  | 'incomplete'
  | 'ontime'
  | 'missing';

export function ImportDtrView({
  employees,
  summaries = [],
  settings,
  month,
  year,
  otherPeriodsWithDtrs = [],
  preselectedEmployeeId,
  effectiveOnline = true,
  onSwitchOnline,
  onApplyRecords,
  onChangeMonthYear,
  onOpenWorksheet,
}: ImportDtrViewProps) {
  const [staged, setStaged] = useState<StagedDtrImportItem[]>([]);
  const [disregarded, setDisregarded] = useState<DisregardedDtrItem[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [isParsing, setIsParsing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressRatio, setProgressRatio] = useState(0);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadModalCountLabel, setUploadModalCountLabel] = useState('');
  const [uploadModalSummary, setUploadModalSummary] = useState<UploadModalSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [reportFilter, setReportFilter] = useState<ReportStatusFilter>('uploaded');
  const [reportDept, setReportDept] = useState<'all' | Department>('all');
  const [reportSearch, setReportSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const reportStats = useMemo(() => {
    const uploaded = summaries.filter((s) => s.hasAnyDtrLog);
    const missing = summaries.length - uploaded.length;
    const withDeductions = uploaded.filter((s) => s.totalDedMins > 0).length;
    const incomplete = uploaded.filter(
      (s) => s.totalDedMins === 0 && s.incompleteDates.length > 0
    ).length;
    const onTime = uploaded.filter(
      (s) => s.totalDedMins === 0 && s.incompleteDates.length === 0
    ).length;
    const totalDedMins = uploaded.reduce((sum, s) => sum + s.totalDedMins, 0);
    const totalEstDed = uploaded.reduce(
      (sum, s) => sum + s.estimatedSalaryDeduction,
      0
    );
    return {
      total: summaries.length,
      uploaded: uploaded.length,
      missing,
      withDeductions,
      incomplete,
      onTime,
      totalDedMins,
      totalEstDed,
    };
  }, [summaries]);

  const filteredReportRows = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return summaries.filter((s) => {
      if (reportDept !== 'all' && s.employee.department !== reportDept) return false;
      if (reportFilter === 'uploaded' && !s.hasAnyDtrLog) return false;
      if (reportFilter === 'missing' && s.hasAnyDtrLog) return false;
      if (reportFilter === 'deductions' && (!s.hasAnyDtrLog || s.totalDedMins <= 0)) return false;
      if (
        reportFilter === 'incomplete' &&
        (!s.hasAnyDtrLog || s.totalDedMins > 0 || s.incompleteDates.length === 0)
      ) {
        return false;
      }
      if (
        reportFilter === 'ontime' &&
        (!s.hasAnyDtrLog || s.totalDedMins > 0 || s.incompleteDates.length > 0)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.employee.name.toLowerCase().includes(q) ||
        s.employee.sheetTabName.toLowerCase().includes(q) ||
        s.employee.empNo.toLowerCase().includes(q) ||
        (s.sourceFileName || '').toLowerCase().includes(q)
      );
    });
  }, [summaries, reportFilter, reportDept, reportSearch]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => {
      const ext = f.name.toLowerCase();
      return (
        f.type === 'application/pdf' ||
        f.type.startsWith('image/') ||
        ext.endsWith('.pdf') ||
        ext.endsWith('.png') ||
        ext.endsWith('.jpg') ||
        ext.endsWith('.jpeg') ||
        ext.endsWith('.webp')
      );
    });

    if (files.length === 0) {
      setErrorMsg('Please select PDF DTR files (or PNG/JPG scans of Form 48 / biometric DTRs).');
      return;
    }

    setErrorMsg(null);
    setIsParsing(true);
    const { uniqueFiles, duplicateFiles } = deduplicateSelectedFiles(files);
    const seenKeys = new Set<string>(
      staged
        .filter((s) => !s.applied && s.matchedEmployeeId)
        .map((s) => `${s.matchedEmployeeId}:${s.record.month || month}:${s.record.year || year}`)
    );

    const totalCount = uniqueFiles.length;
    let appliedTotal = 0;
    let needsMatchTotal = 0;
    let disregardedTotal = duplicateFiles.length;
    let failedCount = 0;
    let firstError: string | null = null;

    if (duplicateFiles.length > 0) {
      const dupEntries: DisregardedDtrItem[] = duplicateFiles.map((f, dIdx) => ({
        id: `dup_sel_${Date.now()}_${dIdx}`,
        fileName: f.name,
        employeeName: 'Duplicate file',
        empNo: '',
        reason: 'Same file selected twice — skipped',
      }));
      setDisregarded((prev) => [...dupEntries, ...prev]);
    }

    const initMsg =
      totalCount === 1
        ? `Reading ${uniqueFiles[0].name}...`
        : `Reading 0 of ${totalCount} files (up to 4 in parallel)...`;
    setProgressText(initMsg);
    setProgressRatio(0.08);
    setUploadModalOpen(true);
    setUploadModalCountLabel(`0 of ${totalCount} files processed`);
    setUploadModalSummary(null);

    const modalSkipped: { fileName: string; reason: string }[] = duplicateFiles.map((f) => ({
      fileName: f.name,
      reason: 'Same file selected twice — skipped',
    }));
    const periodCounts = new Map<string, { m: number; y: number; count: number }>();

    try {
      await parseDtrFilesBatch(uniqueFiles, {
        defaultMonth: month,
        defaultYear: year,
        concurrency: 4,
        allowCloudFallback: effectiveOnline,
        onProgress: (done, total) => {
          setProgressRatio(total > 0 ? Math.max(0.08, done / total) : 1);
          setUploadModalCountLabel(`${done} of ${total} files processed · ${appliedTotal} loaded`);
          setProgressText(
            total === 1
              ? `Finishing ${uniqueFiles[0].name}...`
              : `Reading ${done} of ${total} done · ${appliedTotal} loaded...`
          );
        },
        onItemComplete: (result, i) => {
          if (!result.ok) {
            failedCount += 1;
            disregardedTotal += 1;
            const reason = result.error || 'Failed to parse file';
            if (!firstError) firstError = result.error || `Failed to parse ${result.fileName}`;
            modalSkipped.push({ fileName: result.fileName, reason });
            setDisregarded((prev) => [
              {
                id: `dis_${Date.now()}_${i}_err`,
                fileName: result.fileName,
                employeeName: 'Could not read file',
                empNo: '',
                reason,
              },
              ...prev,
            ]);
            return;
          }

          if (result.records.length === 0) {
            disregardedTotal += 1;
            modalSkipped.push({
              fileName: result.fileName,
              reason: 'No readable DTR rows found',
            });
            setDisregarded((prev) => [
              {
                id: `dis_${Date.now()}_${i}_empty`,
                fileName: result.fileName,
                employeeName: 'No DTR entries detected',
                empNo: '',
                reason: 'No readable DTR rows found',
              },
              ...prev,
            ]);
            return;
          }

          const autoAppliedForFile: StagedDtrImportItem[] = [];
          const unmatchedForFile: StagedDtrImportItem[] = [];
          const disForFile: DisregardedDtrItem[] = [];

          for (let rIdx = 0; rIdx < result.records.length; rIdx++) {
            const rec = result.records[rIdx];
            if (!rec.entries || rec.entries.length === 0) {
              disForFile.push({
                id: `dis_${Date.now()}_${i}_${rIdx}_empty`,
                fileName: result.fileName,
                employeeName: rec.employeeName || 'No DTR entries detected',
                empNo: rec.empNo || '',
                reason: 'No readable DTR rows found',
              });
              continue;
            }

            let matchedEmployeeId: string | null = null;
            let matchConfidence: StagedDtrImportItem['matchConfidence'] = 'unmatched';

            if (preselectedEmployeeId && uniqueFiles.length === 1 && result.records.length === 1) {
              matchedEmployeeId = preselectedEmployeeId;
              matchConfidence = 'exact';
            } else {
              const match = matchEmployeeToRoster(
                rec.employeeName,
                rec.empNo,
                employees,
                result.fileName
              );
              matchedEmployeeId = match.employeeId;
              matchConfidence = match.confidence;
            }

            if (!matchedEmployeeId) {
              disForFile.push({
                id: `dis_${Date.now()}_${i}_${rIdx}_nonroster`,
                fileName: result.fileName,
                employeeName: rec.employeeName || 'Unmatched employee',
                empNo: rec.empNo || '',
                reason: rec.employeeName
                  ? `"${rec.employeeName}" is not in your DataSet roster — skipped`
                  : 'Not in your DataSet roster — skipped',
              });
              continue;
            }

            const recMonth = rec.month >= 1 && rec.month <= 12 ? rec.month : month;
            const recYear = rec.year >= 2000 && rec.year <= 2100 ? rec.year : year;
            const dedupKey = `${matchedEmployeeId}:${recMonth}:${recYear}`;
            if (seenKeys.has(dedupKey)) {
              disForFile.push({
                id: `dup_${Date.now()}_${i}_${rIdx}`,
                fileName: result.fileName,
                employeeName: rec.employeeName || 'Duplicate copy',
                empNo: rec.empNo || '',
                reason: 'Duplicate DTR copy skipped',
              });
              continue;
            }
            seenKeys.add(dedupKey);
            const pKey = `${recYear}-${recMonth}`;
            const prevP = periodCounts.get(pKey);
            if (prevP) prevP.count += 1;
            else periodCounts.set(pKey, { m: recMonth, y: recYear, count: 1 });

            autoAppliedForFile.push({
              id: `staged_${Date.now()}_${i}_${rIdx}`,
              fileName: result.fileName,
              record: rec,
              matchedEmployeeId,
              matchConfidence,
              applied: true,
            });
          }

          if (disForFile.length > 0) {
            disregardedTotal += disForFile.length;
            setDisregarded((prev) => [...disForFile, ...prev]);
          }

          if (unmatchedForFile.length > 0) {
            needsMatchTotal += unmatchedForFile.length;
            setStaged((prev) => [...unmatchedForFile, ...prev]);
          }

          if (autoAppliedForFile.length > 0) {
            appliedTotal += autoAppliedForFile.length;
            setStaged((prev) => [...autoAppliedForFile, ...prev]);
            if (uniqueFiles.length <= 2) {
              setExpandedIds((prev) => {
                const next = new Set(prev);
                autoAppliedForFile.forEach((it) => next.add(it.id));
                return next;
              });
            }
            // Stream directly into employee worksheets as each file completes
            onApplyRecords(
              autoAppliedForFile.map((it) => ({
                employeeId: it.matchedEmployeeId!,
                fileName: it.fileName,
                record: it.record,
              })),
              {
                stayOnImport:
                  uniqueFiles.length > 1 ||
                  disregardedTotal > 0 ||
                  unmatchedForFile.length > 0 ||
                  needsMatchTotal > 0,
                autoSwitchPeriod: uniqueFiles.length === 1 && result.records.length === 1,
              }
            );
          }
          for (const item of disForFile) {
            modalSkipped.push({ fileName: item.fileName, reason: item.reason });
          }
        },
      });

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
        appliedTotal > 0 && (dominantMonth !== month || dominantYear !== year);
      if (periodChanged && onChangeMonthYear) {
        onChangeMonthYear(dominantMonth, dominantYear);
      }
      const targetPeriodLabel = `${MONTH_NAMES[dominantMonth - 1]} ${dominantYear}`;

      if (failedCount > 0 && appliedTotal === 0 && needsMatchTotal === 0) {
        const msg =
          firstError || `Unable to read ${failedCount} uploaded file${failedCount > 1 ? 's' : ''}.`;
        setErrorMsg(msg);
        setUploadModalSummary({
          type: 'error',
          headline: msg,
          skipped: modalSkipped,
        });
      } else if (needsMatchTotal > 0) {
        const parts: string[] = [];
        if (appliedTotal > 0) parts.push(`${appliedTotal} loaded into ${targetPeriodLabel}`);
        parts.push(`${needsMatchTotal} need manual matching`);
        if (modalSkipped.length > 0) parts.push(`${modalSkipped.length} skipped`);
        setUploadModalSummary({
          type: 'warning',
          headline: `Processed DTRs: ${parts.join(' · ')}.`,
          detail:
            'In the Extracted DTR Queue below, select the employee name from the dropdown for any unmatched file, then click Apply to Worksheet.',
          skipped: modalSkipped.length > 0 ? modalSkipped : undefined,
        });
      } else if (failedCount > 0 || modalSkipped.length > 0) {
        const msg = `Loaded ${appliedTotal} DTR${appliedTotal === 1 ? '' : 's'} into ${targetPeriodLabel}; ${modalSkipped.length} skipped.`;
        if (failedCount > 0) {
          setErrorMsg(
            `${failedCount} file${failedCount > 1 ? 's' : ''} could not be read and ${failedCount > 1 ? 'were' : 'was'} listed under Disregarded below. All matched roster DTRs were loaded.`
          );
        }
        setUploadModalSummary({
          type: appliedTotal > 0 ? 'warning' : 'error',
          headline: msg,
          detail: periodChanged
            ? `Switched view to ${targetPeriodLabel}. Only DTRs matching employees in your DataSet roster were loaded.`
            : appliedTotal > 0
            ? 'Only DTRs matching employees in your DataSet roster were loaded.'
            : 'No uploaded DTRs matched employees in your DataSet roster.',
          skipped: modalSkipped,
        });
      } else {
        setUploadModalSummary({
          type: 'success',
          headline: `Loaded ${appliedTotal} DTR${appliedTotal === 1 ? '' : 's'} into ${targetPeriodLabel}.`,
          detail: periodChanged
            ? `Switched view to ${targetPeriodLabel} so all loaded DTRs are shown immediately.`
            : undefined,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse uploaded DTR.';
      setErrorMsg(msg);
      setUploadModalSummary({ type: 'error', headline: msg });
    } finally {
      setIsParsing(false);
      setProgressText('');
      setProgressRatio(0);
    }
  };

  const handleUpdateMatch = (itemId: string, employeeId: string) => {
    setStaged((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              matchedEmployeeId: employeeId || null,
              matchConfidence: employeeId ? 'exact' : 'unmatched',
            }
          : item
      )
    );
  };

  const handleApplySingle = (item: StagedDtrImportItem) => {
    if (!item.matchedEmployeeId) return;
    onApplyRecords([
      {
        employeeId: item.matchedEmployeeId,
        fileName: item.fileName,
        record: item.record,
      },
    ]);
    setStaged((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, applied: true } : s))
    );
  };

  const handleApplyAllMatched = () => {
    const ready = staged.filter((s) => !s.applied && s.matchedEmployeeId);
    if (ready.length === 0) return;
    onApplyRecords(
      ready.map((s) => ({
        employeeId: s.matchedEmployeeId!,
        fileName: s.fileName,
        record: s.record,
      }))
    );
    const appliedIds = new Set(ready.map((r) => r.id));
    setStaged((prev) =>
      prev.map((s) => (appliedIds.has(s.id) ? { ...s, applied: true } : s))
    );
  };

  const handleRemoveItem = (id: string) => {
    setStaged((prev) => prev.filter((s) => s.id !== id));
  };

  const pendingReadyCount = staged.filter((s) => !s.applied && s.matchedEmployeeId).length;

  return (
    <div className="space-y-6">
      {/* Upload Dropzone Card */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-ink)]">Import PDF DTRs</h2>
            <p className="mt-0.5 text-sm text-[var(--app-ink-secondary)]">
              Upload one or multiple Form 48 / biometric DTR PDFs. Only DTRs matching employees in your DataSet roster are loaded, and the month and year switch automatically to match the uploaded files.
            </p>
          </div>
          {preselectedEmployeeId && (
            <div className="text-xs font-medium text-teal-800 dark:text-teal-300 shrink-0">
              Target:{' '}
              {employees.find((e) => e.id === preselectedEmployeeId)?.name || 'Selected employee'}
            </div>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          multiple
          accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files) void handleFiles(e.dataTransfer.files);
          }}
          className={`mt-4 flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
            isDragging
              ? 'border-teal-600 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/35'
              : 'border-[var(--app-border)] bg-[var(--app-surface-muted)]'
          }`}
        >
          {isParsing ? (
            <>
              <Loader2 className="h-9 w-9 animate-spin text-teal-700 dark:text-teal-300" />
              <div className="mt-3 text-sm font-medium text-[var(--app-ink)]">
                {progressText || 'Extracting DTR time logs...'}
              </div>
              <div className="mt-1 text-xs text-[var(--app-ink-muted)]">
                Reading AM/PM Arrival &amp; Departure punches and matching against your DataSet roster.
              </div>
            </>
          ) : (
            <>
              <FileUp className="h-9 w-9 text-teal-700 dark:text-teal-300" strokeWidth={1.5} />
              <div className="mt-3 text-sm font-medium text-[var(--app-ink)]">
                Drop PDF DTR files here, or browse from your computer
              </div>
              <div className="mt-1 text-xs text-[var(--app-ink-muted)]">
                Supports single or multi-employee PDFs, scanned DTRs, PNG, and JPG · Target period: {MONTH_NAMES[month - 1]} {year}
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
              >
                <FileUp className="h-3.5 w-3.5" />
                Select PDF DTR Files
              </button>
            </>
          )}
        </div>

        {!effectiveOnline && (
          <div className="mt-4 flex flex-col justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]">
            <div className="flex items-start gap-2">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Offline Mode:</strong> Text-based PDFs and scanned/image DTRs both parse directly on this PC with no internet or API key required. Switch to Online Mode anytime to use optional cloud OCR or email staff.
              </span>
            </div>
            {onSwitchOnline && (
              <button
                type="button"
                onClick={onSwitchOnline}
                className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-black/25 dark:text-[#ebd090] whitespace-nowrap"
              >
                Switch to Online Mode
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-950/45 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Disregarded Non-Roster / Duplicate PDFs Notice */}
      {disregarded.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-500/35 dark:bg-amber-950/35">
          <div className="flex items-center justify-between gap-3 border-b border-amber-200/80 px-5 py-3 dark:border-amber-500/25">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <Ban className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
              <span>Disregarded PDFs ({disregarded.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setDisregarded([])}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40"
            >
              <X className="h-3.5 w-3.5" />
              Dismiss
            </button>
          </div>
          <div className="divide-y divide-amber-200/60 px-5 py-1 dark:divide-amber-500/20">
            {disregarded.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-amber-900 dark:text-amber-100"
              >
                <div className="min-w-0">
                  <span className="font-semibold">{item.employeeName}</span>
                  {item.empNo && (
                    <span className="ml-2 font-mono text-amber-700 dark:text-amber-300">#{item.empNo}</span>
                  )}
                  <span className="mx-2 text-amber-400">·</span>
                  <span className="font-mono text-amber-800 dark:text-amber-200">{item.fileName}</span>
                </div>
                <span className="text-amber-800 dark:text-amber-200 whitespace-nowrap">{item.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Staged Extracted Records Review */}
      {staged.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-[var(--app-ink)]">
                Extracted DTR Queue ({staged.length})
              </h3>
              <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
                Matched records are automatically loaded into their employee worksheets. If any record is unmatched, pick the employee from its dropdown and click Apply to Worksheet.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStaged([])}
                className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] whitespace-nowrap"
              >
                Clear List
              </button>
              {pendingReadyCount > 0 && (
                <button
                  type="button"
                  onClick={handleApplyAllMatched}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply Updates ({pendingReadyCount})
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-[var(--app-border)]">
            {staged.map((item) => {
              const targetEmp = employees.find((e) => e.id === item.matchedEmployeeId);
              // Preview live computation against target employee's schedule
              const previewEntries: Record<number, {
                day: number;
                amIn: string;
                amOut: string;
                pmIn: string;
                pmOut: string;
                rawRemark: string;
              }> = {};
              item.record.entries.forEach((e) => {
                if (e.day >= 1 && e.day <= 31) {
                  previewEntries[e.day] = {
                    day: e.day,
                    amIn: normalizeTimeString(e.amIn),
                    amOut: normalizeTimeString(e.amOut),
                    pmIn: normalizeTimeString(e.pmIn),
                    pmOut: normalizeTimeString(e.pmOut),
                    rawRemark: e.rawRemark || '',
                  };
                }
              });

              const previewSummary = targetEmp
                ? computeEmployeeAttendance(
                    targetEmp,
                    {
                      employeeId: targetEmp.id,
                      month: item.record.month || month,
                      year: item.record.year || year,
                      entries: previewEntries,
                      reasonOverride: '',
                      divisionAction: 'n/a',
                    },
                    item.record.month || month,
                    item.record.year || year,
                    settings
                  )
                : null;

              return (
                <div key={item.id} className="p-5">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--app-ink-muted)]">
                        <span className="font-mono text-[var(--app-ink-secondary)]">{item.fileName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {MONTH_NAMES[(item.record.month || month) - 1]} {item.record.year || year}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.record.entries.length} day rows read</span>
                        {item.record.empNo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">Emp #{item.record.empNo}</span>
                          </>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-[var(--app-ink)]">
                        Detected Name: {item.record.employeeName || 'Unknown'}
                      </div>
                      {item.record.note && (
                        <div className="text-xs text-amber-700 dark:text-amber-300">{item.record.note}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={item.matchedEmployeeId || ''}
                        disabled={item.applied}
                        onChange={(e) => handleUpdateMatch(item.id, e.target.value)}
                        aria-label="Route to employee worksheet"
                        className={`max-w-[240px] rounded-md border px-2.5 py-1.5 text-xs font-medium focus:border-teal-600 focus:outline-none dark:focus:border-teal-400 ${
                          !item.matchedEmployeeId
                            ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-950/45 dark:text-amber-200'
                            : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink)]'
                        }`}
                      >
                        <option value="">Select employee worksheet...</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.sheetTabName} — {emp.name}
                          </option>
                        ))}
                      </select>

                      {item.applied ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300 whitespace-nowrap px-2">
                          <Check className="h-3.5 w-3.5" />
                          Applied
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!item.matchedEmployeeId}
                          onClick={() => handleApplySingle(item)}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                        >
                          Apply to Worksheet
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        title="Remove from queue"
                        className="rounded p-1.5 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/45 dark:hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Computed schedule-check verdict & preview */}
                  {previewSummary && targetEmp && (() => {
                    const isFlex = resolveScheduleType(targetEmp) === 'flextime';
                    const flexInLabel = `${formatTime12h(targetEmp.flexStart || FLEX_DEFAULTS.flexStart)}–${formatTime12h(targetEmp.flexEnd || FLEX_DEFAULTS.flexEnd)}`;
                    const flexOutLabel = `${formatTime12h(targetEmp.flexOutStart || FLEX_DEFAULTS.flexOutStart)}–${formatTime12h(targetEmp.flexOutEnd || FLEX_DEFAULTS.flexOutEnd)}`;
                    const hasDeductions = previewSummary.totalDedMins > 0;
                    const hasIncomplete = previewSummary.incompleteDates.length > 0;
                    const isExpanded = expandedIds.has(item.id);
                    const checkedDays = previewSummary.days.filter(
                      (d) =>
                        d.status !== 'weekend' &&
                        d.status !== 'blank_unimported'
                    );

                    return (
                      <div className="mt-3 space-y-3 border-t border-[var(--app-border)] pt-3">
                        {/* Verdict banner */}
                        <div
                          className={`flex flex-col justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center ${
                            hasDeductions
                              ? 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-100'
                              : hasIncomplete
                              ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-100'
                              : 'border-teal-200 bg-teal-50/60 text-teal-900 dark:border-teal-500/35 dark:bg-teal-950/40 dark:text-teal-100'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {hasDeductions ? (
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" />
                            ) : hasIncomplete ? (
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                            ) : (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                            )}
                            <div>
                              <div className="font-semibold">
                                {hasDeductions
                                  ? `Deductions detected: ${previewSummary.totalDedFormatted} (D/HH/MM) · Est. ${formatPHP(previewSummary.estimatedSalaryDeduction)}`
                                  : hasIncomplete
                                  ? 'No deductions yet — incomplete punches need review'
                                  : 'On time — no absences, tardiness, or undertime'}
                              </div>
                              <div className="mt-0.5 text-[11px] opacity-90">
                                Checked against:{' '}
                                <span className="font-mono font-medium">
                                  {isFlex
                                    ? `Full Flextime (${flexInLabel} in / ${flexOutLabel} out)`
                                    : `DataSet Mon–Fri schedule (e.g. Mon ${formatTime12h(targetEmp.schedule.mon.amIn)}–${formatTime12h(targetEmp.schedule.mon.pmOut)})`}
                                </span>
                                {previewSummary.absenceDatesText && (
                                  <>
                                    <span className="mx-1.5">·</span>
                                    <span>Absences: <strong>{previewSummary.absenceDatesText}</strong></span>
                                  </>
                                )}
                                {previewSummary.tardinessDatesText && (
                                  <>
                                    <span className="mx-1.5">·</span>
                                    <span>Late/UT: <strong>{previewSummary.tardinessDatesText}</strong></span>
                                  </>
                                )}
                                {hasIncomplete && (
                                  <>
                                    <span className="mx-1.5">·</span>
                                    <span>Missing punch day(s): <strong>{previewSummary.incompleteDates.join(', ')}</strong></span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleExpanded(item.id)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] whitespace-nowrap"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp className="h-3.5 w-3.5" />
                                  Hide Daily Check
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-3.5 w-3.5" />
                                  Daily Check ({checkedDays.length})
                                </>
                              )}
                            </button>
                            {item.applied && onOpenWorksheet && (
                              <button
                                type="button"
                                onClick={() => onOpenWorksheet(targetEmp.id)}
                                className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Open Worksheet
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Metric strip */}
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--app-ink-secondary)] tabular-nums">
                          <span>
                            Target Tab:{' '}
                            <strong className="font-mono text-[var(--app-ink)]">
                              {targetEmp.sheetTabName}
                            </strong>
                          </span>
                          <span>
                            Absences:{' '}
                            <strong className="text-[var(--app-ink)]">
                              {previewSummary.totalAbsentDaysCount}d
                            </strong>
                          </span>
                          <span>
                            Late:{' '}
                            <strong className="text-[var(--app-ink)]">
                              {formatHM(previewSummary.totalLateMins)}
                            </strong>
                          </span>
                          <span>
                            Undertime:{' '}
                            <strong className="text-[var(--app-ink)]">
                              {formatHM(previewSummary.totalUtMins)}
                            </strong>
                          </span>
                          <span>
                            Total (D/HH/MM):{' '}
                            <strong
                              className={`font-mono ${
                                hasDeductions ? 'text-rose-700 dark:text-rose-300' : 'text-teal-800 dark:text-teal-300'
                              }`}
                            >
                              {previewSummary.totalDedFormatted}
                            </strong>
                          </span>
                        </div>

                        {/* Expandable day-by-day DTR vs schedule comparison */}
                        {isExpanded && checkedDays.length > 0 && (
                          <div className="overflow-hidden rounded-md border border-[var(--app-border)]">
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse text-left text-[11px]">
                                <thead>
                                  <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)]">
                                    <th className="px-2.5 py-1.5 font-semibold whitespace-nowrap">Date</th>
                                    <th className="px-2 py-1.5 text-center font-semibold">AM IN</th>
                                    <th className="px-2 py-1.5 text-center font-semibold">AM OUT</th>
                                    <th className="px-2 py-1.5 text-center font-semibold">PM IN</th>
                                    <th className="px-2 py-1.5 text-center font-semibold">PM OUT</th>
                                    <th className="px-2 py-1.5 text-center font-semibold">DED</th>
                                    <th className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                      {isFlex ? 'Required Out' : 'Schedule'}
                                    </th>
                                    <th className="px-2.5 py-1.5 font-semibold">Check Result</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--app-border)]/60">
                                  {checkedDays.map((d) => {
                                    const dedCode = getShortDedCode(d);
                                    const isRemarkOnly =
                                      !d.entry.amIn &&
                                      !d.entry.amOut &&
                                      !d.entry.pmIn &&
                                      !d.entry.pmOut &&
                                      Boolean(d.entry.rawRemark);
                                    const isRowAbsent = d.status === 'absent' || d.status === 'half_day_absent';
                                    const isRowLate = d.status === 'late_or_ut';
                                    const isRowIncomplete = d.status === 'incomplete';

                                    return (
                                      <tr
                                        key={d.day}
                                        className={
                                          isRowAbsent
                                            ? 'bg-rose-50/40 dark:bg-rose-950/25'
                                            : isRowLate
                                            ? 'bg-amber-50/30 dark:bg-amber-950/20'
                                            : isRowIncomplete
                                            ? 'bg-amber-50/50 dark:bg-amber-950/30'
                                            : 'bg-[var(--app-surface)]'
                                        }
                                      >
                                        <td className="px-2.5 py-1 font-mono whitespace-nowrap text-[var(--app-ink)]">
                                          {d.weekdayLabel.slice(0, 3)} {d.day}
                                        </td>
                                        {isRemarkOnly ? (
                                          <td
                                            colSpan={4}
                                            className="px-2 py-1 text-center font-semibold text-rose-700 dark:text-rose-300"
                                          >
                                            {d.entry.rawRemark.toUpperCase()}
                                          </td>
                                        ) : (
                                          <>
                                            <td
                                              className={`px-2 py-1 text-center font-mono whitespace-nowrap ${
                                                d.amLateMins > 0
                                                  ? 'font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-200'
                                                  : !d.entry.amIn
                                                  ? 'bg-amber-100/70 text-amber-800 dark:bg-amber-950/45 dark:text-amber-200'
                                                  : 'text-[var(--app-ink)]'
                                              }`}
                                            >
                                              {formatTime12h(d.entry.amIn) || '—'}
                                            </td>
                                            <td
                                              className={`px-2 py-1 text-center font-mono whitespace-nowrap ${
                                                d.amUtMins > 0
                                                  ? 'font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-200'
                                                  : !d.entry.amOut
                                                  ? 'bg-amber-100/70 text-amber-800 dark:bg-amber-950/45 dark:text-amber-200'
                                                  : 'text-[var(--app-ink)]'
                                              }`}
                                            >
                                              {formatTime12h(d.entry.amOut) || '—'}
                                            </td>
                                            <td
                                              className={`px-2 py-1 text-center font-mono whitespace-nowrap ${
                                                d.pmLateMins > 0
                                                  ? 'font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-200'
                                                  : !d.entry.pmIn
                                                  ? 'bg-amber-100/70 text-amber-800 dark:bg-amber-950/45 dark:text-amber-200'
                                                  : 'text-[var(--app-ink)]'
                                              }`}
                                            >
                                              {formatTime12h(d.entry.pmIn) || '—'}
                                            </td>
                                            <td
                                              className={`px-2 py-1 text-center font-mono whitespace-nowrap ${
                                                d.pmUtMins > 0
                                                  ? 'font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-200'
                                                  : !d.entry.pmOut
                                                  ? 'bg-amber-100/70 text-amber-800 dark:bg-amber-950/45 dark:text-amber-200'
                                                  : 'text-[var(--app-ink)]'
                                              }`}
                                            >
                                              {formatTime12h(d.entry.pmOut) || '—'}
                                            </td>
                                          </>
                                        )}
                                        <td
                                          className={`px-2 py-1 text-center font-mono font-semibold whitespace-nowrap ${
                                            d.totalDedMins > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-teal-800 dark:text-teal-300'
                                          }`}
                                        >
                                          {dedCode}
                                        </td>
                                        <td className="px-2.5 py-1 font-mono text-[var(--app-ink-muted)] whitespace-nowrap">
                                          {isFlex
                                            ? d.effectiveRequiredOut && d.entry.amIn
                                              ? `Out ≥ ${formatTime12h(d.effectiveRequiredOut)}`
                                              : `Flex ${flexInLabel}`
                                            : d.schedule
                                            ? `${formatTime12h(d.schedule.amIn)}–${formatTime12h(d.schedule.pmOut)}`
                                            : '—'}
                                        </td>
                                        <td
                                          className={`px-2.5 py-1 whitespace-nowrap ${
                                            isRowAbsent
                                              ? 'font-medium text-rose-700 dark:text-rose-300'
                                              : isRowLate || isRowIncomplete
                                              ? 'font-medium text-amber-800 dark:text-amber-200'
                                              : d.status === 'excused'
                                              ? 'text-teal-800 dark:text-teal-200'
                                              : 'text-teal-700 dark:text-teal-300'
                                          }`}
                                        >
                                          {d.note || (d.status === 'full_present' ? 'On time' : '')}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Persistent Report of Uploaded DTRs for the Active Period */}
      <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--app-border)] px-5 py-4 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FileCheck2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
              <h3 className="text-[15px] font-semibold text-[var(--app-ink)]">
                Uploaded DTRs Report
              </h3>
              <span className="font-mono text-xs font-medium text-[var(--app-ink-muted)] tabular-nums">
                {reportStats.uploaded} / {reportStats.total} loaded
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
              Summary of DTRs recorded for{' '}
              <span className="font-semibold text-[var(--app-ink-secondary)]">
                {MONTH_NAMES[month - 1]} {year}
              </span>
              {reportStats.totalDedMins > 0 && (
                <>
                  {' '}· Total deductions:{' '}
                  <span className="font-mono font-semibold text-rose-700 dark:text-[#e58c94] tabular-nums">
                    {formatDHM(reportStats.totalDedMins, settings.minutesPerDay)}
                  </span>{' '}
                  ({formatPHP(reportStats.totalEstDed)})
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onChangeMonthYear && (
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]">
                <select
                  value={month}
                  aria-label="Report month"
                  onChange={(e) => onChangeMonthYear(Number(e.target.value), year)}
                  className="border-r border-[var(--app-border)] bg-transparent px-2.5 py-1.5 text-xs font-semibold text-[var(--app-ink)] focus:outline-none"
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={idx + 1} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={year}
                  aria-label="Report year"
                  onChange={(e) => onChangeMonthYear(month, Number(e.target.value))}
                  className="bg-transparent px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--app-ink)] tabular-nums focus:outline-none"
                >
                  {[2024, 2025, 2026, 2027, 2028].map((y) => (
                    <option key={y} value={y} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
              <input
                type="text"
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                placeholder="Search name or file..."
                className="w-44 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Report KPI strip */}
        {summaries.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/55 px-5 py-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'uploaded', label: 'Uploaded', count: reportStats.uploaded },
                  { id: 'ontime', label: 'On Time', count: reportStats.onTime },
                  { id: 'deductions', label: 'With Deductions', count: reportStats.withDeductions },
                  { id: 'incomplete', label: 'Needs Review', count: reportStats.incomplete },
                  { id: 'missing', label: 'Not Uploaded', count: reportStats.missing },
                  { id: 'all', label: 'All Staff', count: reportStats.total },
                ] as const
              ).map((tab) => {
                const active = reportFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReportFilter(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs ring-1 ring-[var(--app-border)]'
                        : 'text-[var(--app-ink-muted)] hover:bg-[var(--app-surface)]/60 hover:text-[var(--app-ink)]'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className="ml-0.5 font-mono tabular-nums opacity-80">
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center rounded-md bg-[var(--app-surface)] p-0.5 ring-1 ring-[var(--app-border)]">
              {(['all', 'JHS', 'SHS', 'NTP'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setReportDept(d)}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    reportDept === d
                      ? 'bg-[var(--app-surface-muted)] text-[var(--app-ink)]'
                      : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                  }`}
                >
                  {d === 'all' ? 'All' : d}
                </button>
              ))}
            </div>
          </div>
        )}

        {summaries.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[var(--app-ink-muted)]">
            No employee roster loaded yet. Upload your DataSet Excel file first, then upload DTR PDFs to see the report here.
          </div>
        ) : filteredReportRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[var(--app-ink-muted)]">
            {reportStats.uploaded === 0 && reportFilter === 'uploaded' ? (
              <div className="flex flex-col items-center gap-3">
                <span>
                  No DTRs uploaded for{' '}
                  <strong className="text-[var(--app-ink-secondary)]">
                    {MONTH_NAMES[month - 1]} {year}
                  </strong>{' '}
                  yet. Drop PDF files above, or switch the month/year selector.
                </span>
                {onChangeMonthYear && otherPeriodsWithDtrs.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {otherPeriodsWithDtrs.slice(0, 3).map((p) => (
                      <button
                        key={`${p.year}-${p.month}`}
                        type="button"
                        onClick={() => onChangeMonthYear(p.month, p.year)}
                        className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                      >
                        View {MONTH_NAMES[p.month - 1]} {p.year} ({p.count} DTR
                        {p.count === 1 ? '' : 's'})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              'No employees match the selected filter or search.'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 text-[11px] font-semibold text-[var(--app-ink-muted)]">
                  <th className="px-5 py-2.5 whitespace-nowrap">Employee</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Dept</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Source File</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Days</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Abs.</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Late / UT</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">D/HH/MM</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Est. Ded.</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-5 py-2.5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-border)]/70">
                {filteredReportRows.map((row) => {
                  const daysLogged = row.days.filter(
                    (d) =>
                      d.entry.amIn ||
                      d.entry.amOut ||
                      d.entry.pmIn ||
                      d.entry.pmOut ||
                      Boolean(d.entry.rawRemark)
                  ).length;
                  const hasDed = row.hasAnyDtrLog && row.totalDedMins > 0;
                  const isIncomplete =
                    row.hasAnyDtrLog && !hasDed && row.incompleteDates.length > 0;
                  const lateUtMins = row.totalLateMins + row.totalUtMins;

                  let statusText = 'Not uploaded';
                  let statusClass = 'text-[var(--app-ink-muted)]';
                  if (row.hasAnyDtrLog) {
                    if (hasDed) {
                      statusText = 'With deductions';
                      statusClass = 'font-semibold text-rose-700 dark:text-[#e58c94]';
                    } else if (isIncomplete) {
                      statusText = `Needs review (${row.incompleteDates.length})`;
                      statusClass = 'font-semibold text-amber-800 dark:text-[#ebd090]';
                    } else {
                      statusText = 'On time';
                      statusClass = 'font-semibold text-teal-800 dark:text-[#7fd4b8]';
                    }
                  }

                  const importedLabel = row.importedAt
                    ? new Date(row.importedAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })
                    : '';

                  return (
                    <tr
                      key={row.employee.id}
                      onClick={() => onOpenWorksheet?.(row.employee.id)}
                      className={`transition-colors hover:bg-[var(--app-surface-muted)]/60 ${
                        onOpenWorksheet ? 'cursor-pointer' : ''
                      }`}
                    >
                      <td className="px-5 py-2.5">
                        <div className="font-semibold text-[var(--app-ink)] whitespace-nowrap">
                          {row.employee.name}
                        </div>
                        <div className="text-[11px] text-[var(--app-ink-muted)] whitespace-nowrap">
                          {row.employee.sheetTabName}
                          {row.employee.empNo ? ` · #${row.employee.empNo}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] font-medium text-[var(--app-ink-secondary)] whitespace-nowrap">
                        {row.employee.department}
                      </td>
                      <td className="px-3 py-2.5 max-w-[240px]">
                        {row.hasAnyDtrLog ? (
                          <div className="min-w-0">
                            <div
                              className="truncate font-mono text-[11px] text-[var(--app-ink-secondary)]"
                              title={row.sourceFileName || 'Entered manually'}
                            >
                              {row.sourceFileName || 'Manual entry'}
                            </div>
                            {importedLabel && (
                              <div className="text-[10px] text-[var(--app-ink-muted)] tabular-nums">
                                {importedLabel}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[var(--app-ink-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--app-ink-secondary)]">
                        {row.hasAnyDtrLog ? daysLogged : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--app-ink)]">
                        {row.hasAnyDtrLog
                          ? row.totalAbsentDaysCount > 0
                            ? `${row.totalAbsentDaysCount}d`
                            : '0'
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--app-ink)] whitespace-nowrap">
                        {row.hasAnyDtrLog
                          ? lateUtMins > 0
                            ? formatHM(lateUtMins)
                            : '0:00'
                          : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          hasDed
                            ? 'text-rose-700 dark:text-[#e58c94]'
                            : row.hasAnyDtrLog
                            ? 'text-[var(--app-ink)]'
                            : 'text-[var(--app-ink-muted)]'
                        }`}
                      >
                        {row.hasAnyDtrLog ? row.totalDedFormatted : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--app-ink-secondary)] whitespace-nowrap">
                        {row.hasAnyDtrLog ? formatPHP(row.estimatedSalaryDeduction) : '—'}
                      </td>
                      <td className={`px-3 py-2.5 whitespace-nowrap ${statusClass}`}>
                        {statusText}
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        {onOpenWorksheet && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenWorksheet(row.employee.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-semibold text-teal-800 transition-colors hover:border-teal-600/50 hover:bg-teal-50/70 dark:text-[#7fd4b8] dark:hover:bg-[#193028]"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <UploadProgressModal
        open={uploadModalOpen}
        isBusy={isParsing}
        title="Uploading Bulk DTR Files"
        statusText={progressText || 'Extracting DTR time logs...'}
        progressRatio={progressRatio}
        countLabel={uploadModalCountLabel}
        summary={uploadModalSummary}
        onDismiss={() => {
          setUploadModalOpen(false);
          setUploadModalSummary(null);
        }}
      />
    </div>
  );
}
