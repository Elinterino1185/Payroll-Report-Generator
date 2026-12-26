import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  HelpCircle,
  Inbox,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle } from '../../lib/firebase';
import { OWNER_ADMIN_EMAIL } from '../../utils/serialLicense';
import {
  changeMotherPassword,
  fetchMotherAuthStatus,
  fetchMotherForgotQuestion,
  loginMotherAccount,
  logoutMotherAccount,
  resetMotherPasswordWithQuestion,
  setOnMotherUnauthorizedHandler,
  setupMotherAccount,
  updateMotherSecurityQuestion,
} from '../../utils/motherAuth';
import {
  deleteReleaseNote,
  deleteSupportQuery,
  isSafeScreenshotDataUrl,
  isSafeUpdateUrl,
  listAllReleaseNotes,
  listSupportQueries,
  publishReleaseNote,
  ReleaseNoteRecord,
  replyToSupportQuery,
  SupportQueryRecord,
  SupportQueryStatus,
  updateReleaseNote,
  updateSupportQueryStatus,
} from '../../utils/motherAdmin';
import { LicensePortalContent } from './LicensePortalModal';
import { FirebaseErrorBoundary } from './FirebaseErrorBoundary';

type MotherTab = 'inbox' | 'releases' | 'keys' | 'account';

interface MotherConsoleModalProps {
  open: boolean;
  initialTab?: MotherTab;
  appVersion?: string;
  onClose: () => void;
  onToast?: (msg: string) => void;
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
    // Plain error message
  }
  return raw || fallback;
}

function MotherConsoleContent({
  initialTab = 'inbox',
  appVersion = '1.0.2',
  onClose,
  onToast,
}: {
  initialTab: MotherTab;
  appVersion: string;
  onClose: () => void;
  onToast?: (msg: string) => void;
}) {
  // Layer 1: Separate Mother Administrator Account (server-side scrypt + custom security question)
  const [motherChecking, setMotherChecking] = useState(true);
  const [motherNeedsSetup, setMotherNeedsSetup] = useState(false);
  const [motherEnvConfigured, setMotherEnvConfigured] = useState(false);
  const [motherHasSQ, setMotherHasSQ] = useState(false);
  const [motherAuthenticated, setMotherAuthenticated] = useState(false);
  const [motherUsername, setMotherUsername] = useState('');
  const [motherAuthBusy, setMotherAuthBusy] = useState(false);
  const [motherAuthError, setMotherAuthError] = useState<string | null>(null);
  const [motherView, setMotherView] = useState<'login' | 'forgot'>('login');
  const [setupUser, setSetupUser] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupPassConfirm, setSetupPassConfirm] = useState('');
  const [setupQuestion, setSetupQuestion] = useState('');
  const [setupAnswer, setSetupAnswer] = useState('');
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [forgotUser, setForgotUser] = useState('');
  const [forgotQuestion, setForgotQuestion] = useState<string | null>(null);
  const [forgotAnswer, setForgotAnswer] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotNewPassConfirm, setForgotNewPassConfirm] = useState('');

  // Account management state (inside Mother Account tab)
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwNewConfirm, setPwNewConfirm] = useState('');
  const [sqCurrentPass, setSqCurrentPass] = useState('');
  const [sqNewQuestion, setSqNewQuestion] = useState('');
  const [sqNewAnswer, setSqNewAnswer] = useState('');
  const [acctBusy, setAcctBusy] = useState(false);

  // Layer 2: Firebase Google Auth (for shared cloud Firestore access)
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<MotherTab>(initialTab);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Support Queries state
  const [queries, setQueries] = useState<SupportQueryRecord[]>([]);
  const [queriesLoading, setQueriesLoading] = useState(false);
  const [queryFilter, setQueryFilter] = useState<'all' | SupportQueryStatus>('all');
  const [querySearch, setQuerySearch] = useState('');
  const [selectedQueryId, setSelectedQueryId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [zoomedScreenshot, setZoomedScreenshot] = useState<{ src: string; name: string } | null>(
    null
  );

  // Release Notes state
  const [releases, setReleases] = useState<ReleaseNoteRecord[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(false);
  const [editingReleaseId, setEditingReleaseId] = useState<string | null>(null);
  const [relVersion, setRelVersion] = useState(appVersion);
  const [relTitle, setRelTitle] = useState('');
  const [relSummary, setRelSummary] = useState('');
  const [relHighlights, setRelHighlights] = useState('');
  const [relUpdateUrl, setRelUpdateUrl] = useState('');
  const [relActive, setRelActive] = useState(true);
  const [relBusy, setRelBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setOnMotherUnauthorizedHandler(() => {
      if (!active) return;
      setMotherAuthenticated(false);
      setMotherUsername('');
    });
    fetchMotherAuthStatus()
      .then((status) => {
        if (!active) return;
        setMotherNeedsSetup(status.needsSetup);
        setMotherEnvConfigured(status.configuredViaEnv);
        setMotherHasSQ(status.hasSecurityQuestion);
        setMotherAuthenticated(status.authenticated);
        setMotherUsername(status.username || '');
      })
      .catch(() => {
        if (!active) return;
        setMotherAuthenticated(false);
      })
      .finally(() => {
        if (active) setMotherChecking(false);
      });
    return () => {
      active = false;
      setOnMotherUnauthorizedHandler(null);
    };
  }, []);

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

  const handleMotherSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setMotherAuthError(null);
    if (setupPass !== setupPassConfirm) {
      setMotherAuthError('Passwords do not match.');
      return;
    }
    setMotherAuthBusy(true);
    try {
      const res = await setupMotherAccount(setupUser, setupPass, setupQuestion, setupAnswer);
      setMotherNeedsSetup(false);
      setMotherEnvConfigured(res.configuredViaEnv);
      setMotherHasSQ(res.hasSecurityQuestion);
      setMotherAuthenticated(true);
      setMotherUsername(res.username);
      setSetupPass('');
      setSetupPassConfirm('');
      setSetupAnswer('');
      onToast?.('Mother Administrator account created');
    } catch (err) {
      setMotherAuthError(
        err instanceof Error ? err.message : 'Unable to create Mother Administrator account.'
      );
    } finally {
      setMotherAuthBusy(false);
    }
  };

  const handleMotherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMotherAuthError(null);
    setMotherAuthBusy(true);
    try {
      const res = await loginMotherAccount(loginUser, loginPass);
      setMotherEnvConfigured(res.configuredViaEnv);
      setMotherHasSQ(res.hasSecurityQuestion);
      setMotherAuthenticated(true);
      setMotherUsername(res.username);
      setLoginPass('');
    } catch (err) {
      setMotherAuthError(
        err instanceof Error ? err.message : 'Invalid Mother Administrator username or password.'
      );
    } finally {
      setMotherAuthBusy(false);
    }
  };

  const handleLookupForgotQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setMotherAuthError(null);
    setMotherAuthBusy(true);
    try {
      const res = await fetchMotherForgotQuestion(forgotUser);
      setForgotUser(res.username);
      setForgotQuestion(res.question);
    } catch (err) {
      setMotherAuthError(
        err instanceof Error ? err.message : 'Could not load your nominated security question.'
      );
    } finally {
      setMotherAuthBusy(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setMotherAuthError(null);
    if (forgotNewPass !== forgotNewPassConfirm) {
      setMotherAuthError('New passwords do not match.');
      return;
    }
    setMotherAuthBusy(true);
    try {
      const res = await resetMotherPasswordWithQuestion(
        forgotUser,
        forgotAnswer,
        forgotNewPass
      );
      setMotherAuthenticated(true);
      setMotherUsername(res.username);
      setMotherHasSQ(res.hasSecurityQuestion);
      setMotherView('login');
      setForgotQuestion(null);
      setForgotAnswer('');
      setForgotNewPass('');
      setForgotNewPassConfirm('');
      onToast?.('Mother Administrator password reset');
    } catch (err) {
      setMotherAuthError(
        err instanceof Error ? err.message : 'Could not reset password.'
      );
    } finally {
      setMotherAuthBusy(false);
    }
  };

  const handleLockAll = async () => {
    await logoutMotherAccount();
    setMotherAuthenticated(false);
    setMotherUsername('');
    setNotice(null);
    if (firebaseUser) {
      await logOut().catch(() => {});
    }
  };

  const handleUpdateMotherPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (pwNew !== pwNewConfirm) {
      setNotice({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    setAcctBusy(true);
    try {
      const res = await changeMotherPassword(pwCurrent, pwNew);
      setPwCurrent('');
      setPwNew('');
      setPwNewConfirm('');
      setNotice({ type: 'ok', text: res.message });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update password.',
      });
    } finally {
      setAcctBusy(false);
    }
  };

  const handleUpdateMotherSQ = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setAcctBusy(true);
    try {
      const res = await updateMotherSecurityQuestion(
        sqCurrentPass,
        sqNewQuestion,
        sqNewAnswer
      );
      setMotherHasSQ(res.hasSecurityQuestion);
      setSqCurrentPass('');
      setSqNewQuestion('');
      setSqNewAnswer('');
      setNotice({ type: 'ok', text: res.message });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update security question.',
      });
    } finally {
      setAcctBusy(false);
    }
  };

  const refreshInbox = useCallback(async () => {
    if (!authReady || !isOwner) return;
    setQueriesLoading(true);
    try {
      const list = await listSupportQueries(100);
      setQueries(list);
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to load developer inquiries.'),
      });
    } finally {
      setQueriesLoading(false);
    }
  }, [authReady, isOwner]);

  const refreshReleases = useCallback(async () => {
    if (!authReady || !isOwner) return;
    setReleasesLoading(true);
    try {
      const list = await listAllReleaseNotes(50);
      setReleases(list);
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to load release notes.'),
      });
    } finally {
      setReleasesLoading(false);
    }
  }, [authReady, isOwner]);

  useEffect(() => {
    if (authReady && isOwner) {
      void refreshInbox();
      void refreshReleases();
    } else {
      setQueries([]);
      setReleases([]);
    }
  }, [authReady, isOwner, refreshInbox, refreshReleases]);

  const openCount = useMemo(
    () => queries.filter((q) => q.status === 'open').length,
    [queries]
  );

  const filteredQueries = useMemo(() => {
    const q = querySearch.trim().toLowerCase();
    return queries.filter((item) => {
      if (queryFilter !== 'all' && item.status !== queryFilter) return false;
      if (!q) return true;
      return (
        item.subject.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.senderName.toLowerCase().includes(q) ||
        item.senderEmail.toLowerCase().includes(q) ||
        item.schoolName.toLowerCase().includes(q)
      );
    });
  }, [queries, queryFilter, querySearch]);

  const selectedQuery = useMemo(
    () => queries.find((q) => q.queryId === selectedQueryId) || null,
    [queries, selectedQueryId]
  );

  const handleSelectQuery = (item: SupportQueryRecord) => {
    setSelectedQueryId(item.queryId);
    setReplyDraft(item.ownerReply || '');
    setNotice(null);
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this host';
        setNotice({
          type: 'err',
          text: window.desktopApp?.isDesktop
            ? 'Please install the latest desktop update so Google Sign-In uses the built-in desktop verification flow.'
            : `This address (${host}) is not authorized for Google Sign-In yet. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`,
        });
      } else if (code === 'auth/popup-blocked') {
        setNotice({
          type: 'err',
          text: 'The Google sign-in window was blocked. Please allow pop-ups and try again.',
        });
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setNotice({
          type: 'err',
          text: 'Google sign-in was cancelled before finishing. Click Verify with Google to try again.',
        });
      } else {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.',
        });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSendReply = async (nextStatus: SupportQueryStatus = 'replied') => {
    if (!selectedQuery) return;
    setReplyBusy(true);
    setNotice(null);
    try {
      await replyToSupportQuery(selectedQuery, replyDraft, nextStatus);
      setNotice({
        type: 'ok',
        text: `Reply saved and delivered to ${selectedQuery.senderName || 'the user'}'s Contact Developer inbox.`,
      });
      onToast?.('Developer reply sent');
      await refreshInbox();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to send reply.'),
      });
    } finally {
      setReplyBusy(false);
    }
  };

  const handleChangeQueryStatus = async (
    item: SupportQueryRecord,
    nextStatus: SupportQueryStatus
  ) => {
    setReplyBusy(true);
    setNotice(null);
    try {
      await updateSupportQueryStatus(item, nextStatus);
      setNotice({ type: 'ok', text: `Marked inquiry as ${nextStatus}.` });
      await refreshInbox();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to update inquiry status.'),
      });
    } finally {
      setReplyBusy(false);
    }
  };

  const handleDeleteQuery = async (item: SupportQueryRecord) => {
    setReplyBusy(true);
    setNotice(null);
    try {
      await deleteSupportQuery(item);
      if (selectedQueryId === item.queryId) setSelectedQueryId(null);
      setNotice({ type: 'ok', text: 'Inquiry deleted.' });
      await refreshInbox();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to delete inquiry.'),
      });
    } finally {
      setReplyBusy(false);
    }
  };

  const resetReleaseForm = () => {
    setEditingReleaseId(null);
    setRelVersion(appVersion);
    setRelTitle('');
    setRelSummary('');
    setRelHighlights('');
    setRelUpdateUrl('');
    setRelActive(true);
  };

  const handleStartEditRelease = (item: ReleaseNoteRecord) => {
    setEditingReleaseId(item.id);
    setRelVersion(item.version);
    setRelTitle(item.title);
    setRelSummary(item.summary);
    setRelHighlights(item.highlights.join('\n'));
    setRelUpdateUrl(item.updateUrl || '');
    setRelActive(item.active);
    setNotice(null);
  };

  const handleSaveRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!isSafeUpdateUrl(relUpdateUrl)) {
      setNotice({
        type: 'err',
        text: 'Update URL must start with https:// or http:// (or leave it blank).',
      });
      return;
    }
    setRelBusy(true);
    try {
      const payload = {
        version: relVersion,
        title: relTitle,
        summary: relSummary,
        highlights: relHighlights.split('\n'),
        updateUrl: relUpdateUrl,
        active: relActive,
      };
      if (editingReleaseId) {
        await updateReleaseNote(editingReleaseId, payload);
        setNotice({ type: 'ok', text: `Updated release notes for v${relVersion.trim()}.` });
      } else {
        await publishReleaseNote(payload);
        setNotice({
          type: 'ok',
          text: `Published release notes for v${relVersion.trim()}${relActive ? ' — online users will see the pop-up on next login.' : ' (saved as draft).'}.`,
        });
      }
      resetReleaseForm();
      await refreshReleases();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to save release notes.'),
      });
    } finally {
      setRelBusy(false);
    }
  };

  const handleToggleReleaseActive = async (item: ReleaseNoteRecord) => {
    setRelBusy(true);
    setNotice(null);
    try {
      await updateReleaseNote(item.id, {
        version: item.version,
        title: item.title,
        summary: item.summary,
        highlights: item.highlights,
        updateUrl: item.updateUrl,
        active: !item.active,
      });
      setNotice({
        type: 'ok',
        text: !item.active
          ? `Activated v${item.version} pop-up for online users.`
          : `Archived v${item.version} (pop-up hidden).`,
      });
      await refreshReleases();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to update release note visibility.'),
      });
    } finally {
      setRelBusy(false);
    }
  };

  const handleDeleteRelease = async (id: string) => {
    setRelBusy(true);
    setNotice(null);
    try {
      await deleteReleaseNote(id);
      if (editingReleaseId === id) resetReleaseForm();
      setNotice({ type: 'ok', text: 'Release note deleted.' });
      await refreshReleases();
    } catch (err) {
      setNotice({
        type: 'err',
        text: extractReadableError(err, 'Unable to delete release note.'),
      });
    } finally {
      setRelBusy(false);
    }
  };

  return (
    <div className="flex max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-[var(--app-sidebar-border)] bg-[var(--app-sidebar)] px-6 py-4 text-[#f2f7f4]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2e6b59] text-[#eef7f3]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#f2f7f4]">
              Mother Software Administrator Console
            </h2>
            <p className="text-xs text-[var(--app-sidebar-muted)]">
              Owner-only control center for inquiries, release notes pop-ups, and school serial keys
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mother console"
          className="rounded-lg p-1.5 text-[var(--app-sidebar-muted)] hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {motherChecking ? (
          <div className="flex items-center justify-center gap-2 py-14 text-xs text-[var(--app-ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking Mother Administrator account...
          </div>
        ) : !motherAuthenticated && motherNeedsSetup ? (
          <form
            onSubmit={(e) => void handleMotherSetup(e)}
            className="mx-auto max-w-lg space-y-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-6"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white dark:bg-teal-600">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--app-ink)]">
                  Set Up Separate Mother Administrator Account
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                  Create a dedicated owner login (separate from school accounts) and nominate your own custom security question for password recovery. Passwords and answers are securely hashed on the server.
                </p>
              </div>
            </div>

            {motherAuthError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                {motherAuthError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                  Mother Admin Username
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={setupUser}
                  onChange={(e) => setSetupUser(e.target.value)}
                  placeholder="e.g. Elinterino"
                  className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                    Password (min. 8 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={setupPass}
                    onChange={(e) => setSetupPass(e.target.value)}
                    placeholder="Enter strong password"
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={setupPassConfirm}
                    onChange={(e) => setSetupPassConfirm(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--app-ink)]">
                  <HelpCircle className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                  Nominate Your Security Question
                </div>
                <p className="text-[11px] text-[var(--app-ink-muted)]">
                  Write any personal question only you know the answer to. You will use it if you ever need to reset your Mother Administrator password.
                </p>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                    Your Nominated Question
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={160}
                    value={setupQuestion}
                    onChange={(e) => setSetupQuestion(e.target.value)}
                    placeholder="Type your own custom security question..."
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                    Secret Answer
                  </label>
                  <input
                    type="password"
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="off"
                    value={setupAnswer}
                    onChange={(e) => setSetupAnswer(e.target.value)}
                    placeholder="Case-insensitive answer"
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={motherAuthBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {motherAuthBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Create Mother Administrator Account
            </button>
          </form>
        ) : !motherAuthenticated ? (
          motherView === 'forgot' ? (
            <div className="mx-auto max-w-md space-y-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
                  <HelpCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--app-ink)]">
                    Recover Mother Account Password
                  </h3>
                  <p className="mt-1 text-xs text-[var(--app-ink-secondary)]">
                    Answer your nominated security question to set a new password.
                  </p>
                </div>
              </div>

              {motherAuthError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                  {motherAuthError}
                </div>
              )}

              {!forgotQuestion ? (
                <form onSubmit={(e) => void handleLookupForgotQuestion(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                      Mother Admin Username
                    </label>
                    <input
                      type="text"
                      required
                      value={forgotUser}
                      onChange={(e) => setForgotUser(e.target.value)}
                      placeholder="Enter your Mother Admin username"
                      className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={motherAuthBusy}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
                  >
                    {motherAuthBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Load Security Question
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleForgotReset(e)} className="space-y-3">
                  <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--app-ink-muted)]">
                      Nominated Security Question
                    </div>
                    <div className="mt-1 text-xs font-medium text-[var(--app-ink)]">
                      {forgotQuestion}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                      Your Answer
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="off"
                      value={forgotAnswer}
                      onChange={(e) => setForgotAnswer(e.target.value)}
                      placeholder="Enter your secret answer"
                      className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                        New Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={forgotNewPass}
                        onChange={(e) => setForgotNewPass(e.target.value)}
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={forgotNewPassConfirm}
                        onChange={(e) => setForgotNewPassConfirm(e.target.value)}
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={motherAuthBusy}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
                  >
                    {motherAuthBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Verify &amp; Reset Password
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMotherView('login');
                  setForgotQuestion(null);
                  setMotherAuthError(null);
                }}
                className="w-full text-center text-xs font-medium text-teal-700 hover:underline dark:text-[#7fd4b8]"
              >
                Back to Mother Account Sign-In
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleMotherLogin(e)}
              className="mx-auto max-w-md space-y-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-6"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white dark:bg-teal-600">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--app-ink)]">
                    Mother Administrator Sign-In
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                    Sign in with your separate Mother Software username and password. Secondary school accounts cannot unlock this console.
                  </p>
                </div>
              </div>

              {motherAuthError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                  {motherAuthError}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={loginUser}
                    onChange={(e) => setLoginUser(e.target.value)}
                    placeholder="Mother Admin username"
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--app-ink)]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    placeholder="Mother Admin password"
                    className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={motherAuthBusy}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {motherAuthBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Unlock Mother Console
              </button>

              {!motherEnvConfigured && (
                <button
                  type="button"
                  onClick={() => {
                    setForgotUser(loginUser);
                    setForgotQuestion(null);
                    setMotherAuthError(null);
                    setMotherView('forgot');
                  }}
                  className="w-full text-center text-xs font-medium text-teal-700 hover:underline dark:text-[#7fd4b8]"
                >
                  Forgot Password? Use Nominated Security Question
                </button>
              )}
            </form>
          )
        ) : !authReady ? (
          <div className="flex items-center justify-center gap-2 py-14 text-xs text-[var(--app-ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying cloud owner session...
          </div>
        ) : !firebaseUser ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-[var(--app-ink-secondary)]">
                <CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                <span>
                  Mother Account unlocked:{' '}
                  <strong className="font-mono text-[var(--app-ink)]">{motherUsername}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleLockAll()}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
              >
                <LogOut className="h-3 w-3" />
                Lock Console
              </button>
            </div>
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-8 text-center">
              <ShieldCheck className="mx-auto h-10 w-10 text-teal-700 dark:text-[#7fd4b8]" />
              <h3 className="mt-3 text-sm font-semibold text-[var(--app-ink)]">
                Step 2: Verify Cloud Owner Account
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                Your Mother Account is unlocked. Verify with your owner Google account (
                <span className="font-mono">{OWNER_ADMIN_EMAIL}</span>) to sync Contact Developer inquiries, publish release notes pop-ups, and manage serial keys securely across all installations.
              </p>
              {notice && (
                <div className="mx-auto mt-4 max-w-md rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                  {notice.text}
                </div>
              )}
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {authBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Verify with Google ({OWNER_ADMIN_EMAIL})
              </button>
            </div>
          </div>
        ) : !isOwner ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-7 text-center dark:border-amber-800 dark:bg-[#2c2516]">
            <ShieldAlert className="mx-auto h-9 w-9 text-amber-700 dark:text-[#ebd090]" />
            <h3 className="mt-2.5 text-sm font-semibold text-[var(--app-ink)]">
              Secondary Installation — Cloud Access Restricted
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--app-ink-secondary)]">
              You are signed in to Google as <span className="font-semibold">{firebaseUser.email}</span>. Cloud Developer Inbox, Release Notes, and Serial Keys require the verified owner Google account (<span className="font-mono">{OWNER_ADMIN_EMAIL}</span>).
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
            {/* Verified owner bar + tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[var(--app-ink-secondary)]">
                <CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                <span>
                  Mother Admin:{' '}
                  <strong className="font-mono text-[var(--app-ink)]">{motherUsername}</strong>
                  {' · '}Cloud verified:{' '}
                  <strong className="text-[var(--app-ink)]">{firebaseUser.email}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleLockAll()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
              >
                <LogOut className="h-3 w-3" />
                Lock Console
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--app-border)] pb-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('inbox');
                  setNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'inbox'
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <Inbox className="h-3.5 w-3.5" />
                Developer Inbox
                {openCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {openCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('releases');
                  setNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'releases'
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Release Notes &amp; Updates
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('keys');
                  setNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'keys'
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Serial Keys &amp; Licensing
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('account');
                  setNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'account'
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                }`}
              >
                <UserCog className="h-3.5 w-3.5" />
                Mother Account
              </button>
            </div>

            {notice && activeTab !== 'keys' && (
              <div
                className={`rounded-lg border px-4 py-2.5 text-xs ${
                  notice.type === 'ok'
                    ? 'border-teal-200 bg-teal-50/80 text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]'
                }`}
              >
                {notice.text}
              </div>
            )}

            {/* Tab 1: Developer Inbox */}
            {activeTab === 'inbox' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['all', 'open', 'replied', 'closed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setQueryFilter(st)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                          queryFilter === st
                            ? 'bg-teal-700 text-white dark:bg-teal-600'
                            : 'border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
                      <input
                        type="text"
                        value={querySearch}
                        onChange={(e) => setQuerySearch(e.target.value)}
                        placeholder="Search inquiries..."
                        className="w-48 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={queriesLoading}
                      onClick={() => void refreshInbox()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)] disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${queriesLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* List */}
                  <div className="max-h-[420px] overflow-y-auto rounded-xl border border-[var(--app-border)] lg:col-span-5 divide-y divide-[var(--app-border)]">
                    {queriesLoading && queries.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[var(--app-ink-muted)]">
                        Loading inquiries...
                      </div>
                    ) : filteredQueries.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[var(--app-ink-muted)]">
                        No Contact Developer inquiries found.
                      </div>
                    ) : (
                      filteredQueries.map((item) => {
                        const isSelected = selectedQueryId === item.queryId;
                        return (
                          <button
                            key={item.queryId}
                            type="button"
                            onClick={() => handleSelectQuery(item)}
                            className={`w-full px-3.5 py-3 text-left transition-colors ${
                              isSelected
                                ? 'bg-teal-50/90 dark:bg-[#193028]'
                                : 'bg-[var(--app-surface)] hover:bg-[var(--app-surface-muted)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-[11px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                                {item.category}
                              </span>
                              <span
                                className={`shrink-0 text-[10px] font-semibold uppercase ${
                                  item.status === 'open'
                                    ? 'text-amber-700 dark:text-[#ebd090]'
                                    : item.status === 'replied'
                                    ? 'text-teal-700 dark:text-[#7fd4b8]'
                                    : 'text-[var(--app-ink-muted)]'
                                }`}
                              >
                                {item.status}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-xs font-semibold text-[var(--app-ink)]">
                              {item.subject || item.message.slice(0, 60)}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-[var(--app-ink-muted)]">
                              {item.senderName || 'Secondary User'}
                              {item.schoolName ? ` · ${item.schoolName}` : ''}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-[var(--app-ink-muted)]">
                              <span>{formatDateTime(item.createdAt)}</span>
                              {item.screenshotDataUrl && (
                                <span className="inline-flex items-center gap-0.5 text-teal-700 dark:text-[#7fd4b8]">
                                  <Paperclip className="h-2.5 w-2.5" />
                                  Image
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Detail & Reply */}
                  <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 p-4 lg:col-span-7">
                    {!selectedQuery ? (
                      <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center text-xs text-[var(--app-ink-muted)]">
                        <Inbox className="mb-2 h-8 w-8 opacity-40" />
                        Select an inquiry on the left to read the full message and send a direct reply.
                      </div>
                    ) : (
                      <div className="space-y-3 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--app-border)] pb-3">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                              {selectedQuery.category} · v{selectedQuery.appVersion || '—'}
                            </div>
                            <h3 className="text-sm font-bold text-[var(--app-ink)]">
                              {selectedQuery.subject || '(No subject)'}
                            </h3>
                            <div className="mt-0.5 text-[11px] text-[var(--app-ink-secondary)]">
                              From <strong>{selectedQuery.senderName || 'Anonymous'}</strong>
                              {selectedQuery.senderEmail ? ` (${selectedQuery.senderEmail})` : ''}
                              {selectedQuery.schoolName ? ` · ${selectedQuery.schoolName}` : ''}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {selectedQuery.status !== 'closed' && (
                              <button
                                type="button"
                                disabled={replyBusy}
                                onClick={() => void handleChangeQueryStatus(selectedQuery, 'closed')}
                                className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
                              >
                                Close
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={replyBusy}
                              onClick={() => void handleDeleteQuery(selectedQuery)}
                              title="Delete inquiry"
                              className="rounded-md p-1.5 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-[#311c20]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 whitespace-pre-wrap leading-relaxed text-[var(--app-ink)]">
                          {selectedQuery.message}
                        </div>

                        {selectedQuery.screenshotDataUrl &&
                          isSafeScreenshotDataUrl(selectedQuery.screenshotDataUrl) && (
                            <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--app-ink-secondary)]">
                                  <Paperclip className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                                  {selectedQuery.screenshotName || 'Attached screenshot'}
                                </span>
                                <a
                                  href={selectedQuery.screenshotDataUrl}
                                  download={selectedQuery.screenshotName || 'screenshot.jpg'}
                                  className="inline-flex items-center gap-1 rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1 text-[10.5px] font-medium text-[var(--app-ink)] hover:border-teal-600/50"
                                >
                                  <Download className="h-3 w-3" />
                                  Download
                                </a>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomedScreenshot({
                                    src: selectedQuery.screenshotDataUrl || '',
                                    name: selectedQuery.screenshotName || 'Attached screenshot',
                                  })
                                }
                                className="group block w-full overflow-hidden rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)]/60"
                              >
                                <img
                                  src={selectedQuery.screenshotDataUrl}
                                  alt={selectedQuery.screenshotName || 'Attached screenshot'}
                                  className="max-h-56 w-full object-contain transition-transform group-hover:scale-[1.01]"
                                />
                              </button>
                            </div>
                          )}

                        <div>
                          <label
                            htmlFor="mother-reply-box"
                            className="block text-[11px] font-semibold text-[var(--app-ink-secondary)]"
                          >
                            Direct Developer Reply (appears in the user&apos;s Contact Developer box)
                          </label>
                          <textarea
                            id="mother-reply-box"
                            rows={4}
                            maxLength={3000}
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Write your response or instructions..."
                            className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs leading-relaxed text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[var(--app-ink-muted)]">
                            {selectedQuery.repliedAt
                              ? `Last replied ${formatDateTime(selectedQuery.repliedAt)}`
                              : 'Not replied yet'}
                          </span>
                          <div className="flex items-center gap-2">
                            {selectedQuery.senderEmail && (
                              <a
                                href={`mailto:${encodeURIComponent(
                                  selectedQuery.senderEmail
                                )}?subject=${encodeURIComponent(
                                  `Re: ${selectedQuery.subject || selectedQuery.category}`
                                )}&body=${encodeURIComponent(replyDraft)}`}
                                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink-secondary)] hover:text-[var(--app-ink)]"
                              >
                                Also Email User
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={replyBusy || !replyDraft.trim()}
                              onClick={() => void handleSendReply('replied')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                            >
                              {replyBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              Send Direct Reply
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Release Notes & Updates */}
            {activeTab === 'releases' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleSaveRelease}
                  className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 p-4 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--app-ink)]">
                      {editingReleaseId ? 'Edit Release Note' : 'Publish New Release Note / Update Pop-Up'}
                    </div>
                    {editingReleaseId && (
                      <button
                        type="button"
                        onClick={resetReleaseForm}
                        className="text-[11px] font-medium text-[var(--app-ink-muted)] hover:underline"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Version
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={32}
                        value={relVersion}
                        onChange={(e) => setRelVersion(e.target.value)}
                        placeholder="e.g., 1.0.3"
                        className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 font-mono text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Title
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={relTitle}
                        onChange={(e) => setRelTitle(e.target.value)}
                        placeholder="e.g., New Themes, Employee Photos & Support Inbox"
                        className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                      Summary
                    </label>
                    <textarea
                      rows={2}
                      required
                      maxLength={600}
                      value={relSummary}
                      onChange={(e) => setRelSummary(e.target.value)}
                      placeholder="Short plain-language overview shown in the login pop-up..."
                      className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                      Highlights (one bullet per line, up to 12)
                    </label>
                    <textarea
                      rows={3}
                      value={relHighlights}
                      onChange={(e) => setRelHighlights(e.target.value)}
                      placeholder={'Added 6 eye-comfort themes in School Settings\nAdded employee photo placeholders on worksheets\nAdded direct replies in Contact Developer'}
                      className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-[var(--app-ink-secondary)]">
                        Optional Update / Download Link (https://)
                      </label>
                      <input
                        type="url"
                        maxLength={300}
                        value={relUpdateUrl}
                        onChange={(e) => setRelUpdateUrl(e.target.value)}
                        placeholder="https://github.com/..."
                        className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-[11px] font-medium text-[var(--app-ink)]">
                      <input
                        type="checkbox"
                        checked={relActive}
                        onChange={(e) => setRelActive(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-teal-700"
                      />
                      Show pop-up online
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={relBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-[#f3faf7] hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      {relBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {editingReleaseId ? 'Save Changes' : 'Publish Release Note'}
                    </button>
                  </div>
                </form>

                {/* Existing release notes list */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--app-ink)]">
                      Published &amp; Draft Updates ({releases.length})
                    </span>
                    <button
                      type="button"
                      disabled={releasesLoading}
                      onClick={() => void refreshReleases()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs font-medium text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)]"
                    >
                      <RefreshCw className={`h-3 w-3 ${releasesLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>

                  {releases.length === 0 ? (
                    <div className="rounded-xl border border-[var(--app-border)] p-6 text-center text-xs text-[var(--app-ink-muted)]">
                      No release notes published yet. Publish your first update above to show a pop-up after users log in online.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {releases.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-teal-700 dark:text-[#7fd4b8]">
                                v{item.version}
                              </span>
                              <span className="font-semibold text-[var(--app-ink)]">
                                {item.title}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  item.active
                                    ? 'bg-teal-100 text-teal-800 dark:bg-[#193028] dark:text-[#7fd4b8]'
                                    : 'bg-[var(--app-surface-muted)] text-[var(--app-ink-muted)]'
                                }`}
                              >
                                {item.active ? 'Live Pop-Up' : 'Draft / Hidden'}
                              </span>
                            </div>
                            <p className="mt-1 text-[var(--app-ink-secondary)]">{item.summary}</p>
                            <div className="mt-1 text-[10.5px] text-[var(--app-ink-muted)]">
                              Updated {formatDateTime(item.updatedAt || item.createdAt)} ·{' '}
                              {item.highlights.length} highlight{item.highlights.length === 1 ? '' : 's'}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={relBusy}
                              onClick={() => void handleToggleReleaseActive(item)}
                              className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink)] hover:border-teal-600/50"
                            >
                              {item.active ? 'Hide' : 'Set Live'}
                            </button>
                            <button
                              type="button"
                              disabled={relBusy}
                              onClick={() => handleStartEditRelease(item)}
                              title="Edit release note"
                              className="rounded-md p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={relBusy}
                              onClick={() => void handleDeleteRelease(item.id)}
                              title="Delete release note"
                              className="rounded-md p-1.5 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-[#311c20]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Serial Keys (reuses existing LicensePortalContent cleanly) */}
            {activeTab === 'keys' && (
              <LicensePortalContent onClose={onClose} embedded />
            )}

            {/* Tab 4: Separate Mother Account Security Settings */}
            {activeTab === 'account' && (
              <div className="grid gap-5 md:grid-cols-2">
                <form
                  onSubmit={(e) => void handleUpdateMotherPassword(e)}
                  className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-5"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--app-ink)]">
                    <Lock className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                    Change Mother Password
                  </div>
                  <p className="text-[11px] text-[var(--app-ink-muted)]">
                    Signed in as <strong className="font-mono text-[var(--app-ink)]">{motherUsername}</strong>.
                    {motherEnvConfigured
                      ? ' Managed via the MOTHER_ADMIN_PASSWORD server secret.'
                      : ' Updating your password signs out other active Mother Console sessions.'}
                  </p>
                  {!motherEnvConfigured && (
                    <>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={pwCurrent}
                        onChange={(e) => setPwCurrent(e.target.value)}
                        placeholder="Current password"
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={pwNew}
                        onChange={(e) => setPwNew(e.target.value)}
                        placeholder="New password (min. 8 characters)"
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={pwNewConfirm}
                        onChange={(e) => setPwNewConfirm(e.target.value)}
                        placeholder="Confirm new password"
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={acctBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
                      >
                        {acctBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Update Password
                      </button>
                    </>
                  )}
                </form>

                <form
                  onSubmit={(e) => void handleUpdateMotherSQ(e)}
                  className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-5"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--app-ink)]">
                    <HelpCircle className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                    Nominated Security Question
                  </div>
                  <p className="text-[11px] text-[var(--app-ink-muted)]">
                    Status:{' '}
                    <strong className="text-[var(--app-ink)]">
                      {motherHasSQ ? 'Configured' : 'Not set'}
                    </strong>
                    {motherEnvConfigured
                      ? ' (not used when server secret override is active).'
                      : ' — replace with any custom question and secret answer below.'}
                  </p>
                  {!motherEnvConfigured && (
                    <>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={sqCurrentPass}
                        onChange={(e) => setSqCurrentPass(e.target.value)}
                        placeholder="Current Mother password"
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        required
                        minLength={5}
                        maxLength={160}
                        value={sqNewQuestion}
                        onChange={(e) => setSqNewQuestion(e.target.value)}
                        placeholder="Your nominated security question"
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                      <input
                        type="password"
                        required
                        minLength={2}
                        maxLength={120}
                        autoComplete="off"
                        value={sqNewAnswer}
                        onChange={(e) => setSqNewAnswer(e.target.value)}
                        placeholder="Secret answer (case-insensitive)"
                        className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={acctBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
                      >
                        {acctBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Save Security Question
                      </button>
                    </>
                  )}
                </form>
              </div>
            )}
          </>
        )}
      </div>
      {zoomedScreenshot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot preview"
          onClick={(e) => {
            e.stopPropagation();
            setZoomedScreenshot(null);
          }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-[92vw] overflow-hidden rounded-xl border border-white/20 bg-[var(--app-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[var(--app-border)] px-4 py-2.5">
              <span className="truncate text-xs font-semibold text-[var(--app-ink)]">
                {zoomedScreenshot.name}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={zoomedScreenshot.src}
                  download={zoomedScreenshot.name || 'screenshot.jpg'}
                  className="inline-flex items-center gap-1 rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--app-ink)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setZoomedScreenshot(null)}
                  aria-label="Close screenshot preview"
                  className="rounded-md p-1 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={zoomedScreenshot.src}
              alt={zoomedScreenshot.name}
              className="max-h-[80vh] w-auto object-contain bg-black/5"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function MotherConsoleModal({
  open,
  initialTab = 'inbox',
  appVersion = '1.0.2',
  onClose,
  onToast,
}: MotherConsoleModalProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mother Software Administrator Console"
      className="no-print fixed inset-0 z-[72] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
        <FirebaseErrorBoundary>
          <MotherConsoleContent
            initialTab={initialTab}
            appVersion={appVersion}
            onClose={onClose}
            onToast={onToast}
          />
        </FirebaseErrorBoundary>
      </div>
    </div>
  );
}
