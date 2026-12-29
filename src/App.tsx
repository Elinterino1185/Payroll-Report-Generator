import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FileUp,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Sun,
  Table2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import {
  DailyAttendanceEntry,
  DtrAppSection,
  EmployeeMonthlySheet,
  EventHistoryLogEntry,
  HolidayEntry,
  ParsedDtrRecordFromApi,
  PersonnelStatusNote,
  ReportHistorySnapshot,
  SchoolEmployee,
  SchoolSettings,
} from './types/dtr';
import {
  DEFAULT_SCHOOL_SETTINGS,
  SAMPLE_EMPLOYEES,
} from './data/schoolData';
import {
  isSafeDtrSourceDataUrl,
  loadAllDtrSourceFiles,
  sanitizeDtrFileName,
  saveDtrSourceFile,
} from './utils/dtrFileStore';
import {
  computeEmployeeAttendance,
  doesHolidayApplyToEmployee,
  getDaysInMonth,
  getHolidayTargetGroupLabel,
  getMonthKey,
  getWeekdayKey,
  MONTH_NAMES,
  normalizeTimeString,
  repairOutOfOrderDtrPunches,
  sanitizeDtrRemark,
} from './utils/dtrEngine';
import {
  exportAllReportsExcel,
  exportBothTransmittalsExcel,
  exportDataSetTemplateExcel,
  exportDepEdWorkbook,
  exportForm7AndMpwrsExcel,
  exportSingleReportExcel,
  exportSingleTransmittalExcel,
  importDataSetFromExcel,
} from './utils/dtrExcelIO';
import { exportAllReportsPdf } from './utils/allReportsPdf';
import { DashboardView } from './components/dtr/DashboardView';
import { ImportDtrView } from './components/dtr/ImportDtrView';
import { EmployeeWorksheetView } from './components/dtr/EmployeeWorksheetView';
import { DataSetView } from './components/dtr/DataSetView';
import { ReportsView, ReportTab } from './components/dtr/ReportsView';
import { TransmittalView } from './components/dtr/TransmittalView';
import { HistoryView } from './components/dtr/HistoryView';
import { SettingsTab, SettingsView } from './components/dtr/SettingsView';
import { UserManualView } from './components/dtr/UserManualView';
import { AdminLoginView } from './components/dtr/AdminLoginView';
import { MotherConsoleModal } from './components/dtr/MotherConsoleModal';
import { ReleaseNotesModal } from './components/dtr/ReleaseNotesModal';
import { EmailDtrModal } from './components/dtr/EmailDtrModal';
import { EventHistoryModal } from './components/dtr/EventHistoryModal';
import { ContactDeveloperWidget } from './components/dtr/ContactDeveloperWidget';
import {
  UploadModalSummary,
  UploadProgressModal,
} from './components/dtr/UploadProgressModal';
import {
  fetchAuthStatus,
  logoutAdmin,
  setOnUnauthorizedHandler,
} from './utils/adminAuth';
import { isSafeRasterLogoDataUrl } from './utils/logoImage';
import { OWNER_ADMIN_EMAIL } from './utils/serialLicense';
import { logoutMotherAccount } from './utils/motherAuth';
import {
  fetchLatestGitHubReleaseNote,
  listActiveReleaseNotes,
  loadLocalSentQueries,
  loadSeenReleaseIds,
  markReleaseSeen,
  refreshLocalSentQueryReplies,
  ReleaseNoteRecord,
} from './utils/motherAdmin';
import {
  AppThemeId,
  getThemeOption,
  isDarkTheme,
  normalizeThemeId,
  switchThemeMode,
} from './utils/themes';
import { useStandaloneApp } from './hooks/useStandaloneApp';
import {
  buildHistoryStats,
  createReportHistorySnapshot,
  loadReportHistory,
  saveReportHistory,
} from './utils/reportHistory';
import {
  deleteHistorySnapshotFromSqlite,
  downloadSqliteDatabaseFile,
  fetchSqliteState,
  saveHistorySnapshotToSqlite,
  SqliteDbStats,
  SqliteStatePayload,
  syncAllSheetsToSqlite,
  syncMonthSheetsToSqlite,
  syncWorkspaceToSqlite,
  uploadSqliteDatabaseFile,
} from './utils/sqliteClient';

const STORAGE_EMPLOYEES = 'ledgerscript_dtr_employees_v1';
const STORAGE_SHEETS = 'ledgerscript_dtr_sheets_v1';
const STORAGE_SETTINGS = 'ledgerscript_dtr_settings_v1';
const STORAGE_THEME = 'ledgerscript_theme_v1';
const STORAGE_DATASET_RANGE = 'ledgerscript_dataset_range_v1';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const DEMO_EMPLOYEE_IDS = new Set(SAMPLE_EMPLOYEES.map((e) => e.id));

function isLegacyDemoRoster(list: SchoolEmployee[]): boolean {
  return (
    list.length > 0 &&
    list.length === SAMPLE_EMPLOYEES.length &&
    list.every((e) => DEMO_EMPLOYEE_IDS.has(e.id))
  );
}

type NavItem = { id: DtrAppSection; label: string; icon: typeof LayoutDashboard };

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'import-dtr', label: 'Import PDF DTRs', icon: FileUp },
      { id: 'worksheets', label: 'Employee Worksheets', icon: Table2 },
      { id: 'dataset', label: 'DataSet', icon: Users },
      { id: 'history', label: 'Report History', icon: History },
    ],
  },
  {
    title: 'Official Reports',
    items: [
      { id: 'jhs-form7', label: 'JHS Form 7', icon: FileText },
      { id: 'shs-form7', label: 'SHS Form 7', icon: FileText },
      { id: 'jhs-mpwrs', label: 'JHS-MPWRS', icon: FileSpreadsheet },
      { id: 'shs-mpwrs', label: 'SHS-MPWRS', icon: FileSpreadsheet },
      { id: 'jhs-transmittal', label: 'JHS Transmittal', icon: FileCheck2 },
      { id: 'shs-transmittal', label: 'SHS Transmittal', icon: FileCheck2 },
    ],
  },
  {
    title: 'System',
    items: [
      { id: 'settings', label: 'School Settings', icon: Settings },
      { id: 'manual', label: 'User Manual', icon: BookOpen },
    ],
  },
];

const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

const REPORT_SECTION_TO_TAB: Partial<Record<DtrAppSection, ReportTab>> = {
  'jhs-form7': 'jhs_form7',
  'shs-form7': 'shs_form7',
  'jhs-mpwrs': 'jhs_mpwrs',
  'shs-mpwrs': 'shs_mpwrs',
};

const REPORT_TAB_TO_SECTION: Record<
  ReportTab | 'jhs_transmittal' | 'shs_transmittal',
  DtrAppSection
> = {
  jhs_form7: 'jhs-form7',
  shs_form7: 'shs-form7',
  jhs_mpwrs: 'jhs-mpwrs',
  shs_mpwrs: 'shs-mpwrs',
  jhs_transmittal: 'jhs-transmittal',
  shs_transmittal: 'shs-transmittal',
};

export default function App() {
  const [section, setSection] = useState<DtrAppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [month, setMonth] = useState(12);
  const [year, setYear] = useState(2026);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [exportMenuOpen]);
  const [theme, setTheme] = useState<AppThemeId>(() => {
    try {
      return normalizeThemeId(localStorage.getItem(STORAGE_THEME));
    } catch {
      return 'day';
    }
  });

  // Administrator auth state (token is held strictly in JS memory inside adminAuth.ts)
  const [authChecking, setAuthChecking] = useState(true);
  const [authNeedsSetup, setAuthNeedsSetup] = useState(false);
  const [authAuthenticated, setAuthAuthenticated] = useState(false);
  const [adminUsername, setAdminUsername] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminConfiguredViaEnv, setAdminConfiguredViaEnv] = useState(false);
  const [hasSecurityQuestions, setHasSecurityQuestions] = useState(false);
  const [contactDevOpen, setContactDevOpen] = useState(false);
  const [unreadRepliesCount, setUnreadRepliesCount] = useState(() =>
    loadLocalSentQueries().filter((q) => Boolean(q.ownerReply) && !q.replySeen).length
  );
  const [isMotherOwner, setIsMotherOwner] = useState(false);
  const [activeReleaseNote, setActiveReleaseNote] = useState<ReleaseNoteRecord | null>(null);
  const releaseCheckedRef = useRef(false);
  const repliesCheckedRef = useRef(false);
  const desktopUpdateCheckedRef = useRef(false);
  const desktopUpdateDismissedRef = useRef(false);
  const desktopUpdateDownloadedShownRef = useRef(false);
  const [desktopUpdateNotice, setDesktopUpdateNotice] = useState<{
    status: 'available' | 'downloading' | 'downloaded';
    version?: string;
    percent?: number;
    message: string;
  } | null>(null);
  const [desktopUpdateChecking, setDesktopUpdateChecking] = useState(false);
  const [desktopUpdateFeedback, setDesktopUpdateFeedback] = useState<string | null>(null);
  const [worksheetEmailEmployeeId, setWorksheetEmailEmployeeId] = useState<string | null>(null);
  const [motherConsoleOpen, setMotherConsoleOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('owner') === 'keys' ||
      params.get('portal') === 'licenses' ||
      params.get('portal') === 'mother' ||
      window.location.hash === '#owner-keys'
    );
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isK = e.key.toLowerCase() === 'k' || e.code === 'KeyK';
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && isK) {
        e.preventDefault();
        e.stopPropagation();
        setMotherConsoleOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    const unsubDesktopToggle = window.desktopApp?.onToggleMotherConsole?.(() => {
      setMotherConsoleOpen((prev) => !prev);
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      unsubDesktopToggle?.();
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setIsMotherOwner(
        Boolean(
          user &&
            user.emailVerified &&
            (user.email || '').toLowerCase() === OWNER_ADMIN_EMAIL
        )
      );
    });
    return () => unsub();
  }, []);

  // Standalone desktop / PWA & Offline/Online connectivity mode
  const {
    appVersion,
    isDesktopShell,
    isInstalled,
    isInstallable,
    isIOS,
    browserOnline,
    connectionMode,
    effectiveOnline,
    setConnectionMode,
    installStandaloneApp,
  } = useStandaloneApp();

  // Saved Report History snapshots (stored locally for offline review & editing)
  const [historyItems, setHistoryItems] = useState<ReportHistorySnapshot[]>(() =>
    loadReportHistory()
  );
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  // SQLite database state & hydration flags
  const [dbStats, setDbStats] = useState<SqliteDbStats | null>(null);
  const sqliteHydratedRef = useRef(false);
  const skipNextWorkspaceSyncRef = useRef(false);
  const skipNextSheetsSyncRef = useRef(false);

  // Upload lock modal state for DataSet uploads initiated via hidden App input
  const [dsModalOpen, setDsModalOpen] = useState(false);
  const [dsModalBusy, setDsModalBusy] = useState(false);
  const [dsModalStatus, setDsModalStatus] = useState('');
  const [dsModalSummary, setDsModalSummary] = useState<UploadModalSummary | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', isDarkTheme(theme));
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', getThemeOption(theme).swatches.sidebar);
    }
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  // Subscribe to desktop updater status events (only surfaces actionable update states)
  useEffect(() => {
    if (!isDesktopShell || !window.desktopApp?.onUpdateStatus) return;
    const unsubscribe = window.desktopApp.onUpdateStatus((payload) => {
      if (
        payload.status !== 'available' &&
        payload.status !== 'downloading' &&
        payload.status !== 'downloaded'
      ) {
        return;
      }
      if (payload.status === 'downloaded') {
        if (!desktopUpdateDownloadedShownRef.current) {
          desktopUpdateDownloadedShownRef.current = true;
          desktopUpdateDismissedRef.current = false;
        }
        if (desktopUpdateDismissedRef.current) return;
        setDesktopUpdateNotice({
          status: 'downloaded',
          version: payload.version,
          percent: 100,
          message: payload.message,
        });
        return;
      }
      if (desktopUpdateDismissedRef.current) return;
      const nextStatus: 'available' | 'downloading' = payload.status;
      setDesktopUpdateNotice((prev) => ({
        status: nextStatus,
        version: payload.version || prev?.version,
        percent: nextStatus === 'downloading' ? payload.percent : prev?.percent,
        message: payload.message,
      }));
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [isDesktopShell]);

  // Check for unseen release notes pop-up, developer replies, and silent desktop updates once after login while online
  useEffect(() => {
    if (!authAuthenticated) {
      releaseCheckedRef.current = false;
      repliesCheckedRef.current = false;
      desktopUpdateCheckedRef.current = false;
      return;
    }
    if (!effectiveOnline || !browserOnline) return;

    if (!releaseCheckedRef.current) {
      releaseCheckedRef.current = true;
      void Promise.all([listActiveReleaseNotes(5), fetchLatestGitHubReleaseNote()])
        .then(([notes, ghNote]) => {
          const seen = new Set(loadSeenReleaseIds());
          const unseenFirestore = notes.find((n) => !seen.has(n.id));
          if (unseenFirestore) {
            setActiveReleaseNote(unseenFirestore);
            return;
          }
          if (ghNote && !seen.has(ghNote.id)) {
            setActiveReleaseNote(ghNote);
          }
        })
        .catch(() => {});
    }

    if (!repliesCheckedRef.current) {
      repliesCheckedRef.current = true;
      void refreshLocalSentQueryReplies()
        .then(({ items }) => {
          setUnreadRepliesCount(
            items.filter((q) => Boolean(q.ownerReply) && !q.replySeen).length
          );
        })
        .catch(() => {});
    }

    if (
      isDesktopShell &&
      window.desktopApp?.checkForUpdates &&
      !desktopUpdateCheckedRef.current
    ) {
      desktopUpdateCheckedRef.current = true;
      void window.desktopApp
        .checkForUpdates()
        .then((res) => {
          if (!res || res.error || !res.available) return;
          if (res.downloaded) {
            if (!desktopUpdateDownloadedShownRef.current) {
              desktopUpdateDownloadedShownRef.current = true;
              desktopUpdateDismissedRef.current = false;
            }
            if (desktopUpdateDismissedRef.current) return;
            setDesktopUpdateNotice({
              status: 'downloaded',
              version: res.version,
              percent: 100,
              message: res.message,
            });
            return;
          }
          if (desktopUpdateDismissedRef.current) return;
          setDesktopUpdateNotice((prev) => {
            if (prev?.status === 'downloading' || prev?.status === 'downloaded') {
              return {
                ...prev,
                version: res.version || prev.version,
              };
            }
            return {
              status: 'available',
              version: res.version,
              message: res.message,
            };
          });
        })
        .catch(() => {});
    }
  }, [authAuthenticated, effectiveOnline, browserOnline, isDesktopShell]);

  useEffect(() => {
    let active = true;
    setOnUnauthorizedHandler(() => {
      if (!active) return;
      sqliteHydratedRef.current = false;
      setDbStats(null);
      setAuthAuthenticated(false);
      setAdminUsername('');
      setAdminEmail('');
    });
    fetchAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthNeedsSetup(status.needsSetup);
        setAdminConfiguredViaEnv(status.configuredViaEnv);
        setHasSecurityQuestions(status.hasSecurityQuestions);
        setAuthAuthenticated(status.authenticated);
        setAdminUsername(status.username || '');
        setAdminEmail(status.email || '');
      })
      .catch(() => {
        if (!active) return;
        setAuthAuthenticated(false);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
      setOnUnauthorizedHandler(null);
    };
  }, []);

  const [employees, setEmployees] = useState<SchoolEmployee[]>(() => {
    const saved = loadJson<SchoolEmployee[]>(STORAGE_EMPLOYEES, []);
    if (isLegacyDemoRoster(saved)) return [];
    return saved;
  });
  const [settings, setSettings] = useState<SchoolSettings>(() => {
    const saved = loadJson<Partial<SchoolSettings> | null>(STORAGE_SETTINGS, null);
    if (!saved || typeof saved !== 'object') return DEFAULT_SCHOOL_SETTINGS;
    return {
      ...DEFAULT_SCHOOL_SETTINGS,
      ...saved,
      holidaysByMonth:
        saved.holidaysByMonth && typeof saved.holidaysByMonth === 'object'
          ? saved.holidaysByMonth
          : DEFAULT_SCHOOL_SETTINGS.holidaysByMonth,
      eventHistoryLog: Array.isArray(saved.eventHistoryLog)
        ? saved.eventHistoryLog
        : [],
    };
  });
  // Keyed by "YYYY-MM" -> { [employeeId]: EmployeeMonthlySheet }
  const [sheetsByMonth, setSheetsByMonth] = useState<
    Record<string, Record<string, EmployeeMonthlySheet>>
  >(() => {
    const savedEmps = loadJson<SchoolEmployee[]>(STORAGE_EMPLOYEES, []);
    if (savedEmps.length === 0 || isLegacyDemoRoster(savedEmps)) return {};
    return loadJson<Record<string, Record<string, EmployeeMonthlySheet>>>(
      STORAGE_SHEETS,
      {}
    );
  });

  const [activeWorksheetEmployeeId, setActiveWorksheetEmployeeId] = useState<string>(
    employees[0]?.id || ''
  );
  // Always points at the latest committed or in-flight sheetsByMonth map so parallel DTR imports never overwrite each other
  const sheetsByMonthRef = useRef<Record<string, Record<string, EmployeeMonthlySheet>>>(
    sheetsByMonth
  );
  const lastSyncedMonthKeyRef = useRef<string>('');
  const pendingSqliteSyncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const [pdfTargetEmployeeId, setPdfTargetEmployeeId] = useState<string | null>(null);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('profile');
  const [settingsTabNonce, setSettingsTabNonce] = useState(0);
  const [eventHistoryModalOpen, setEventHistoryModalOpen] = useState(false);
  const [dataSetStartRow, setDataSetStartRow] = useState<number>(() => {
    const saved = loadJson<{ startRow?: number } | null>(STORAGE_DATASET_RANGE, null);
    return typeof saved?.startRow === 'number' && saved.startRow >= 1 ? saved.startRow : 5;
  });
  const [dataSetEndRow, setDataSetEndRow] = useState<number | null>(() => {
    const saved = loadJson<{ endRow?: number | null } | null>(STORAGE_DATASET_RANGE, null);
    return typeof saved?.endRow === 'number' && saved.endRow >= 1 ? saved.endRow : null;
  });
  // Undo history keyed by "YYYY-MM::employeeId" -> stack of previous EmployeeMonthlySheet snapshots (or undefined if cleared)
  const [undoStacks, setUndoStacks] = useState<
    Record<string, (EmployeeMonthlySheet | undefined)[]>
  >({});

  const dataSetInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EMPLOYEES, JSON.stringify(employees));
    } catch {
      // Ignore quota errors
    }
  }, [employees]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_DATASET_RANGE,
        JSON.stringify({ startRow: dataSetStartRow, endRow: dataSetEndRow })
      );
    } catch {
      // Ignore
    }
  }, [dataSetStartRow, dataSetEndRow]);

  useEffect(() => {
    sheetsByMonthRef.current = sheetsByMonth;
    try {
      // Strip heavy base64 source PDFs from localStorage so 5 MB quota is never exceeded;
      // actual PDFs are persisted cleanly in IndexedDB and SQLite.
      const lightweight: Record<string, Record<string, EmployeeMonthlySheet>> = {};
      for (const [mKey, mSheets] of Object.entries(sheetsByMonth)) {
        const lightMonth: Record<string, EmployeeMonthlySheet> = {};
        for (const [empId, sheet] of Object.entries(mSheets)) {
          if (sheet.sourceFileDataUrl) {
            const { sourceFileDataUrl: _drop, ...rest } = sheet;
            lightMonth[empId] = rest;
          } else {
            lightMonth[empId] = sheet;
          }
        }
        lightweight[mKey] = lightMonth;
      }
      localStorage.setItem(STORAGE_SHEETS, JSON.stringify(lightweight));
    } catch {
      // Ignore
    }
  }, [sheetsByMonth]);

  // Hydrate any missing actual uploaded DTR PDFs from IndexedDB on load / after SQLite hydration
  useEffect(() => {
    let cancelled = false;
    void loadAllDtrSourceFiles().then((files) => {
      if (cancelled || files.length === 0) return;
      setSheetsByMonth((prev) => {
        let changed = false;
        const next: Record<string, Record<string, EmployeeMonthlySheet>> = { ...prev };
        for (const f of files) {
          const monthMap = next[f.monthKey];
          const existing = monthMap?.[f.employeeId];
          if (!existing || existing.sourceFileDataUrl) continue;
          next[f.monthKey] = {
            ...monthMap,
            [f.employeeId]: {
              ...existing,
              sourceFileName: existing.sourceFileName || f.fileName,
              sourceFileDataUrl: f.dataUrl,
            },
          };
          changed = true;
        }
        if (changed) {
          sheetsByMonthRef.current = next;
          return next;
        }
        return prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [authAuthenticated]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  };

  const monthKey = getMonthKey(year, month);
  const activeMonthSheets = useMemo(
    () => sheetsByMonth[monthKey] || {},
    [sheetsByMonth, monthKey]
  );

  const applySqliteState = (state: SqliteStatePayload) => {
    setDbStats(state.dbStats);
    skipNextWorkspaceSyncRef.current = true;
    skipNextSheetsSyncRef.current = true;

    if (Array.isArray(state.employees)) {
      const cleanEmployees = isLegacyDemoRoster(state.employees)
        ? []
        : state.employees;
      setEmployees(cleanEmployees);
      setActiveWorksheetEmployeeId((prev) =>
        cleanEmployees.some((e) => e.id === prev)
          ? prev
          : cleanEmployees[0]?.id || ''
      );
    }
    if (state.settings && typeof state.settings === 'object') {
      setSettings({
        ...DEFAULT_SCHOOL_SETTINGS,
        ...state.settings,
        holidaysByMonth:
          state.settings.holidaysByMonth &&
          typeof state.settings.holidaysByMonth === 'object'
            ? state.settings.holidaysByMonth
            : DEFAULT_SCHOOL_SETTINGS.holidaysByMonth,
        eventHistoryLog: Array.isArray(state.settings.eventHistoryLog)
          ? state.settings.eventHistoryLog
          : [],
      });
    }
    if (typeof state.dataSetStartRow === 'number' && state.dataSetStartRow >= 1) {
      setDataSetStartRow(state.dataSetStartRow);
    }
    if (state.dataSetEndRow !== undefined) {
      setDataSetEndRow(state.dataSetEndRow);
    }
    if (state.sheetsByMonth && typeof state.sheetsByMonth === 'object') {
      const incoming = { ...state.sheetsByMonth };
      const existingAll = sheetsByMonthRef.current || {};
      for (const [mKey, mSheets] of Object.entries(incoming)) {
        const existingMonth = existingAll[mKey];
        if (!existingMonth) continue;
        const mergedMonth = { ...mSheets };
        for (const [empId, sheet] of Object.entries(mergedMonth)) {
          const prevSheet = existingMonth[empId];
          if (!sheet.sourceFileDataUrl && prevSheet?.sourceFileDataUrl) {
            mergedMonth[empId] = {
              ...sheet,
              sourceFileName: sheet.sourceFileName || prevSheet.sourceFileName,
              sourceFileDataUrl: prevSheet.sourceFileDataUrl,
            };
          }
        }
        incoming[mKey] = mergedMonth;
      }
      sheetsByMonthRef.current = incoming;
      setSheetsByMonth(incoming);
      void loadAllDtrSourceFiles().then((files) => {
        if (files.length === 0) return;
        setSheetsByMonth((prev) => {
          let changed = false;
          const next: Record<string, Record<string, EmployeeMonthlySheet>> = { ...prev };
          for (const f of files) {
            const monthMap = next[f.monthKey];
            const existing = monthMap?.[f.employeeId];
            if (!existing || existing.sourceFileDataUrl) continue;
            next[f.monthKey] = {
              ...monthMap,
              [f.employeeId]: {
                ...existing,
                sourceFileName: existing.sourceFileName || f.fileName,
                sourceFileDataUrl: f.dataUrl,
              },
            };
            changed = true;
          }
          if (changed) {
            sheetsByMonthRef.current = next;
            return next;
          }
          return prev;
        });
      });
    }
    if (Array.isArray(state.history)) {
      setHistoryItems(state.history);
      saveReportHistory(state.history);
    }
    setUndoStacks({});
    setActiveHistoryId(null);
  };

  // Load persisted data from SQLite after admin sign-in (migrating browser data once if DB is empty)
  useEffect(() => {
    if (!authAuthenticated) {
      sqliteHydratedRef.current = false;
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const state = await fetchSqliteState();
        if (cancelled) return;

        if (state.hasData) {
          applySqliteState(state);
          sqliteHydratedRef.current = true;
          return;
        }

        // First-run automatic migration from localStorage into SQLite
        let latestStats = state.dbStats;
        latestStats = await syncWorkspaceToSqlite({
          employees,
          settings,
          dataSetStartRow,
          dataSetEndRow,
        });
        if (Object.keys(sheetsByMonth).length > 0) {
          latestStats = await syncAllSheetsToSqlite(sheetsByMonth);
        }
        for (const snap of [...historyItems].reverse()) {
          latestStats = await saveHistorySnapshotToSqlite(snap);
        }
        if (cancelled) return;
        setDbStats(latestStats);
        sqliteHydratedRef.current = true;

        if (
          employees.length > 0 ||
          Object.keys(sheetsByMonth).length > 0 ||
          historyItems.length > 0
        ) {
          showToast('Migrated existing payroll data into SQLite database');
        }
      } catch {
        // Keep working offline/browser-cache seamlessly if SQLite API is unreachable
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authAuthenticated]);

  // Debounced autosave of workspace metadata & employee roster to SQLite
  useEffect(() => {
    if (!authAuthenticated || !sqliteHydratedRef.current) return;
    if (skipNextWorkspaceSyncRef.current) {
      skipNextWorkspaceSyncRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void syncWorkspaceToSqlite({
        employees,
        settings,
        dataSetStartRow,
        dataSetEndRow,
      })
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [authAuthenticated, employees, settings, dataSetStartRow, dataSetEndRow]);

  // Debounced autosave of active month's DTR worksheets to SQLite (only when contents change, never on mere month dropdown switches)
  useEffect(() => {
    if (!authAuthenticated || !sqliteHydratedRef.current) return;
    if (skipNextSheetsSyncRef.current) {
      skipNextSheetsSyncRef.current = false;
      lastSyncedMonthKeyRef.current = monthKey;
      return;
    }
    if (lastSyncedMonthKeyRef.current !== monthKey) {
      lastSyncedMonthKeyRef.current = monthKey;
      return;
    }
    const timer = setTimeout(() => {
      const latestMonth = sheetsByMonthRef.current[monthKey] || {};
      void syncMonthSheetsToSqlite(monthKey, latestMonth)
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [authAuthenticated, monthKey, activeMonthSheets]);

  const summaries = useMemo(
    () =>
      employees.map((emp) =>
        computeEmployeeAttendance(
          emp,
          activeMonthSheets[emp.id],
          month,
          year,
          settings,
          sheetsByMonth
        )
      ),
    [employees, activeMonthSheets, month, year, settings, sheetsByMonth]
  );

  const creditBalancesByEmpId = useMemo(() => {
    const map: Record<string, (typeof summaries)[number]['leaveCredits']> = {};
    for (const s of summaries) {
      map[s.employee.id] = s.leaveCredits;
    }
    return map;
  }, [summaries]);

  const otherPeriodsWithDtrs = useMemo(() => {
    const validIds = new Set(employees.map((e) => e.id));
    const list: { month: number; year: number; count: number; hasActiveEmp?: boolean }[] = [];
    for (const [key, mSheets] of Object.entries(sheetsByMonth)) {
      if (key === monthKey || !mSheets) continue;
      const parts = key.split('-');
      const y = Number(parts[0]);
      const m = Number(parts[1]);
      if (!y || !m || m < 1 || m > 12) continue;
      let count = 0;
      let hasActiveEmp = false;
      for (const [empId, sheet] of Object.entries(mSheets)) {
        if (validIds.size > 0 && !validIds.has(empId)) continue;
        const hasLog = Object.values(sheet?.entries || {}).some(
          (e) => e.amIn || e.amOut || e.pmIn || e.pmOut || e.rawRemark
        );
        if (hasLog) {
          count += 1;
          if (empId === activeWorksheetEmployeeId) hasActiveEmp = true;
        }
      }
      if (count > 0) {
        list.push({ month: m, year: y, count, hasActiveEmp });
      }
    }
    return list.sort((a, b) => (b.year - a.year) || (b.month - a.month));
  }, [sheetsByMonth, monthKey, employees, activeWorksheetEmployeeId]);

  const hasUnsavedWorkspaceChanges = useMemo(() => {
    if (employees.length === 0 && Object.keys(activeMonthSheets).length === 0) {
      return false;
    }
    const matching = historyItems.filter((h) => h.month === month && h.year === year);
    if (matching.length === 0) return true;
    const currentEmployeesJson = JSON.stringify(employees);
    const currentSheetsJson = JSON.stringify(activeMonthSheets);
    return !matching.some(
      (h) =>
        JSON.stringify(h.employees) === currentEmployeesJson &&
        JSON.stringify(h.monthSheets) === currentSheetsJson
    );
  }, [historyItems, month, year, employees, activeMonthSheets]);

  const commitHistoryItems = (
    updater: (prev: ReportHistorySnapshot[]) => ReportHistorySnapshot[]
  ) => {
    setHistoryItems((prev) => {
      const next = updater(prev);
      const { saved, storedItems } = saveReportHistory(next);
      if (!saved && !sqliteHydratedRef.current) {
        showToast('Browser storage is full — delete older history entries or export a JSON backup.');
      }
      return sqliteHydratedRef.current ? next : storedItems;
    });
  };

  const handleSaveNewSnapshot = (
    title: string,
    note = '',
    options?: {
      autoSaved?: boolean;
      targetMonth?: number;
      targetYear?: number;
      silent?: boolean;
    }
  ) => {
    const targetM = options?.targetMonth ?? month;
    const targetY = options?.targetYear ?? year;
    const targetKey = getMonthKey(targetY, targetM);
    const targetMonthSheets = sheetsByMonth[targetKey] || {};
    const targetSummaries =
      targetM === month && targetY === year
        ? summaries
        : employees.map((emp) =>
            computeEmployeeAttendance(
              emp,
              targetMonthSheets[emp.id],
              targetM,
              targetY,
              settings,
              sheetsByMonth
            )
          );

    const snapshot = createReportHistorySnapshot({
      title,
      note,
      autoSaved: options?.autoSaved,
      month: targetM,
      year: targetY,
      employees,
      monthSheets: targetMonthSheets,
      summaries: targetSummaries,
      settings,
      dataSetStartRow,
      dataSetEndRow,
    });

    if (options?.autoSaved) {
      const todayPrefix = snapshot.createdAt.slice(0, 10);
      const existingMatch = historyItems.find(
        (item) =>
          item.autoSaved &&
          item.month === targetM &&
          item.year === targetY &&
          item.title === snapshot.title &&
          item.createdAt.slice(0, 10) === todayPrefix
      );
      const snapshotToPersist: ReportHistorySnapshot = existingMatch
        ? {
            ...snapshot,
            id: existingMatch.id,
            createdAt: existingMatch.createdAt,
          }
        : snapshot;

      commitHistoryItems((prev) => [
        snapshotToPersist,
        ...prev.filter((item) => item.id !== snapshotToPersist.id),
      ]);
      if (authAuthenticated && sqliteHydratedRef.current) {
        void saveHistorySnapshotToSqlite(snapshotToPersist)
          .then((stats) => setDbStats(stats))
          .catch(() => {});
      }
    } else {
      commitHistoryItems((prev) => [snapshot, ...prev]);
      if (authAuthenticated && sqliteHydratedRef.current) {
        void saveHistorySnapshotToSqlite(snapshot)
          .then((stats) => setDbStats(stats))
          .catch(() => {});
      }
      if (targetM === month && targetY === year) {
        setActiveHistoryId(snapshot.id);
      }
      if (!options?.silent) {
        showToast(`Saved "${snapshot.title}" to Report History`);
      }
    }
  };

  const handleUpdateLoadedSnapshot = (id: string) => {
    const existing = historyItems.find((h) => h.id === id);
    if (!existing) return;
    const updatedStats = buildHistoryStats(summaries);
    const now = new Date().toISOString();
    const updatedSnapshot: ReportHistorySnapshot = {
      ...existing,
      month,
      year,
      updatedAt: now,
      employees: (JSON.parse(JSON.stringify(employees)) as SchoolEmployee[]).map((emp) => ({
        ...emp,
        photoDataUrl: undefined,
      })),
      monthSheets: JSON.parse(JSON.stringify(activeMonthSheets)) as Record<
        string,
        EmployeeMonthlySheet
      >,
      settingsSnapshot: {
        ...(JSON.parse(JSON.stringify(settings)) as SchoolSettings),
        schoolLogoDataUrl: undefined,
      },
      dataSetStartRow,
      dataSetEndRow,
      stats: updatedStats,
    };
    commitHistoryItems((prev) =>
      prev.map((item) => (item.id === id ? updatedSnapshot : item))
    );
    if (authAuthenticated && sqliteHydratedRef.current) {
      void saveHistorySnapshotToSqlite(updatedSnapshot)
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }
    showToast(`Updated saved snapshot "${existing.title}"`);
  };

  const handleRestoreSnapshot = (
    snapshot: ReportHistorySnapshot,
    destination: DtrAppSection,
    saveCurrentFirst: boolean
  ) => {
    if (saveCurrentFirst && (employees.length > 0 || Object.keys(activeMonthSheets).length > 0)) {
      handleSaveNewSnapshot(
        `${MONTH_NAMES[month - 1]} ${year} — Auto-backup before opening history`,
        '',
        { silent: true }
      );
    }

    const snapKey = getMonthKey(snapshot.year, snapshot.month);
    const currentPhotosById = new Map(
      employees.filter((e) => e.photoDataUrl).map((e) => [e.id, e.photoDataUrl])
    );
    const restoredEmployees = (
      JSON.parse(JSON.stringify(snapshot.employees)) as SchoolEmployee[]
    ).map((emp) => ({
      ...emp,
      photoDataUrl: emp.photoDataUrl || currentPhotosById.get(emp.id),
    }));
    const restoredSheets = JSON.parse(
      JSON.stringify(snapshot.monthSheets || {})
    ) as Record<string, EmployeeMonthlySheet>;

    setMonth(snapshot.month);
    setYear(snapshot.year);
    setEmployees(restoredEmployees);
    setActiveWorksheetEmployeeId(restoredEmployees[0]?.id || '');
    setDataSetStartRow(snapshot.dataSetStartRow || 5);
    setDataSetEndRow(snapshot.dataSetEndRow ?? null);
    setSheetsByMonth((prev) => ({
      ...prev,
      [snapKey]: restoredSheets,
    }));
    setSettings((prev) => ({
      ...prev,
      ...snapshot.settingsSnapshot,
      schoolLogoDataUrl:
        snapshot.settingsSnapshot.schoolLogoDataUrl || prev.schoolLogoDataUrl,
      holidaysByMonth: {
        ...(prev.holidaysByMonth || {}),
        ...(snapshot.settingsSnapshot.holidaysByMonth || {}),
      },
      eventHistoryLog: prev.eventHistoryLog || snapshot.settingsSnapshot.eventHistoryLog || [],
    }));
    setUndoStacks({});
    setActiveHistoryId(snapshot.id);
    setPdfTargetEmployeeId(null);
    setSection(destination);
    showToast(
      `Loaded "${snapshot.title}" (${MONTH_NAMES[snapshot.month - 1]} ${snapshot.year}) for review & editing`
    );
  };

  const handleUpdateSnapshotMeta = (id: string, title: string, note: string) => {
    const existing = historyItems.find((h) => h.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const updatedSnapshot: ReportHistorySnapshot = {
      ...existing,
      title,
      note: note || undefined,
      updatedAt: now,
    };
    commitHistoryItems((prev) =>
      prev.map((item) => (item.id === id ? updatedSnapshot : item))
    );
    if (authAuthenticated && sqliteHydratedRef.current) {
      void saveHistorySnapshotToSqlite(updatedSnapshot)
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }
    showToast('Updated report title & notes');
  };

  const handleDuplicateSnapshot = (id: string) => {
    const src = historyItems.find((h) => h.id === id);
    if (!src) return;
    const now = new Date().toISOString();
    const copy = JSON.parse(JSON.stringify(src)) as ReportHistorySnapshot;
    copy.id = `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    copy.title = `${src.title} (Copy)`;
    copy.autoSaved = false;
    copy.createdAt = now;
    copy.updatedAt = now;
    commitHistoryItems((prev) => [copy, ...prev]);
    if (authAuthenticated && sqliteHydratedRef.current) {
      void saveHistorySnapshotToSqlite(copy)
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }
    showToast(`Duplicated "${src.title}"`);
  };

  const handleDeleteSnapshot = (id: string) => {
    commitHistoryItems((prev) => prev.filter((item) => item.id !== id));
    if (activeHistoryId === id) setActiveHistoryId(null);
    if (authAuthenticated && sqliteHydratedRef.current) {
      void deleteHistorySnapshotFromSqlite(id)
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }
    showToast('Removed entry from Report History');
  };

  const handleImportHistorySnapshots = (imported: ReportHistorySnapshot[]) => {
    const existingIds = new Set(historyItems.map((i) => i.id));
    const fresh = imported.filter((i) => !existingIds.has(i.id));
    commitHistoryItems((prev) => {
      const seen = new Set(prev.map((i) => i.id));
      const newItems = imported.filter((i) => !seen.has(i.id));
      return [...newItems, ...prev].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
    if (authAuthenticated && sqliteHydratedRef.current && fresh.length > 0) {
      void Promise.all(fresh.map((s) => saveHistorySnapshotToSqlite(s)))
        .then((results) => {
          const last = results[results.length - 1];
          if (last) setDbStats(last);
        })
        .catch(() => {});
    }
    showToast(`Imported ${imported.length} report snapshot${imported.length === 1 ? '' : 's'} into History`);
  };

  const handleDownloadSqliteBackup = async (): Promise<void> => {
    await downloadSqliteDatabaseFile();
    showToast('Downloaded SQLite database backup (.db)');
  };

  const handleRestoreSqliteBackup = async (file: File): Promise<SqliteDbStats> => {
    const stats = await uploadSqliteDatabaseFile(file);
    const freshState = await fetchSqliteState();
    applySqliteState(freshState);
    showToast(`Restored SQLite database from "${file.name}"`);
    return stats;
  };

  const handleImportDataSetFile = async (
    file: File,
    options?: { stayOnPage?: boolean }
  ): Promise<{ ok: true; message: string } | { ok: false; error: string }> => {
    try {
      const result = await importDataSetFromExcel(file, settings.defaultPeraAca, {
        startRow: dataSetStartRow,
        endRow: dataSetEndRow,
      });
      setEmployees(result.employees);
      setActiveWorksheetEmployeeId(result.employees[0]?.id || '');
      const msg = `Loaded ${result.employees.length} employees from "${result.sheetFound}" (rows ${result.startRowUsed}–${result.endRowUsed})`;
      showToast(msg);
      if (!options?.stayOnPage) {
        setSection('dataset');
      }
      return { ok: true, message: msg };
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Could not read DataSet sheet from that Excel file.';
      showToast(errMsg);
      return { ok: false, error: errMsg };
    }
  };

  const handleDataSetFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDsModalOpen(true);
    setDsModalBusy(true);
    setDsModalSummary(null);
    setDsModalStatus(`Reading "${file.name}" and updating Form 7 & MPWRS...`);
    const result = await handleImportDataSetFile(file);
    setDsModalBusy(false);
    if (result.ok) {
      setDsModalSummary({
        type: 'success',
        headline: result.message,
        detail: 'Employee worksheets, Form 7, and MPWRS have been updated.',
      });
    } else {
      setDsModalSummary({
        type: 'error',
        headline: 'Could not import DataSet file',
        detail: result.error,
      });
    }
  };

  const handleLogout = async () => {
    sqliteHydratedRef.current = false;
    setDbStats(null);
    await logoutAdmin();
    await logoutMotherAccount();
    setAuthAuthenticated(false);
    setAdminUsername('');
    setAdminEmail('');
    setContactDevOpen(false);
    setActiveReleaseNote(null);
    setWorksheetEmailEmployeeId(null);
    setSection('dashboard');
    setMobileMenuOpen(false);
  };

  const handleApplyParsedDtrs = (
    items: {
      employeeId: string;
      fileName: string;
      record: ParsedDtrRecordFromApi;
    }[],
    options?: { stayOnImport?: boolean; autoSwitchPeriod?: boolean }
  ) => {
    if (items.length === 0) return;

    // Build snapshots from the latest ref (NOT stale closure state) so parallel batch imports never drop undo entries
    const prevSnapshotMap = sheetsByMonthRef.current;
    const undoEntriesToPush: { stackKey: string; snapshot: EmployeeMonthlySheet | undefined }[] = [];
    for (const item of items) {
      const targetMonth =
        item.record.month >= 1 && item.record.month <= 12
          ? item.record.month
          : month;
      const targetYear =
        item.record.year >= 2000 && item.record.year <= 2100
          ? item.record.year
          : year;
      const key = getMonthKey(targetYear, targetMonth);
      const stackKey = `${key}::${item.employeeId}`;
      const existingSheet = prevSnapshotMap[key]?.[item.employeeId];
      undoEntriesToPush.push({
        stackKey,
        snapshot: existingSheet
          ? (JSON.parse(JSON.stringify(existingSheet)) as EmployeeMonthlySheet)
          : undefined,
      });
    }

    setUndoStacks((prevStacks) => {
      const nextStacks = { ...prevStacks };
      for (const u of undoEntriesToPush) {
        nextStacks[u.stackKey] = [...(nextStacks[u.stackKey] || []), u.snapshot].slice(-30);
      }
      return nextStacks;
    });

    // Synchronously merge into sheetsByMonthRef so rapid back-to-back callbacks in the same tick accumulate cleanly
    const mergedSheets: Record<string, Record<string, EmployeeMonthlySheet>> = {
      ...sheetsByMonthRef.current,
    };
    const touchedKeys = new Set<string>();
    const importedAt = new Date().toISOString();

    for (const item of items) {
      const targetMonth =
        item.record.month >= 1 && item.record.month <= 12
          ? item.record.month
          : month;
      const targetYear =
        item.record.year >= 2000 && item.record.year <= 2100
          ? item.record.year
          : year;
      const key = getMonthKey(targetYear, targetMonth);
      touchedKeys.add(key);
      const existingMonth = { ...(mergedSheets[key] || {}) };
      const existingSheet = existingMonth[item.employeeId];

      // Replace previous entries completely so leftover schedule-fill times never mix with actual PDF timestamps
      const nextEntries: Record<number, DailyAttendanceEntry> = {};

      for (const row of item.record.entries) {
        if (row.day < 1 || row.day > 31) continue;
        const remarkUpper = (row.rawRemark || '').trim().toUpperCase();
        if (remarkUpper === 'SATURDAY' || remarkUpper === 'SUNDAY') continue;
        const repaired = repairOutOfOrderDtrPunches({
          amIn: normalizeTimeString(row.amIn),
          amOut: normalizeTimeString(row.amOut),
          pmIn: normalizeTimeString(row.pmIn),
          pmOut: normalizeTimeString(row.pmOut),
        });
        nextEntries[row.day] = {
          day: row.day,
          amIn: repaired.amIn,
          amOut: repaired.amOut,
          pmIn: repaired.pmIn,
          pmOut: repaired.pmOut,
          rawRemark: sanitizeDtrRemark(row.rawRemark || ''),
          excuseType: 'none',
        };
      }

      const savedDataUrl = item.record.sourceFileDataUrl || existingSheet?.sourceFileDataUrl;
      if (item.record.sourceFileDataUrl) {
        void saveDtrSourceFile(key, item.employeeId, item.fileName, item.record.sourceFileDataUrl);
      }

      existingMonth[item.employeeId] = {
        employeeId: item.employeeId,
        month: targetMonth,
        year: targetYear,
        entries: nextEntries,
        reasonOverride: existingSheet?.reasonOverride || '',
        divisionAction: existingSheet?.divisionAction || 'n/a',
        sourceFileName: item.fileName,
        sourceFileDataUrl: savedDataUrl,
        importedAt,
      };
      mergedSheets[key] = existingMonth;
    }

    sheetsByMonthRef.current = mergedSheets;
    setSheetsByMonth(mergedSheets);

    // Coalesce SQLite writes per month key so parallel imports always persist the latest merged map
    if (authAuthenticated && sqliteHydratedRef.current) {
      for (const key of touchedKeys) {
        const existingTimer = pendingSqliteSyncTimersRef.current.get(key);
        if (existingTimer) clearTimeout(existingTimer);
        const timer = setTimeout(() => {
          pendingSqliteSyncTimersRef.current.delete(key);
          const latestMonth = sheetsByMonthRef.current[key] || {};
          void syncMonthSheetsToSqlite(key, latestMonth)
            .then((stats) => setDbStats(stats))
            .catch(() => {});
        }, 250);
        pendingSqliteSyncTimersRef.current.set(key, timer);
      }
    }

    // Auto-select Month and Year only when allowed (prevents a single unusual file from yanking a batch import off the current period)
    const shouldAutoSwitch = options?.autoSwitchPeriod !== false;
    let detectedMonth = month;
    let detectedYear = year;
    let periodChanged = false;

    if (shouldAutoSwitch) {
      const periodCounts = new Map<string, { m: number; y: number; count: number }>();
      for (const item of items) {
        const m =
          item.record.month >= 1 && item.record.month <= 12
            ? item.record.month
            : month;
        const y =
          item.record.year >= 2000 && item.record.year <= 2100
            ? item.record.year
            : year;
        const key = `${y}-${m}`;
        const existing = periodCounts.get(key);
        if (existing) existing.count += 1;
        else periodCounts.set(key, { m, y, count: 1 });
      }
      let bestCount = -1;
      for (const entry of periodCounts.values()) {
        if (entry.count > bestCount) {
          bestCount = entry.count;
          detectedMonth = entry.m;
          detectedYear = entry.y;
        }
      }
      periodChanged = detectedMonth !== month || detectedYear !== year;
      if (periodChanged) {
        setMonth(detectedMonth);
        setYear(detectedYear);
      }
    }

    const periodPrefix = periodChanged
      ? `Switched to ${MONTH_NAMES[detectedMonth - 1]} ${detectedYear} · `
      : '';

    if (items.length === 1 && !options?.stayOnImport) {
      const targetEmp = employees.find((e) => e.id === items[0].employeeId);
      const punchedDays = items[0].record.entries.filter(
        (r) => r.amIn || r.amOut || r.pmIn || r.pmOut
      ).length;
      setActiveWorksheetEmployeeId(items[0].employeeId);
      setPdfTargetEmployeeId(null);
      setSection('worksheets');
      showToast(
        `${periodPrefix}Loaded ${punchedDays} day(s) of actual timestamps from ${items[0].fileName} into ${targetEmp?.sheetTabName || 'worksheet'}`
      );
    } else {
      showToast(
        `${periodPrefix}Loaded actual timestamps for ${items.length} employee${items.length === 1 ? '' : 's'} into their worksheets`
      );
    }
  };

  const pushUndoSnapshot = (employeeId: string, targetMonthKey = monthKey) => {
    const stackKey = `${targetMonthKey}::${employeeId}`;
    const existingSheet = sheetsByMonthRef.current[targetMonthKey]?.[employeeId];
    const snapshot = existingSheet
      ? (JSON.parse(JSON.stringify(existingSheet)) as EmployeeMonthlySheet)
      : undefined;
    setUndoStacks((prev) => {
      const curr = prev[stackKey] || [];
      const next = [...curr, snapshot].slice(-30);
      return { ...prev, [stackKey]: next };
    });
  };

  const handleUndoWorksheetEdit = (employeeId: string) => {
    const stackKey = `${monthKey}::${employeeId}`;
    const stack = undoStacks[stackKey];
    if (!stack || stack.length === 0) return;
    const previous = stack[stack.length - 1];
    setUndoStacks((prev) => ({
      ...prev,
      [stackKey]: (prev[stackKey] || []).slice(0, -1),
    }));
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      if (previous) {
        mSheets[employeeId] = previous;
      } else {
        delete mSheets[employeeId];
      }
      return { ...prev, [monthKey]: mSheets };
    });
    showToast('Undid last worksheet change');
  };

  const handleUpdateDayEntry = (
    employeeId: string,
    day: number,
    patch: Partial<DailyAttendanceEntry>
  ) => {
    pushUndoSnapshot(employeeId);
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      const existingSheet = mSheets[employeeId] || {
        employeeId,
        month,
        year,
        entries: {},
        reasonOverride: '',
        divisionAction: 'n/a',
      };
      const existingDay: DailyAttendanceEntry = existingSheet.entries[day] || {
        day,
        amIn: '',
        amOut: '',
        pmIn: '',
        pmOut: '',
        rawRemark: '',
        excuseType: 'none',
      };
      mSheets[employeeId] = {
        ...existingSheet,
        entries: {
          ...existingSheet.entries,
          [day]: { ...existingDay, ...patch },
        },
      };
      return { ...prev, [monthKey]: mSheets };
    });
  };

  const handleUpdateReason = (employeeId: string, reason: string) => {
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      const existingSheet = mSheets[employeeId] || {
        employeeId,
        month,
        year,
        entries: {},
        reasonOverride: '',
        divisionAction: 'NONE',
      };
      mSheets[employeeId] = { ...existingSheet, reasonOverride: reason };
      return { ...prev, [monthKey]: mSheets };
    });
  };

  const handleUpdateDivisionAction = (employeeId: string, action: string) => {
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      const existingSheet = mSheets[employeeId] || {
        employeeId,
        month,
        year,
        entries: {},
        reasonOverride: '',
        divisionAction: 'NONE',
      };
      mSheets[employeeId] = { ...existingSheet, divisionAction: action };
      return { ...prev, [monthKey]: mSheets };
    });
  };

  const handleUpdateStatusNote = (
    employeeId: string,
    note: PersonnelStatusNote | undefined
  ) => {
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      const existingSheet = mSheets[employeeId] || {
        employeeId,
        month,
        year,
        entries: {},
        reasonOverride: '',
        divisionAction: 'NONE',
      };
      mSheets[employeeId] = { ...existingSheet, statusNote: note };
      return { ...prev, [monthKey]: mSheets };
    });
    showToast(
      note
        ? 'Updated merged MPWRS status note'
        : 'Removed MPWRS status note'
    );
  };

  const handleUpdateSchoolAssignment = (
    employeeId: string,
    schoolAssignment: string
  ) => {
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      const existingSheet = mSheets[employeeId] || {
        employeeId,
        month,
        year,
        entries: {},
        reasonOverride: '',
        divisionAction: 'NONE',
      };
      mSheets[employeeId] = { ...existingSheet, schoolAssignment };
      return { ...prev, [monthKey]: mSheets };
    });
  };

  const handleAttachDtrFile = (
    employeeId: string,
    fileName: string,
    dataUrl: string
  ) => {
    if (!isSafeDtrSourceDataUrl(dataUrl)) {
      showToast('Only valid PDF, PNG, JPEG, or WebP DTR files can be attached.');
      return;
    }
    const safeName = sanitizeDtrFileName(fileName);
    void saveDtrSourceFile(monthKey, employeeId, safeName, dataUrl);
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      const existingSheet = mSheets[employeeId] || {
        employeeId,
        month,
        year,
        entries: {},
        reasonOverride: '',
        divisionAction: 'NONE',
      };
      mSheets[employeeId] = {
        ...existingSheet,
        sourceFileName: safeName,
        sourceFileDataUrl: dataUrl,
      };
      const next = { ...prev, [monthKey]: mSheets };
      sheetsByMonthRef.current = next;
      return next;
    });
    showToast(`Attached actual DTR PDF: ${safeName}`);
  };

  const handleFillFromSchedule = (employeeId: string) => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) return;
    pushUndoSnapshot(employeeId);
    const daysCount = getDaysInMonth(year, month);
    const holidays = new Set(
      (settings.holidaysByMonth[monthKey] || [])
        .filter((h) => doesHolidayApplyToEmployee(h, emp))
        .map((h) => h.day)
    );
    const entries: Record<number, DailyAttendanceEntry> = {};

    for (let d = 1; d <= daysCount; d++) {
      const wk = getWeekdayKey(new Date(year, month - 1, d).getDay());
      if (!wk || holidays.has(d)) continue;
      const s = emp.schedule[wk];
      entries[d] = {
        day: d,
        amIn: s.amIn,
        amOut: s.amOut,
        pmIn: s.pmIn,
        pmOut: s.pmOut,
        rawRemark: '',
        excuseType: 'none',
      };
    }

    setSheetsByMonth((prev) => ({
      ...prev,
      [monthKey]: {
        ...(prev[monthKey] || {}),
        [employeeId]: {
          employeeId,
          month,
          year,
          entries,
          reasonOverride: 'NONE',
          divisionAction: 'n/a',
          sourceFileName: 'Filled from schedule',
        },
      },
    }));
    showToast(`Filled ${emp.sheetTabName} with on-time schedule`);
  };

  const handleClearWorksheet = (employeeId: string) => {
    pushUndoSnapshot(employeeId);
    setSheetsByMonth((prev) => {
      const mSheets = { ...(prev[monthKey] || {}) };
      delete mSheets[employeeId];
      return { ...prev, [monthKey]: mSheets };
    });
    showToast('Cleared employee worksheet logs');
  };

  const handleClearAllLogs = () => {
    setSheetsByMonth((prev) => ({ ...prev, [monthKey]: {} }));
    showToast(`Cleared all DTR logs for ${MONTH_NAMES[month - 1]} ${year}`);
  };

  const handleOpenRulesAndHolidays = useCallback(() => {
    setSettingsInitialTab('rules');
    setSettingsTabNonce((n) => n + 1);
    setSection('settings');
  }, []);

  const handleClearEventHistory = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      eventHistoryLog: [],
    }));
    showToast('Event history log cleared');
  }, []);

  const handleApplyHolidayRulesToDashboard = useCallback(
    ({
      month: targetMonth,
      year: targetYear,
      holidays,
    }: {
      month: number;
      year: number;
      holidays: HolidayEntry[];
    }) => {
      const targetMonthKey = getMonthKey(targetYear, targetMonth);

      if (employees.length === 0 || holidays.length === 0) {
        return {
          updatedEmployeesCount: 0,
          updatedDaysCount: 0,
          skippedEntriesCount: 0,
        };
      }

      const daysInMonth = getDaysInMonth(targetYear, targetMonth);
      const currentMonthSheets = { ...(sheetsByMonthRef.current[targetMonthKey] || {}) };
      let totalEmployeesUpdated = 0;
      let totalDaysUpdated = 0;
      let totalSkippedEntries = 0;
      const eventBreakdown: string[] = [];

      const appliedTimestamp = new Date().toISOString();
      const applyStatsByKey = new Map<
        string,
        { group: HolidayEntry['appliesTo']; filled: number; preserved: number }
      >();

      for (const h of holidays) {
        if (h.day < 1 || h.day > daysInMonth) continue;
        let eventFilledCount = 0;
        let eventSkippedCount = 0;

        for (const emp of employees) {
          if (!doesHolidayApplyToEmployee(h, emp)) continue;

          const existingSheet = currentMonthSheets[emp.id];
          const entries: Record<number, DailyAttendanceEntry> = { ...(existingSheet?.entries || {}) };
          const existingEntry = entries[h.day];
          const hasPunches = Boolean(
            existingEntry?.amIn?.trim() ||
            existingEntry?.amOut?.trim() ||
            existingEntry?.pmIn?.trim() ||
            existingEntry?.pmOut?.trim()
          );
          const hasRemark = Boolean(existingEntry?.rawRemark?.trim());
          const hasExcuse = Boolean(existingEntry?.excuseType && existingEntry.excuseType !== 'none');

          // Automatically load when the specific date is blank; never override existing entries or punches
          if (!hasPunches && !hasRemark && !hasExcuse) {
            entries[h.day] = {
              day: h.day,
              amIn: '',
              amOut: '',
              pmIn: '',
              pmOut: '',
              rawRemark: h.label,
              excuseType: 'holiday',
            };
            currentMonthSheets[emp.id] = {
              ...(existingSheet || {}),
              employeeId: emp.id,
              month: targetMonth,
              year: targetYear,
              entries,
              reasonOverride: existingSheet?.reasonOverride || 'NONE',
              divisionAction: existingSheet?.divisionAction || 'n/a',
              sourceFileName: existingSheet?.sourceFileName,
              sourceFileDataUrl: existingSheet?.sourceFileDataUrl,
              importedAt: existingSheet?.importedAt || appliedTimestamp,
            };
            eventFilledCount += 1;
            totalDaysUpdated += 1;
          } else {
            eventSkippedCount += 1;
            totalSkippedEntries += 1;
          }
        }

        const grp = h.appliesTo || 'all';
        applyStatsByKey.set(`${h.day}::${grp}`, {
          group: grp,
          filled: eventFilledCount,
          preserved: eventSkippedCount,
        });

        eventBreakdown.push(
          `${MONTH_NAMES[targetMonth - 1].slice(0, 3)} ${h.day} ${h.label} (${getHolidayTargetGroupLabel(grp)}: ${eventFilledCount} filled${eventSkippedCount > 0 ? `, ${eventSkippedCount} preserved` : ''})`
        );
      }

      // Count unique employees touched during this apply
      const touchedIds = new Set<string>();
      for (const h of holidays) {
        for (const emp of employees) {
          if (!doesHolidayApplyToEmployee(h, emp)) continue;
          const prevSheet = sheetsByMonthRef.current[targetMonthKey]?.[emp.id];
          const nextSheet = currentMonthSheets[emp.id];
          if (prevSheet?.entries?.[h.day] !== nextSheet?.entries?.[h.day]) {
            touchedIds.add(emp.id);
          }
        }
      }
      totalEmployeesUpdated = touchedIds.size;

      if (totalEmployeesUpdated > 0) {
        const nextSheetsByMonth = {
          ...sheetsByMonthRef.current,
          [targetMonthKey]: currentMonthSheets,
        };
        sheetsByMonthRef.current = nextSheetsByMonth;
        setSheetsByMonth(nextSheetsByMonth);

        if (authAuthenticated && sqliteHydratedRef.current) {
          void syncMonthSheetsToSqlite(targetMonthKey, currentMonthSheets)
            .then((stats) => setDbStats(stats))
            .catch(() => {});
        }
      }

      const appliedLog: EventHistoryLogEntry = {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: appliedTimestamp,
        action: 'applied',
        periodMonth: targetMonth,
        periodYear: targetYear,
        summary: `Applied ${holidays.length} event${holidays.length === 1 ? '' : 's'} to Dashboard (${MONTH_NAMES[targetMonth - 1]} ${targetYear})`,
        details: eventBreakdown.join(' · '),
        affectedEmployees: totalEmployeesUpdated,
        affectedDays: totalDaysUpdated,
      };
      setSettings((prev) => {
        const currentEvents = prev.holidaysByMonth?.[targetMonthKey] || [];
        const updatedEvents = currentEvents.map((ev) => {
          const grp = ev.appliesTo || 'all';
          const stat = applyStatsByKey.get(`${ev.day}::${grp}`);
          if (!stat) return ev;
          return {
            ...ev,
            appliedAt: appliedTimestamp,
            appliedGroup: grp,
            appliedFilledCount: stat.filled,
            appliedPreservedCount: stat.preserved,
          };
        });
        return {
          ...prev,
          holidaysByMonth: {
            ...prev.holidaysByMonth,
            [targetMonthKey]: updatedEvents,
          },
          eventHistoryLog: [appliedLog, ...(prev.eventHistoryLog || [])].slice(0, 250),
        };
      });

      return {
        updatedEmployeesCount: totalEmployeesUpdated,
        updatedDaysCount: totalDaysUpdated,
        skippedEntriesCount: totalSkippedEntries,
      };
    },
    [employees, authAuthenticated]
  );

  const handleClearRoster = () => {
    setEmployees([]);
    setActiveWorksheetEmployeeId('');
    setPdfTargetEmployeeId(null);
    setSheetsByMonth({});
    setUndoStacks({});
    if (authAuthenticated && sqliteHydratedRef.current) {
      void syncAllSheetsToSqlite({})
        .then((stats) => setDbStats(stats))
        .catch(() => {});
    }
    showToast('Cleared employee roster and worksheets');
  };

  const handleUpsertEmployee = (emp: SchoolEmployee) => {
    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === emp.id);
      return exists ? prev.map((e) => (e.id === emp.id ? emp : e)) : [...prev, emp];
    });
    showToast(`Saved ${emp.name} to DataSet`);
  };

  const handleDeleteEmployee = (id: string) => {
    setEmployees((prev) => prev.filter((e) => e.id !== id));
    showToast('Removed employee from DataSet');
  };

  const handleUpdateEmployeePhoto = (employeeId: string, photoDataUrl: string) => {
    setEmployees((prev) =>
      prev.map((e) =>
        e.id === employeeId ? { ...e, photoDataUrl: photoDataUrl || undefined } : e
      )
    );
    showToast(photoDataUrl ? 'Updated employee photo' : 'Removed employee photo');
  };

  const handleUpdateEmployeeCredits = (
    employeeId: string,
    patch: {
      vscCredits?: number;
      vlCredits?: number;
      slCredits?: number;
      wellnessCredits?: number;
      splCredits?: number;
      soloParentCredits?: number;
    }
  ) => {
    setEmployees((prev) =>
      prev.map((e) => (e.id === employeeId ? { ...e, ...patch } : e))
    );
  };

  const handleExportWorkbook = () => {
    exportDepEdWorkbook(summaries, activeMonthSheets, settings, month, year);
    handleSaveNewSnapshot(
      `${MONTH_NAMES[month - 1]} ${year} — Full Payroll Workbook`,
      'Auto-saved on Excel export',
      { autoSaved: true, silent: true }
    );
    showToast(`Exported Form7_DTR_Report_${MONTH_NAMES[month - 1]}_${year}.xlsx`);
  };

  const handleExportForm7AndMpwrs = (hideNoneForMpwrs = false) => {
    exportForm7AndMpwrsExcel(summaries, settings, month, year, hideNoneForMpwrs);
    handleSaveNewSnapshot(
      `${MONTH_NAMES[month - 1]} ${year} — Form 7 & MPWRS`,
      'Auto-saved on Excel export',
      { autoSaved: true, silent: true }
    );
    showToast(`Exported Form7_MPWRS_${MONTH_NAMES[month - 1]}_${year}.xlsx`);
  };

  const handleExportAllReportsExcel = (hideNoneForMpwrs = false) => {
    exportAllReportsExcel(summaries, settings, month, year, hideNoneForMpwrs);
    handleSaveNewSnapshot(
      `${MONTH_NAMES[month - 1]} ${year} — All Official Reports (Excel)`,
      'Auto-saved on All Reports Excel export',
      { autoSaved: true, silent: true }
    );
    showToast(`Exported All_Reports_${MONTH_NAMES[month - 1]}_${year}.xlsx (6 formatted sheets)`);
  };

  const handleExportAllReportsPdf = async (hideNoneForMpwrs = false) => {
    const pages = await exportAllReportsPdf(summaries, settings, month, year, hideNoneForMpwrs);
    handleSaveNewSnapshot(
      `${MONTH_NAMES[month - 1]} ${year} — All Official Reports (PDF)`,
      'Auto-saved on All Reports PDF export',
      { autoSaved: true, silent: true }
    );
    showToast(`Exported All_Reports_${MONTH_NAMES[month - 1]}_${year}.pdf (${pages} formatted page${pages === 1 ? '' : 's'})`);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];
  const currentGroup =
    NAV_GROUPS.find((g) => g.items.some((i) => i.id === section)) || NAV_GROUPS[0];
  const recordedCount = summaries.filter((s) => s.hasAnyDtrLog).length;
  const safeLogo = isSafeRasterLogoDataUrl(settings.schoolLogoDataUrl)
    ? settings.schoolLogoDataUrl
    : null;

  const toastBanner = toast ? (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed bottom-5 z-[85] flex max-w-md items-center gap-2.5 rounded-xl border border-[#2a4239] bg-[#1a2c25] px-4 py-3 text-xs font-medium text-[#edf5f1] shadow-xl ${
        contactDevOpen ? 'left-5 sm:left-auto sm:right-[392px]' : 'right-5'
      }`}
    >
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7fd4b8]" />
      <span className="leading-snug">{toast}</span>
    </div>
  ) : null;

  if (authChecking) {
    return (
      <>
        <div className="app-canvas-bg flex min-h-screen flex-col items-center justify-center gap-3 text-[var(--app-ink-secondary)]">
          <Loader2 className="h-6 w-6 animate-spin text-teal-700 dark:text-[#7fd4b8]" />
          <div className="text-xs font-medium">Checking administrator session...</div>
        </div>
        <MotherConsoleModal
          open={motherConsoleOpen}
          appVersion={appVersion}
          onClose={() => setMotherConsoleOpen(false)}
          onToast={showToast}
        />
        {toastBanner}
      </>
    );
  }

  if (!authAuthenticated) {
    return (
      <>
        <AdminLoginView
          settings={settings}
          needsSetup={authNeedsSetup}
          configuredViaEnv={adminConfiguredViaEnv}
          theme={theme}
          onChangeTheme={setTheme}
          onAuthenticated={({
            username,
            email,
            configuredViaEnv,
            hasSecurityQuestions: hasSQ,
          }) => {
            setAdminUsername(username);
            setAdminEmail(email || '');
            setAdminConfiguredViaEnv(configuredViaEnv);
            setHasSecurityQuestions(hasSQ);
            setAuthNeedsSetup(false);
            setAuthAuthenticated(true);
          }}
        />
        <MotherConsoleModal
          open={motherConsoleOpen}
          appVersion={appVersion}
          onClose={() => setMotherConsoleOpen(false)}
          onToast={showToast}
        />
        {toastBanner}
      </>
    );
  }

  return (
    <div className="app-canvas-bg flex h-screen overflow-hidden text-[var(--app-ink)] print:h-auto print:overflow-visible">
      {/* Hidden DataSet Excel input */}
      <input
        ref={dataSetInputRef}
        type="file"
        accept=".xlsx,.xlsm,.xls,.csv"
        onChange={handleDataSetFileChange}
        className="hidden"
      />

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Cloth-Bound Deep Pine Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex h-full w-72 shrink-0 flex-col border-r border-[var(--app-sidebar-border)] bg-[var(--app-sidebar)] text-[var(--app-sidebar-ink)] transition-transform duration-200 lg:static lg:w-[268px] lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--app-sidebar-border)] px-4">
          <button
            type="button"
            onClick={() => {
              setSection('dashboard');
              setMobileMenuOpen(false);
            }}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#2e6b59] text-[#eef7f3] shadow-xs">
              {safeLogo ? (
                <img
                  src={safeLogo}
                  alt={`${settings.schoolName} logo`}
                  className="h-full w-full bg-white object-contain p-0.5"
                />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="h-4.5 w-4.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="4" y="3" width="16" height="18" rx="2" />
                  <line x1="8" y1="8" x2="16" y2="8" />
                  <line x1="8" y1="12.5" x2="13" y2="12.5" />
                  <line x1="8" y1="17" x2="15" y2="17" />
                </svg>
              )}
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-[13.5px] font-bold tracking-tight text-[#f2f7f4]">
                Payroll Reports Generator
              </div>
              <div className="text-[10.5px] font-medium text-[var(--app-sidebar-muted)]">
                DTR, Form 7 &amp; MPWRS
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1 text-[var(--app-sidebar-muted)] hover:bg-[var(--app-sidebar-hover)] hover:text-[#f2f7f4] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* School & Active Payroll Period Context (directly below Payroll Reports Generator) */}
        <button
          type="button"
          onClick={() => {
            setSection('settings');
            setMobileMenuOpen(false);
          }}
          title="Open School Settings"
          className="shrink-0 border-b border-[var(--app-sidebar-border)] bg-black/15 px-4 py-2.5 text-left transition-colors hover:bg-black/25"
        >
          <div className="text-[11.5px] font-bold leading-snug text-[#eef7f3]">
            {settings.schoolName || 'School Profile Not Set'}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] tabular-nums">
            <span className="text-[var(--app-sidebar-muted)]">
              {settings.stationCode ? `Station ${settings.stationCode} · ` : ''}
              {employees.length} staff
            </span>
            <span className="font-mono font-medium text-[#8fd0b7]">
              {MONTH_NAMES[month - 1]} {year}
            </span>
          </div>
        </button>

        <nav className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-2.5">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-1 px-3 text-[10px] font-semibold tracking-wider text-[var(--app-sidebar-muted)] uppercase">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  const countText =
                    item.id === 'dataset' && employees.length > 0
                      ? `${employees.length}`
                      : item.id === 'worksheets' && employees.length > 0
                      ? `${recordedCount}/${employees.length}`
                      : item.id === 'history' && historyItems.length > 0
                      ? `${historyItems.length}`
                      : null;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id !== 'import-dtr') setPdfTargetEmployeeId(null);
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[12.5px] transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--app-sidebar-active)] font-semibold text-[var(--app-sidebar-ink-active)]'
                          : 'font-medium text-[var(--app-sidebar-ink)] hover:bg-[var(--app-sidebar-hover)] hover:text-[#f2f7f4]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            active
                              ? 'text-[#7fd4b8]'
                              : 'text-[var(--app-sidebar-muted)] group-hover:text-[#c7ded5]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {countText && (
                        <span
                          className={`shrink-0 font-mono text-[11px] tabular-nums ${
                            active ? 'text-[#9ce0ca]' : 'text-[var(--app-sidebar-muted)]'
                          }`}
                        >
                          {countText}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-[var(--app-sidebar-border)] bg-black/15 px-4 py-2.5 text-xs">
          {!isDesktopShell && !isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void installStandaloneApp()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2e6b59] px-3 py-1.5 text-[11px] font-semibold text-[#f2f7f4] transition-colors hover:bg-[#377e69]"
            >
              <Download className="h-3.5 w-3.5" />
              Install Standalone App
            </button>
          )}

          {/* Offline / Online Connection Switch */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--app-sidebar-muted)]">
              Internet
            </span>
            <div className="inline-flex items-center rounded-lg bg-black/25 p-0.5">
              <button
                type="button"
                onClick={() => setConnectionMode('offline')}
                aria-pressed={connectionMode === 'offline'}
                title="Work offline using local storage & local PDF parsing"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  connectionMode === 'offline'
                    ? 'bg-amber-700 text-[#fff8eb]'
                    : 'text-[var(--app-sidebar-muted)] hover:text-[#d7e6df]'
                }`}
              >
                <WifiOff className="h-3 w-3" />
                Offline
              </button>
              <button
                type="button"
                onClick={() => setConnectionMode('online')}
                aria-pressed={connectionMode === 'online'}
                title="Connect online for emailing employees, scanning photo DTRs, and software updates"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  connectionMode === 'online'
                    ? 'bg-[var(--app-sidebar-active)] text-[#f2f7f4]'
                    : 'text-[var(--app-sidebar-muted)] hover:text-[#d7e6df]'
                }`}
              >
                <Wifi className="h-3 w-3" />
                {browserOnline ? 'Online' : 'No Signal'}
              </button>
            </div>
          </div>

          {/* Eye-Comfort Theme Switch (preserves selected theme family) */}
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-medium text-[var(--app-sidebar-muted)] truncate"
              title={`Active theme: ${getThemeOption(theme).name}`}
            >
              Appearance
            </span>
            <div className="inline-flex items-center rounded-lg bg-black/25 p-0.5">
              <button
                type="button"
                onClick={() => setTheme((prev) => switchThemeMode(prev, 'light'))}
                aria-pressed={!isDarkTheme(theme)}
                title={`${getThemeOption(theme).name} — Day`}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  !isDarkTheme(theme)
                    ? 'bg-[var(--app-sidebar-active)] text-[#f2f7f4]'
                    : 'text-[var(--app-sidebar-muted)] hover:text-[#d7e6df]'
                }`}
              >
                <Sun className="h-3 w-3" />
                Day
              </button>
              <button
                type="button"
                onClick={() => setTheme((prev) => switchThemeMode(prev, 'dark'))}
                aria-pressed={isDarkTheme(theme)}
                title={`${getThemeOption(theme).name} — Dusk`}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isDarkTheme(theme)
                    ? 'bg-[var(--app-sidebar-active)] text-[#f2f7f4]'
                    : 'text-[var(--app-sidebar-muted)] hover:text-[#d7e6df]'
                }`}
              >
                <Moon className="h-3 w-3" />
                Dusk
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] tracking-wider text-[var(--app-sidebar-muted)] uppercase">
                <span>Administrator</span>
                <span
                  className={`rounded px-1 py-0.25 text-[9px] font-semibold tracking-normal uppercase ${
                    isMotherOwner
                      ? 'bg-[#2e6b59] text-[#eef7f3]'
                      : 'bg-white/10 text-[#b5cdc2]'
                  }`}
                >
                  {isMotherOwner ? 'Mother' : 'Secondary'}
                </span>
              </div>
              <div className="truncate font-mono text-[11px] font-semibold text-[#e8f2ed]">
                {adminUsername || 'admin'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-[#dceae3] transition-colors hover:bg-rose-900/50 hover:text-white"
            >
              <LogOut className="h-3 w-3" />
              Sign out
            </button>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setContactDevOpen(true);
                setMobileMenuOpen(false);
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-[#dceae3] transition-colors hover:bg-[var(--app-sidebar-hover)] hover:text-[#f2f7f4]"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#7fd4b8]" />
              Contact Developer
              {unreadRepliesCount > 0 && (
                <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {unreadRepliesCount}
                </span>
              )}
            </button>
          </div>

          <div className="border-t border-white/10 pt-1.5 text-center text-[10px] text-[var(--app-sidebar-muted)]">
            Developed by <span className="font-medium text-[#b5cdc2]">Sir El Interino</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--app-border)] bg-[var(--app-topbar)] px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-[var(--app-ink-secondary)] hover:bg-slate-200/70 dark:hover:bg-white/10 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm whitespace-nowrap">
              <span className="hidden text-[var(--app-ink-muted)] sm:inline">
                {currentGroup.title}
              </span>
              <span className="hidden text-[var(--app-ink-muted)] opacity-50 sm:inline">
                /
              </span>
              <h1 className="truncate font-semibold text-[var(--app-ink)]">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex flex-1 justify-center px-1 min-w-0">
            <button
              type="button"
              onClick={() => {
                void exportDataSetTemplateExcel()
                  .then(() => {
                    showToast('Downloaded Employees DataSet Template.xlsx');
                  })
                  .catch(() => {
                    showToast('Unable to generate the DataSet template right now.');
                  });
              }}
              title="Download Employees DataSet Template.xlsx directly to your computer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
              <span className="hidden xl:inline">Employees DataSet Template.xlsx</span>
              <span className="hidden sm:inline xl:hidden">DataSet Template</span>
              <Download className="h-3 w-3 shrink-0 opacity-75" />
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden font-mono text-xs font-medium text-[var(--app-ink-muted)] tabular-nums md:inline">
              {MONTH_NAMES[month - 1]} {year}
            </span>
            <span className="hidden h-4 w-px bg-[var(--app-border)] md:inline" />
            <button
              type="button"
              onClick={() => {
                if (activeHistoryId) {
                  handleUpdateLoadedSnapshot(activeHistoryId);
                } else {
                  handleSaveNewSnapshot(
                    `${MONTH_NAMES[month - 1]} ${year} — Payroll Report`
                  );
                }
              }}
              disabled={employees.length === 0 && recordedCount === 0}
              title={
                activeHistoryId
                  ? 'Save changes back to loaded history snapshot'
                  : 'Save current period snapshot to Report History'
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Save className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
              <span className="hidden md:inline">
                {activeHistoryId ? 'Update History' : 'Save History'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPdfTargetEmployeeId(null);
                setSection('history');
              }}
              title="Open Report History to restore a previously saved month or worksheet"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap shrink-0"
            >
              <History className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
              <span className="hidden lg:inline">
                Restore History{historyItems.length > 0 ? ` (${historyItems.length})` : ''}
              </span>
              <span className="lg:hidden">
                History{historyItems.length > 0 ? ` (${historyItems.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPdfTargetEmployeeId(null);
                setSection('import-dtr');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-teal-600/50 hover:text-[var(--app-ink)] whitespace-nowrap shrink-0"
            >
              <FileUp className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
              <span className="hidden sm:inline">Import DTRs</span>
              <span className="sm:hidden">Import</span>
            </button>
            <div ref={exportMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Generate All Reports</span>
                <span className="sm:hidden">Reports</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 z-50 mt-1.5 w-72 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xl">
                  <div className="border-b border-[var(--app-border)] bg-[var(--app-surface-muted)]/70 px-3.5 py-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--app-ink)]">
                      One-Time Report Generation
                    </div>
                    <div className="text-[11px] text-[var(--app-ink-muted)]">
                      {MONTH_NAMES[month - 1]} {year} · Preserves official formatting
                    </div>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportAllReportsPdf(false);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                    >
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-[#e58c94]" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--app-ink)]">
                          All Reports — PDF (.pdf)
                        </div>
                        <div className="text-[11px] text-[var(--app-ink-muted)]">
                          JHS/SHS Form 7, MPWRS &amp; Transmittals (exact folio sizes)
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportAllReportsExcel(false);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                    >
                      <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--app-ink)]">
                          All Reports — Excel (.xlsx)
                        </div>
                        <div className="text-[11px] text-[var(--app-ink-muted)]">
                          6 formatted sheets (Form 7, MPWRS &amp; Transmittals)
                        </div>
                      </div>
                    </button>
                    <div className="my-1 border-t border-[var(--app-border)]/70" />
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportForm7AndMpwrs(false);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                    >
                      <FileCheck2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--app-ink-muted)]" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--app-ink-secondary)]">
                          Form 7 &amp; MPWRS Only (.xlsx)
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportWorkbook();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--app-surface-muted)]"
                    >
                      <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--app-ink-muted)]" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--app-ink-secondary)]">
                          Full Workbook + Worksheets (.xlsx)
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto print:overflow-visible">
          {desktopUpdateNotice && (
            <div
              role="status"
              aria-live="polite"
              className="no-print border-b border-teal-700/20 bg-teal-50/90 px-4 py-2.5 text-teal-950 backdrop-blur-sm dark:border-teal-500/30 dark:bg-teal-950/60 dark:text-teal-50 sm:px-6 lg:px-8"
            >
              <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {desktopUpdateNotice.status === 'downloaded' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                  ) : (
                    <Download className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold">
                        {desktopUpdateNotice.status === 'downloaded'
                          ? `Build update${desktopUpdateNotice.version ? ` v${desktopUpdateNotice.version}` : ''} ready`
                          : desktopUpdateNotice.status === 'downloading'
                          ? `Downloading build update${desktopUpdateNotice.version ? ` v${desktopUpdateNotice.version}` : ''}${
                              typeof desktopUpdateNotice.percent === 'number'
                                ? ` (${desktopUpdateNotice.percent}%)`
                                : ''
                            }`
                          : `Update${desktopUpdateNotice.version ? ` v${desktopUpdateNotice.version}` : ''} available`}
                      </span>
                      <span className="text-[11px] text-teal-800/85 dark:text-teal-200/80">
                        {desktopUpdateNotice.status === 'downloaded'
                          ? 'Restart to apply the updated build directly — no reinstall or reactivation needed.'
                          : desktopUpdateNotice.status === 'available'
                          ? 'A newer version is ready. Would you like to download it now?'
                          : desktopUpdateNotice.message}
                      </span>
                    </div>
                    {desktopUpdateNotice.status === 'downloading' && (
                      <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-teal-200/80 dark:bg-teal-900/80">
                        <div
                          className="h-full rounded-full bg-teal-700 transition-all duration-300 dark:bg-teal-400"
                          style={{
                            width: `${Math.max(4, Math.min(100, desktopUpdateNotice.percent || 0))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {desktopUpdateNotice.status === 'available' &&
                    window.desktopApp?.downloadUpdate && (
                      <button
                        type="button"
                        onClick={() => {
                          desktopUpdateDismissedRef.current = false;
                          setDesktopUpdateNotice((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  status: 'downloading',
                                  percent: 0,
                                  message: 'Starting download...',
                                }
                              : null
                          );
                          void window.desktopApp
                            ?.downloadUpdate?.()
                            .then((res) => {
                              if (res && !res.ok) {
                                showToast(
                                  res.error || 'Unable to download the update right now.'
                                );
                              }
                            })
                            .catch(() => {
                              showToast('Unable to download the update right now.');
                            });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Update
                      </button>
                    )}
                  {desktopUpdateNotice.status === 'downloaded' && (
                    <button
                      type="button"
                      onClick={() => window.desktopApp?.quitAndInstallUpdate?.()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Restart &amp; Apply Update
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      desktopUpdateDismissedRef.current = true;
                      setDesktopUpdateNotice(null);
                    }}
                    aria-label="Dismiss update notice"
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-700/20 bg-white/70 px-2.5 py-1.5 text-xs font-medium text-teal-900 transition-colors hover:bg-white dark:border-teal-500/30 dark:bg-teal-900/40 dark:text-teal-100 dark:hover:bg-teal-900/70"
                  >
                    <span>Later</span>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
          <div
            className={
              section === 'worksheets'
                ? 'w-full max-w-none p-3 sm:p-4 lg:px-5 lg:py-5'
                : 'mx-auto w-full max-w-[1440px] p-4 sm:p-6 lg:px-8 lg:py-7'
            }
          >
            {section === 'dashboard' && (
              <DashboardView
                settings={settings}
                summaries={summaries}
                month={month}
                year={year}
                dataSetStartRow={dataSetStartRow}
                dataSetEndRow={dataSetEndRow}
                effectiveOnline={effectiveOnline}
                defaultSenderEmail={adminEmail}
                onSwitchOnline={() => setConnectionMode('online')}
                onChangeMonthYear={(m, y) => {
                  setMonth(m);
                  setYear(y);
                }}
                onNavigate={(sec) => {
                  if (sec !== 'import-dtr') setPdfTargetEmployeeId(null);
                  setSection(sec);
                }}
                onOpenWorksheet={(empId) => {
                  setActiveWorksheetEmployeeId(empId);
                  setSection('worksheets');
                }}
                onOpenReport={(tab) => {
                  setSection(REPORT_TAB_TO_SECTION[tab]);
                }}
                onExportForm7AndMpwrs={() => handleExportForm7AndMpwrs(false)}
                onExportAllReportsPdf={() => handleExportAllReportsPdf(false)}
                onExportAllReportsExcel={() => handleExportAllReportsExcel(false)}
                onExportWorkbook={handleExportWorkbook}
                onTriggerDataSetUpload={() => dataSetInputRef.current?.click()}
                onImportDataSetFile={handleImportDataSetFile}
                onApplyParsedDtrs={handleApplyParsedDtrs}
                onClearAllLogs={handleClearAllLogs}
                onClearRoster={handleClearRoster}
                historyItems={historyItems}
                otherPeriodsWithDtrs={otherPeriodsWithDtrs}
                onRestoreSnapshot={handleRestoreSnapshot}
                onOpenRulesAndHolidays={handleOpenRulesAndHolidays}
                onOpenEventHistory={() => setEventHistoryModalOpen(true)}
                eventHistoryCount={settings.eventHistoryLog?.length || 0}
                onAttachDtrFile={handleAttachDtrFile}
                onToast={showToast}
              />
            )}

            {section === 'import-dtr' && (
              <ImportDtrView
                employees={employees}
                summaries={summaries}
                settings={settings}
                month={month}
                year={year}
                otherPeriodsWithDtrs={otherPeriodsWithDtrs}
                preselectedEmployeeId={pdfTargetEmployeeId}
                effectiveOnline={effectiveOnline}
                onSwitchOnline={() => setConnectionMode('online')}
                onApplyRecords={handleApplyParsedDtrs}
                onChangeMonthYear={(m, y) => {
                  setMonth(m);
                  setYear(y);
                }}
                onOpenWorksheet={(empId) => {
                  setActiveWorksheetEmployeeId(empId);
                  setSection('worksheets');
                }}
              />
            )}

            {section === 'worksheets' && (
              <EmployeeWorksheetView
                summaries={summaries}
                activeEmployeeId={activeWorksheetEmployeeId}
                settings={settings}
                month={month}
                year={year}
                otherPeriodsWithDtrs={otherPeriodsWithDtrs}
                effectiveOnline={effectiveOnline}
                onSelectEmployee={setActiveWorksheetEmployeeId}
                onChangeMonthYear={(m, y) => {
                  setMonth(m);
                  setYear(y);
                }}
                onUpdateDayEntry={handleUpdateDayEntry}
                onUpdateReason={handleUpdateReason}
                onApplyParsedDtr={handleApplyParsedDtrs}
                onFillFromSchedule={handleFillFromSchedule}
                onClearWorksheet={handleClearWorksheet}
                undoCount={(undoStacks[`${monthKey}::${activeWorksheetEmployeeId}`] || []).length}
                onUndo={handleUndoWorksheetEdit}
                onEmailEmployee={(empId) => setWorksheetEmailEmployeeId(empId)}
                onUpdateEmployeePhoto={handleUpdateEmployeePhoto}
                onUpdateEmployeeCredits={handleUpdateEmployeeCredits}
                onNavigate={(sec) => {
                  if (sec !== 'import-dtr') setPdfTargetEmployeeId(null);
                  setSection(sec);
                }}
              />
            )}

            {section === 'dataset' && (
              <DataSetView
                employees={employees}
                creditBalancesByEmpId={creditBalancesByEmpId}
                periodLabel={`${MONTH_NAMES[month - 1]} ${year}`}
                defaultPeraAca={settings.defaultPeraAca}
                dataSetStartRow={dataSetStartRow}
                dataSetEndRow={dataSetEndRow}
                onChangeRowRange={(s, e) => {
                  setDataSetStartRow(s);
                  setDataSetEndRow(e);
                }}
                onTriggerDataSetUpload={() => dataSetInputRef.current?.click()}
                onUpsertEmployee={handleUpsertEmployee}
                onDeleteEmployee={handleDeleteEmployee}
                onClearRoster={handleClearRoster}
              />
            )}

            {REPORT_SECTION_TO_TAB[section] && (
              <ReportsView
                summaries={summaries}
                settings={settings}
                month={month}
                year={year}
                activeTab={REPORT_SECTION_TO_TAB[section]!}
                onUpdateCause={handleUpdateReason}
                onUpdateDivisionAction={handleUpdateDivisionAction}
                onUpdateStatusNote={handleUpdateStatusNote}
                onExportSingleReport={(tab, hideNone) => {
                  exportSingleReportExcel(tab, summaries, settings, month, year, hideNone);
                  handleSaveNewSnapshot(
                    `${MONTH_NAMES[month - 1]} ${year} — ${tab.replace('_', ' ').toUpperCase()}`,
                    'Auto-saved on Excel export',
                    { autoSaved: true, silent: true }
                  );
                  showToast(`Exported ${tab.replace('_', '-').toUpperCase()} Excel file`);
                }}
                onExportForm7AndMpwrs={handleExportForm7AndMpwrs}
                onExportWorkbook={handleExportWorkbook}
              />
            )}

            {(section === 'jhs-transmittal' || section === 'shs-transmittal') && (
              <TransmittalView
                summaries={summaries}
                settings={settings}
                month={month}
                year={year}
                group={section === 'jhs-transmittal' ? 'JHS' : 'SHS'}
                onUpdateSchoolAssignment={handleUpdateSchoolAssignment}
                onExportSingleTransmittal={(grp) => {
                  exportSingleTransmittalExcel(grp, summaries, settings, month, year);
                  handleSaveNewSnapshot(
                    `${MONTH_NAMES[month - 1]} ${year} — ${grp} Transmittal`,
                    'Auto-saved on Excel export',
                    { autoSaved: true, silent: true }
                  );
                  showToast(`Exported ${grp} Transmittal Excel file`);
                }}
                onExportBothTransmittals={() => {
                  exportBothTransmittalsExcel(summaries, settings, month, year);
                  handleSaveNewSnapshot(
                    `${MONTH_NAMES[month - 1]} ${year} — JHS & SHS Transmittals`,
                    'Auto-saved on Excel export',
                    { autoSaved: true, silent: true }
                  );
                  showToast(`Exported Transmittal_JHS_SHS_${MONTH_NAMES[month - 1]}_${year}.xlsx`);
                }}
                onExportWorkbook={handleExportWorkbook}
              />
            )}

            {section === 'history' && (
              <HistoryView
                historyItems={historyItems}
                activeHistoryId={activeHistoryId}
                hasUnsavedWorkspaceChanges={hasUnsavedWorkspaceChanges}
                month={month}
                year={year}
                summaries={summaries}
                settings={settings}
                sheetsByMonth={sheetsByMonth}
                dbStats={dbStats}
                onDownloadSqliteDb={handleDownloadSqliteBackup}
                onSaveNewSnapshot={(title, note) => handleSaveNewSnapshot(title, note)}
                onUpdateLoadedSnapshot={handleUpdateLoadedSnapshot}
                onDetachLoadedSnapshot={() => {
                  setActiveHistoryId(null);
                  showToast('Detached from saved snapshot');
                }}
                onRestoreSnapshot={handleRestoreSnapshot}
                onUpdateSnapshotMeta={handleUpdateSnapshotMeta}
                onDuplicateSnapshot={handleDuplicateSnapshot}
                onDeleteSnapshot={handleDeleteSnapshot}
                onImportHistorySnapshots={handleImportHistorySnapshots}
                onSwitchMonthYear={(m, y, dest) => {
                  setMonth(m);
                  setYear(y);
                  setActiveHistoryId(null);
                  if (dest) setSection(dest);
                  showToast(`Switched active period to ${MONTH_NAMES[m - 1]} ${y}`);
                }}
                onSaveMonthPeriodSnapshot={(m, y) => {
                  handleSaveNewSnapshot(
                    `${MONTH_NAMES[m - 1]} ${y} — Payroll Report`,
                    '',
                    { targetMonth: m, targetYear: y }
                  );
                }}
                onToast={showToast}
              />
            )}

            {section === 'settings' && (
              <SettingsView
                settings={settings}
                month={month}
                year={year}
                initialTab={settingsInitialTab}
                initialTabNonce={settingsTabNonce}
                adminUsername={adminUsername}
                adminConfiguredViaEnv={adminConfiguredViaEnv}
                hasSecurityQuestions={hasSecurityQuestions}
                connectionMode={connectionMode}
                effectiveOnline={effectiveOnline}
                browserOnline={browserOnline}
                appVersion={appVersion}
                isDesktopShell={isDesktopShell}
                isInstalled={isInstalled}
                isInstallable={isInstallable}
                isIOS={isIOS}
                dbStats={dbStats}
                onDownloadSqliteDb={handleDownloadSqliteBackup}
                onRestoreSqliteDb={handleRestoreSqliteBackup}
                onChangeConnectionMode={setConnectionMode}
                onInstallApp={installStandaloneApp}
                onUpdateSettings={setSettings}
                onSecurityQuestionsSaved={() => setHasSecurityQuestions(true)}
                theme={theme}
                onChangeTheme={setTheme}
                onChangeMonthYear={(m, y) => {
                  setMonth(m);
                  setYear(y);
                }}
                onOpenEventHistory={() => setEventHistoryModalOpen(true)}
                eventHistoryCount={settings.eventHistoryLog?.length || 0}
                onApplyHolidayRulesToDashboard={handleApplyHolidayRulesToDashboard}
              />
            )}

            {section === 'manual' && (
              <UserManualView
                appVersion={appVersion}
                onNavigate={(sec) => {
                  if (sec !== 'import-dtr') setPdfTargetEmployeeId(null);
                  setSection(sec);
                }}
              />
            )}
          </div>
        </main>
      </div>

      <UploadProgressModal
        open={dsModalOpen}
        isBusy={dsModalBusy}
        title="Uploading DataSet Excel"
        statusText={dsModalStatus}
        countLabel="Reading workbook sheets and schedules..."
        summary={dsModalSummary}
        onDismiss={() => {
          setDsModalOpen(false);
          setDsModalSummary(null);
        }}
      />

      <EmailDtrModal
        open={worksheetEmailEmployeeId !== null}
        targets={
          worksheetEmailEmployeeId
            ? summaries.filter((s) => s.employee.id === worksheetEmailEmployeeId)
            : []
        }
        settings={settings}
        month={month}
        year={year}
        effectiveOnline={effectiveOnline}
        defaultSenderEmail={adminEmail}
        onSwitchOnline={() => setConnectionMode('online')}
        onAttachDtrFile={handleAttachDtrFile}
        onClose={() => setWorksheetEmailEmployeeId(null)}
        onSentSummary={(sentCount, failedCount) => {
          if (failedCount === 0 && sentCount > 0) {
            showToast('Sent individual DTR email via Gmail');
          } else if (sentCount > 0) {
            showToast(`Sent ${sentCount} email (${failedCount} failed)`);
          }
        }}
      />

      <ContactDeveloperWidget
        open={contactDevOpen}
        settings={settings}
        defaultEmail={adminEmail}
        appVersion={appVersion}
        effectiveOnline={effectiveOnline}
        onClose={() => setContactDevOpen(false)}
        onToast={showToast}
        onUnreadRepliesChange={setUnreadRepliesCount}
      />

      <MotherConsoleModal
        open={motherConsoleOpen}
        appVersion={appVersion}
        onClose={() => setMotherConsoleOpen(false)}
        onToast={showToast}
      />

      <ReleaseNotesModal
        release={activeReleaseNote}
        isDesktopShell={isDesktopShell}
        desktopUpdateState={desktopUpdateNotice}
        desktopUpdateChecking={desktopUpdateChecking}
        desktopUpdateFeedback={desktopUpdateFeedback}
        onStartDesktopUpdate={() => {
          if (!window.desktopApp?.checkForUpdates) return;
          desktopUpdateDismissedRef.current = false;
          setDesktopUpdateChecking(true);
          setDesktopUpdateFeedback('Checking new updates releases...');
          void window.desktopApp
            .checkForUpdates()
            .then((res) => {
              if (!res) {
                setDesktopUpdateFeedback('Unable to check for updates right now.');
                return;
              }
              setDesktopUpdateFeedback(res.message);
              if (!res.error && res.available) {
                setDesktopUpdateNotice((prev) => ({
                  status: res.downloaded
                    ? 'downloaded'
                    : prev?.status === 'downloading'
                    ? 'downloading'
                    : 'available',
                  version: res.version || prev?.version,
                  percent: res.downloaded ? 100 : prev?.percent,
                  message: res.message,
                }));
              }
            })
            .catch(() => {
              setDesktopUpdateFeedback('Unable to check for updates right now.');
            })
            .finally(() => {
              setDesktopUpdateChecking(false);
            });
        }}
        onDownloadDesktopUpdate={() => {
          if (!window.desktopApp?.downloadUpdate) return;
          desktopUpdateDismissedRef.current = false;
          setDesktopUpdateFeedback('Starting update download...');
          setDesktopUpdateNotice((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'downloading',
                  percent: 0,
                  message: 'Starting download...',
                }
              : null
          );
          void window.desktopApp
            .downloadUpdate()
            .then((res) => {
              if (res && !res.ok) {
                setDesktopUpdateFeedback(
                  res.error || 'Unable to download the update right now.'
                );
              }
            })
            .catch(() => {
              setDesktopUpdateFeedback('Unable to download the update right now.');
            });
        }}
        onInstallDesktopUpdate={() => window.desktopApp?.quitAndInstallUpdate?.()}
        onDismiss={(markSeen) => {
          if (markSeen && activeReleaseNote) {
            markReleaseSeen(activeReleaseNote.id);
          }
          setDesktopUpdateFeedback(null);
          setActiveReleaseNote(null);
        }}
      />

      <EventHistoryModal
        open={eventHistoryModalOpen}
        entries={settings.eventHistoryLog || []}
        onClose={() => setEventHistoryModalOpen(false)}
        onClearLog={handleClearEventHistory}
        onOpenRulesAndHolidays={handleOpenRulesAndHolidays}
      />

      {toastBanner}
    </div>
  );
}
