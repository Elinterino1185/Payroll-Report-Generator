import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle } from '../../lib/firebase';
import {
  deleteSerialKey,
  generateSerialKeys,
  listSerialKeys,
  normalizeSchoolId,
  OWNER_ADMIN_EMAIL,
  reactivateSerialKey,
  revokeSerialKey,
  sanitizeSchoolName,
  SCHOOL_ID_MAX_LENGTH,
  SCHOOL_ID_REGEX,
  SCHOOL_NAME_MAX_LENGTH,
  SerialKeyRecord,
  SerialKeyStatus,
  updateSerialKeySchool,
} from '../../utils/serialLicense';
import { FirebaseErrorBoundary } from './FirebaseErrorBoundary';

interface LicensePortalModalProps {
  open: boolean;
  onClose: () => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function extractReadableError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error;
    }
  } catch {
    // not JSON
  }
  return raw || fallback;
}

export function LicensePortalContent({
  onClose,
  embedded = false,
}: {
  onClose: () => void;
  embedded?: boolean;
}) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);

  const [keys, setKeys] = useState<SerialKeyRecord[]>([]);
  const [countInput, setCountInput] = useState<string>('5');
  const [schoolNameInput, setSchoolNameInput] = useState('');
  const [schoolIdInput, setSchoolIdInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [newlyGenerated, setNewlyGenerated] = useState<{
    schoolName: string;
    schoolId: string;
    codes: string[];
  } | null>(null);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [editSchoolName, setEditSchoolName] = useState('');
  const [editSchoolId, setEditSchoolId] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | SerialKeyStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isOwner = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      (firebaseUser.email || '').toLowerCase() === OWNER_ADMIN_EMAIL
  );

  const refreshKeys = useCallback(async () => {
    if (!authReady || !isOwner) return;
    setLoading(true);
    try {
      const items = await listSerialKeys(250);
      setKeys(items);
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to load serial keys.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // plain string
      }
      setNotice({ type: 'err', text: msg });
    } finally {
      setLoading(false);
    }
  }, [authReady, isOwner]);

  useEffect(() => {
    if (authReady && isOwner) {
      void refreshKeys();
    } else {
      setKeys([]);
    }
  }, [authReady, isOwner, refreshKeys]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGenerate = async () => {
    const cleanSchoolName = sanitizeSchoolName(schoolNameInput);
    const cleanSchoolId = normalizeSchoolId(schoolIdInput);
    if (!cleanSchoolName) {
      setNotice({
        type: 'err',
        text: 'Please enter the School Name before generating serial keys.',
      });
      return;
    }
    if (!cleanSchoolId || !SCHOOL_ID_REGEX.test(cleanSchoolId)) {
      setNotice({
        type: 'err',
        text: 'Please enter a valid School ID (letters, numbers, or hyphens only).',
      });
      return;
    }
    const parsedCount = Number.parseInt(countInput.trim(), 10);
    if (!Number.isFinite(parsedCount) || parsedCount < 1 || parsedCount > 500) {
      setNotice({
        type: 'err',
        text: 'Please enter a valid quantity between 1 and 500.',
      });
      return;
    }
    setGenerating(true);
    setNotice(null);
    try {
      const created = await generateSerialKeys(
        parsedCount,
        cleanSchoolName,
        cleanSchoolId,
        noteInput
      );
      setNewlyGenerated({
        schoolName: cleanSchoolName,
        schoolId: cleanSchoolId,
        codes: created,
      });
      setSchoolNameInput('');
      setSchoolIdInput('');
      setNoteInput('');
      setNotice({
        type: 'ok',
        text: `Generated ${created.length} one-time Serial Number${created.length === 1 ? '' : 's'} for ${cleanSchoolName} (${cleanSchoolId}).`,
      });
      await refreshKeys();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Failed to generate serial keys.'),
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleStartEditSchool = (item: SerialKeyRecord) => {
    setEditingCode(item.code);
    setEditSchoolName(item.schoolName);
    setEditSchoolId(item.schoolId);
    setNotice(null);
  };

  const handleSaveEditSchool = async (code: string) => {
    const cleanSchoolName = sanitizeSchoolName(editSchoolName);
    const cleanSchoolId = normalizeSchoolId(editSchoolId);
    if (!cleanSchoolName) {
      setNotice({ type: 'err', text: 'School Name cannot be empty.' });
      return;
    }
    if (!cleanSchoolId || !SCHOOL_ID_REGEX.test(cleanSchoolId)) {
      setNotice({
        type: 'err',
        text: 'School ID must contain letters, numbers, or hyphens only.',
      });
      return;
    }
    setBusyCode(code);
    setNotice(null);
    try {
      await updateSerialKeySchool(code, cleanSchoolName, cleanSchoolId);
      setEditingCode(null);
      setNotice({
        type: 'ok',
        text: `Updated ${code} for ${cleanSchoolName} (${cleanSchoolId}).`,
      });
      await refreshKeys();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, `Failed to update school details for ${code}.`),
      });
    } finally {
      setBusyCode(null);
    }
  };

  const handleReactivate = async (code: string) => {
    setBusyCode(code);
    setNotice(null);
    try {
      await reactivateSerialKey(code);
      setNotice({
        type: 'ok',
        text: `Reactivated ${code} — it can now be used one time on a Windows installation.`,
      });
      await refreshKeys();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, `Failed to reactivate ${code}.`),
      });
    } finally {
      setBusyCode(null);
    }
  };

  const handleRevoke = async (code: string) => {
    setBusyCode(code);
    setNotice(null);
    try {
      await revokeSerialKey(code);
      setNotice({ type: 'ok', text: `Revoked ${code}.` });
      await refreshKeys();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, `Failed to revoke ${code}.`),
      });
    } finally {
      setBusyCode(null);
    }
  };

  const handleDelete = async (code: string) => {
    setBusyCode(code);
    setNotice(null);
    try {
      await deleteSerialKey(code);
      setConfirmDeleteCode(null);
      setNotice({ type: 'ok', text: `Deleted ${code}.` });
      await refreshKeys();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, `Failed to delete ${code}.`),
      });
    } finally {
      setBusyCode(null);
    }
  };

  const copyText = (text: string, labelKey: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedCode(labelKey);
      setTimeout(() => setCopiedCode((prev) => (prev === labelKey ? null : prev)), 1800);
    });
  };

  const counts = useMemo(() => {
    let available = 0;
    let used = 0;
    let revoked = 0;
    for (const k of keys) {
      if (k.status === 'available') available += 1;
      else if (k.status === 'used') used += 1;
      else revoked += 1;
    }
    return { all: keys.length, available, used, revoked };
  }, [keys]);

  const filteredKeys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return keys.filter((k) => {
      if (statusFilter !== 'all' && k.status !== statusFilter) return false;
      if (!q) return true;
      return (
        k.code.toLowerCase().includes(q) ||
        k.schoolName.toLowerCase().includes(q) ||
        k.schoolId.toLowerCase().includes(q) ||
        k.note.toLowerCase().includes(q) ||
        k.usedMachine.toLowerCase().includes(q)
      );
    });
  }, [keys, statusFilter, searchQuery]);

  return (
    <div
      className={
        embedded
          ? 'flex flex-col space-y-5'
          : 'flex max-h-[88vh] flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-xl'
      }
    >
      {/* Header */}
      {!embedded && (
        <div className="flex items-center justify-between gap-4 border-b border-[var(--app-border)] px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--app-ink)]">
                Owner Serial Key Generator &amp; Licensing
              </h2>
              <p className="text-xs text-[var(--app-ink-muted)]">
                Each Serial Number is locked to its School Name &amp; School ID and works once unless reactivated here.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close serial key portal"
            className="rounded-lg p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Body */}
      <div className={embedded ? 'space-y-5' : 'flex-1 overflow-y-auto p-6 space-y-5'}>
        {!authReady ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--app-ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking online license authentication...
          </div>
        ) : !firebaseUser ? (
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-8 text-center">
            <KeyRound className="mx-auto h-9 w-9 text-teal-700 dark:text-[#7fd4b8]" />
            <h3 className="mt-3 text-sm font-semibold text-[var(--app-ink)]">
              Owner Sign-In Required
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--app-ink-secondary)]">
              Sign in with the software owner Google account (<span className="font-mono">{OWNER_ADMIN_EMAIL}</span>) to generate new one-time Serial Numbers or reactivate used keys.
            </p>
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleSignIn()}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {authBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              Sign in with Google (Owner)
            </button>
            <p className="mt-3 text-[11px] text-[var(--app-ink-muted)]">
              Tip: If you are using the offline desktop window, open the web app URL in Chrome/Edge to sign in with Google if popups are restricted.
            </p>
          </div>
        ) : !isOwner ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center dark:border-amber-800 dark:bg-[#2c2516]">
            <ShieldAlert className="mx-auto h-8 w-8 text-amber-700 dark:text-[#ebd090]" />
            <h3 className="mt-2.5 text-sm font-semibold text-[var(--app-ink)]">
              Access Restricted to Software Owner
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--app-ink-secondary)]">
              You are signed in as <span className="font-semibold">{firebaseUser.email}</span>. Only{' '}
              <span className="font-mono">{OWNER_ADMIN_EMAIL}</span> can generate or reactivate installer Serial Numbers.
            </p>
            <button
              type="button"
              onClick={() => void logOut()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2 text-xs font-medium text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out &amp; Switch Account
            </button>
          </div>
        ) : (
          <>
            {/* Signed in status bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-[var(--app-ink-secondary)]">
                <CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                <span>
                  Owner verified: <strong className="text-[var(--app-ink)]">{firebaseUser.email}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => void logOut()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
              >
                <LogOut className="h-3 w-3" />
                Sign Out
              </button>
            </div>

            {notice && (
              <div
                className={`rounded-lg border px-4 py-2.5 text-xs break-words ${
                  notice.type === 'ok'
                    ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]'
                }`}
              >
                {notice.text}
              </div>
            )}

            {/* Generate Keys Box */}
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 p-4 space-y-3">
              <div className="text-xs font-semibold text-[var(--app-ink)]">
                Generate New One-Time Serial Numbers
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="sn-school-name-input"
                    className="block text-[11px] font-medium text-[var(--app-ink-muted)]"
                  >
                    School Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="sn-school-name-input"
                    type="text"
                    required
                    maxLength={SCHOOL_NAME_MAX_LENGTH}
                    value={schoolNameInput}
                    onChange={(e) => setSchoolNameInput(e.target.value)}
                    placeholder="Enter school name"
                    className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sn-school-id-input"
                    className="block text-[11px] font-medium text-[var(--app-ink-muted)]"
                  >
                    School ID <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="sn-school-id-input"
                    type="text"
                    required
                    maxLength={SCHOOL_ID_MAX_LENGTH}
                    value={schoolIdInput}
                    onChange={(e) => setSchoolIdInput(e.target.value)}
                    placeholder="e.g., 301982"
                    className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 font-mono text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="w-full sm:w-36">
                  <label
                    htmlFor="sn-qty-input"
                    className="block text-[11px] font-medium text-[var(--app-ink-muted)]"
                  >
                    Quantity (1–500)
                  </label>
                  <input
                    id="sn-qty-input"
                    type="number"
                    min={1}
                    max={500}
                    step={1}
                    value={countInput}
                    onChange={(e) => setCountInput(e.target.value)}
                    placeholder="e.g., 5"
                    className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="flex-1">
                  <label
                    htmlFor="sn-note-input"
                    className="block text-[11px] font-medium text-[var(--app-ink-muted)]"
                  >
                    Batch / Note (Optional)
                  </label>
                  <input
                    id="sn-note-input"
                    type="text"
                    maxLength={120}
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="e.g., District Batch 1 or PC Lab"
                    className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerate()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
                >
                  {generating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Generate Serial Keys
                </button>
              </div>

              {newlyGenerated && newlyGenerated.codes.length > 0 && (
                <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800 dark:bg-[#193028]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-teal-900 dark:text-[#b7e8d6]">
                      <span className="font-semibold">
                        Newly Generated Keys for {newlyGenerated.schoolName}
                      </span>{' '}
                      <span className="font-mono opacity-80">
                        (ID: {newlyGenerated.schoolId})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `School Name: ${newlyGenerated.schoolName}\nSchool ID: ${newlyGenerated.schoolId}\n${newlyGenerated.codes.join('\n')}`,
                          'batch'
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-teal-300 bg-white px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-700 dark:bg-[#142620] dark:text-[#7fd4b8]"
                    >
                      {copiedCode === 'batch' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedCode === 'batch' ? 'Copied All' : 'Copy Details & Keys'}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {newlyGenerated.codes.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => copyText(code, code)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-teal-300/80 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-[var(--app-ink)] hover:border-teal-600 dark:border-teal-700 dark:bg-[#11201b]"
                      >
                        <span>{code}</span>
                        {copiedCode === code ? (
                          <Check className="h-3 w-3 text-teal-600" />
                        ) : (
                          <Copy className="h-3 w-3 opacity-60" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${counts.all})` },
                    { id: 'available', label: `Available (${counts.available})` },
                    { id: 'used', label: `Used (${counts.used})` },
                    { id: 'revoked', label: `Revoked (${counts.revoked})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      statusFilter === tab.id
                        ? 'bg-teal-700 text-white dark:bg-teal-600'
                        : 'border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-52">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search key, school, ID, PC..."
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void refreshKeys()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {/* Keys Table */}
            <div className="overflow-x-auto rounded-xl border border-[var(--app-border)]">
              <table className="min-w-full divide-y divide-[var(--app-border)] text-xs">
                <thead className="bg-[var(--app-surface-muted)] text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--app-ink-muted)]">
                  <tr>
                    <th className="px-3.5 py-2.5">Serial Number</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">School &amp; ID</th>
                    <th className="px-3.5 py-2.5">Usage &amp; PC</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--app-border)] bg-[var(--app-surface)]">
                  {loading && keys.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[var(--app-ink-muted)]">
                        Loading serial keys...
                      </td>
                    </tr>
                  ) : filteredKeys.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[var(--app-ink-muted)]">
                        No serial keys found. Generate your first key above.
                      </td>
                    </tr>
                  ) : (
                    filteredKeys.map((item) => {
                      const isBusy = busyCode === item.code;
                      const isEditing = editingCode === item.code;
                      return (
                        <tr key={item.code} className="hover:bg-[var(--app-surface-muted)]/40">
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-[var(--app-ink)]">
                                {item.code}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(item.code, item.code)}
                                title="Copy Serial Number"
                                className="rounded p-1 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
                              >
                                {copiedCode === item.code ? (
                                  <Check className="h-3.5 w-3.5 text-teal-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {item.status === 'available' ? (
                              <span className="font-semibold text-teal-700 dark:text-[#7fd4b8]">
                                Available
                              </span>
                            ) : item.status === 'used' ? (
                              <span className="font-semibold text-amber-700 dark:text-[#ebd090]">
                                Used (Locked)
                              </span>
                            ) : (
                              <span className="font-semibold text-rose-700 dark:text-[#f0b4ba]">
                                Revoked
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-[var(--app-ink-secondary)]">
                            {isEditing ? (
                              <div className="space-y-1.5 min-w-[200px]">
                                <input
                                  type="text"
                                  maxLength={SCHOOL_NAME_MAX_LENGTH}
                                  value={editSchoolName}
                                  onChange={(e) => setEditSchoolName(e.target.value)}
                                  placeholder="School Name"
                                  className="w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                                />
                                <input
                                  type="text"
                                  maxLength={SCHOOL_ID_MAX_LENGTH}
                                  value={editSchoolId}
                                  onChange={(e) => setEditSchoolId(e.target.value)}
                                  placeholder="School ID"
                                  className="w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleSaveEditSchool(item.code)}
                                    className="rounded bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCode(null)}
                                    className="rounded border border-[var(--app-border)] px-2 py-0.5 text-[11px] text-[var(--app-ink-muted)]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div>
                                {item.schoolName && item.schoolId ? (
                                  <>
                                    <div className="font-medium text-[var(--app-ink)]">
                                      {item.schoolName}
                                    </div>
                                    <div className="font-mono text-[11px] text-[var(--app-ink-muted)]">
                                      ID: {item.schoolId}
                                      {item.note ? ` · ${item.note}` : ''}
                                    </div>
                                  </>
                                ) : (
                                  <div className="text-amber-700 dark:text-[#ebd090]">
                                    <span className="font-medium">Not assigned</span>
                                    {item.note ? (
                                      <span className="text-[var(--app-ink-muted)]"> · {item.note}</span>
                                    ) : null}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-[var(--app-ink-muted)] whitespace-nowrap">
                            <div>
                              Used {item.activationCount} time{item.activationCount === 1 ? '' : 's'}
                              {item.usedMachine ? ` · ${item.usedMachine}` : ''}
                            </div>
                            <div className="text-[11px]">
                              {item.usedAt ? `Last used ${formatDateTime(item.usedAt)}` : `Created ${formatDateTime(item.createdAt)}`}
                              {item.machineFingerprint ? (
                                <span
                                  title={`Hardware ID: ${item.machineFingerprint}`}
                                  className="ml-1.5 font-mono text-[10px] text-teal-700 dark:text-[#7fd4b8]"
                                >
                                  · PC #{item.machineFingerprint.slice(0, 8).toUpperCase()}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isEditing && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleStartEditSchool(item)}
                                  title="Assign or edit School Name & ID"
                                  className="rounded-md p-1 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:opacity-60"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {item.status !== 'available' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleReactivate(item.code)}
                                  title="Release current PC lock so this key can be activated on one new PC"
                                  className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3 w-3" />
                                  )}
                                  Reactivate
                                </button>
                              )}
                              {item.status !== 'revoked' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRevoke(item.code)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-amber-700 disabled:opacity-60"
                                >
                                  <Ban className="h-3 w-3" />
                                  Revoke
                                </button>
                              )}
                              {confirmDeleteCode === item.code ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDelete(item.code)}
                                    className="rounded-md bg-rose-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCode(null)}
                                    className="rounded-md border border-[var(--app-border)] px-2 py-1 text-[11px] text-[var(--app-ink-muted)]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteCode(item.code)}
                                  title="Delete key"
                                  className="rounded-md p-1 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-[#311c20]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function LicensePortalModal({ open, onClose }: LicensePortalModalProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-4xl">
        <FirebaseErrorBoundary>
          <LicensePortalContent onClose={onClose} />
        </FirebaseErrorBoundary>
      </div>
    </div>
  );
}
