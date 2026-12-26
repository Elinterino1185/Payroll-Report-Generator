import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Inbox,
  Loader2,
  Mail,
  MessageSquare,
  Minus,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { SchoolSettings } from '../../types/dtr';
import {
  getGmailConnection,
  isValidEmailAddress,
  loadPreferredSenderEmail,
  sendPlainEmailViaGmail,
} from '../../utils/gmailDtr';
import {
  loadLocalSentQueries,
  LocalSentQuery,
  markAllLocalRepliesSeen,
  MAX_SCREENSHOT_DATA_URL_LEN,
  refreshLocalSentQueryReplies,
  submitSupportQuery,
} from '../../utils/motherAdmin';

const ALLOWED_SCREENSHOT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_SCREENSHOT_SOURCE_BYTES = 15 * 1024 * 1024;
const TARGET_SCREENSHOT_DATA_URL_LEN = Math.min(340000, MAX_SCREENSHOT_DATA_URL_LEN - 5000);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  return Math.round(((dataUrl.length - comma - 1) * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
    img.src = src;
  });
}

async function compressScreenshotFile(
  file: File
): Promise<{ dataUrl: string; name: string; bytes: number }> {
  if (!ALLOWED_SCREENSHOT_TYPES.has(file.type)) {
    throw new Error('Please upload a PNG, JPG, WebP, or GIF screenshot.');
  }
  if (file.size > MAX_SCREENSHOT_SOURCE_BYTES) {
    throw new Error('Image is too large (max 15 MB). Please choose a smaller screenshot.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const safeName = (file.name || 'screenshot.png').replace(/[^\w.\- ]+/g, '_').slice(0, 120);
  if (rawDataUrl.length <= TARGET_SCREENSHOT_DATA_URL_LEN && /^data:image\/(png|jpeg|webp|gif);base64,/.test(rawDataUrl)) {
    return {
      dataUrl: rawDataUrl,
      name: safeName,
      bytes: estimateDataUrlBytes(rawDataUrl),
    };
  }

  const img = await loadImage(rawDataUrl);
  const attempts: Array<{ maxDim: number; quality: number; mime: string }> = [
    { maxDim: 1280, quality: 0.82, mime: 'image/webp' },
    { maxDim: 1280, quality: 0.72, mime: 'image/jpeg' },
    { maxDim: 1024, quality: 0.68, mime: 'image/jpeg' },
    { maxDim: 820, quality: 0.58, mime: 'image/jpeg' },
    { maxDim: 680, quality: 0.5, mime: 'image/jpeg' },
  ];

  for (const step of attempts) {
    const scale = Math.min(1, step.maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    if (step.mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    const out = canvas.toDataURL(step.mime, step.quality);
    if (
      out.length <= TARGET_SCREENSHOT_DATA_URL_LEN &&
      /^data:image\/(png|jpeg|webp|gif);base64,/.test(out)
    ) {
      const ext = step.mime === 'image/webp' ? '.webp' : '.jpg';
      const base = safeName.replace(/\.[^.]+$/, '') || 'screenshot';
      return {
        dataUrl: out,
        name: `${base}${ext}`.slice(0, 120),
        bytes: estimateDataUrlBytes(out),
      };
    }
  }

  throw new Error(
    'Screenshot could not be compressed small enough to attach. Try cropping to just the error area.'
  );
}

export const DEVELOPER_EMAIL = 'lino.interino3rd@gmail.com';

const CONTACT_CATEGORIES = [
  'Suggestion / Feature Request',
  'Question / How-To',
  'Bug Report / Issue',
  'DTR / DataSet Matching Help',
  'Email / Google Sign-In Help',
  'License / Activation',
  'Other',
] as const;

interface ContactDeveloperWidgetProps {
  open: boolean;
  settings: SchoolSettings;
  defaultEmail?: string;
  appVersion?: string;
  effectiveOnline?: boolean;
  onClose: () => void;
  onToast?: (msg: string) => void;
  onUnreadRepliesChange?: (count: number) => void;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function ContactDeveloperWidget({
  open,
  settings,
  defaultEmail = '',
  appVersion = '1.0.2',
  effectiveOnline = true,
  onClose,
  onToast,
  onUnreadRepliesChange,
}: ContactDeveloperWidgetProps) {
  const [minimized, setMinimized] = useState(false);
  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [category, setCategory] = useState<string>(CONTACT_CATEGORIES[0]);
  const [subject, setSubject] = useState('');
  const [senderName, setSenderName] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [submittingInbox, setSubmittingInbox] = useState(false);
  const [sendingGmail, setSendingGmail] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [screenshot, setScreenshot] = useState<{
    dataUrl: string;
    name: string;
    bytes: number;
  } | null>(null);
  const [screenshotBusy, setScreenshotBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sentQueries, setSentQueries] = useState<LocalSentQuery[]>(() => loadLocalSentQueries());
  const [refreshingReplies, setRefreshingReplies] = useState(false);

  const unreadRepliesCount = useMemo(
    () => sentQueries.filter((q) => Boolean(q.ownerReply) && !q.replySeen).length,
    [sentQueries]
  );

  useEffect(() => {
    onUnreadRepliesChange?.(unreadRepliesCount);
  }, [unreadRepliesCount, onUnreadRepliesChange]);

  const checkReplies = useCallback(async () => {
    if (!effectiveOnline) return;
    setRefreshingReplies(true);
    try {
      const { items } = await refreshLocalSentQueryReplies(loadLocalSentQueries());
      setSentQueries(items);
    } finally {
      setRefreshingReplies(false);
    }
  }, [effectiveOnline]);

  useEffect(() => {
    if (!open) return;
    setMinimized(false);
    setErrorMsg(null);
    setSentNotice(null);
    setSenderName((prev) => {
      if (prev) return prev;
      const parts = [settings.preparedByName?.trim(), settings.schoolName?.trim()].filter(Boolean);
      return parts.join(' — ');
    });
    setReplyEmail((prev) => prev || defaultEmail || loadPreferredSenderEmail() || '');
    setSentQueries(loadLocalSentQueries());
    if (effectiveOnline) {
      void checkReplies();
    }
  }, [open, settings.preparedByName, settings.schoolName, defaultEmail, effectiveOnline, checkReplies]);

  const formattedSubject = useMemo(() => {
    const cleanSub = subject.trim();
    return cleanSub
      ? `[Payroll Reports Generator] ${category}: ${cleanSub}`
      : `[Payroll Reports Generator] ${category}`;
  }, [category, subject]);

  const formattedBody = useMemo(() => {
    const lines = [
      `Category: ${category}`,
      senderName.trim() ? `From: ${senderName.trim()}` : '',
      replyEmail.trim() ? `Reply-To Email: ${replyEmail.trim()}` : '',
      settings.schoolName?.trim() ? `School: ${settings.schoolName.trim()}` : '',
      appVersion ? `App Version: ${appVersion}` : '',
      '',
      message.trim(),
      screenshot
        ? `\n[Screenshot attached: ${screenshot.name} — send via "Send to Developer Inbox" to include the image automatically, or attach it manually to this email.]`
        : '',
    ].filter((line, idx, arr) => {
      if (line !== '') return true;
      return idx > 0 && arr[idx - 1] !== '';
    });
    return lines.join('\n');
  }, [category, senderName, replyEmail, settings.schoolName, appVersion, message, screenshot]);

  const mailtoHref = useMemo(() => {
    return `mailto:${DEVELOPER_EMAIL}?subject=${encodeURIComponent(
      formattedSubject
    )}&body=${encodeURIComponent(formattedBody)}`;
  }, [formattedSubject, formattedBody]);

  if (!open) return null;

  const gmailConn = getGmailConnection();
  const canSendGmail = Boolean(gmailConn.connected && effectiveOnline);
  const hasMessage = message.trim().length > 0;

  const handleOpenHistoryTab = () => {
    setTab('history');
    setSentQueries(markAllLocalRepliesSeen());
    if (effectiveOnline) {
      void checkReplies();
    }
  };

  const handleAttachScreenshot = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setScreenshotBusy(true);
    try {
      const processed = await compressScreenshotFile(file);
      setScreenshot(processed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to attach that screenshot.'
      );
    } finally {
      setScreenshotBusy(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleAttachScreenshot(file);
          return;
        }
      }
    }
  };

  const handleSendToDeveloperInbox = async () => {
    setErrorMsg(null);
    setSentNotice(null);
    if (!effectiveOnline) {
      setErrorMsg('Switch to Online Mode to send directly to the developer inbox, or use Copy / Email App.');
      return;
    }
    if (!hasMessage) {
      setErrorMsg('Please write a short message before sending.');
      return;
    }
    if (replyEmail.trim() && !isValidEmailAddress(replyEmail)) {
      setErrorMsg('Please enter a valid email address, or leave it blank.');
      return;
    }
    setSubmittingInbox(true);
    try {
      const stub = await submitSupportQuery({
        category,
        subject,
        message,
        senderName,
        senderEmail: replyEmail,
        schoolName: settings.schoolName || '',
        appVersion,
        screenshotDataUrl: screenshot?.dataUrl || '',
        screenshotName: screenshot?.name || '',
      });
      setSentQueries((prev) => [stub, ...prev.slice(0, 14)]);
      setSubject('');
      setMessage('');
      setScreenshot(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSentNotice(
        'Sent straight to the Developer Inbox! Check the "My Inquiries" tab anytime for the developer\'s direct reply.'
      );
      onToast?.('Message sent to developer inbox');
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to send inquiry right now.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // Plain message
      }
      setErrorMsg(msg);
    } finally {
      setSubmittingInbox(false);
    }
  };

  const handleCopy = async () => {
    const text = `To: ${DEVELOPER_EMAIL}\nSubject: ${formattedSubject}\n\n${formattedBody}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onToast?.('Developer message copied to clipboard');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Could not copy automatically. Please select and copy your message manually.');
    }
  };

  const handleSendViaGmail = async () => {
    setErrorMsg(null);
    setSentNotice(null);
    if (!hasMessage) {
      setErrorMsg('Please write a short message before sending.');
      return;
    }
    if (replyEmail.trim() && !isValidEmailAddress(replyEmail)) {
      setErrorMsg('Please enter a valid reply-to email address, or leave it blank.');
      return;
    }
    setSendingGmail(true);
    try {
      await sendPlainEmailViaGmail({
        to: DEVELOPER_EMAIL,
        subject: formattedSubject,
        plainText: formattedBody,
        replyTo: replyEmail.trim() || undefined,
      });
      setSentNotice(`Message also sent to ${DEVELOPER_EMAIL} via Gmail.`);
      setSubject('');
      setMessage('');
      onToast?.('Message sent to developer via Gmail');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send message via Gmail right now.'
      );
    } finally {
      setSendingGmail(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Contact Developer"
      onPaste={handlePaste}
      className="no-print fixed right-5 bottom-5 z-[55] w-[372px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl"
    >
      {/* Floating Header */}
      <div className="flex items-center justify-between gap-2 bg-[var(--app-sidebar)] px-4 py-3 text-[#f2f7f4]">
        <button
          type="button"
          onClick={() => setMinimized((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2e6b59] text-[#eef7f3]">
            <MessageSquare className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-xs font-bold">Contact Developer</div>
            <div className="truncate text-[10.5px] text-[var(--app-sidebar-muted)]">
              Sir El Interino · {DEVELOPER_EMAIL}
            </div>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            aria-label={minimized ? 'Expand contact box' : 'Minimize contact box'}
            className="rounded-md p-1 text-[var(--app-sidebar-muted)] hover:bg-white/10 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact developer box"
            className="rounded-md p-1 text-[var(--app-sidebar-muted)] hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <>
          {/* Mode Tabs */}
          <div className="flex border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 pt-2 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setTab('new')}
              className={`flex-1 rounded-t-lg px-3 py-1.5 transition-colors ${
                tab === 'new'
                  ? 'border border-b-0 border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-ink)]'
                  : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
              }`}
            >
              New Inquiry
            </button>
            <button
              type="button"
              onClick={handleOpenHistoryTab}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-t-lg px-3 py-1.5 transition-colors ${
                tab === 'history'
                  ? 'border border-b-0 border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-ink)]'
                  : 'text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]'
              }`}
            >
              <Inbox className="h-3 w-3" />
              My Inquiries
              {unreadRepliesCount > 0 && (
                <span className="rounded-full bg-teal-700 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {unreadRepliesCount}
                </span>
              )}
            </button>
          </div>

          {tab === 'history' ? (
            <div className="max-h-[62vh] space-y-3 overflow-y-auto p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--app-ink-secondary)]">
                  Sent messages &amp; developer replies
                </span>
                <button
                  type="button"
                  disabled={refreshingReplies || !effectiveOnline}
                  onClick={() => void checkReplies()}
                  className="inline-flex items-center gap-1 rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink)] hover:border-teal-600/50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${refreshingReplies ? 'animate-spin' : ''}`} />
                  Check Replies
                </button>
              </div>

              {sentQueries.length === 0 ? (
                <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/50 p-6 text-center text-[11px] text-[var(--app-ink-muted)]">
                  Messages you send via <strong>Send to Developer Inbox</strong> will appear here along with direct replies from Sir El Interino.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sentQueries.map((item) => (
                    <div
                      key={item.queryId}
                      className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/40 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[10.5px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                          {item.category}
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-semibold uppercase ${
                            item.ownerReply
                              ? 'text-teal-700 dark:text-[#7fd4b8]'
                              : item.status === 'closed'
                              ? 'text-[var(--app-ink-muted)]'
                              : 'text-amber-700 dark:text-[#ebd090]'
                          }`}
                        >
                          {item.ownerReply ? 'Replied' : item.status}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[var(--app-ink)]">
                        {item.subject || item.messagePreview}
                      </div>
                      <div className="flex items-center gap-2 text-[10.5px] text-[var(--app-ink-muted)]">
                        <span>Sent {formatShortDate(item.sentAt)}</span>
                        {item.hasScreenshot && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--app-surface)] px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:text-[#7fd4b8]">
                            <Paperclip className="h-2.5 w-2.5" />
                            Screenshot attached
                          </span>
                        )}
                      </div>
                      {item.ownerReply ? (
                        <div className="rounded-lg border border-teal-200 bg-teal-50/80 p-2.5 text-[11px] text-teal-950 dark:border-teal-800 dark:bg-[#193028] dark:text-[#d5f2e6]">
                          <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-teal-800 dark:text-[#7fd4b8]">
                            <span>Developer Reply</span>
                            <span>{formatShortDate(item.repliedAt)}</span>
                          </div>
                          <div className="whitespace-pre-wrap leading-relaxed">
                            {item.ownerReply}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[10.5px] italic text-[var(--app-ink-muted)]">
                          Waiting for reply from developer...
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="max-h-[65vh] space-y-3 overflow-y-auto p-4 text-xs">
              {sentNotice && (
                <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/90 px-3 py-2 text-[11px] text-teal-900 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{sentNotice}</span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800 dark:border-rose-900 dark:bg-[#311c20] dark:text-[#f0b4ba]">
                  {errorMsg}
                </div>
              )}

              <div>
                <label
                  htmlFor="contact-dev-category"
                  className="block text-[11px] font-semibold text-[var(--app-ink-secondary)]"
                >
                  Subject Category
                </label>
                <select
                  id="contact-dev-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-2 text-xs text-[var(--app-ink)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                >
                  {CONTACT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="contact-dev-subject"
                  className="block text-[11px] font-semibold text-[var(--app-ink-secondary)]"
                >
                  Subject <span className="font-normal text-[var(--app-ink-muted)]">(optional)</span>
                </label>
                <input
                  id="contact-dev-subject"
                  type="text"
                  maxLength={150}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of your concern"
                  className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-dev-name"
                    className="block text-[11px] font-semibold text-[var(--app-ink-secondary)]"
                  >
                    Your Name / School
                  </label>
                  <input
                    id="contact-dev-name"
                    type="text"
                    maxLength={120}
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Name or school"
                    className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="contact-dev-email"
                    className="block text-[11px] font-semibold text-[var(--app-ink-secondary)]"
                  >
                    Your Email
                  </label>
                  <input
                    id="contact-dev-email"
                    type="email"
                    maxLength={254}
                    value={replyEmail}
                    onChange={(e) => setReplyEmail(e.target.value)}
                    placeholder="you@deped.gov.ph"
                    className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="contact-dev-message"
                  className="block text-[11px] font-semibold text-[var(--app-ink-secondary)]"
                >
                  Message
                </label>
                <textarea
                  id="contact-dev-message"
                  rows={4}
                  maxLength={3000}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Share your suggestion, question, or describe the issue you encountered..."
                  className="mt-1 w-full resize-none rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-2 text-xs leading-relaxed text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:bg-[var(--app-surface)] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--app-ink-secondary)]">
                    Screenshot <span className="font-normal text-[var(--app-ink-muted)]">(optional)</span>
                  </span>
                  {screenshot && (
                    <span className="text-[10px] text-[var(--app-ink-muted)]">
                      {formatBytes(screenshot.bytes)}
                    </span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleAttachScreenshot(file);
                    e.target.value = '';
                  }}
                />

                {screenshot ? (
                  <div className="mt-1 flex items-center gap-2.5 rounded-lg border border-teal-600/40 bg-teal-50/50 p-2 dark:border-teal-500/30 dark:bg-[#193028]/60">
                    <img
                      src={screenshot.dataUrl}
                      alt={screenshot.name || 'Attached screenshot'}
                      className="h-12 w-16 shrink-0 rounded border border-[var(--app-border)] bg-white object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-[var(--app-ink)]">
                        {screenshot.name}
                      </div>
                      <div className="text-[10px] text-[var(--app-ink-muted)]">
                        Ready to send with inquiry
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setScreenshot(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      aria-label="Remove screenshot"
                      className="shrink-0 rounded-md p-1.5 text-[var(--app-ink-muted)] hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-[#311c20]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={screenshotBusy}
                    onClick={() => fileInputRef.current?.click()}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragActive(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!dragActive) setDragActive(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragActive(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragActive(false);
                      const file = e.dataTransfer?.files?.[0];
                      void handleAttachScreenshot(file);
                    }}
                    className={`mt-1 flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-3 py-3 text-center transition-colors disabled:opacity-60 ${
                      dragActive
                        ? 'border-teal-600 bg-teal-50/80 text-teal-900 dark:border-teal-400 dark:bg-teal-950/60 dark:text-teal-100'
                        : 'border-[var(--app-border)] bg-[var(--app-surface-muted)]/60 text-[var(--app-ink-muted)] hover:border-teal-600/60 hover:text-[var(--app-ink)]'
                    }`}
                  >
                    {screenshotBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-teal-700 dark:text-[#7fd4b8]" />
                        <span className="text-[11px] font-medium">Optimizing screenshot...</span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-4 w-4 text-teal-700 dark:text-[#7fd4b8]" />
                        <span className="text-[11px] font-medium text-[var(--app-ink-secondary)]">
                          Drop screenshot here, click to browse, or press Ctrl+V
                        </span>
                        <span className="text-[10px]">
                          PNG, JPG, WebP, or GIF (auto-resized for fast sending)
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={submittingInbox || screenshotBusy || !hasMessage || !effectiveOnline}
                  onClick={() => void handleSendToDeveloperInbox()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {submittingInbox ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Sending to Developer Inbox...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Send to Developer Inbox
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <a
                    href={hasMessage ? mailtoHref : undefined}
                    onClick={(e) => {
                      if (!hasMessage) {
                        e.preventDefault();
                        setErrorMsg('Please write a short message before opening your email app.');
                        return;
                      }
                      onToast?.('Opening your default email app...');
                    }}
                    aria-disabled={!hasMessage}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)] whitespace-nowrap ${
                      !hasMessage ? 'opacity-60' : ''
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email App
                    <ExternalLink className="h-3 w-3 opacity-70" />
                  </a>

                  {canSendGmail && (
                    <button
                      type="button"
                      disabled={sendingGmail || !hasMessage}
                      onClick={() => void handleSendViaGmail()}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--app-ink)] hover:bg-[var(--app-surface-muted)] disabled:opacity-50 whitespace-nowrap"
                    >
                      {sendingGmail ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Send className="h-3 w-3" />
                      )}
                      Gmail
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
