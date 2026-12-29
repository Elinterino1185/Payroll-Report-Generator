import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarCheck2,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Loader2,
  Mail,
  Pencil,
  RotateCcw,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ComputedDayResult,
  ComputedEmployeeSummary,
  DailyAttendanceEntry,
  DtrAppSection,
  ParsedDtrRecordFromApi,
  SchoolSettings,
  WeekdayKey,
} from '../../types/dtr';
import { parseDtrFilesBatch } from '../../utils/dtrUpload';
import { isSafeRasterLogoDataUrl, processEmployeePhotoFile } from '../../utils/logoImage';
import { isSafeDtrSourceDataUrl } from '../../utils/dtrFileStore';
import { ActualDtrPreviewModal } from './ActualDtrPreviewModal';
import {
  UploadModalSummary,
  UploadProgressModal,
} from './UploadProgressModal';
import {
  CSC_LEAVE_TYPES,
  formatLeaveEligibilitySummary,
  getEligibleLeavesForEmployee,
  matchCscLeaveByRemark,
  resolvePersonnelCategory,
} from '../../utils/cscLeaveRules';
import {
  FLEX_DEFAULTS,
  formatCreditValue,
  formatHM,
  formatTime12h,
  getDedBreakdown,
  matchEmployeeToRoster,
  MONTH_NAMES,
  resolvePayrollGroup,
  resolveScheduleType,
} from '../../utils/dtrEngine';



interface EmployeeWorksheetViewProps {
  summaries: ComputedEmployeeSummary[];
  activeEmployeeId: string;
  settings: SchoolSettings;
  month: number;
  year: number;
  otherPeriodsWithDtrs?: { month: number; year: number; count: number; hasActiveEmp?: boolean }[];
  effectiveOnline?: boolean;
  onSelectEmployee: (employeeId: string) => void;
  onChangeMonthYear?: (month: number, year: number) => void;
  onUpdateDayEntry: (
    employeeId: string,
    day: number,
    patch: Partial<DailyAttendanceEntry>
  ) => void;
  onUpdateReason: (employeeId: string, reason: string) => void;
  onApplyParsedDtr: (
    items: {
      employeeId: string;
      fileName: string;
      record: ParsedDtrRecordFromApi;
    }[],
    options?: { stayOnImport?: boolean; autoSwitchPeriod?: boolean }
  ) => void;
  onFillFromSchedule: (employeeId: string) => void;
  onClearWorksheet: (employeeId: string) => void;
  undoCount?: number;
  onUndo?: (employeeId: string) => void;
  onEmailEmployee?: (employeeId: string) => void;
  onUpdateEmployeePhoto?: (employeeId: string, photoDataUrl: string) => void;
  onUpdateEmployeeCredits?: (
    employeeId: string,
    patch: {
      vscCredits?: number;
      vlCredits?: number;
      slCredits?: number;
      wellnessCredits?: number;
      splCredits?: number;
      soloParentCredits?: number;
    }
  ) => void;
  onNavigate?: (section: DtrAppSection) => void;
}

const REASON_PRESETS = [
  'NONE',
  ...CSC_LEAVE_TYPES.map((l) => l.remarkValue),
  'Late / Undertime',
  'Official Business',
];

const WEEKDAY_COLS: { key: WeekdayKey; short: string }[] = [
  { key: 'mon', short: 'Mon' },
  { key: 'tue', short: 'Tue' },
  { key: 'wed', short: 'Wed' },
  { key: 'thu', short: 'Thu' },
  { key: 'fri', short: 'Fri' },
];

const WORKSHEET_ZOOM_STORAGE_KEY = 'prg_worksheet_table_zoom';

const WORKSHEET_ZOOM_LEVELS: { pct: number; cls: string }[] = [
  { pct: 70, cls: '[zoom:0.7] print:[zoom:1]' },
  { pct: 75, cls: '[zoom:0.75] print:[zoom:1]' },
  { pct: 80, cls: '[zoom:0.8] print:[zoom:1]' },
  { pct: 85, cls: '[zoom:0.85] print:[zoom:1]' },
  { pct: 90, cls: '[zoom:0.9] print:[zoom:1]' },
  { pct: 95, cls: '[zoom:0.95] print:[zoom:1]' },
  { pct: 100, cls: '[zoom:1] print:[zoom:1]' },
  { pct: 105, cls: '[zoom:1.05] print:[zoom:1]' },
  { pct: 110, cls: '[zoom:1.1] print:[zoom:1]' },
  { pct: 115, cls: '[zoom:1.15] print:[zoom:1]' },
  { pct: 120, cls: '[zoom:1.2] print:[zoom:1]' },
  { pct: 125, cls: '[zoom:1.25] print:[zoom:1]' },
  { pct: 130, cls: '[zoom:1.3] print:[zoom:1]' },
];

const WORKSHEET_ZOOM_PRESETS = [75, 85, 100, 115];

function buildAutoSummaryText(active: ComputedEmployeeSummary): string {
  const parts: string[] = [];
  if (active.totalAbsentDaysCount > 0) {
    const leaveLabels = new Set<string>();
    for (const d of active.days) {
      if (d.status === 'absent' && d.entry.rawRemark.trim()) {
        leaveLabels.add(d.entry.rawRemark.trim());
      }
    }
    const dayLabel =
      active.totalAbsentDaysCount === 1
        ? '1 Day'
        : `${active.totalAbsentDaysCount} Days`;
    if (leaveLabels.size > 0) {
      parts.push(`${dayLabel} ${Array.from(leaveLabels).join(' / ')}`);
    } else {
      parts.push(`${dayLabel} Absent`);
    }
  }
  const tuMins = active.totalLateMins + active.totalUtMins;
  if (tuMins > 0) {
    parts.push(`T/U (${tuMins} min)`);
  }
  return parts.length > 0 ? parts.join(', ') : 'With Full Pay';
}

function getPunchVariance(
  d: ComputedDayResult,
  field: 'amIn' | 'amOut' | 'pmIn' | 'pmOut'
): { mins: number; label: string } | null {
  if (!d.schedule) return null;
  if (field === 'amIn' && d.amLateMins > 0) {
    return { mins: d.amLateMins, label: `+${d.amLateMins}m late` };
  }
  if (field === 'amOut' && d.amUtMins > 0) {
    return { mins: d.amUtMins, label: `-${d.amUtMins}m UT` };
  }
  if (field === 'pmIn' && d.pmLateMins > 0) {
    return { mins: d.pmLateMins, label: `+${d.pmLateMins}m late` };
  }
  if (field === 'pmOut' && d.pmUtMins > 0) {
    return { mins: d.pmUtMins, label: `-${d.pmUtMins}m UT` };
  }
  return null;
}

export function EmployeeWorksheetView({
  summaries,
  activeEmployeeId,
  settings,
  month,
  year,
  otherPeriodsWithDtrs = [],
  effectiveOnline = true,
  onSelectEmployee,
  onChangeMonthYear,
  onUpdateDayEntry,
  onUpdateReason,
  onApplyParsedDtr,
  onFillFromSchedule,
  onClearWorksheet,
  undoCount = 0,
  onUndo,
  onEmailEmployee,
  onUpdateEmployeePhoto,
  onUpdateEmployeeCredits,
  onNavigate,
}: EmployeeWorksheetViewProps) {
  const [editingRowDay, setEditingRowDay] = useState<number | null>(null);
  const [showActualDtrPreview, setShowActualDtrPreview] = useState(false);
  const [tableZoomPct, setTableZoomPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(WORKSHEET_ZOOM_STORAGE_KEY));
      if (WORKSHEET_ZOOM_LEVELS.some((z) => z.pct === saved)) return saved;
    } catch {
      // Ignore storage failures
    }
    return 100;
  });
  const [isImporting, setIsImporting] = useState(false);
  const [importingFileName, setImportingFileName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadModalSummary, setUploadModalSummary] = useState<UploadModalSummary | null>(null);
  const [openTypeMenu, setOpenTypeMenu] = useState<{
    day: number;
    top: number;
    left: number;
    flipSubmenuLeft: boolean;
    showLeaveBranch: boolean;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const rowSnapshotRef = useRef<{
    employeeId: string;
    day: number;
    entry: DailyAttendanceEntry;
  } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const active =
    summaries.find((s) => s.employee.id === activeEmployeeId) || summaries[0];

  // Close branching Type / Leave menu on outside click, Escape, or scroll
  useEffect(() => {
    if (!openTypeMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenTypeMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenTypeMenu(null);
    };
    const handleScroll = (e: Event) => {
      if (
        menuContainerRef.current &&
        e.target instanceof Node &&
        menuContainerRef.current.contains(e.target)
      ) {
        return;
      }
      setOpenTypeMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [openTypeMenu]);

  // Persist worksheet zoom preference across sessions
  useEffect(() => {
    try {
      localStorage.setItem(WORKSHEET_ZOOM_STORAGE_KEY, String(tableZoomPct));
    } catch {
      // Ignore storage failures
    }
  }, [tableZoomPct]);

  // Reset row editing lock whenever employee or period changes
  useEffect(() => {
    setEditingRowDay(null);
    setOpenTypeMenu(null);
    rowSnapshotRef.current = null;
  }, [active?.employee.id, month, year]);

  useEffect(() => {
    if (!active || !onUndo || undoCount <= 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        setEditingRowDay(null);
        setOpenTypeMenu(null);
        rowSnapshotRef.current = null;
        onUndo(active.employee.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, onUndo, undoCount]);

  const handleStartRowEdit = (d: ComputedDayResult) => {
    if (!active || d.status === 'weekend') return;
    rowSnapshotRef.current = {
      employeeId: active.employee.id,
      day: d.day,
      entry: {
        day: d.day,
        amIn: d.entry.amIn || '',
        amOut: d.entry.amOut || '',
        pmIn: d.entry.pmIn || '',
        pmOut: d.entry.pmOut || '',
        rawRemark: d.entry.rawRemark || '',
        excuseType: d.entry.excuseType || 'none',
      },
    };
    setOpenTypeMenu(null);
    setEditingRowDay(d.day);
  };

  const handleFinishRowEdit = () => {
    rowSnapshotRef.current = null;
    setOpenTypeMenu(null);
    setEditingRowDay(null);
  };

  const handleCancelRowEdit = () => {
    const snap = rowSnapshotRef.current;
    if (snap && active && snap.employeeId === active.employee.id) {
      onUpdateDayEntry(snap.employeeId, snap.day, snap.entry);
    }
    rowSnapshotRef.current = null;
    setOpenTypeMenu(null);
    setEditingRowDay(null);
  };

  const handleDirectDtrUpload = async (file: File) => {
    if (!active) return;
    setImportError(null);
    setIsImporting(true);
    setImportingFileName(file.name);
    setUploadModalOpen(true);
    setUploadModalSummary(null);
    try {
      const [batchResult] = await parseDtrFilesBatch([file], {
        defaultMonth: month,
        defaultYear: year,
        concurrency: 1,
        allowCloudFallback: effectiveOnline,
      });

      if (!batchResult || !batchResult.ok) {
        throw new Error(batchResult?.error || `Failed to read ${file.name}`);
      }

      const records = batchResult.records || [];
      if (records.length === 0) {
        throw new Error(`No readable DTR rows were found in ${file.name}.`);
      }

      const roster = summaries.map((s) => s.employee);
      let chosen = records[0];
      if (records.length > 1) {
        const found = records.find((r) => {
          const m = matchEmployeeToRoster(r.employeeName, r.empNo, roster, file.name);
          return m.employeeId === active.employee.id;
        });
        if (!found) {
          throw new Error(
            `Uploaded file contains ${records.length} DTRs, none matching ${active.employee.name}. Use Import PDF DTRs for batch uploads.`
          );
        }
        chosen = found;
      } else {
        const m = matchEmployeeToRoster(chosen.employeeName, chosen.empNo, roster, file.name);
        if (m.employeeId && m.employeeId !== active.employee.id) {
          const other = roster.find((e) => e.id === m.employeeId);
          const redirectMsg = `This DTR appears to belong to ${chosen.employeeName || file.name} (matched ${other?.name || 'another employee'}). Loaded into ${other?.sheetTabName || 'their worksheet'} instead.`;
          setImportError(redirectMsg);
          onApplyParsedDtr([
            {
              employeeId: m.employeeId,
              fileName: file.name,
              record: chosen,
            },
          ]);
          setUploadModalSummary({
            type: 'warning',
            headline: `Loaded into ${other?.sheetTabName || 'matched employee'}`,
            detail: redirectMsg,
          });
          return;
        }
      }

      setEditingRowDay(null);
      setOpenTypeMenu(null);
      rowSnapshotRef.current = null;
      onApplyParsedDtr([
        {
          employeeId: active.employee.id,
          fileName: file.name,
          record: chosen,
        },
      ]);
      setUploadModalSummary({
        type: 'success',
        headline: `Loaded "${file.name}" into ${active.employee.sheetTabName}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse uploaded DTR.';
      setImportError(msg);
      setUploadModalSummary({ type: 'error', headline: msg });
    } finally {
      setIsImporting(false);
      setImportingFileName('');
    }
  };

  if (!active) {
    return (
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-12 text-center text-sm text-[var(--app-ink-secondary)]">
        Add employees or import your DataSet Excel sheet to view individual worksheets.
      </div>
    );
  }

  const payrollSheet = resolvePayrollGroup(active.employee);
  const personnelCategory = resolvePersonnelCategory(active.employee);
  const eligibleLeaves = getEligibleLeavesForEmployee(active.employee);
  const leaveEligibilitySummary = formatLeaveEligibilitySummary(active.employee);
  const isFlextime = resolveScheduleType(active.employee) === 'flextime';
  const flexInLabel = `${formatTime12h(active.employee.flexStart || FLEX_DEFAULTS.flexStart)}–${formatTime12h(active.employee.flexEnd || FLEX_DEFAULTS.flexEnd)}`;
  const flexOutLabel = `${formatTime12h(active.employee.flexOutStart || FLEX_DEFAULTS.flexOutStart)}–${formatTime12h(active.employee.flexOutEnd || FLEX_DEFAULTS.flexOutEnd)}`;
  const autoNarrative = buildAutoSummaryText(active);
  const absentDaysList =
    active.absentDayDates.length > 0 ? active.absentDayDates.join(', ') : '';
  const tardinessDaysList =
    active.tardinessDates.length > 0
      ? active.tardinessDates.map((t) => t.day).join(', ')
      : '';

  return (
    <div className="space-y-4">
      {/* Employee Selector Dropdown */}
      {(() => {
        const activeIdx = summaries.findIndex(
          (s) => s.employee.id === active.employee.id
        );
        const selectEmployeeById = (id: string) => {
          setEditingRowDay(null);
          rowSnapshotRef.current = null;
          setOpenTypeMenu(null);
          setImportError(null);
          onSelectEmployee(id);
        };
        const goPrev = () => {
          if (activeIdx > 0) selectEmployeeById(summaries[activeIdx - 1].employee.id);
        };
        const goNext = () => {
          if (activeIdx >= 0 && activeIdx < summaries.length - 1) {
            selectEmployeeById(summaries[activeIdx + 1].employee.id);
          }
        };

        return (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2.5">
            <div className="flex flex-1 min-w-[240px] items-center gap-2.5">
              <label
                htmlFor="employee-selector"
                className="text-xs font-semibold text-[var(--app-ink-secondary)] whitespace-nowrap"
              >
                Employee
              </label>
              <div className="relative flex-1 max-w-md">
                <select
                  id="employee-selector"
                  value={active.employee.id}
                  onChange={(e) => selectEmployeeById(e.target.value)}
                  className="w-full appearance-none rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] py-1.5 pl-3 pr-9 text-xs font-semibold text-[var(--app-ink)] transition-colors hover:border-teal-600/50 focus:border-teal-700 focus:bg-[var(--app-surface)] focus:outline-none focus:ring-2 focus:ring-teal-700/15 dark:focus:border-teal-400"
                >
                  {summaries.map((s) => {
                    const group = resolvePayrollGroup(s.employee);
                    const dedSuffix =
                      s.form7TotalMins > 0 ? ` · ${s.form7DyHrMi}` : '';
                    return (
                      <option key={s.employee.id} value={s.employee.id}>
                        {s.employee.name} ({group}){dedSuffix}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-muted)]" />
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] text-[var(--app-ink-muted)] tabular-nums">
                {activeIdx + 1} / {summaries.length}
              </span>
              <div className="inline-flex items-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] overflow-hidden">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={activeIdx <= 0}
                  aria-label="Previous employee"
                  className="p-1.5 text-[var(--app-ink-secondary)] transition-colors hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={activeIdx < 0 || activeIdx >= summaries.length - 1}
                  aria-label="Next employee"
                  className="border-l border-[var(--app-border)] p-1.5 text-[var(--app-ink-secondary)] transition-colors hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleDirectDtrUpload(f);
        }}
        className="hidden"
      />

      <UploadProgressModal
        open={uploadModalOpen}
        isBusy={isImporting}
        title="Uploading Employee DTR"
        statusText={
          importingFileName
            ? `Reading timestamps from ${importingFileName}...`
            : 'Extracting DTR time logs...'
        }
        countLabel={active.employee.name}
        summary={uploadModalSummary}
        onDismiss={() => {
          setUploadModalOpen(false);
          setUploadModalSummary(null);
        }}
      />

      {importError && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-950/45 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{importError}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="text-rose-700 hover:underline dark:text-rose-200 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Worksheet Header — mirrors the user's Excel Employee Sheet */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 lg:grid-cols-12">
        {/* Left: Employee Name, Month, Total D/HH/MM, Actions */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5">
          <div className="flex items-start gap-3.5">
            {/* Employee Photo Placeholder */}
            <div className="group relative shrink-0">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !onUpdateEmployeePhoto) return;
                  setImportError(null);
                  setPhotoBusy(true);
                  try {
                    const dataUrl = await processEmployeePhotoFile(file);
                    onUpdateEmployeePhoto(active.employee.id, dataUrl);
                  } catch (err) {
                    setImportError(
                      err instanceof Error ? err.message : 'Unable to save employee photo.'
                    );
                  } finally {
                    setPhotoBusy(false);
                  }
                }}
              />
              {(() => {
                const safePhoto = isSafeRasterLogoDataUrl(active.employee.photoDataUrl)
                  ? active.employee.photoDataUrl
                  : null;
                const initials = active.employee.name
                  .split(/[\s,]+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || '')
                  .join('');
                return (
                  <button
                    type="button"
                    disabled={photoBusy || !onUpdateEmployeePhoto}
                    onClick={() => photoInputRef.current?.click()}
                    title={
                      safePhoto
                        ? `Change photo for ${active.employee.name}`
                        : `Upload photo for ${active.employee.name}`
                    }
                    className="relative flex h-20 w-20 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-muted)] transition-colors hover:border-teal-600/70 hover:text-teal-700 disabled:cursor-default dark:hover:text-teal-300"
                  >
                    {photoBusy ? (
                      <Loader2 className="h-5 w-5 animate-spin text-teal-700 dark:text-teal-300" />
                    ) : safePhoto ? (
                      <>
                        <img
                          src={safePhoto}
                          alt={`Portrait of ${active.employee.name}`}
                          className="h-full w-full object-cover"
                        />
                        {onUpdateEmployeePhoto && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                            Change
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="font-mono text-sm font-bold tracking-wider text-[var(--app-ink-secondary)]">
                          {initials || 'ID'}
                        </span>
                        <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium">
                          <Camera className="h-3 w-3" />
                          Photo
                        </span>
                      </>
                    )}
                  </button>
                );
              })()}
              {onUpdateEmployeePhoto && isSafeRasterLogoDataUrl(active.employee.photoDataUrl) && (
                <button
                  type="button"
                  onClick={() => onUpdateEmployeePhoto(active.employee.id, '')}
                  title="Remove employee photo"
                  aria-label="Remove employee photo"
                  className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-ink-muted)] shadow-xs transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[var(--app-ink-muted)]">
                {active.employee.positionTitle} · {active.employee.department} · {payrollSheet} Sheet ·{' '}
                {personnelCategory === 'non_teaching' ? 'Non-Teaching' : 'Teaching'}
                {active.employee.gender && active.employee.gender !== 'unspecified'
                  ? ` · ${active.employee.gender === 'female' ? 'Female' : 'Male'}`
                  : ''}
                {active.employee.civilStatus && active.employee.civilStatus !== 'unspecified'
                  ? ` · ${active.employee.civilStatus.charAt(0).toUpperCase() + active.employee.civilStatus.slice(1)}`
                  : ''}
                {active.employee.isSoloParent ? ' · Solo Parent' : ''}
                {active.employee.empNo ? ` · Emp #${active.employee.empNo}` : ''}
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-[var(--app-ink)]">
                {active.employee.name}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--app-ink-secondary)]">
                <span>For the Month of</span>
              {onChangeMonthYear ? (
                <div className="inline-flex items-center overflow-hidden rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)]">
                  <select
                    value={month}
                    aria-label="Worksheet month"
                    onChange={(e) => onChangeMonthYear(Number(e.target.value), year)}
                    className="border-r border-[var(--app-border)] bg-transparent px-2 py-0.5 text-xs font-semibold text-[var(--app-ink)] focus:outline-none"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx + 1} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={year}
                    aria-label="Worksheet year"
                    onChange={(e) => onChangeMonthYear(month, Number(e.target.value))}
                    className="bg-transparent px-2 py-0.5 font-mono text-xs font-semibold text-[var(--app-ink)] tabular-nums focus:outline-none"
                  >
                    {[2024, 2025, 2026, 2027, 2028].map((y) => (
                      <option key={y} value={y} className="bg-[var(--app-surface)] text-[var(--app-ink)]">
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <strong className="underline decoration-[var(--app-border)] underline-offset-2 text-[var(--app-ink)]">
                  {MONTH_NAMES[month - 1]} {year}
                </strong>
              )}
            </div>
            <div className="mt-1.5 text-[11px]">
              {isImporting ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-teal-800 dark:text-teal-300">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Reading timestamps from {importingFileName}...
                </span>
              ) : active.sourceFileName === 'Filled from schedule' ? (
                <span className="font-medium text-amber-800 dark:text-amber-300">
                  Showing schedule-filled placeholder times — click Import DTR to upload actual PDF timestamps.
                </span>
              ) : active.sourceFileName ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 leading-snug">
                  <span className="font-medium text-teal-800 dark:text-teal-300">
                    Actual DTR loaded: {active.sourceFileName}
                  </span>
                  {isSafeDtrSourceDataUrl(active.sourceFileDataUrl) && (
                    <button
                      type="button"
                      onClick={() => setShowActualDtrPreview(true)}
                      title="Open actual uploaded DTR in a floating preview window"
                      className="inline-flex items-center gap-1 rounded border border-teal-700/40 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 dark:bg-[#193028] dark:text-[#7fd4b8] dark:border-teal-700 whitespace-nowrap"
                    >
                      Open Actual DTR
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[var(--app-ink-muted)]">
                    No PDF DTR uploaded yet for this month.
                  </span>
                  {onChangeMonthYear && otherPeriodsWithDtrs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeMonthYear(
                          otherPeriodsWithDtrs[0].month,
                          otherPeriodsWithDtrs[0].year
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-teal-700/35 bg-teal-50/80 px-2 py-0.5 text-[11px] font-semibold text-teal-900 hover:bg-teal-100/80 dark:border-teal-500/40 dark:bg-[#193028] dark:text-[#b7e8d6]"
                    >
                      Switch to {MONTH_NAMES[otherPeriodsWithDtrs[0].month - 1]}{' '}
                      {otherPeriodsWithDtrs[0].year} ({otherPeriodsWithDtrs[0].count} DTR
                      {otherPeriodsWithDtrs[0].count === 1 ? '' : 's'})
                    </button>
                  )}
                </div>
              )}
            </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--app-border)] pt-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--app-ink-muted)]">
                Total (D/HH/MM)
              </div>
              <div
                className={`font-mono text-2xl font-bold tabular-nums ${
                  active.totalDedMins > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-teal-800 dark:text-teal-300'
                }`}
              >
                {active.totalDedFormatted}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                {isImporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileUp className="h-3.5 w-3.5" />
                )}
                {isImporting ? 'Reading DTR...' : 'Import DTR'}
              </button>
              {onEmailEmployee && (
                <button
                  type="button"
                  disabled={isImporting}
                  title={
                    active.employee.email?.trim()
                      ? `Email this employee's DTR summary to ${active.employee.email.trim()}`
                      : 'Review and email this employee (add email in DataSet if missing)'
                  }
                  onClick={() => onEmailEmployee(active.employee.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-teal-700/35 bg-teal-50/80 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100/80 disabled:opacity-60 dark:border-teal-500/40 dark:bg-[#193028] dark:text-[#b7e8d6] dark:hover:bg-[#1f3b31] whitespace-nowrap"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email Employee
                </button>
              )}
              <button
                type="button"
                disabled={isImporting}
                title="Fill weekdays with default on-time schedule (replaces current logs)"
                onClick={() => onFillFromSchedule(active.employee.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:opacity-60 whitespace-nowrap"
              >
                <CalendarCheck2 className="h-3.5 w-3.5" />
                Fill On-Time
              </button>
              {onUndo && (
                <button
                  type="button"
                  disabled={isImporting || undoCount === 0}
                  title="Undo last edit (Ctrl+Z)"
                  onClick={() => {
                    setEditingRowDay(null);
                    setOpenTypeMenu(null);
                    rowSnapshotRef.current = null;
                    onUndo(active.employee.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo{undoCount > 0 ? ` (${undoCount})` : ''}
                </button>
              )}
              <button
                type="button"
                disabled={isImporting}
                onClick={() => onClearWorksheet(active.employee.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/40 dark:hover:text-rose-200 disabled:opacity-60 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Center: Exact DEDUCTIBLE DATES bordered box matching Excel screenshot */}
        <div className="lg:col-span-5">
          <div className="mb-1 text-[11px] font-bold tracking-wide text-[var(--app-ink)]">
            DEDUCTIBLE DATES
          </div>
          <div className="overflow-hidden rounded border border-[var(--app-border)] text-xs">
            <div className="grid grid-cols-12 border-b border-[var(--app-border)]">
              <div className="col-span-4 border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 font-semibold text-[var(--app-ink-secondary)]">
                ABSENCES:
              </div>
              <div className="col-span-8 px-2.5 py-1.5 text-center font-mono font-semibold text-[var(--app-ink)] tabular-nums">
                {absentDaysList || 'NONE'}
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-[var(--app-border)]">
              <div className="col-span-4 border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 font-semibold text-[var(--app-ink-secondary)]">
                TARDINESS:
              </div>
              <div className="col-span-8 px-2.5 py-1.5 text-center font-mono font-semibold text-[var(--app-ink)] tabular-nums">
                {tardinessDaysList || 'NONE'}
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-[var(--app-border)]">
              <label
                htmlFor="ws-reason"
                className="col-span-4 border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 font-semibold text-[var(--app-ink-secondary)]"
              >
                Reason:
              </label>
              <div className="col-span-8 px-1.5 py-0.5">
                <input
                  id="ws-reason"
                  list="reason-presets"
                  type="text"
                  value={active.reasonText === 'NONE' ? '' : active.reasonText}
                  onChange={(e) => onUpdateReason(active.employee.id, e.target.value)}
                  placeholder="NONE (With Full Pay)"
                  className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-center text-xs font-medium text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface-muted)] focus:outline-none dark:focus:border-teal-400"
                />
                <datalist id="reason-presets">
                  {REASON_PRESETS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="bg-[var(--app-surface-muted)]/70 px-3 py-2 text-center text-xs text-[var(--app-ink)]">
              {active.reasonText !== 'NONE' &&
              active.totalLateMins + active.totalUtMins > 0 &&
              !/\bT\/U\b/i.test(active.reasonText)
                ? `${active.reasonText}, T/U (${active.totalLateMins + active.totalUtMins} min)`
                : active.reasonText !== 'NONE'
                ? active.reasonText
                : autoNarrative}
            </div>
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--app-ink-muted)] tabular-nums">
            Abs: {active.totalAbsentDaysCount}d · Late: {formatHM(active.totalLateMins)} · Undertime: {formatHM(active.totalUtMins)}
          </div>
        </div>

        {/* Right: Compact Quick Jump buttons matching Excel sheet shortcuts */}
        {onNavigate && (
          <div className="flex flex-col justify-between lg:col-span-2">
            <div className="mb-1 text-[11px] font-bold tracking-wide text-[var(--app-ink)]">
              JUMP TO
            </div>
            <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
              {(
                [
                  { id: 'jhs-form7', label: 'JHS Form 7' },
                  { id: 'shs-form7', label: 'SHS Form 7' },
                  { id: 'jhs-mpwrs', label: 'JHS-MPWRS' },
                  { id: 'shs-mpwrs', label: 'SHS-MPWRS' },
                  { id: 'dataset', label: 'DataSet' },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onNavigate(btn.id)}
                  className="rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900 dark:hover:border-teal-400 dark:hover:bg-teal-950/45 dark:hover:text-teal-200 whitespace-nowrap"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Leave / Service Credits Status (CSC Omnibus Rules on Leave) */}
      <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-2">
          <div className="text-xs font-semibold text-[var(--app-ink)]">
            {active.leaveCredits.category === 'non_teaching'
              ? 'Leave Credits Status (Non-Teaching — VL / SL / SPL / WL'
              : 'Leave & Service Credits Status (Teaching — VSC / WL'}
            {active.leaveCredits.isSoloParent ? ' / Solo Parent)' : ')'}
          </div>
          <div className="text-[11px] text-[var(--app-ink-muted)]">
            {active.leaveCredits.category === 'non_teaching'
              ? 'Balances carry forward across months · VL/SL cumulative; FL deducts from VL; SPL & WL reset Jan 1'
              : 'Balances carry forward across months · VSC cumulative; WL & SOLO reset Jan 1'}
          </div>
        </div>
        <div className="px-4 py-3">
          {(() => {
            const lc = active.leaveCredits;
            const isNT = lc.category === 'non_teaching';
            type CreditCardSpec = {
              key:
                | 'vscCredits'
                | 'vlCredits'
                | 'slCredits'
                | 'wellnessCredits'
                | 'splCredits'
                | 'soloParentCredits';
              label: string;
              hint: string;
              dedLabel: string;
              snap: typeof lc.vsc;
              raw: number | undefined;
              placeholder: string;
              excessTip: string;
            };
            const cards: CreditCardSpec[] = isNT
              ? [
                  {
                    key: 'vlCredits',
                    label: 'Vacation Leave (VL)',
                    hint: 'Cumulative · 15d/yr (1.25/mo)',
                    dedLabel: lc.forcedLeaveDays > 0 ? 'VL-WP/FL' : 'VL-WP',
                    snap: lc.vl,
                    raw: active.employee.vlCredits,
                    placeholder: 'Not set',
                    excessTip: 'Vacation Leave Without Pay',
                  },
                  {
                    key: 'slCredits',
                    label: 'Sick Leave (SL)',
                    hint: 'Cumulative · 15d/yr (1.25/mo)',
                    dedLabel: 'SL-WP',
                    snap: lc.sl,
                    raw: active.employee.slCredits,
                    placeholder: 'Not set',
                    excessTip: 'Sick Leave Without Pay',
                  },
                  {
                    key: 'splCredits',
                    label: 'Special Privilege Leave (SPL)',
                    hint: 'CSC Rule XVI Sec. 21 · 3d/yr non-cumulative',
                    dedLabel: 'SPL',
                    snap: lc.spl,
                    raw: active.employee.splCredits,
                    placeholder: '3 (def)',
                    excessTip: 'Vacation Leave or Leave Without Pay',
                  },
                ]
              : [
                  {
                    key: 'vscCredits',
                    label: 'Vacation Service Credits (VSC)',
                    hint: 'Teaching · deducted by SL-WP',
                    dedLabel: 'SL-WP',
                    snap: lc.vsc,
                    raw: active.employee.vscCredits,
                    placeholder: 'Not set',
                    excessTip: 'Sick Leave Without Pay',
                  },
                ];

            cards.push({
              key: 'wellnessCredits',
              label: 'Wellness Leave (WL)',
              hint: 'DO 002 s. 2026 · 5d/yr, max 3 consec.',
              dedLabel: 'WL',
              snap: lc.wellness,
              raw: active.employee.wellnessCredits,
              placeholder: '5 (def)',
              excessTip: 'Sick/Vacation Leave or LWOP',
            });

            if (lc.isSoloParent) {
              cards.push({
                key: 'soloParentCredits',
                label: 'Solo Parent Leave (SOLO)',
                hint: 'RA 8972 / RA 11861 · 7d/yr non-cumulative',
                dedLabel: 'SOLO',
                snap: lc.soloParent,
                raw: active.employee.soloParentCredits,
                placeholder: '7 (def)',
                excessTip: 'Vacation/Sick Leave or LWOP',
              });
            }

            const gridCols =
              cards.length >= 4
                ? 'md:grid-cols-2 xl:grid-cols-3'
                : cards.length === 3
                ? 'md:grid-cols-3'
                : 'md:grid-cols-2';

            return (
              <div className={`grid grid-cols-1 gap-3 ${gridCols}`}>
                {cards.map(({ key, label, hint, dedLabel, snap, raw, placeholder, excessTip }) => (
                  <div
                    key={key}
                    className={`rounded-lg border px-3.5 py-2.5 ${
                      snap.shortfall > 0
                        ? 'border-rose-300 bg-rose-50/50 dark:border-rose-500/40 dark:bg-rose-950/25'
                        : 'border-[var(--app-border)] bg-[var(--app-surface-muted)]/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[var(--app-ink)]">
                          {label}
                        </div>
                        <div className="text-[10px] text-[var(--app-ink-muted)]">
                          {hint}
                          {snap.isDefaulted ? ' · statutory default' : ''}
                        </div>
                      </div>
                      <label
                        className="inline-flex items-center gap-1.5 text-[11px] text-[var(--app-ink-secondary)]"
                        title={
                          (snap.priorDeducted || 0) > 0
                            ? 'Base starting balance before prior-month deductions'
                            : undefined
                        }
                      >
                        <span>{(snap.priorDeducted || 0) > 0 ? 'Start:' : 'Beg:'}</span>
                        <input
                          type="number"
                          min={0}
                          max={snap.annualCap}
                          step={snap.isNonCumulative ? '0.5' : '0.25'}
                          placeholder={placeholder}
                          value={raw ?? ''}
                          disabled={!onUpdateEmployeeCredits}
                          onChange={(e) => {
                            if (!onUpdateEmployeeCredits) return;
                            const trimmed = e.target.value.trim();
                            const n = Number(trimmed);
                            onUpdateEmployeeCredits(active.employee.id, {
                              [key]:
                                trimmed !== '' && Number.isFinite(n) && n >= 0 ? n : undefined,
                            });
                          }}
                          className="w-[74px] rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-right font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
                        />
                      </label>
                    </div>
                    {(snap.priorDeducted || 0) > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--app-ink-muted)] tabular-nums">
                        <span>Prior: −{formatCreditValue(snap.priorDeducted)}</span>
                        <span>
                          Beg: <strong className="text-[var(--app-ink-secondary)]">{formatCreditValue(snap.beginning)}</strong>
                        </span>
                      </div>
                    )}
                    <div
                      className={`${
                        (snap.priorDeducted || 0) > 0 ? 'mt-1' : 'mt-2'
                      } flex flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border)]/70 pt-1.5 font-mono text-xs tabular-nums`}
                    >
                      <span
                        className={
                          snap.deducted > 0
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-[var(--app-ink-muted)]'
                        }
                      >
                        −{formatCreditValue(snap.deducted)} {dedLabel}
                      </span>
                      <span
                        className={`font-bold ${
                          snap.shortfall > 0
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-teal-800 dark:text-teal-300'
                        }`}
                      >
                        Bal: {formatCreditValue(snap.remaining)}
                      </span>
                    </div>
                    {snap.shortfall > 0 && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Short by{' '}
                          <strong className="font-mono tabular-nums">
                            {formatCreditValue(snap.shortfall)}
                          </strong>{' '}
                          day(s). Tag excess as {excessTip}.
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Individual Mon–Fri Schedule from DataSet (at-a-glance comparison reference) */}
      <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-2">
          <div className="text-xs font-semibold text-[var(--app-ink)]">
            {isFlextime
              ? 'Assigned Schedule: Full Flextime'
              : 'Assigned Individual Schedule (from DataSet)'}
          </div>
          <div className="text-[11px] text-[var(--app-ink-muted)]">
            {isFlextime
              ? `Arrival ${flexInLabel} · Departure ${flexOutLabel} · 8 hrs work + 1 hr lunch`
              : "Every DTR timestamp below is compared against this employee's weekday schedule"}
          </div>
        </div>
        {isFlextime ? (
          <div className="grid grid-cols-1 divide-y divide-[var(--app-border)] px-4 py-2.5 text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="pb-2 sm:pr-4 sm:pb-0">
              <div className="text-[11px] text-[var(--app-ink-muted)]">Flexible AM Arrival</div>
              <div className="mt-0.5 font-mono font-semibold text-[var(--app-ink)] tabular-nums">
                {flexInLabel}
              </div>
            </div>
            <div className="py-2 sm:px-4 sm:py-0">
              <div className="text-[11px] text-[var(--app-ink-muted)]">Flexible PM Departure</div>
              <div className="mt-0.5 font-mono font-semibold text-[var(--app-ink)] tabular-nums">
                {flexOutLabel}
              </div>
            </div>
            <div className="pt-2 sm:pl-4 sm:pt-0">
              <div className="text-[11px] text-[var(--app-ink-muted)]">Rule</div>
              <div className="mt-0.5 text-[var(--app-ink-secondary)]">
                Out time = AM IN + 9 hrs (incl. 1 hr lunch); late only after{' '}
                {formatTime12h(active.employee.flexEnd || FLEX_DEFAULTS.flexEnd)}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-x divide-y divide-[var(--app-border)] text-xs sm:grid-cols-5 sm:divide-y-0">
            {WEEKDAY_COLS.map(({ key, short }) => {
              const sched = active.employee.schedule[key];
              return (
                <div key={key} className="px-3 py-2">
                  <div className="text-[11px] font-semibold text-[var(--app-ink)]">{short}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                    AM:{' '}
                    {sched.amIn || sched.amOut
                      ? `${formatTime12h(sched.amIn) || '—'}–${formatTime12h(sched.amOut) || '—'}`
                      : '—'}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                    PM:{' '}
                    {sched.pmIn || sched.pmOut
                      ? `${formatTime12h(sched.pmIn) || '—'}–${formatTime12h(sched.pmOut) || '—'}`
                      : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Excel-style Days 1..31 Actual DTR vs DataSet Schedule Grid */}
      {(() => {
        const zoomIndex = Math.max(
          0,
          WORKSHEET_ZOOM_LEVELS.findIndex((z) => z.pct === tableZoomPct)
        );
        const currentZoomObj = WORKSHEET_ZOOM_LEVELS[zoomIndex] || WORKSHEET_ZOOM_LEVELS[6];
        const stepZoom = (delta: number) => {
          const next = WORKSHEET_ZOOM_LEVELS[Math.min(WORKSHEET_ZOOM_LEVELS.length - 1, Math.max(0, zoomIndex + delta))];
          if (next) setTableZoomPct(next.pct);
        };

        return (
      <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
        {/* Per-screen Worksheet Zoom Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-2">
          <div className="text-[11px] font-semibold text-[var(--app-ink-secondary)]">
            Daily Time Record Grid ·{' '}
            <span className="text-[var(--app-ink)]">{active.employee.name}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden sm:inline-flex items-center overflow-hidden rounded-md border border-[var(--app-border)] bg-[var(--app-surface)]">
              {WORKSHEET_ZOOM_PRESETS.map((preset, idx) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTableZoomPct(preset)}
                  title={`Set worksheet zoom to ${preset}%`}
                  className={`px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums transition-colors ${
                    idx > 0 ? 'border-l border-[var(--app-border)]' : ''
                  } ${
                    tableZoomPct === preset
                      ? 'bg-teal-700 font-semibold text-white dark:bg-teal-600'
                      : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-1.5 py-0.5">
              <button
                type="button"
                onClick={() => stepZoom(-1)}
                disabled={zoomIndex <= 0}
                title="Zoom out worksheet table"
                aria-label="Zoom out worksheet"
                className="rounded p-0.5 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={70}
                max={130}
                step={5}
                value={tableZoomPct}
                aria-label="Worksheet zoom level"
                onChange={(e) => setTableZoomPct(Number(e.target.value))}
                className="h-1.5 w-20 cursor-pointer accent-teal-700 dark:accent-teal-400"
              />
              <button
                type="button"
                onClick={() => stepZoom(1)}
                disabled={zoomIndex >= WORKSHEET_ZOOM_LEVELS.length - 1}
                title="Zoom in worksheet table"
                aria-label="Zoom in worksheet"
                className="rounded p-0.5 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTableZoomPct(100)}
                title="Reset worksheet zoom to 100%"
                className="border-l border-[var(--app-border)] pl-1.5 font-mono text-[10.5px] font-semibold text-[var(--app-ink)] tabular-nums hover:text-teal-700 dark:hover:text-teal-300"
              >
                {tableZoomPct}%
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full border-collapse text-left text-xs ${currentZoomObj.cls}`}>
            <thead>
              <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] text-center text-[11px] font-bold text-[var(--app-ink)]">
                <th rowSpan={2} className="border-r border-[var(--app-border)] bg-sky-100/80 px-1.5 py-2 whitespace-nowrap dark:bg-sky-950/55 dark:text-sky-100">
                  Day
                </th>
                <th rowSpan={2} className="border-r border-[var(--app-border)] bg-amber-100/85 px-1.5 py-2 whitespace-nowrap dark:bg-amber-950/50 dark:text-amber-100">
                  Date
                </th>
                <th colSpan={4} className="border-r border-b border-[var(--app-border)] bg-amber-100/85 px-1.5 py-1 dark:bg-amber-950/50 dark:text-amber-100">
                  Actual DTR <span className="font-normal text-[10px] text-[var(--app-ink-secondary)] whitespace-nowrap">(click Edit to modify)</span>
                </th>
                <th rowSpan={2} className="border-r border-[var(--app-border)] bg-amber-100/85 px-1.5 py-2 whitespace-nowrap dark:bg-amber-950/50 dark:text-amber-100">
                  DED
                </th>
                <th colSpan={2} className="border-r border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-1 text-[var(--app-ink-secondary)] whitespace-nowrap">
                  DataSet Schedule
                </th>
                <th rowSpan={2} className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-2 text-[var(--app-ink-secondary)] whitespace-nowrap">
                  Type
                </th>
                <th rowSpan={2} className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-2 text-left text-[var(--app-ink-secondary)]">
                  Comparison / Remarks
                </th>
                <th rowSpan={2} className="no-print sticky right-0 z-10 border-l border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-2 text-center text-[var(--app-ink-secondary)] whitespace-nowrap shadow-[-4px_0_8px_-6px_rgba(0,0,0,0.12)]">
                  Action
                </th>
              </tr>
              <tr className="border-b border-[var(--app-border)] text-center text-[10px] font-bold text-[var(--app-ink-secondary)]">
                <th className="border-r border-[var(--app-border)] bg-amber-100/65 px-1.5 py-1 whitespace-nowrap dark:bg-amber-950/40 dark:text-amber-100">AM IN</th>
                <th className="border-r border-[var(--app-border)] bg-amber-100/65 px-1.5 py-1 whitespace-nowrap dark:bg-amber-950/40 dark:text-amber-100">AM OUT</th>
                <th className="border-r border-[var(--app-border)] bg-amber-100/65 px-1.5 py-1 whitespace-nowrap dark:bg-amber-950/40 dark:text-amber-100">PM IN</th>
                <th className="border-r border-[var(--app-border)] bg-amber-100/65 px-1.5 py-1 whitespace-nowrap dark:bg-amber-950/40 dark:text-amber-100">PM OUT</th>
                <th className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-1 text-[var(--app-ink-secondary)] whitespace-nowrap">
                  AM IN–OUT
                </th>
                <th className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-1 text-[var(--app-ink-secondary)] whitespace-nowrap">
                  PM IN–OUT
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[var(--app-border)]">
              {active.days.map((d) => {
                const isRest = d.status === 'weekend';
                const isEditingRow = !isRest && editingRowDay === d.day;
                const hasFullDayRemark =
                  !isRest &&
                  !isEditingRow &&
                  !d.entry.amIn &&
                  !d.entry.amOut &&
                  !d.entry.pmIn &&
                  !d.entry.pmOut &&
                  Boolean(d.entry.rawRemark.trim());

                const ded = getDedBreakdown(d);
                const dedCode = ded.main;
                const dedIsTime = d.totalDedMins > 0 && d.status !== 'absent' && d.status !== 'excused' && d.status !== 'holiday';
                const dayHasAnyEntry =
                  Boolean(d.entry.amIn || d.entry.amOut || d.entry.pmIn || d.entry.pmOut);
                const highlightBlankCells =
                  !isRest &&
                  !hasFullDayRemark &&
                  d.status !== 'holiday' &&
                  d.status !== 'excused' &&
                  (active.hasAnyDtrLog && (d.status !== 'blank_unimported' || dayHasAnyEntry));

                return (
                  <tr
                    key={d.day}
                    className={
                      isEditingRow
                        ? 'ring-1 ring-inset ring-teal-500/70 dark:ring-teal-400/60'
                        : undefined
                    }
                  >
                    {/* Day name (blue tint matching Excel) */}
                    <td
                      className={`border-r border-[var(--app-border)] px-2.5 py-1 whitespace-nowrap font-medium ${
                        isRest
                          ? 'bg-sky-100/55 text-[var(--app-ink-muted)] dark:bg-sky-950/35 dark:text-sky-200/65'
                          : isEditingRow
                          ? 'bg-teal-100/75 text-teal-950 dark:bg-teal-950/60 dark:text-teal-100'
                          : 'bg-sky-100/75 text-[var(--app-ink)] dark:bg-sky-950/50 dark:text-sky-100'
                      }`}
                    >
                      {d.weekdayLabel}
                    </td>

                    {/* Date number (amber tint matching Excel) */}
                    <td className="border-r border-[var(--app-border)] bg-amber-100/70 px-2 py-1 text-center font-mono font-semibold text-[var(--app-ink)] tabular-nums dark:bg-amber-950/40 dark:text-amber-100">
                      {d.day}
                    </td>

                    {/* Actual DTR 4-column block */}
                    {isRest ? (
                      <td
                        colSpan={4}
                        className="border-r border-[var(--app-border)] bg-rose-200/65 px-3 py-1.5 text-center text-[10px] font-medium tracking-wide text-rose-900/75 dark:bg-rose-950/45 dark:text-rose-200/75"
                      >
                        {d.weekdayLabel.toUpperCase()}
                      </td>
                    ) : hasFullDayRemark ? (
                      <td
                        colSpan={4}
                        className="border-r border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-center font-bold tracking-wide text-rose-700 dark:text-rose-300"
                      >
                        {d.entry.rawRemark.toUpperCase()}
                      </td>
                    ) : (
                      (['amIn', 'amOut', 'pmIn', 'pmOut'] as const).map((field) => {
                        const val = d.entry[field];
                        const variance = getPunchVariance(d, field);
                        const isBlankWarning = highlightBlankCells && !val;
                        const formatted = formatTime12h(val);

                        return (
                          <td
                            key={field}
                            title={
                              isFlextime && field === 'pmOut' && d.effectiveRequiredOut
                                ? variance
                                  ? `${variance.label} (Required out: ${formatTime12h(d.effectiveRequiredOut)})`
                                  : `Required out: ${formatTime12h(d.effectiveRequiredOut)}`
                                : isFlextime && field === 'amIn'
                                ? `Flex arrival window: ${flexInLabel}`
                                : variance && d.schedule
                                ? `${variance.label} (Schedule: ${formatTime12h(d.schedule[field])})`
                                : d.schedule
                                ? `Schedule: ${formatTime12h(d.schedule[field])}`
                                : undefined
                            }
                            className={`border-r border-[var(--app-border)] px-2 py-1 text-center align-middle whitespace-nowrap ${
                              isEditingRow
                                ? 'bg-teal-50/45 dark:bg-teal-950/25'
                                : isBlankWarning
                                ? 'bg-amber-100/85 dark:bg-amber-950/50'
                                : variance
                                ? 'bg-rose-50/85 dark:bg-rose-950/50'
                                : 'bg-[var(--app-surface)]'
                            }`}
                          >
                            {isEditingRow ? (
                              <input
                                type="time"
                                aria-label={`Day ${d.day} ${field}`}
                                value={val.slice(0, 5)}
                                onChange={(e) => {
                                  onUpdateDayEntry(active.employee.id, d.day, {
                                    [field]: e.target.value,
                                  });
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    handleFinishRowEdit();
                                  } else if (e.key === 'Escape') {
                                    handleCancelRowEdit();
                                  }
                                }}
                                className="w-[86px] rounded border border-teal-600 bg-[var(--app-surface)] px-1 py-0.5 font-mono text-[11px] text-[var(--app-ink)] focus:outline-none dark:border-teal-400"
                              />
                            ) : (
                              <div
                                className={`font-mono text-[11px] tabular-nums ${
                                  variance
                                    ? 'font-bold text-rose-700 dark:text-rose-200'
                                    : formatted
                                    ? 'text-[var(--app-ink)]'
                                    : 'text-amber-700/60 dark:text-amber-300/60'
                                }`}
                              >
                                {formatted || '—'}
                              </div>
                            )}
                          </td>
                        );
                      })
                    )}

                    {/* DED column (Excel blue cell / bold rose + compact computation breakdown for late/UT/absent) */}
                    <td
                      title={ded.tooltip || undefined}
                      className={`border-r border-[var(--app-border)] px-2 py-1 text-center font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        isRest
                          ? 'bg-sky-100/45 text-[var(--app-ink-muted)] dark:bg-sky-950/30 dark:text-sky-200/45'
                          : dedIsTime
                          ? 'bg-rose-100/90 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                          : d.status === 'absent'
                          ? 'bg-sky-200/75 text-rose-800 dark:bg-rose-950/65 dark:text-rose-200'
                          : d.status === 'incomplete'
                          ? 'bg-amber-100/85 text-amber-900 dark:bg-amber-950/55 dark:text-amber-200'
                          : dedCode
                          ? 'bg-sky-200/70 text-[var(--app-ink)] dark:bg-sky-950/60 dark:text-sky-100'
                          : 'bg-sky-100/55 text-[var(--app-ink-muted)] dark:bg-sky-950/35 dark:text-sky-200/45'
                      }`}
                    >
                      <div>{dedCode}</div>
                      {ded.detail && (
                        <div
                          className={`text-[9px] font-medium leading-tight ${
                            dedIsTime || d.status === 'absent'
                              ? 'text-rose-700 dark:text-rose-300'
                              : d.status === 'incomplete'
                              ? 'text-amber-800 dark:text-amber-200'
                              : 'text-[var(--app-ink-secondary)]'
                          }`}
                        >
                          {ded.detail}
                        </div>
                      )}
                    </td>

                    {/* DataSet Schedule comparison columns */}
                    {d.schedule ? (
                      isFlextime ? (
                        <>
                          <td className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 px-2 py-1 text-center font-mono text-[11px] text-teal-800 dark:text-teal-300 tabular-nums whitespace-nowrap">
                            Flex {flexInLabel}
                          </td>
                          <td className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 px-2 py-1 text-center font-mono text-[11px] text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                            {d.effectiveRequiredOut && d.entry.amIn
                              ? `Out ≥ ${formatTime12h(d.effectiveRequiredOut)}`
                              : flexOutLabel}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 px-2 py-1 text-center font-mono text-[11px] text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                            {d.schedule.amIn || d.schedule.amOut
                              ? `${formatTime12h(d.schedule.amIn) || '—'}–${formatTime12h(d.schedule.amOut) || '—'}`
                              : '—'}
                          </td>
                          <td className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 px-2 py-1 text-center font-mono text-[11px] text-[var(--app-ink-secondary)] tabular-nums whitespace-nowrap">
                            {d.schedule.pmIn || d.schedule.pmOut
                              ? `${formatTime12h(d.schedule.pmIn) || '—'}–${formatTime12h(d.schedule.pmOut) || '—'}`
                              : '—'}
                          </td>
                        </>
                      )
                    ) : (
                      <td
                        colSpan={2}
                        className="border-r border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 px-2 py-1 text-center text-[10px] text-[var(--app-ink-muted)]"
                      >
                        Rest Day
                      </td>
                    )}

                    {/* Type / Excuse override (active only while row Edit mode is enabled) */}
                    <td className="border-r border-[var(--app-border)] px-1.5 py-1 text-center align-middle whitespace-nowrap">
                      {!isRest && (() => {
                        const currentType = d.entry.excuseType || 'none';
                        const matchedLeave =
                          currentType === 'leave'
                            ? matchCscLeaveByRemark(d.entry.rawRemark)
                            : null;
                        const buttonLabel =
                          currentType === 'ob'
                            ? 'OB / Travel'
                            : currentType === 'cto'
                            ? 'CTO'
                            : currentType === 'holiday'
                            ? 'Holiday'
                            : currentType === 'custom'
                            ? 'Custom'
                            : currentType === 'leave'
                            ? matchedLeave
                              ? `Leave · ${matchedLeave.shortCode}`
                              : 'Leave'
                            : 'Regular';

                        if (!isEditingRow) {
                          return (
                            <span
                              className={`inline-flex w-full min-w-[96px] items-center justify-center rounded border px-2 py-0.5 text-[11px] font-medium ${
                                currentType === 'leave'
                                  ? 'border-teal-300/70 bg-teal-50/60 text-teal-900 dark:border-teal-500/40 dark:bg-teal-950/35 dark:text-teal-200'
                                  : currentType === 'holiday' || currentType === 'custom'
                                  ? 'border-sky-300/70 bg-sky-50/60 text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/35 dark:text-sky-200'
                                  : 'border-transparent text-[var(--app-ink-secondary)]'
                              }`}
                            >
                              <span className="truncate">{buttonLabel}</span>
                            </span>
                          );
                        }

                        const isOpen = openTypeMenu?.day === d.day;

                        return (
                          <button
                            type="button"
                            aria-label={`Day ${d.day} type`}
                            aria-haspopup="menu"
                            aria-expanded={isOpen}
                            onClick={(e) => {
                              if (isOpen) {
                                setOpenTypeMenu(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const menuWidth = 152;
                              const submenuWidth = 280;
                              const approxMenuHeight = 225;
                              const openLeft = Math.min(
                                Math.max(8, rect.left),
                                window.innerWidth - menuWidth - 12
                              );
                              const openTop =
                                rect.bottom + approxMenuHeight > window.innerHeight - 12
                                  ? Math.max(12, rect.top - approxMenuHeight - 4)
                                  : rect.bottom + 4;
                              const flipSubmenuLeft =
                                openLeft + menuWidth + submenuWidth > window.innerWidth - 12;

                              setOpenTypeMenu({
                                day: d.day,
                                top: openTop,
                                left: openLeft,
                                flipSubmenuLeft,
                                showLeaveBranch: currentType === 'leave',
                              });
                            }}
                            className={`inline-flex w-full min-w-[96px] items-center justify-between gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                              isOpen
                                ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/60 dark:text-teal-100'
                                : currentType === 'leave'
                                ? 'border-teal-300 bg-teal-50/70 text-teal-900 hover:border-teal-500 dark:border-teal-500/45 dark:bg-teal-950/45 dark:text-teal-200'
                                : currentType === 'holiday' || currentType === 'custom'
                                ? 'border-sky-300 bg-sky-50/70 text-sky-900 hover:border-sky-500 dark:border-sky-500/45 dark:bg-sky-950/45 dark:text-sky-200'
                                : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)]'
                            }`}
                          >
                            <span className="truncate">{buttonLabel}</span>
                            <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
                          </button>
                        );
                      })()}
                    </td>

                    {/* Comparison / Status / Remark */}
                    <td className="border-r border-[var(--app-border)] px-2 py-1 text-[11px] leading-snug break-words min-w-[140px]">
                      {isEditingRow ? (
                        <input
                          type="text"
                          aria-label={`Day ${d.day} remark`}
                          value={d.entry.rawRemark}
                          placeholder={
                            d.entry.excuseType === 'holiday'
                              ? 'Specify holiday (e.g. Special Holiday)...'
                              : d.entry.excuseType === 'custom'
                              ? 'Write custom specifics...'
                              : d.entry.excuseType === 'leave'
                              ? 'Specify leave (e.g. Sick / Wellness)...'
                              : 'Remark (e.g. SICK LEAVE WITH PAY)'
                          }
                          onChange={(e) =>
                            onUpdateDayEntry(active.employee.id, d.day, {
                              rawRemark: e.target.value,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleFinishRowEdit();
                            } else if (e.key === 'Escape') {
                              handleCancelRowEdit();
                            }
                          }}
                          className="w-full min-w-[140px] max-w-[260px] rounded border border-teal-600 bg-[var(--app-surface)] px-1.5 py-0.5 text-[11px] text-[var(--app-ink)] focus:outline-none dark:border-teal-400"
                        />
                      ) : (
                        <span
                          className={
                            d.status === 'absent' || d.status === 'half_day_absent'
                              ? 'font-medium text-rose-700 dark:text-rose-300'
                              : d.status === 'late_or_ut' || d.status === 'incomplete'
                              ? 'font-medium text-amber-800 dark:text-amber-300'
                              : d.status === 'excused'
                              ? 'font-medium text-teal-800 dark:text-teal-300'
                              : 'text-[var(--app-ink-muted)]'
                          }
                        >
                          {d.status === 'holiday' && !d.entry.rawRemark.trim()
                            ? `${d.note || 'Holiday'} — click Edit to specify`
                            : d.entry.excuseType === 'custom' && !d.entry.rawRemark.trim()
                            ? 'Custom — click Edit to specify'
                            : d.entry.excuseType === 'leave' && !d.entry.rawRemark.trim()
                            ? 'Leave — click Edit to select'
                            : d.note || (d.status === 'full_present' ? 'Matches schedule' : '')}
                        </span>
                      )}
                    </td>

                    {/* Per-row Edit / Done / Cancel action control */}
                    <td className="no-print sticky right-0 z-10 border-l border-[var(--app-border)] bg-[var(--app-surface)] px-1.5 py-1 text-center align-middle whitespace-nowrap shadow-[-4px_0_8px_-6px_rgba(0,0,0,0.12)]">
                      {!isRest && (
                        isEditingRow ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={handleFinishRowEdit}
                              title="Done editing this day"
                              aria-label={`Done editing day ${d.day}`}
                              className="inline-flex items-center gap-1 rounded border border-teal-700 bg-teal-700 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-teal-800 dark:border-teal-500 dark:bg-teal-600 dark:hover:bg-teal-500"
                            >
                              <Check className="h-3 w-3" />
                              Done
                            </button>
                            <button
                              type="button"
                              onClick={handleCancelRowEdit}
                              title="Cancel and revert changes to this day"
                              aria-label={`Cancel editing day ${d.day}`}
                              className="inline-flex items-center justify-center rounded border border-[var(--app-border)] bg-[var(--app-surface)] p-0.5 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-rose-700 dark:hover:text-rose-300"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartRowEdit(d)}
                            title={`Edit day ${d.day} entries`}
                            aria-label={`Edit day ${d.day}`}
                            className="inline-flex items-center gap-1 rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:bg-teal-50 hover:text-teal-900 dark:hover:bg-teal-950/45 dark:hover:text-teal-200"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            Edit
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="border-t-2 border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[11px] font-semibold text-[var(--app-ink)]">
                <td colSpan={6} className="border-r border-[var(--app-border)] px-3 py-2 text-right uppercase tracking-wide text-[var(--app-ink-secondary)]">
                  Total Tardiness / Undertime / Absences (D/HH/MM)
                </td>
                <td
                  className={`border-r border-[var(--app-border)] px-2 py-2 text-center font-mono tabular-nums whitespace-nowrap ${
                    active.totalDedMins > 0
                      ? 'bg-rose-100/90 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                      : 'bg-sky-200/70 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                  }`}
                >
                  <div>{active.totalDedFormatted}</div>
                  {active.totalDedMins > 0 && (
                    <div className="text-[9px] font-medium text-rose-700 dark:text-rose-300">
                      {active.totalLateMins > 0 ? `L:${formatHM(active.totalLateMins)}` : ''}
                      {active.totalLateMins > 0 && active.totalUtMins > 0 ? ' · ' : ''}
                      {active.totalUtMins > 0 ? `UT:${formatHM(active.totalUtMins)}` : ''}
                      {(active.totalLateMins > 0 || active.totalUtMins > 0) && active.totalAbsentDaysCount > 0 ? ' · ' : ''}
                      {active.totalAbsentDaysCount > 0 ? `A:${active.totalAbsentDaysCount}d` : ''}
                    </div>
                  )}
                </td>
                <td colSpan={5} className="px-3 py-2 text-left text-[11px] font-normal text-[var(--app-ink-secondary)] tabular-nums">
                  Absences: <strong className="text-[var(--app-ink)]">{active.totalAbsentDaysCount}d</strong>
                  <span className="mx-2 text-[var(--app-ink-muted)]">·</span>
                  Late: <strong className="text-[var(--app-ink)]">{formatHM(active.totalLateMins)}</strong>
                  <span className="mx-2 text-[var(--app-ink-muted)]">·</span>
                  Undertime: <strong className="text-[var(--app-ink)]">{formatHM(active.totalUtMins)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Clean visual legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-2 text-[11px] text-[var(--app-ink-secondary)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-xs border border-rose-300 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-950/60" />
              Red timestamp = Late / Undertime vs DataSet schedule
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-xs border border-amber-300 bg-amber-100 dark:border-amber-500/50 dark:bg-amber-950/60" />
              Amber cell = Missing punch
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-xs border border-rose-300 bg-rose-200 dark:border-rose-500/50 dark:bg-rose-950/45" />
              Rest day (Sat/Sun)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-xs border border-sky-300 bg-sky-200 dark:border-sky-500/50 dark:bg-sky-950/60" />
              DED = OK / leave code
            </span>
          </div>
          <span className="text-[var(--app-ink-muted)]">
            Grace: {settings.graceMinutes} min · 8 hrs = 1 day
          </span>
        </div>
      </div>
        );
      })()}

      {/* Floating Type dropdown menu with branching CSC Leave submenu */}
      {openTypeMenu && (() => {
        const targetDay = active.days.find((d) => d.day === openTypeMenu.day);
        if (!targetDay) return null;
        const currentType = targetDay.entry.excuseType || 'none';
        const currentRemark = targetDay.entry.rawRemark.trim();
        const isPresetLeave = CSC_LEAVE_TYPES.some(
          (opt) => opt.remarkValue.toLowerCase() === currentRemark.toLowerCase()
        );
        const applyType = (nextType: DailyAttendanceEntry['excuseType']) => {
          const patch: Partial<DailyAttendanceEntry> = { excuseType: nextType };
          if (nextType !== 'leave' && isPresetLeave) {
            patch.rawRemark = '';
          }
          onUpdateDayEntry(active.employee.id, targetDay.day, patch);
          setOpenTypeMenu(null);
          setEditingRowDay(targetDay.day);
        };

        return (
          <div
            ref={menuContainerRef}
            style={{ top: openTypeMenu.top, left: openTypeMenu.left }}
            className="no-print fixed z-50"
          >
            {/* Main Type Menu */}
            <div
              role="menu"
              className="relative w-[152px] rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] py-1 shadow-lg"
            >
              {(
                [
                  { id: 'none', label: 'Regular' },
                  { id: 'ob', label: 'OB / Travel' },
                  { id: 'cto', label: 'CTO' },
                  { id: 'holiday', label: 'Holiday' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitem"
                  onClick={() => applyType(opt.id)}
                  onMouseEnter={() =>
                    setOpenTypeMenu((prev) =>
                      prev && prev.showLeaveBranch
                        ? { ...prev, showLeaveBranch: false }
                        : prev
                    )
                  }
                  className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors ${
                    currentType === opt.id
                      ? 'bg-teal-50 font-semibold text-teal-900 dark:bg-teal-950/55 dark:text-teal-200'
                      : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {currentType === opt.id && (
                    <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" />
                  )}
                </button>
              ))}

              {/* Branching Leave trigger */}
              <button
                type="button"
                role="menuitem"
                aria-expanded={openTypeMenu.showLeaveBranch}
                onMouseEnter={() =>
                  setOpenTypeMenu((prev) =>
                    prev ? { ...prev, showLeaveBranch: true } : prev
                  )
                }
                onClick={() =>
                  setOpenTypeMenu((prev) =>
                    prev
                      ? { ...prev, showLeaveBranch: !prev.showLeaveBranch }
                      : prev
                  )
                }
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors ${
                  openTypeMenu.showLeaveBranch || currentType === 'leave'
                    ? 'bg-teal-50 font-semibold text-teal-900 dark:bg-teal-950/55 dark:text-teal-200'
                    : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <span>Leave</span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
              </button>

              <div className="my-1 border-t border-[var(--app-border)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => applyType('custom')}
                onMouseEnter={() =>
                  setOpenTypeMenu((prev) =>
                    prev && prev.showLeaveBranch
                      ? { ...prev, showLeaveBranch: false }
                      : prev
                  )
                }
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors ${
                  currentType === 'custom'
                    ? 'bg-teal-50 font-semibold text-teal-900 dark:bg-teal-950/55 dark:text-teal-200'
                    : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <span>Custom</span>
                {currentType === 'custom' && (
                  <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" />
                )}
              </button>

              {/* Branched Leave Submenu */}
              {openTypeMenu.showLeaveBranch && (
                <div
                  role="menu"
                  style={{
                    maxHeight: `${Math.max(180, Math.min(360, window.innerHeight - openTypeMenu.top - 16))}px`,
                  }}
                  className={`absolute top-0 w-[290px] overflow-y-auto overscroll-contain rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xl ${
                    openTypeMenu.flipSubmenuLeft
                      ? 'right-full mr-1'
                      : 'left-full ml-1'
                  }`}
                >
                <div className="sticky top-0 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--app-ink-muted)]">
                    CSC Eligible Leaves (from DataSet)
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-teal-900 dark:text-teal-200">
                    {leaveEligibilitySummary}
                  </div>
                </div>
                <div className="py-1">
                  {eligibleLeaves.map(({ leave, eligibilityTag }) => {
                    const isSelected =
                      currentType === 'leave' &&
                      currentRemark.toLowerCase() ===
                        leave.remarkValue.toLowerCase();
                    return (
                      <button
                        key={leave.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onUpdateDayEntry(active.employee.id, targetDay.day, {
                            excuseType: 'leave',
                            rawRemark: leave.remarkValue,
                          });
                          setOpenTypeMenu(null);
                        }}
                        className={`flex w-full items-start justify-between gap-2 px-3 py-1.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/55 dark:text-teal-100'
                            : 'text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            <span className="font-mono text-[10px] font-semibold text-teal-800 dark:text-teal-300">
                              {leave.shortCode}
                            </span>
                            <span className="truncate">{leave.remarkValue}</span>
                          </div>
                          <div className="text-[10px] text-[var(--app-ink-muted)]">
                            {leave.withPay ? 'With pay' : 'Deductible'}
                            {eligibilityTag ? ` · ${eligibilityTag}` : ''}
                            {' · '}
                            {leave.ruleHint.split(' — ')[1] || leave.ruleHint}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-300" />
                        )}
                      </button>
                    );
                  })}

                  <div className="my-1 border-t border-[var(--app-border)]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onUpdateDayEntry(active.employee.id, targetDay.day, {
                        excuseType: 'leave',
                      });
                      setOpenTypeMenu(null);
                      setEditingRowDay(targetDay.day);
                    }}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
                  >
                    <span>Other / Custom Leave...</span>
                  </button>
                </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      <ActualDtrPreviewModal
        open={showActualDtrPreview}
        employeeName={active.employee.name}
        periodLabel={`${MONTH_NAMES[month - 1]} ${year}`}
        fileName={active.sourceFileName}
        dataUrl={active.sourceFileDataUrl}
        onClose={() => setShowActualDtrPreview(false)}
      />
    </div>
  );
}
