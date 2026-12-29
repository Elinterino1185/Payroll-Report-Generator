import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSignature,
  HelpCircle,
  History,
  ImagePlus,
  Laptop,
  Loader2,
  Lock,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  EventHistoryLogEntry,
  HolidayEntry,
  HolidayTargetGroup,
  SchoolSettings,
} from '../../types/dtr';
import { DEFAULT_SCHOOL_SETTINGS } from '../../data/schoolData';
import {
  getHolidayTargetGroupLabel,
  getMonthKey,
  HOLIDAY_TARGET_GROUP_LABELS,
  MONTH_NAMES,
} from '../../utils/dtrEngine';
import {
  changeAdminPassword,
  SECURITY_QUESTION_PRESETS,
  updateAdminSecurityQuestions,
} from '../../utils/adminAuth';
import { isSafeRasterLogoDataUrl, processSchoolLogoFile } from '../../utils/logoImage';
import { APP_VERSION, ConnectionMode } from '../../hooks/useStandaloneApp';
import { formatDbSize, SqliteDbStats } from '../../utils/sqliteClient';
import {
  APP_THEME_FAMILIES,
  AppThemeId,
  getThemeFamily,
  getThemeIdForFamilyAndMode,
  getThemeOption,
  isDarkTheme,
  switchThemeMode,
} from '../../utils/themes';

export type SettingsTab = 'profile' | 'appearance' | 'rules' | 'signatories' | 'security' | 'advanced';

const HOLIDAY_GROUP_OPTIONS: { value: HolidayTargetGroup; label: string }[] = [
  { value: 'all', label: HOLIDAY_TARGET_GROUP_LABELS.all },
  { value: 'teachers', label: HOLIDAY_TARGET_GROUP_LABELS.teachers },
  { value: 'non_teaching', label: HOLIDAY_TARGET_GROUP_LABELS.non_teaching },
  { value: 'jhs', label: HOLIDAY_TARGET_GROUP_LABELS.jhs },
  { value: 'shs', label: HOLIDAY_TARGET_GROUP_LABELS.shs },
];

const MAX_EVENT_HISTORY_ITEMS = 250;

function makeEventHistoryEntry(
  partial: Omit<EventHistoryLogEntry, 'id' | 'timestamp'>
): EventHistoryLogEntry {
  return {
    ...partial,
    id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
  };
}

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: typeof Building2 }[] = [
  { id: 'profile', label: 'School Profile', icon: Building2 },
  { id: 'appearance', label: 'Appearance & Theme', icon: Palette },
  { id: 'rules', label: 'Rules & Holidays', icon: CalendarDays },
  { id: 'signatories', label: 'Signatories', icon: FileSignature },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'advanced', label: 'Advanced', icon: SlidersHorizontal },
];

interface SettingsViewProps {
  settings: SchoolSettings;
  month: number;
  year: number;
  initialTab?: SettingsTab;
  initialTabNonce?: number;
  adminUsername?: string;
  adminConfiguredViaEnv?: boolean;
  hasSecurityQuestions?: boolean;
  connectionMode?: ConnectionMode;
  effectiveOnline?: boolean;
  browserOnline?: boolean;
  appVersion?: string;
  isDesktopShell?: boolean;
  isInstalled?: boolean;
  isInstallable?: boolean;
  isIOS?: boolean;
  dbStats?: SqliteDbStats | null;
  onDownloadSqliteDb?: () => Promise<void>;
  onRestoreSqliteDb?: (file: File) => Promise<SqliteDbStats>;
  onChangeConnectionMode?: (mode: ConnectionMode) => void;
  onInstallApp?: () => Promise<boolean>;
  theme?: AppThemeId;
  onChangeTheme?: (theme: AppThemeId) => void;
  onUpdateSettings: (updater: (prev: SchoolSettings) => SchoolSettings) => void;
  onSecurityQuestionsSaved?: () => void;
  onChangeMonthYear?: (month: number, year: number) => void;
  onOpenEventHistory?: () => void;
  eventHistoryCount?: number;
  onApplyHolidayRulesToDashboard?: (params: {
    month: number;
    year: number;
    holidays: HolidayEntry[];
  }) => {
    updatedEmployeesCount: number;
    updatedDaysCount: number;
    skippedEntriesCount: number;
  };
}

export function SettingsView({
  settings,
  month,
  year,
  initialTab,
  initialTabNonce,
  adminUsername = 'admin',
  adminConfiguredViaEnv = false,
  hasSecurityQuestions = false,
  connectionMode = 'online',
  effectiveOnline = true,
  browserOnline = true,
  appVersion = APP_VERSION,
  isDesktopShell = false,
  isInstalled = false,
  isInstallable = false,
  isIOS = false,
  dbStats = null,
  onDownloadSqliteDb,
  onRestoreSqliteDb,
  onChangeConnectionMode,
  onInstallApp,
  theme = 'day',
  onChangeTheme,
  onUpdateSettings,
  onSecurityQuestionsSaved,
  onChangeMonthYear,
  onOpenEventHistory,
  eventHistoryCount,
  onApplyHolidayRulesToDashboard,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab || 'profile');
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoSaved, setLogoSaved] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const [sqPassword, setSqPassword] = useState('');
  const [sq1Choice, setSq1Choice] = useState(SECURITY_QUESTION_PRESETS[0]);
  const [sq1Custom, setSq1Custom] = useState('');
  const [sq1Answer, setSq1Answer] = useState('');
  const [sq2Choice, setSq2Choice] = useState(SECURITY_QUESTION_PRESETS[1]);
  const [sq2Custom, setSq2Custom] = useState('');
  const [sq2Answer, setSq2Answer] = useState('');
  const [sqBusy, setSqBusy] = useState(false);
  const [sqError, setSqError] = useState<string | null>(null);
  const [sqSuccess, setSqSuccess] = useState<string | null>(null);

  const [confirmResetDefaults, setConfirmResetDefaults] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateDownloading, setUpdateDownloading] = useState(false);
  const [updateAvailableVersion, setUpdateAvailableVersion] = useState<string | null>(null);
  const [updateReadyVersion, setUpdateReadyVersion] = useState<string | null>(null);
  const [updateNotice, setUpdateNotice] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [installBusy, setInstallBusy] = useState(false);

  useEffect(() => {
    const unsubscribe = window.desktopApp?.onUpdateStatus?.((payload) => {
      if (payload.status === 'downloaded') {
        setUpdateBusy(false);
        setUpdateDownloading(false);
        setUpdateAvailableVersion(null);
        setUpdateReadyVersion(payload.version || 'latest');
        setUpdateNotice({ type: 'ok', text: payload.message });
      } else if (payload.status === 'downloading') {
        setUpdateBusy(false);
        setUpdateDownloading(true);
        setUpdateAvailableVersion(null);
        setUpdateNotice({ type: 'warn', text: payload.message });
      } else if (payload.status === 'available') {
        setUpdateBusy(false);
        setUpdateDownloading(false);
        setUpdateAvailableVersion(payload.version || 'latest');
        setUpdateNotice({ type: 'warn', text: payload.message });
      } else if (payload.status === 'error') {
        setUpdateBusy(false);
        setUpdateDownloading(false);
        setUpdateAvailableVersion(null);
        setUpdateNotice({ type: 'err', text: payload.message });
      } else if (payload.status === 'not-available') {
        setUpdateBusy(false);
        setUpdateDownloading(false);
        setUpdateAvailableVersion(null);
        setUpdateNotice({ type: 'ok', text: payload.message });
      } else {
        setUpdateNotice({ type: 'warn', text: payload.message });
      }
    });
    return () => unsubscribe?.();
  }, []);

  const dbInputRef = useRef<HTMLInputElement>(null);
  const [dbDownloading, setDbDownloading] = useState(false);
  const [dbRestoring, setDbRestoring] = useState(false);
  const [pendingDbFile, setPendingDbFile] = useState<File | null>(null);
  const [dbNotice, setDbNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const handleDownloadDb = async () => {
    if (!onDownloadSqliteDb) return;
    setDbDownloading(true);
    setDbNotice(null);
    try {
      await onDownloadSqliteDb();
    } catch (err) {
      setDbNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not download SQLite database.',
      });
    } finally {
      setDbDownloading(false);
    }
  };

  const handleDbFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDbNotice(null);
    setPendingDbFile(file);
  };

  const handleConfirmRestoreDb = async () => {
    if (!pendingDbFile || !onRestoreSqliteDb) return;
    setDbRestoring(true);
    setDbNotice(null);
    try {
      const stats = await onRestoreSqliteDb(pendingDbFile);
      setDbNotice({
        type: 'ok',
        text: `SQLite database restored (${formatDbSize(stats.sizeBytes)}, ${stats.snapshotCount} saved snapshots, ${stats.monthlyPeriodCount} recorded months).`,
      });
      setPendingDbFile(null);
    } catch (err) {
      setDbNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not restore SQLite database.',
      });
    } finally {
      setDbRestoring(false);
    }
  };

  const handleInstallStandalone = async () => {
    if (!onInstallApp) return;
    setInstallBusy(true);
    try {
      await onInstallApp();
    } finally {
      setInstallBusy(false);
    }
  };

  const handleCheckForUpdates = async () => {
    if (!effectiveOnline) {
      setUpdateNotice({
        type: 'warn',
        text: 'Offline Mode is active. Connect to the internet (Online Mode) to check for software updates.',
      });
      return;
    }

    setUpdateBusy(true);
    setUpdateNotice(null);
    setUpdateAvailableVersion(null);
    try {
      if (window.desktopApp?.checkForUpdates) {
        const res = await window.desktopApp.checkForUpdates();
        if (res.downloaded) {
          setUpdateAvailableVersion(null);
          setUpdateReadyVersion(res.version || 'latest');
        } else if (res.available && !res.error) {
          setUpdateAvailableVersion(res.version || 'latest');
        }
        setUpdateNotice({
          type: res.error ? 'err' : res.downloaded ? 'ok' : res.available ? 'warn' : 'ok',
          text: res.message,
        });
        return;
      }

      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) await reg.update();
        } catch {
          // Ignore service worker refresh failures
        }
      }

      const res = await fetch('/api/app/version', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Update check returned HTTP ${res.status}.`);
      }
      const data = (await res.json()) as {
        version?: string;
        releasedAt?: string;
      };
      const serverVersion = data.version || appVersion;
      if (serverVersion !== appVersion) {
        setUpdateNotice({
          type: 'warn',
          text: `Version v${serverVersion} is available (installed: v${appVersion}). Reload the app to apply the latest update.`,
        });
      } else {
        setUpdateNotice({
          type: 'ok',
          text: `You are running the latest version (v${appVersion}${data.releasedAt ? `, ${data.releasedAt}` : ''}).`,
        });
      }
    } catch (err) {
      setUpdateNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to reach the update server right now.',
      });
    } finally {
      setUpdateBusy(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!window.desktopApp?.downloadUpdate) return;
    setUpdateDownloading(true);
    setUpdateAvailableVersion(null);
    setUpdateNotice({ type: 'warn', text: 'Starting update download...' });
    try {
      const res = await window.desktopApp.downloadUpdate();
      if (!res?.ok) {
        setUpdateDownloading(false);
        setUpdateNotice({
          type: 'err',
          text: res?.error || 'Unable to download the update right now.',
        });
      }
    } catch (err) {
      setUpdateDownloading(false);
      setUpdateNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to download the update right now.',
      });
    }
  };

  const safeLogo = isSafeRasterLogoDataUrl(settings.schoolLogoDataUrl)
    ? settings.schoolLogoDataUrl
    : null;

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    setLogoSaved(null);
    setLogoBusy(true);
    try {
      const dataUrl = await processSchoolLogoFile(file);
      onUpdateSettings((prev) => ({ ...prev, schoolLogoDataUrl: dataUrl }));
      setLogoSaved('School logo updated. It now appears in the sidebar, login page, and Form 7 / MPWRS headers.');
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to upload school logo.');
    } finally {
      setLogoBusy(false);
    }
  };

  const handleRemoveLogo = () => {
    setLogoError(null);
    setLogoSaved('School logo removed.');
    onUpdateSettings((prev) => ({ ...prev, schoolLogoDataUrl: undefined }));
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setPwError('Please fill in all password fields.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwError('New password must be different from your current password.');
      return;
    }

    setPwBusy(true);
    try {
      const res = await changeAdminPassword(currentPassword, newPassword);
      setPwSuccess(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleSaveSecurityQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setSqError(null);
    setSqSuccess(null);

    const q1 = sq1Choice === '__custom__' ? sq1Custom.trim() : sq1Choice;
    const q2 = sq2Choice === '__custom__' ? sq2Custom.trim() : sq2Choice;

    if (!sqPassword) {
      setSqError('Enter your current password to save security questions.');
      return;
    }
    if (q1.length < 5 || q2.length < 5) {
      setSqError('Please choose or type both security questions (at least 5 characters each).');
      return;
    }
    if (q1.toLowerCase() === q2.toLowerCase()) {
      setSqError('Please choose 2 different security questions.');
      return;
    }
    if (sq1Answer.trim().length < 2 || sq2Answer.trim().length < 2) {
      setSqError('Please enter answers for both security questions.');
      return;
    }

    setSqBusy(true);
    try {
      const res = await updateAdminSecurityQuestions(sqPassword, [
        { question: q1, answer: sq1Answer },
        { question: q2, answer: sq2Answer },
      ]);
      setSqSuccess(res.message);
      setSqPassword('');
      setSq1Answer('');
      setSq2Answer('');
      onSecurityQuestionsSaved?.();
    } catch (err) {
      setSqError(err instanceof Error ? err.message : 'Could not save security questions.');
    } finally {
      setSqBusy(false);
    }
  };
  const [plotMonth, setPlotMonth] = useState<number>(month);
  const [plotYear, setPlotYear] = useState<number>(year);
  const [newHolidayDay, setNewHolidayDay] = useState(1);
  const [newHolidayLabel, setNewHolidayLabel] = useState('');
  const [newHolidayTargetGroup, setNewHolidayTargetGroup] = useState<HolidayTargetGroup>('all');
  const [editingHolidayKey, setEditingHolidayKey] = useState<string | null>(null);
  const [editHolidayDay, setEditHolidayDay] = useState<number>(1);
  const [editHolidayLabel, setEditHolidayLabel] = useState<string>('');
  const [editHolidayGroup, setEditHolidayGroup] = useState<HolidayTargetGroup>('all');
  const [plotNotice, setPlotNotice] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [applyNotice, setApplyNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      if (initialTab === 'rules') {
        setPlotMonth(month);
        setPlotYear(year);
        setEditingHolidayKey(null);
        setPlotNotice(null);
        setApplyNotice(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab, initialTabNonce]);

  const plotMonthKey = getMonthKey(plotYear, plotMonth);
  const plotHolidays = settings.holidaysByMonth[plotMonthKey] || [];
  const totalEventLogCount = eventHistoryCount ?? (settings.eventHistoryLog?.length || 0);

  const eventCountsByGroup = plotHolidays.reduce<Record<HolidayTargetGroup, number>>(
    (acc, h) => {
      const grp = h.appliesTo || 'all';
      acc[grp] = (acc[grp] || 0) + 1;
      return acc;
    },
    { all: 0, teachers: 0, non_teaching: 0, jhs: 0, shs: 0 }
  );

  const appliedEventsCount = plotHolidays.filter(
    (h) => h.appliedAt && (h.appliedGroup || 'all') === (h.appliesTo || 'all')
  ).length;
  const pendingEventsCount = plotHolidays.length - appliedEventsCount;

  const formatAppliedTimestamp = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newHolidayLabel.trim();
    if (!label) return;
    const clampedDay = Math.max(1, Math.min(31, Math.round(newHolidayDay) || 1));
    const targetGroup = newHolidayTargetGroup;

    onUpdateSettings((prev) => {
      const existing = prev.holidaysByMonth[plotMonthKey] || [];
      const isUpdatingSameSlot = existing.some(
        (h) => h.day === clampedDay && (h.appliesTo || 'all') === targetGroup
      );
      const next = [
        ...existing.filter(
          (h) => !(h.day === clampedDay && (h.appliesTo || 'all') === targetGroup)
        ),
        { day: clampedDay, label, appliesTo: targetGroup },
      ].sort((a, b) => a.day - b.day || (a.appliesTo || 'all').localeCompare(b.appliesTo || 'all'));

      const logItem = makeEventHistoryEntry({
        action: isUpdatingSameSlot ? 'updated' : 'added',
        periodMonth: plotMonth,
        periodYear: plotYear,
        summary: `${isUpdatingSameSlot ? 'Updated' : 'Added'} ${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${clampedDay}: ${label}`,
        details: `Assigned to ${getHolidayTargetGroupLabel(targetGroup)} for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}.`,
        targetGroup,
      });

      return {
        ...prev,
        holidaysByMonth: {
          ...prev.holidaysByMonth,
          [plotMonthKey]: next,
        },
        eventHistoryLog: [logItem, ...(prev.eventHistoryLog || [])].slice(
          0,
          MAX_EVENT_HISTORY_ITEMS
        ),
      };
    });
    setNewHolidayLabel('');
    setPlotNotice({
      type: 'ok',
      text: `Added "${label}" on ${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${clampedDay}, ${plotYear} (${getHolidayTargetGroupLabel(targetGroup)}). Click Apply Events to Dashboard to load it into blank DTR dates.`,
    });
  };

  const startEditHoliday = (target: HolidayEntry) => {
    const grp = target.appliesTo || 'all';
    setEditingHolidayKey(`${target.day}::${grp}`);
    setEditHolidayDay(target.day);
    setEditHolidayLabel(target.label);
    setEditHolidayGroup(grp);
  };

  const cancelEditHoliday = () => {
    setEditingHolidayKey(null);
  };

  const handleSaveEditHoliday = (original: HolidayEntry) => {
    const nextLabel = editHolidayLabel.trim();
    if (!nextLabel) return;
    const oldGroup = original.appliesTo || 'all';
    const nextDay = Math.max(1, Math.min(31, Math.round(editHolidayDay) || 1));
    const nextGroup = editHolidayGroup;
    const changed =
      nextDay !== original.day || nextLabel !== original.label || nextGroup !== oldGroup;

    if (!changed) {
      setEditingHolidayKey(null);
      return;
    }

    onUpdateSettings((prev) => {
      const existing = prev.holidaysByMonth[plotMonthKey] || [];
      const updated = [
        ...existing.filter(
          (h) =>
            !(h.day === original.day && (h.appliesTo || 'all') === oldGroup) &&
            !(h.day === nextDay && (h.appliesTo || 'all') === nextGroup)
        ),
        {
          day: nextDay,
          label: nextLabel,
          appliesTo: nextGroup,
          // Reset applied status after editing so user knows to re-apply
        },
      ].sort((a, b) => a.day - b.day || (a.appliesTo || 'all').localeCompare(b.appliesTo || 'all'));

      const logItem = makeEventHistoryEntry({
        action: 'updated',
        periodMonth: plotMonth,
        periodYear: plotYear,
        summary: `Edited ${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${original.day}: ${original.label}`,
        details: `Updated to ${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${nextDay}: ${nextLabel} (${getHolidayTargetGroupLabel(nextGroup)}). Re-apply to Dashboard to update blank DTR dates.`,
        targetGroup: nextGroup,
      });

      return {
        ...prev,
        holidaysByMonth: {
          ...prev.holidaysByMonth,
          [plotMonthKey]: updated,
        },
        eventHistoryLog: [logItem, ...(prev.eventHistoryLog || [])].slice(
          0,
          MAX_EVENT_HISTORY_ITEMS
        ),
      };
    });

    setEditingHolidayKey(null);
    setPlotNotice({
      type: 'ok',
      text: `Updated "${nextLabel}" (${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${nextDay}, ${plotYear} · ${getHolidayTargetGroupLabel(nextGroup)}). Click Apply Rules in Dashboard to apply changes to blank DTR dates.`,
    });
  };

  const handleUpdateHolidayGroup = (target: HolidayEntry, nextGroup: HolidayTargetGroup) => {
    const oldGroup = target.appliesTo || 'all';
    if (oldGroup === nextGroup) return;

    onUpdateSettings((prev) => {
      const existing = prev.holidaysByMonth[plotMonthKey] || [];
      const updated = existing
        .filter((h) => !(h.day === target.day && (h.appliesTo || 'all') === nextGroup))
        .map((h) =>
          h.day === target.day && (h.appliesTo || 'all') === oldGroup
            ? {
                day: h.day,
                label: h.label,
                appliesTo: nextGroup,
              }
            : h
        )
        .sort((a, b) => a.day - b.day || (a.appliesTo || 'all').localeCompare(b.appliesTo || 'all'));

      const logItem = makeEventHistoryEntry({
        action: 'updated',
        periodMonth: plotMonth,
        periodYear: plotYear,
        summary: `Changed group for ${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${target.day}: ${target.label}`,
        details: `Changed from ${getHolidayTargetGroupLabel(oldGroup)} to ${getHolidayTargetGroupLabel(nextGroup)}. Re-apply to Dashboard to update blank DTR dates.`,
        targetGroup: nextGroup,
      });

      return {
        ...prev,
        holidaysByMonth: {
          ...prev.holidaysByMonth,
          [plotMonthKey]: updated,
        },
        eventHistoryLog: [logItem, ...(prev.eventHistoryLog || [])].slice(
          0,
          MAX_EVENT_HISTORY_ITEMS
        ),
      };
    });
    setPlotNotice({
      type: 'ok',
      text: `Updated "${target.label}" (${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${target.day}) to apply to ${getHolidayTargetGroupLabel(nextGroup)}. Click Apply Rules in Dashboard to apply it.`,
    });
  };

  const handleRemoveHoliday = (target: HolidayEntry) => {
    const targetGroup = target.appliesTo || 'all';
    onUpdateSettings((prev) => {
      const logItem = makeEventHistoryEntry({
        action: 'removed',
        periodMonth: plotMonth,
        periodYear: plotYear,
        summary: `Removed ${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${target.day}: ${target.label}`,
        details: `Removed event previously assigned to ${getHolidayTargetGroupLabel(targetGroup)}. Existing DTR worksheet entries were not deleted.`,
        targetGroup,
      });

      return {
        ...prev,
        holidaysByMonth: {
          ...prev.holidaysByMonth,
          [plotMonthKey]: (prev.holidaysByMonth[plotMonthKey] || []).filter(
            (h) => !(h.day === target.day && (h.appliesTo || 'all') === targetGroup)
          ),
        },
        eventHistoryLog: [logItem, ...(prev.eventHistoryLog || [])].slice(
          0,
          MAX_EVENT_HISTORY_ITEMS
        ),
      };
    });
    setPlotNotice(null);
  };

  const handleAutoFillNationalHolidays = () => {
    const nationalHolidays: HolidayEntry[] = [];
    if (plotMonth === 1) nationalHolidays.push({ day: 1, label: "New Year's Day", appliesTo: 'all' });
    if (plotMonth === 2) nationalHolidays.push({ day: 25, label: "EDSA People Power Revolution Anniversary", appliesTo: 'all' });
    if (plotMonth === 4) nationalHolidays.push({ day: 9, label: "Araw ng Kagitingan", appliesTo: 'all' });
    if (plotMonth === 5) nationalHolidays.push({ day: 1, label: "Labor Day", appliesTo: 'all' });
    if (plotMonth === 6) nationalHolidays.push({ day: 12, label: "Independence Day", appliesTo: 'all' });
    if (plotMonth === 8) {
      nationalHolidays.push({ day: 21, label: "Ninoy Aquino Day", appliesTo: 'all' });
      const daysInAug = 31;
      let lastMonday = 28;
      for (let d = daysInAug; d >= 22; d--) {
        if (new Date(plotYear, 7, d).getDay() === 1) {
          lastMonday = d;
          break;
        }
      }
      nationalHolidays.push({ day: lastMonday, label: "National Heroes Day", appliesTo: 'all' });
    }
    if (plotMonth === 11) {
      nationalHolidays.push({ day: 1, label: "All Saints' Day", appliesTo: 'all' });
      nationalHolidays.push({ day: 2, label: "All Souls' Day", appliesTo: 'all' });
      nationalHolidays.push({ day: 30, label: "Bonifacio Day", appliesTo: 'all' });
    }
    if (plotMonth === 12) {
      nationalHolidays.push({ day: 25, label: "Christmas Day", appliesTo: 'all' });
      nationalHolidays.push({ day: 30, label: "Rizal Day", appliesTo: 'all' });
    }

    if (nationalHolidays.length === 0) {
      setPlotNotice({ type: 'warn', text: `No standard fixed national holidays registered for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}. You can add custom holidays above.` });
      return;
    }

    onUpdateSettings((prev) => {
      const existing = prev.holidaysByMonth[plotMonthKey] || [];
      const mergedMap = new Map<string, HolidayEntry>();
      existing.forEach((h) => {
        const grp = h.appliesTo || 'all';
        mergedMap.set(`${h.day}::${grp}`, { ...h, appliesTo: grp });
      });
      nationalHolidays.forEach((h) => {
        const grp = h.appliesTo || 'all';
        if (!mergedMap.has(`${h.day}::${grp}`)) {
          mergedMap.set(`${h.day}::${grp}`, h);
        }
      });
      const next = Array.from(mergedMap.values()).sort(
        (a, b) => a.day - b.day || (a.appliesTo || 'all').localeCompare(b.appliesTo || 'all')
      );

      const logItem = makeEventHistoryEntry({
        action: 'auto_filled',
        periodMonth: plotMonth,
        periodYear: plotYear,
        summary: `Auto-filled ${nationalHolidays.length} national holiday(s) for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}`,
        details: nationalHolidays
          .map((h) => `${MONTH_NAMES[plotMonth - 1].slice(0, 3)} ${h.day}: ${h.label}`)
          .join(' · '),
        targetGroup: 'all',
      });

      return {
        ...prev,
        holidaysByMonth: {
          ...prev.holidaysByMonth,
          [plotMonthKey]: next,
        },
        eventHistoryLog: [logItem, ...(prev.eventHistoryLog || [])].slice(
          0,
          MAX_EVENT_HISTORY_ITEMS
        ),
      };
    });
    setPlotNotice({ type: 'ok', text: `Successfully auto-filled national holidays for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}!` });
  };

  const handleApplyRulesToDashboard = () => {
    if (plotHolidays.length === 0) {
      setApplyNotice(
        `No holidays or suspensions are listed for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}. Please add days or click Auto-Fill National Holidays first.`
      );
      return;
    }

    if (onApplyHolidayRulesToDashboard) {
      const res = onApplyHolidayRulesToDashboard({
        month: plotMonth,
        year: plotYear,
        holidays: plotHolidays,
      });

      if (res.updatedDaysCount > 0) {
        setApplyNotice(
          `Successfully applied ${plotHolidays.length} event(s) to their selected groups! Loaded into ${res.updatedDaysCount} blank date(s) across ${res.updatedEmployeesCount} employee DTR(s) for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}.${res.skippedEntriesCount > 0 ? ` ${res.skippedEntriesCount} existing entry/punch date(s) were preserved and not overridden.` : ''}`
        );
      } else {
        setApplyNotice(
          `Checked ${plotHolidays.length} event(s) for ${MONTH_NAMES[plotMonth - 1]} ${plotYear}. No blank dates needed filling because all matching target dates already had existing entries or punches.`
        );
      }
    } else {
      setApplyNotice(
        `Events successfully applied to their selected groups for ${MONTH_NAMES[plotMonth - 1]} ${plotYear} in the Dashboard!`
      );
    }

    if (onChangeMonthYear && (plotMonth !== month || plotYear !== year)) {
      onChangeMonthYear(plotMonth, plotYear);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--app-ink)]">
            School Settings
          </h2>
          <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
            All changes save automatically to your SQLite database and apply immediately to DTR worksheets, Form 7, MPWRS, Transmittal, and emails.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!confirmResetDefaults ? (
            <button
              type="button"
              onClick={() => {
                setConfirmResetDefaults(true);
                setResetNotice(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800 dark:hover:bg-[#301b1e] dark:hover:text-[#f0b4ba] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to School Defaults
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings((prev) => ({
                    ...DEFAULT_SCHOOL_SETTINGS,
                    ...(prev.schoolLogoDataUrl
                      ? { schoolLogoDataUrl: prev.schoolLogoDataUrl }
                      : {}),
                  }));
                  setConfirmResetDefaults(false);
                  setResetNotice('Settings cleared to blank defaults (your uploaded logo and DTR data were kept).');
                }}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetDefaults(false)}
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {resetNotice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-xs text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
            {resetNotice}
          </span>
          <button
            type="button"
            onClick={() => setResetNotice(null)}
            className="text-[11px] font-medium opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Settings Section Tabs */}
      <div
        role="tablist"
        aria-label="School Settings sections"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--app-border)]"
      >
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'border-teal-700 text-teal-800 dark:border-[#7fd4b8] dark:text-[#7fd4b8]'
                  : 'border-transparent text-[var(--app-ink-muted)] hover:border-[var(--app-border)] hover:text-[var(--app-ink)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'appearance' && (() => {
        const activeMode = isDarkTheme(theme) ? 'dark' : 'light';
        const activeFamily = getThemeFamily(theme);

        return (
          <div className="space-y-6">
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300">
                    <Palette className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[var(--app-ink)]">
                      Color Theme &amp; Workspace Appearance
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--app-ink-secondary)]">
                      Choose from 8 color themes, each with paired Day and Dusk modes. Current:{' '}
                      <span className="font-semibold text-[var(--app-ink)]">
                        {activeFamily.name} · {activeMode === 'dark' ? 'Dusk' : 'Day'}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                {/* Day / Dusk Mode Switch (stays inside selected theme family) */}
                <div
                  className="inline-flex shrink-0 items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-0.5 self-start"
                  role="group"
                  aria-label="Preview and switch theme brightness"
                >
                  <button
                    type="button"
                    aria-pressed={activeMode === 'light'}
                    onClick={() => onChangeTheme?.(switchThemeMode(theme, 'light'))}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeMode === 'light'
                        ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                        : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    Day
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeMode === 'dark'}
                    onClick={() => onChangeTheme?.(switchThemeMode(theme, 'dark'))}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeMode === 'dark'
                        ? 'bg-[var(--app-surface)] text-[var(--app-ink)] shadow-xs'
                        : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    Dusk
                  </button>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {APP_THEME_FAMILIES.map((family) => {
                  const familySelected = activeFamily.id === family.id;
                  const previewOpt = getThemeOption(
                    getThemeIdForFamilyAndMode(family.id, activeMode)
                  );
                  const daySelected = theme === family.dayId;
                  const duskSelected = theme === family.duskId;
                  const dayOpt = getThemeOption(family.dayId);
                  const duskOpt = getThemeOption(family.duskId);

                  return (
                    <div
                      key={family.id}
                      className={`group flex flex-col overflow-hidden rounded-xl border transition-all ${
                        familySelected
                          ? 'border-teal-700 ring-1 ring-teal-700/25 shadow-sm dark:border-teal-400 dark:ring-teal-400/25'
                          : 'border-[var(--app-border)] hover:border-teal-600/50'
                      }`}
                    >
                      {/* Clickable Mini Workspace Preview (applies current Day/Dusk mode in this family) */}
                      <button
                        type="button"
                        onClick={() => onChangeTheme?.(previewOpt.id)}
                        aria-label={`Apply ${family.name} ${activeMode === 'dark' ? 'Dusk' : 'Day'} theme`}
                        className="flex h-24 w-full border-b border-black/10 p-2.5 gap-2 text-left transition-opacity hover:opacity-95"
                        style={{ backgroundColor: previewOpt.swatches.canvas }}
                      >
                        <div
                          className="flex w-9 shrink-0 flex-col justify-between rounded-md p-1.5"
                          style={{ backgroundColor: previewOpt.swatches.sidebar }}
                        >
                          <div className="h-1.5 w-full rounded-full bg-white/40" />
                          <div className="space-y-1">
                            <div className="h-1 w-full rounded-full bg-white/25" />
                            <div className="h-1 w-4/5 rounded-full bg-white/20" />
                            <div
                              className="h-1.5 w-full rounded-full"
                              style={{ backgroundColor: previewOpt.swatches.accent }}
                            />
                          </div>
                        </div>
                        <div
                          className="flex flex-1 flex-col justify-between rounded-md border border-black/10 p-2"
                          style={{ backgroundColor: previewOpt.swatches.surface }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className="h-2 w-12 rounded-full opacity-25"
                              style={{ backgroundColor: activeMode === 'dark' ? '#e5e7eb' : previewOpt.swatches.sidebar }}
                            />
                            <div
                              className="h-3.5 w-8 rounded"
                              style={{ backgroundColor: previewOpt.swatches.accent }}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <div
                              className="h-1.5 w-full rounded-full opacity-15"
                              style={{ backgroundColor: activeMode === 'dark' ? '#e5e7eb' : previewOpt.swatches.sidebar }}
                            />
                            <div
                              className="h-1.5 w-3/4 rounded-full opacity-15"
                              style={{ backgroundColor: activeMode === 'dark' ? '#e5e7eb' : previewOpt.swatches.sidebar }}
                            />
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-1 flex-col justify-between bg-[var(--app-surface)] p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-[var(--app-ink)]">
                              {family.name}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-[var(--app-ink-muted)]">
                              {family.description}
                            </p>
                          </div>
                          {familySelected && (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                          )}
                        </div>

                        {/* Paired Day / Dusk selector for this theme family */}
                        <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-[var(--app-border)]/70 pt-2.5">
                          <button
                            type="button"
                            aria-pressed={daySelected}
                            onClick={() => onChangeTheme?.(family.dayId)}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              daySelected
                                ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-900/40 dark:text-teal-200'
                                : 'border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                              style={{ backgroundColor: dayOpt.swatches.accent }}
                              aria-hidden="true"
                            />
                            Day
                          </button>
                          <button
                            type="button"
                            aria-pressed={duskSelected}
                            onClick={() => onChangeTheme?.(family.duskId)}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              duskSelected
                                ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-900/40 dark:text-teal-200'
                                : 'border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
                              style={{ backgroundColor: duskOpt.swatches.sidebar }}
                              aria-hidden="true"
                            />
                            Dusk
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="mt-4 text-[11px] text-[var(--app-ink-muted)]">
                Tip: The sidebar Day / Dusk toggle always keeps your selected color theme. Official PDF and Excel reports always export in crisp black-and-white / DepEd print formatting.
              </p>
            </div>
          </div>
        );
      })()}

      {activeTab === 'advanced' && (
        <div className="space-y-6">
      {/* Desktop App, Offline Mode & Updates */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <Laptop className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[var(--app-ink)]">
                  Standalone Software, Offline Mode &amp; Updates
                </h2>
                <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                  v{appVersion}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                Status:{' '}
                <strong className="text-[var(--app-ink)]">
                  {isDesktopShell
                    ? 'Desktop Software Mode'
                    : isInstalled
                    ? 'Standalone App Installed (Browser-free)'
                    : 'Web / Installable Standalone App'}
                </strong>
                . Work completely offline for DataSet imports, digital and scanned/image PDF DTRs, worksheets, Form 7, MPWRS, Transmittals, and Excel/PDF downloads. Switch to Online Mode when emailing employees or updating the software.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isDesktopShell && !isInstalled && isInstallable && onInstallApp && (
              <button
                type="button"
                disabled={installBusy}
                onClick={() => void handleInstallStandalone()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                {installBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Install Standalone App
              </button>
            )}
            <button
              type="button"
              disabled={updateBusy}
              onClick={() => void handleCheckForUpdates()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink)] hover:border-teal-600/50 hover:bg-[var(--app-surface-muted)] disabled:opacity-60 whitespace-nowrap"
            >
              {updateBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
              )}
              Check for Updates
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--app-ink)]">
              {effectiveOnline ? (
                <Wifi className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
              ) : (
                <WifiOff className="h-4 w-4 text-amber-700 dark:text-[#ebd090]" />
              )}
              <span>
                Internet Access:{' '}
                {effectiveOnline
                  ? 'Online Mode (Emailing, Photo Scan & Updates Enabled)'
                  : !browserOnline && connectionMode === 'online'
                  ? 'Offline (No Network Signal Detected)'
                  : 'Offline Mode (Local Only)'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--app-ink-muted)]">
              Keep Offline Mode on during regular DTR &amp; payroll preparation; toggle Online when sending DTR emails or checking updates.
            </p>
          </div>

          {onChangeConnectionMode && (
            <div className="inline-flex shrink-0 items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeConnectionMode('offline');
                  setUpdateNotice(null);
                }}
                aria-pressed={connectionMode === 'offline'}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  connectionMode === 'offline'
                    ? 'bg-amber-700 text-white'
                    : 'text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]'
                }`}
              >
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeConnectionMode('online');
                  setUpdateNotice(null);
                }}
                aria-pressed={connectionMode === 'online'}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  connectionMode === 'online'
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]'
                }`}
              >
                <Wifi className="h-3.5 w-3.5" />
                Online
              </button>
            </div>
          )}
        </div>

        {!isDesktopShell && !isInstalled && !isInstallable && (
          <div className="mt-3 text-[11px] text-[var(--app-ink-muted)]">
            {isIOS
              ? 'On iPhone/iPad Safari, tap Share → Add to Home Screen to launch Payroll Reports Generator standalone.'
              : 'Tip: Use your browser menu → Install Payroll Reports Generator for a standalone desktop window, or build the Windows .exe installer inside the desktop/ folder.'}
          </div>
        )}

        {updateNotice && (
          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              updateNotice.type === 'ok'
                ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                : updateNotice.type === 'warn'
                ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]'
            }`}
          >
            <span>{updateNotice.text}</span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {updateAvailableVersion && !updateReadyVersion && !updateDownloading && window.desktopApp?.downloadUpdate && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleDownloadUpdate()}
                    className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Download className="h-3 w-3" />
                    Download Update v{updateAvailableVersion}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUpdateAvailableVersion(null);
                      setUpdateNotice(null);
                    }}
                    className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)] whitespace-nowrap"
                  >
                    Not Now
                  </button>
                </>
              )}
              {updateDownloading && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Downloading...
                </span>
              )}
              {updateReadyVersion && window.desktopApp?.quitAndInstallUpdate && (
                <button
                  type="button"
                  onClick={() => window.desktopApp?.quitAndInstallUpdate?.()}
                  className="rounded-md bg-teal-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  Restart &amp; Apply Update v{updateReadyVersion}
                </button>
              )}
              {!effectiveOnline && onChangeConnectionMode && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeConnectionMode('online');
                    setUpdateNotice(null);
                  }}
                  className="rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                >
                  Switch to Online Mode
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* SQLite Database & Portable Backup */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <input
          ref={dbInputRef}
          type="file"
          accept=".db,.sqlite,.sqlite3"
          onChange={handleDbFileSelected}
          className="hidden"
        />
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <Database className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[var(--app-ink)]">
                  SQLite Database &amp; Portable Backup
                </h2>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    dbStats
                      ? 'text-teal-700 dark:text-[#7fd4b8]'
                      : 'text-amber-700 dark:text-[#ebd090]'
                  }`}
                >
                  {dbStats ? 'SQLite (.db) Active' : 'Local Cache Mode'}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                Employee rosters, DTR worksheets, school settings, and report history are persisted in{' '}
                <span className="font-mono text-[var(--app-ink)]">
                  {dbStats?.dbFileName || 'payroll-reports.db'}
                </span>{' '}
                on disk{dbStats ? ` (${formatDbSize(dbStats.sizeBytes)} · ${dbStats.monthlyPeriodCount} recorded month(s) · ${dbStats.snapshotCount} saved snapshot(s))` : ''}. Export a single <span className="font-mono">.db</span> file anytime to back up or transfer all data to another PC.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onDownloadSqliteDb && (
              <button
                type="button"
                disabled={dbDownloading || !dbStats}
                onClick={() => void handleDownloadDb()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                {dbDownloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Download Database (.db)
              </button>
            )}
            {onRestoreSqliteDb && (
              <button
                type="button"
                disabled={dbRestoring || !dbStats}
                onClick={() => dbInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink)] hover:border-teal-600/50 hover:bg-[var(--app-surface-muted)] disabled:opacity-60 whitespace-nowrap"
              >
                {dbRestoring ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                )}
                Restore Database (.db)
              </button>
            )}
          </div>
        </div>

        {pendingDbFile && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]">
            <div>
              Replace the current database with{' '}
              <strong className="font-mono">{pendingDbFile.name}</strong>? Make sure you have downloaded a backup of your current <span className="font-mono">.db</span> file first if needed.
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={dbRestoring}
                onClick={() => void handleConfirmRestoreDb()}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
              >
                {dbRestoring ? 'Restoring...' : 'Confirm Restore'}
              </button>
              <button
                type="button"
                disabled={dbRestoring}
                onClick={() => setPendingDbFile(null)}
                className="rounded-lg border border-amber-400 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-amber-950 hover:bg-white dark:border-amber-700 dark:bg-black/25 dark:text-[#ebd090]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {dbNotice && (
          <div
            className={`mt-3 flex items-start justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              dbNotice.type === 'ok'
                ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]'
            }`}
          >
            <span className="flex items-start gap-2">
              {dbNotice.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
              ) : (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>{dbNotice.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setDbNotice(null)}
              className="text-[11px] font-medium opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="space-y-6">
      {/* School Logo & Branding */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]">
              {safeLogo ? (
                <img
                  src={safeLogo}
                  alt={`${settings.schoolName} logo`}
                  className="h-full w-full bg-white object-contain p-1"
                />
              ) : (
                <ImagePlus className="h-6 w-6 text-[var(--app-ink-muted)]" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--app-ink)]">
                School Logo
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                Upload your official school seal (PNG, JPG, or WebP, max 5 MB). Shown in the sidebar, login page, and Form 7, MPWRS, and Transmittal headers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              onChange={(e) => void handleLogoFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={logoBusy}
              onClick={() => logoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              {logoBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              {safeLogo ? 'Replace Logo' : 'Upload Logo'}
            </button>
            {safeLogo && (
              <button
                type="button"
                onClick={handleRemoveLogo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs font-medium text-[var(--app-ink-secondary)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800 dark:hover:bg-[#301b1e] dark:hover:text-[#f0b4ba] whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>

        {logoError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{logoError}</span>
          </div>
        )}
        {logoSaved && !logoError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-2 text-xs text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
            <span>{logoSaved}</span>
          </div>
        )}
      </div>

      {/* School Metadata */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <h2 className="mb-4 text-base font-semibold text-[var(--app-ink)]">
          School &amp; Form 7 Header
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">School Name</label>
            <input
              type="text"
              value={settings.schoolName}
              placeholder="Enter official school name"
              onChange={(e) =>
                onUpdateSettings((p) => ({ ...p, schoolName: e.target.value }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Station Code</label>
            <input
              type="text"
              value={settings.stationCode}
              placeholder="Enter station code"
              onChange={(e) =>
                onUpdateSettings((p) => ({ ...p, stationCode: e.target.value }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 font-mono text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Region &amp; Division</label>
            <input
              type="text"
              value={settings.regionDivision}
              placeholder="Enter region and division"
              onChange={(e) =>
                onUpdateSettings((p) => ({ ...p, regionDivision: e.target.value }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Default PERA / ACA (₱)</label>
            <input
              type="number"
              value={settings.defaultPeraAca}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  defaultPeraAca: Number(e.target.value),
                }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
        </div>
      </div>
        </div>
      )}

      {activeTab === 'rules' && (
        <div className="space-y-6">
      {/* Computation Rules */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <h2 className="mb-4 text-base font-semibold text-[var(--app-ink)]">
          Attendance &amp; Deduction Rules
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Working Days / Month
            </label>
            <input
              type="number"
              min={1}
              max={31}
              value={settings.workingDaysPerMonth}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  workingDaysPerMonth: Number(e.target.value) || 22,
                }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <p className="mt-1 text-[11px] text-[var(--app-ink-muted)]">DepEd standard: 22 days/mo</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Minutes per Full Day
            </label>
            <input
              type="number"
              min={60}
              max={720}
              step={30}
              value={settings.minutesPerDay}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  minutesPerDay: Number(e.target.value) || 480,
                }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <p className="mt-1 text-[11px] text-[var(--app-ink-muted)]">480 mins (8 hrs) = 1/00/00</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Late Grace Period (mins)
            </label>
            <input
              type="number"
              min={0}
              max={60}
              value={settings.graceMinutes}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  graceMinutes: Number(e.target.value) || 0,
                }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Half-Day Absence Rule
            </label>
            <select
              value={settings.halfDayRule}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  halfDayRule: e.target.value as SchoolSettings['halfDayRule'],
                }))
              }
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            >
              <option value="scheduled">Exact scheduled AM/PM mins</option>
              <option value="fixed_240">Fixed 4 hours (0/04/00)</option>
            </select>
          </div>
        </div>
        <div className="mt-4 border-t border-[var(--app-border)]/70 pt-3.5">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-[var(--app-ink-secondary)]">
            <input
              type="checkbox"
              checked={settings.countWeekendsAsRest}
              onChange={(e) =>
                onUpdateSettings((p) => ({
                  ...p,
                  countWeekendsAsRest: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-[var(--app-border)] accent-teal-700"
            />
            <span>
              <strong className="font-medium text-[var(--app-ink)]">
                Count Saturdays &amp; Sundays as rest days
              </strong>{' '}
              — prevents weekend blanks from being counted as absences unless explicitly marked.
            </span>
          </label>
        </div>
      </div>

      {/* Holidays & Class Suspensions Scheduler */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-ink)]">
              Holidays &amp; Suspensions Scheduler
            </h2>
            <p className="mt-0.5 text-xs text-[var(--app-ink-secondary)]">
              Select plotting month &amp; year, auto-fill national holidays, or add custom events and assign who each event applies to.
            </p>
          </div>
          {/* Month & Year Selectors + Event History */}
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[10px] font-medium text-[var(--app-ink-muted)]">Month</label>
              <select
                value={plotMonth}
                onChange={(e) => {
                  setPlotMonth(Number(e.target.value));
                  setPlotNotice(null);
                  setApplyNotice(null);
                }}
                className="mt-0.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1.5 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-[var(--app-ink-muted)]">Year</label>
              <input
                type="number"
                min={2020}
                max={2040}
                value={plotYear}
                onChange={(e) => {
                  setPlotYear(Number(e.target.value) || 2026);
                  setPlotNotice(null);
                  setApplyNotice(null);
                }}
                className="mt-0.5 w-20 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1.5 font-mono text-xs font-medium text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleAutoFillNationalHolidays}
              className="inline-flex items-center gap-1.5 rounded-md border border-teal-600/40 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:bg-[#193028] dark:text-[#7fd4b8] dark:border-teal-700 whitespace-nowrap"
            >
              Auto-Fill National Holidays
            </button>
            {onOpenEventHistory && (
              <button
                type="button"
                onClick={onOpenEventHistory}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--app-ink)] hover:border-teal-600/50 hover:text-teal-800 dark:hover:text-[#7fd4b8] whitespace-nowrap"
              >
                <History className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
                Event History{totalEventLogCount > 0 ? ` (${totalEventLogCount})` : ''}
              </button>
            )}
          </div>
        </div>

        {plotNotice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
              plotNotice.type === 'ok'
                ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                : 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]'
            }`}
          >
            <span>{plotNotice.text}</span>
            <button type="button" onClick={() => setPlotNotice(null)} className="text-[11px] opacity-75 hover:opacity-100">Dismiss</button>
          </div>
        )}

        <form onSubmit={handleAddHoliday} className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Day of Month</label>
            <input
              type="number"
              min={1}
              max={31}
              value={newHolidayDay}
              onChange={(e) => setNewHolidayDay(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 font-mono text-sm text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Holiday / Reason ({MONTH_NAMES[plotMonth - 1]} {plotYear})
            </label>
            <input
              type="text"
              value={newHolidayLabel}
              onChange={(e) => setNewHolidayLabel(e.target.value)}
              placeholder="e.g., Special Non-Working Day, Typhoon Suspension, INSET"
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Applies To</label>
            <select
              value={newHolidayTargetGroup}
              onChange={(e) => setNewHolidayTargetGroup(e.target.value as HolidayTargetGroup)}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-2 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            >
              {HOLIDAY_GROUP_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Event
            </button>
          </div>
        </form>

        <div className="divide-y divide-[var(--app-border)]/70 border-t border-[var(--app-border)] pt-2">
          {plotHolidays.length === 0 ? (
            <div className="py-4 text-xs text-[var(--app-ink-muted)]">
              No holidays or suspensions added for {MONTH_NAMES[plotMonth - 1]} {plotYear}. Click Auto-Fill National Holidays or add custom events above.
            </div>
          ) : (
            plotHolidays.map((h) => {
              const grp = h.appliesTo || 'all';
              const rowKey = `${h.day}::${grp}`;
              const isEditing = editingHolidayKey === rowKey;
              const isAppliedForCurrentGroup =
                Boolean(h.appliedAt) && (h.appliedGroup || 'all') === grp;

              if (isEditing) {
                return (
                  <div
                    key={rowKey}
                    className="grid grid-cols-1 gap-2 rounded-lg bg-[var(--app-surface-muted)]/70 px-3 py-2.5 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-medium text-[var(--app-ink-muted)]">Day</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={editHolidayDay}
                        onChange={(e) => setEditHolidayDay(Number(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEditHoliday(h);
                          } else if (e.key === 'Escape') {
                            cancelEditHoliday();
                          }
                        }}
                        className="mt-0.5 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--app-ink)] tabular-nums focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-medium text-[var(--app-ink-muted)]">Holiday / Reason</label>
                      <input
                        type="text"
                        autoFocus
                        value={editHolidayLabel}
                        onChange={(e) => setEditHolidayLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEditHoliday(h);
                          } else if (e.key === 'Escape') {
                            cancelEditHoliday();
                          }
                        }}
                        className="mt-0.5 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-medium text-[var(--app-ink-muted)]">Applies To</label>
                      <select
                        value={editHolidayGroup}
                        onChange={(e) => setEditHolidayGroup(e.target.value as HolidayTargetGroup)}
                        className="mt-0.5 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1.5 text-xs font-medium text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      >
                        {HOLIDAY_GROUP_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => handleSaveEditHoliday(h)}
                        disabled={!editHolidayLabel.trim()}
                        className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditHoliday}
                        title="Cancel editing"
                        className="inline-flex items-center justify-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={rowKey}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div>
                      <span className="font-mono font-semibold text-[var(--app-ink)]">
                        {MONTH_NAMES[plotMonth - 1].slice(0, 3)} {h.day}, {plotYear}
                      </span>
                      <span className="mx-2 text-[var(--app-ink-muted)]">·</span>
                      <span className="text-[var(--app-ink-secondary)]">{h.label}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                      {isAppliedForCurrentGroup ? (
                        <span
                          title={
                            h.appliedAt
                              ? `Last applied ${formatAppliedTimestamp(h.appliedAt)}`
                              : undefined
                          }
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 font-medium text-emerald-800 dark:border-emerald-800 dark:bg-[#183127] dark:text-[#81d9b5]"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          Applied to {getHolidayTargetGroupLabel(h.appliedGroup)}
                          {typeof h.appliedFilledCount === 'number'
                            ? ` · ${h.appliedFilledCount} filled`
                            : ''}
                          {typeof h.appliedPreservedCount === 'number' && h.appliedPreservedCount > 0
                            ? `, ${h.appliedPreservedCount} preserved`
                            : ''}
                          {h.appliedAt ? ` · ${formatAppliedTimestamp(h.appliedAt)}` : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200/90 bg-amber-50/80 px-2 py-0.5 font-medium text-amber-800 dark:border-amber-800/80 dark:bg-[#2c2516] dark:text-[#ebd090]">
                          <Clock className="h-3 w-3 shrink-0" />
                          Not yet applied
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={grp}
                      aria-label={`Applies to for ${h.label}`}
                      onChange={(e) =>
                        handleUpdateHolidayGroup(h, e.target.value as HolidayTargetGroup)
                      }
                      className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                    >
                      {HOLIDAY_GROUP_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => startEditHoliday(h)}
                      title="Edit event"
                      aria-label={`Edit ${h.label}`}
                      className="rounded p-1 text-[var(--app-ink-muted)] hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-[#193028] dark:hover:text-[#7fd4b8]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveHoliday(h)}
                      title="Remove event"
                      aria-label={`Remove ${h.label}`}
                      className="rounded p-1 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/45 dark:hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Apply Rules & Holidays to Dashboard */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h2 className="text-base font-semibold text-[var(--app-ink)]">
              Apply Events to Dashboard
            </h2>
            <p className="mt-0.5 text-xs text-[var(--app-ink-secondary)]">
              When clicked, each scheduled event above lands automatically into blank DTR dates for the exact group assigned to it. Existing punches, leaves, and entries are never overridden.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenEventHistory && (
              <button
                type="button"
                onClick={onOpenEventHistory}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-2 text-xs font-semibold text-[var(--app-ink)] hover:border-teal-600/50 whitespace-nowrap"
              >
                <History className="h-3.5 w-3.5 text-[var(--app-ink-muted)]" />
                View History Log
              </button>
            )}
            <button
              type="button"
              onClick={handleApplyRulesToDashboard}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shadow-xs"
            >
              Apply Rules in Dashboard
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-[var(--app-border)]/80 bg-[var(--app-surface-muted)]/60 px-3.5 py-2.5 text-[11px] text-[var(--app-ink-secondary)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-semibold text-[var(--app-ink)]">
              {MONTH_NAMES[plotMonth - 1]} {plotYear}: {plotHolidays.length} event{plotHolidays.length === 1 ? '' : 's'}
            </span>
            {HOLIDAY_GROUP_OPTIONS.filter((opt) => eventCountsByGroup[opt.value] > 0).map((opt) => (
              <span key={opt.value} className="font-mono tabular-nums">
                {opt.label}: <strong className="text-[var(--app-ink)]">{eventCountsByGroup[opt.value]}</strong>
              </span>
            ))}
          </div>
          {plotHolidays.length > 0 && (
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="text-emerald-700 dark:text-[#81d9b5]">
                {appliedEventsCount} applied
              </span>
              <span className="text-[var(--app-ink-muted)]">·</span>
              <span
                className={
                  pendingEventsCount > 0
                    ? 'text-amber-700 dark:text-[#ebd090]'
                    : 'text-[var(--app-ink-muted)]'
                }
              >
                {pendingEventsCount} pending
              </span>
            </div>
          )}
        </div>

        {applyNotice && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-xs text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
              {applyNotice}
            </span>
            <button type="button" onClick={() => setApplyNotice(null)} className="text-[11px] opacity-75 hover:opacity-100">Dismiss</button>
          </div>
        )}
      </div>
        </div>
      )}

      {activeTab === 'signatories' && (
        <div className="space-y-6">
      {/* Signatories */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <h2 className="mb-4 text-base font-semibold text-[var(--app-ink)]">Form 7 &amp; MPWRS Signatories</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Prepared by / School Head</label>
            <input
              type="text"
              value={settings.preparedByName}
              placeholder="Full name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, preparedByName: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <input
              type="text"
              value={settings.preparedByTitle}
              placeholder="Position / Title"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, preparedByTitle: e.target.value }))}
              className="mt-2 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs text-[var(--app-ink-secondary)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Certified Correct (Name)</label>
            <input
              type="text"
              value={settings.certifiedByName}
              placeholder="Full name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, certifiedByName: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <input
              type="text"
              value={settings.certifiedByTitle}
              placeholder="e.g., Principal II"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, certifiedByTitle: e.target.value }))}
              className="mt-2 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs text-[var(--app-ink-secondary)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">MPWRS HRMO Signatory</label>
            <input
              type="text"
              value={settings.hrmoName || ''}
              placeholder="HRMO full name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, hrmoName: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <input
              type="text"
              value={settings.hrmoTitle || ''}
              placeholder="e.g., HRMO Officials"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, hrmoTitle: e.target.value }))}
              className="mt-2 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs text-[var(--app-ink-secondary)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">Approved by (Name)</label>
            <input
              type="text"
              value={settings.approvedByName}
              placeholder="Full name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, approvedByName: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
            <input
              type="text"
              value={settings.approvedByTitle}
              placeholder="e.g., Schools Division Superintendent"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, approvedByTitle: e.target.value }))}
              className="mt-2 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs text-[var(--app-ink-secondary)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
        </div>
      </div>

      {/* Transmittal Header & District Supervisor Signatory */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <h2 className="mb-4 text-base font-semibold text-[var(--app-ink)]">
          Transmittal Header &amp; District Signatory
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Division Filipino Header
            </label>
            <input
              type="text"
              value={settings.divisionHeaderLine ?? ''}
              placeholder="e.g., TANGGAPAN NG MGA PAARALANG PANGSANGAY NG ..."
              onChange={(e) => onUpdateSettings((p) => ({ ...p, divisionHeaderLine: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              District
            </label>
            <input
              type="text"
              value={settings.districtName ?? ''}
              placeholder="Enter district name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, districtName: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Default School/Assignment
            </label>
            <input
              type="text"
              value={settings.transmittalSchoolLabel ?? ''}
              placeholder="Short school name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, transmittalSchoolLabel: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Certified Correct (District Supervisor)
            </label>
            <input
              type="text"
              value={settings.psdsName ?? ''}
              placeholder="Supervisor full name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, psdsName: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Supervisor Title
            </label>
            <input
              type="text"
              value={settings.psdsTitle ?? ''}
              placeholder="Supervisor title"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, psdsTitle: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
              Supervisor District Line
            </label>
            <input
              type="text"
              value={settings.psdsDistrict ?? ''}
              placeholder="e.g., District Name"
              onChange={(e) => onUpdateSettings((p) => ({ ...p, psdsDistrict: e.target.value }))}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none dark:focus:border-teal-400"
            />
          </div>
        </div>
      </div>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="space-y-6">
      {/* Administrator Password */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-surface-muted)] text-teal-700 dark:text-[#7fd4b8]">
            <Lock className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[var(--app-ink)]">
              Administrator Password
            </h2>
            <p className="mt-0.5 text-xs text-[var(--app-ink-secondary)]">
              Signed in as <span className="font-mono font-semibold text-[var(--app-ink)]">{adminUsername}</span>.
              Updating your password signs out any other active browser sessions automatically.
            </p>
          </div>
        </div>

        {adminConfiguredViaEnv ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-[#2c2516] dark:text-[#ebd090]">
            Your administrator password is currently managed by the <strong>ADMIN_PASSWORD</strong> secret in Settings → Secrets. Update that secret to change it.
          </div>
        ) : (
          <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="settings-current-pw"
                  className="block text-xs font-medium text-[var(--app-ink-secondary)]"
                >
                  Current Password
                </label>
                <div className="relative mt-1">
                  <input
                    id="settings-current-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    disabled={pwBusy}
                    placeholder="Enter current password"
                    className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] py-2 pr-9 pl-3 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]"
                  >
                    {showPasswords ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-new-pw"
                  className="block text-xs font-medium text-[var(--app-ink-secondary)]"
                >
                  New Password
                </label>
                <input
                  id="settings-new-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={pwBusy}
                  placeholder="At least 8 characters"
                  className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-confirm-pw"
                  className="block text-xs font-medium text-[var(--app-ink-secondary)]"
                >
                  Confirm New Password
                </label>
                <input
                  id="settings-confirm-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  disabled={pwBusy}
                  placeholder="Re-enter new password"
                  className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            {pwError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{pwError}</span>
              </div>
            )}
            {pwSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-2 text-xs text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                <span>{pwSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={pwBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {pwBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              Update Password
            </button>
          </form>
        )}

        {!adminConfiguredViaEnv && (
          <form
            onSubmit={(e) => void handleSaveSecurityQuestions(e)}
            className="mt-6 space-y-4 border-t border-[var(--app-border)] pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                <h3 className="text-sm font-semibold text-[var(--app-ink)]">
                  Password Recovery Security Questions
                </h3>
              </div>
              <span
                className={`text-xs font-semibold ${
                  hasSecurityQuestions
                    ? 'text-teal-700 dark:text-[#7fd4b8]'
                    : 'text-amber-700 dark:text-[#ebd090]'
                }`}
              >
                {hasSecurityQuestions ? 'Configured' : 'Not set yet'}
              </span>
            </div>
            <p className="text-xs text-[var(--app-ink-secondary)]">
              Used for the &ldquo;Forgot password?&rdquo; option on the sign-in screen. Saving updates both questions at once.
            </p>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]/50 p-3">
                <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                  Security Question 1
                </label>
                <select
                  value={sq1Choice}
                  onChange={(e) => setSq1Choice(e.target.value)}
                  disabled={sqBusy}
                  className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                >
                  {SECURITY_QUESTION_PRESETS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                  <option value="__custom__">Write my own question...</option>
                </select>
                {sq1Choice === '__custom__' && (
                  <input
                    type="text"
                    value={sq1Custom}
                    onChange={(e) => setSq1Custom(e.target.value)}
                    placeholder="Type custom question 1"
                    disabled={sqBusy}
                    className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                )}
                <input
                  type="text"
                  value={sq1Answer}
                  onChange={(e) => setSq1Answer(e.target.value)}
                  placeholder="Answer 1 (not case-sensitive)"
                  disabled={sqBusy}
                  className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]/50 p-3">
                <label className="block text-xs font-medium text-[var(--app-ink-secondary)]">
                  Security Question 2
                </label>
                <select
                  value={sq2Choice}
                  onChange={(e) => setSq2Choice(e.target.value)}
                  disabled={sqBusy}
                  className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                >
                  {SECURITY_QUESTION_PRESETS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                  <option value="__custom__">Write my own question...</option>
                </select>
                {sq2Choice === '__custom__' && (
                  <input
                    type="text"
                    value={sq2Custom}
                    onChange={(e) => setSq2Custom(e.target.value)}
                    placeholder="Type custom question 2"
                    disabled={sqBusy}
                    className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                )}
                <input
                  type="text"
                  value={sq2Answer}
                  onChange={(e) => setSq2Answer(e.target.value)}
                  placeholder="Answer 2 (not case-sensitive)"
                  disabled={sqBusy}
                  className="w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="max-w-xs">
              <label
                htmlFor="sq-confirm-pw"
                className="block text-xs font-medium text-[var(--app-ink-secondary)]"
              >
                Current Password (to confirm)
              </label>
              <input
                id="sq-confirm-pw"
                type="password"
                autoComplete="current-password"
                value={sqPassword}
                onChange={(e) => setSqPassword(e.target.value)}
                disabled={sqBusy}
                placeholder="Enter current password"
                className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none disabled:opacity-60"
              />
            </div>

            {sqError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{sqError}</span>
              </div>
            )}
            {sqSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-2 text-xs text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                <span>{sqSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={sqBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2 text-xs font-semibold text-[var(--app-ink)] hover:border-teal-600/50 hover:bg-[var(--app-surface-muted)] disabled:opacity-60"
            >
              {sqBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
              )}
              {hasSecurityQuestions ? 'Update Security Questions' : 'Save Security Questions'}
            </button>
          </form>
        )}
      </div>
        </div>
      )}
    </div>
  );
}
