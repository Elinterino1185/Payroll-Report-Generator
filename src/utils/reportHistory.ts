import {
  ComputedEmployeeSummary,
  EmployeeMonthlySheet,
  ReportHistorySnapshot,
  ReportHistoryStats,
  SchoolEmployee,
  SchoolSettings,
} from '../types/dtr';
import {
  computeEmployeeAttendance,
  formatDHM,
  MONTH_NAMES,
  resolvePayrollGroup,
} from './dtrEngine';

export const STORAGE_REPORT_HISTORY = 'payroll_reports_history_v1';
const MAX_HISTORY_ITEMS = 40;

function cloneDeep<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function buildHistoryStats(
  summaries: ComputedEmployeeSummary[]
): ReportHistoryStats {
  let recordedCount = 0;
  let jhsCount = 0;
  let shsCount = 0;
  let totalAbsentDays = 0;
  let totalDedMins = 0;
  let estimatedTotalDeduction = 0;

  for (const s of summaries) {
    if (s.hasAnyDtrLog) recordedCount += 1;
    if (resolvePayrollGroup(s.employee) === 'SHS') shsCount += 1;
    else jhsCount += 1;
    totalAbsentDays += s.totalAbsentDaysCount;
    totalDedMins += s.totalDedMins;
    estimatedTotalDeduction += s.estimatedSalaryDeduction;
  }

  return {
    totalEmployees: summaries.length,
    recordedCount,
    jhsCount,
    shsCount,
    totalAbsentDays,
    totalDedFormatted: formatDHM(totalDedMins, 480),
    estimatedTotalDeduction: Math.round(estimatedTotalDeduction * 100) / 100,
  };
}

export function loadReportHistory(): ReportHistorySnapshot[] {
  try {
    const raw = localStorage.getItem(STORAGE_REPORT_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ReportHistorySnapshot =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.month === 'number' &&
        typeof item.year === 'number' &&
        Array.isArray(item.employees)
    );
  } catch {
    return [];
  }
}

export function saveReportHistory(items: ReportHistorySnapshot[]): {
  saved: boolean;
  storedItems: ReportHistorySnapshot[];
} {
  let candidate = items.slice(0, MAX_HISTORY_ITEMS);
  while (candidate.length >= 0) {
    try {
      localStorage.setItem(STORAGE_REPORT_HISTORY, JSON.stringify(candidate));
      return { saved: true, storedItems: candidate };
    } catch {
      if (candidate.length <= 1) {
        return { saved: false, storedItems: items };
      }
      // Trim oldest auto-saved items first if storage quota is tight
      const lastAutoIdx = [...candidate]
        .reverse()
        .findIndex((i) => i.autoSaved);
      if (lastAutoIdx !== -1) {
        const removeIdx = candidate.length - 1 - lastAutoIdx;
        candidate = candidate.filter((_, idx) => idx !== removeIdx);
      } else {
        candidate = candidate.slice(0, candidate.length - 1);
      }
    }
  }
  return { saved: false, storedItems: items };
}

export function createReportHistorySnapshot(params: {
  title?: string;
  note?: string;
  autoSaved?: boolean;
  month: number;
  year: number;
  employees: SchoolEmployee[];
  monthSheets: Record<string, EmployeeMonthlySheet>;
  summaries: ComputedEmployeeSummary[];
  settings: SchoolSettings;
  dataSetStartRow: number;
  dataSetEndRow: number | null;
}): ReportHistorySnapshot {
  const now = new Date().toISOString();
  const defaultTitle = `${MONTH_NAMES[params.month - 1] || 'Month'} ${params.year} — Payroll Report`;
  const trimmedTitle = (params.title || '').trim() || defaultTitle;

  // Omit duplicate large raster logo & employee portrait blobs inside snapshots to preserve browser storage quota
  const settingsWithoutLogo: SchoolSettings = {
    ...cloneDeep(params.settings),
    schoolLogoDataUrl: undefined,
  };
  const employeesWithoutPhotos: SchoolEmployee[] = cloneDeep(params.employees).map((emp) => ({
    ...emp,
    photoDataUrl: undefined,
  }));

  return {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: trimmedTitle,
    month: params.month,
    year: params.year,
    createdAt: now,
    updatedAt: now,
    note: params.note?.trim() || undefined,
    autoSaved: params.autoSaved,
    employees: employeesWithoutPhotos,
    monthSheets: cloneDeep(params.monthSheets),
    settingsSnapshot: settingsWithoutLogo,
    dataSetStartRow: params.dataSetStartRow,
    dataSetEndRow: params.dataSetEndRow,
    stats: buildHistoryStats(params.summaries),
  };
}

export function computeSnapshotSummaries(
  snapshot: ReportHistorySnapshot,
  currentSettings: SchoolSettings
): {
  effectiveSettings: SchoolSettings;
  summaries: ComputedEmployeeSummary[];
} {
  const effectiveSettings: SchoolSettings = {
    ...currentSettings,
    ...snapshot.settingsSnapshot,
    schoolLogoDataUrl:
      snapshot.settingsSnapshot.schoolLogoDataUrl ||
      currentSettings.schoolLogoDataUrl,
    holidaysByMonth: {
      ...(currentSettings.holidaysByMonth || {}),
      ...(snapshot.settingsSnapshot.holidaysByMonth || {}),
    },
  };

  const summaries = snapshot.employees.map((emp) =>
    computeEmployeeAttendance(
      emp,
      snapshot.monthSheets[emp.id],
      snapshot.month,
      snapshot.year,
      effectiveSettings
    )
  );

  return { effectiveSettings, summaries };
}

export function formatSnapshotTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function parseHistoryBackupJson(rawText: string): ReportHistorySnapshot[] {
  const parsed = JSON.parse(rawText);
  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.snapshots)
    ? parsed.snapshots
    : null;
  if (!arr) {
    throw new Error('Invalid history backup file format.');
  }
  const valid = arr.filter(
    (item: unknown): item is ReportHistorySnapshot => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Record<string, unknown>;
      return (
        typeof obj.id === 'string' &&
        typeof obj.title === 'string' &&
        typeof obj.month === 'number' &&
        typeof obj.year === 'number' &&
        Array.isArray(obj.employees) &&
        Boolean(obj.monthSheets) &&
        Boolean(obj.settingsSnapshot)
      );
    }
  );
  if (valid.length === 0) {
    throw new Error('No valid report snapshots found in that backup file.');
  }
  return valid;
}
