import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';

export const SUPPORT_QUERIES_COLLECTION = 'support_queries';
export const QUERY_REPLIES_COLLECTION = 'query_replies';
export const RELEASE_NOTES_COLLECTION = 'release_notes';

export const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const SAFE_UPDATE_URL_REGEX = /^https?:\/\/[^\s]+$/;
export const SAFE_SCREENSHOT_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const MAX_SCREENSHOT_DATA_URL_LEN = 350000;
export const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/Elinterino1185/Payroll-Report-Generator/releases/latest';

export type SupportQueryStatus = 'open' | 'replied' | 'closed';

export interface SupportQueryRecord {
  queryId: string;
  trackingKey: string;
  category: string;
  subject: string;
  message: string;
  senderName: string;
  senderEmail: string;
  schoolName: string;
  appVersion: string;
  status: SupportQueryStatus;
  ownerReply: string;
  repliedBy: string;
  screenshotDataUrl?: string;
  screenshotName?: string;
  createdAt: string | null;
  updatedAt: string | null;
  repliedAt: string | null;
}

export interface LocalSentQuery {
  queryId: string;
  trackingKey: string;
  category: string;
  subject: string;
  messagePreview: string;
  sentAt: string;
  status: SupportQueryStatus;
  ownerReply: string;
  repliedAt: string | null;
  replySeen: boolean;
  hasScreenshot?: boolean;
}

export interface ReleaseNoteRecord {
  id: string;
  version: string;
  title: string;
  summary: string;
  highlights: string[];
  updateUrl: string;
  active: boolean;
  publishedBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

const STORAGE_SENT_QUERIES = 'payroll_reports_sent_queries_v1';
const STORAGE_SEEN_RELEASES = 'payroll_reports_seen_releases_v1';
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function createRandomToken(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('');
}

function formatTs(val: unknown): string | null {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function clampStr(raw: string, maxLen: number): string {
  return String(raw || '').trim().slice(0, maxLen);
}

export function isSafeUpdateUrl(url: string): boolean {
  const clean = String(url || '').trim();
  if (!clean) return true;
  return clean.length <= 300 && SAFE_UPDATE_URL_REGEX.test(clean);
}

export function isSafeScreenshotDataUrl(url: string): boolean {
  const clean = String(url || '').trim();
  if (!clean) return true;
  return (
    clean.length <= MAX_SCREENSHOT_DATA_URL_LEN &&
    SAFE_SCREENSHOT_DATA_URL_REGEX.test(clean)
  );
}

export function normalizeHighlights(rawLines: string[]): string[] {
  return rawLines
    .map((line) => line.replace(/^[\s•\-*]+/, '').trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 12);
}

// ---------------------------------------------------------------------------
// Local tracking for secondary installations' sent inquiries
// ---------------------------------------------------------------------------
export function loadLocalSentQueries(): LocalSentQuery[] {
  try {
    const raw = localStorage.getItem(STORAGE_SENT_QUERIES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LocalSentQuery =>
          Boolean(
            item &&
              typeof item.queryId === 'string' &&
              typeof item.trackingKey === 'string' &&
              SAFE_ID_REGEX.test(item.trackingKey)
          )
      )
      .slice(0, 15);
  } catch {
    return [];
  }
}

export function saveLocalSentQueries(items: LocalSentQuery[]): void {
  try {
    localStorage.setItem(STORAGE_SENT_QUERIES, JSON.stringify(items.slice(0, 15)));
  } catch {
    // Ignore storage errors
  }
}

export function markAllLocalRepliesSeen(): LocalSentQuery[] {
  const next = loadLocalSentQueries().map((q) =>
    q.ownerReply ? { ...q, replySeen: true } : q
  );
  saveLocalSentQueries(next);
  return next;
}

export async function submitSupportQuery(input: {
  category: string;
  subject: string;
  message: string;
  senderName: string;
  senderEmail: string;
  schoolName: string;
  appVersion: string;
  screenshotDataUrl?: string;
  screenshotName?: string;
}): Promise<LocalSentQuery> {
  const message = clampStr(input.message, 3000);
  if (!message) {
    throw new Error('Please write a message before sending.');
  }
  const category = clampStr(input.category || 'Other', 80);
  const subject = clampStr(input.subject, 150);
  const senderName = clampStr(input.senderName, 120);
  const senderEmail = clampStr(input.senderEmail, 254);
  const schoolName = clampStr(input.schoolName, 150);
  const appVersion = clampStr(input.appVersion || '1.0.2', 32);
  const rawScreenshot = String(input.screenshotDataUrl || '').trim();
  if (rawScreenshot && !isSafeScreenshotDataUrl(rawScreenshot)) {
    throw new Error(
      'Screenshot attachment is invalid or too large. Please upload a PNG, JPG, WebP, or GIF image.'
    );
  }
  const screenshotName = rawScreenshot
    ? clampStr(String(input.screenshotName || 'screenshot.jpg').replace(/[^\w.\- ]+/g, '_'), 120)
    : '';

  const queryId = `q_${createRandomToken(20)}`;
  const trackingKey = `rk_${createRandomToken(36)}`;
  const path = `${SUPPORT_QUERIES_COLLECTION}/${queryId}`;

  const docPayload: Record<string, unknown> = {
    queryId,
    trackingKey,
    category,
    subject,
    message,
    senderName,
    senderEmail,
    schoolName,
    appVersion,
    status: 'open',
    ownerReply: '',
    repliedBy: '',
    repliedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (rawScreenshot) {
    docPayload.screenshotDataUrl = rawScreenshot;
    docPayload.screenshotName = screenshotName;
  }

  try {
    await setDoc(doc(db, SUPPORT_QUERIES_COLLECTION, queryId), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const stub: LocalSentQuery = {
    queryId,
    trackingKey,
    category,
    subject,
    messagePreview: message.slice(0, 140),
    sentAt: new Date().toISOString(),
    status: 'open',
    ownerReply: '',
    repliedAt: null,
    replySeen: true,
    hasScreenshot: Boolean(rawScreenshot),
  };
  const existing = loadLocalSentQueries();
  saveLocalSentQueries([stub, ...existing]);
  return stub;
}

export async function refreshLocalSentQueryReplies(
  currentList?: LocalSentQuery[]
): Promise<{ items: LocalSentQuery[]; newRepliesCount: number }> {
  const list = (currentList || loadLocalSentQueries()).slice(0, 10);
  if (list.length === 0) return { items: [], newRepliesCount: 0 };

  let newRepliesCount = 0;
  const updated = await Promise.all(
    list.map(async (item) => {
      if (!item.trackingKey || item.trackingKey.length < 32) return item;
      try {
        const snap = await getDoc(doc(db, QUERY_REPLIES_COLLECTION, item.trackingKey));
        if (!snap.exists()) return item;
        const data = snap.data() || {};
        const nextReply = String(data.ownerReply || '');
        const nextStatusRaw = String(data.status || item.status);
        const nextStatus: SupportQueryStatus =
          nextStatusRaw === 'replied' || nextStatusRaw === 'closed'
            ? nextStatusRaw
            : 'open';
        const nextRepliedAt = formatTs(data.repliedAt);
        const hasNewReply =
          Boolean(nextReply) &&
          (nextReply !== item.ownerReply || nextRepliedAt !== item.repliedAt);
        if (hasNewReply) newRepliesCount += 1;
        return {
          ...item,
          status: nextStatus,
          ownerReply: nextReply,
          repliedAt: nextRepliedAt,
          replySeen: hasNewReply ? false : item.replySeen,
        };
      } catch {
        // Ignore transient offline or missing-doc errors per inquiry
        return item;
      }
    })
  );

  saveLocalSentQueries(updated);
  return { items: updated, newRepliesCount };
}

// ---------------------------------------------------------------------------
// Mother Administrator: Support Query Inbox Management
// ---------------------------------------------------------------------------
export async function listSupportQueries(maxCount = 100): Promise<SupportQueryRecord[]> {
  try {
    const q = query(
      collection(db, SUPPORT_QUERIES_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(200, maxCount)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() || {};
      const statusRaw = String(data.status || 'open');
      const status: SupportQueryStatus =
        statusRaw === 'replied' || statusRaw === 'closed' ? statusRaw : 'open';
      const rawShot = typeof data.screenshotDataUrl === 'string' ? data.screenshotDataUrl : '';
      return {
        queryId: String(data.queryId || d.id),
        trackingKey: String(data.trackingKey || ''),
        category: String(data.category || 'Other'),
        subject: String(data.subject || ''),
        message: String(data.message || ''),
        senderName: String(data.senderName || ''),
        senderEmail: String(data.senderEmail || ''),
        schoolName: String(data.schoolName || ''),
        appVersion: String(data.appVersion || ''),
        status,
        ownerReply: String(data.ownerReply || ''),
        repliedBy: String(data.repliedBy || ''),
        screenshotDataUrl: rawShot && isSafeScreenshotDataUrl(rawShot) ? rawShot : '',
        screenshotName: String(data.screenshotName || ''),
        createdAt: formatTs(data.createdAt),
        updatedAt: formatTs(data.updatedAt),
        repliedAt: formatTs(data.repliedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SUPPORT_QUERIES_COLLECTION);
  }
}

export async function replyToSupportQuery(
  item: SupportQueryRecord,
  replyText: string,
  nextStatus: SupportQueryStatus = 'replied'
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Mother administrator sign-in is required to reply.');
  }
  const cleanReply = clampStr(replyText, 3000);
  if (!cleanReply && nextStatus === 'replied') {
    throw new Error('Please enter a reply message before sending.');
  }
  const path = `${SUPPORT_QUERIES_COLLECTION}/${item.queryId}`;
  try {
    const batch = writeBatch(db);
    const queryRef = doc(db, SUPPORT_QUERIES_COLLECTION, item.queryId);
    const replyRef = doc(db, QUERY_REPLIES_COLLECTION, item.trackingKey);

    batch.update(queryRef, {
      status: nextStatus,
      ownerReply: cleanReply,
      repliedBy: uid,
      repliedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(replyRef, {
      trackingKey: item.trackingKey,
      category: clampStr(item.category || 'Other', 80),
      subject: clampStr(item.subject || '', 150),
      status: nextStatus,
      ownerReply: cleanReply,
      repliedBy: uid,
      repliedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSupportQueryStatus(
  item: SupportQueryRecord,
  nextStatus: SupportQueryStatus
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Mother administrator sign-in is required.');
  }
  const path = `${SUPPORT_QUERIES_COLLECTION}/${item.queryId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, SUPPORT_QUERIES_COLLECTION, item.queryId), {
      status: nextStatus,
      repliedBy: item.ownerReply ? item.repliedBy || uid : '',
      updatedAt: serverTimestamp(),
    });
    if (item.trackingKey && item.trackingKey.length >= 32) {
      batch.set(doc(db, QUERY_REPLIES_COLLECTION, item.trackingKey), {
        trackingKey: item.trackingKey,
        category: clampStr(item.category || 'Other', 80),
        subject: clampStr(item.subject || '', 150),
        status: nextStatus,
        ownerReply: clampStr(item.ownerReply || '', 3000),
        repliedBy: item.ownerReply ? item.repliedBy || uid : '',
        repliedAt: item.repliedAt ? Timestamp.fromDate(new Date(item.repliedAt)) : null,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSupportQuery(item: SupportQueryRecord): Promise<void> {
  const path = `${SUPPORT_QUERIES_COLLECTION}/${item.queryId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, SUPPORT_QUERIES_COLLECTION, item.queryId));
    if (item.trackingKey && item.trackingKey.length >= 32) {
      batch.delete(doc(db, QUERY_REPLIES_COLLECTION, item.trackingKey));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Release Notes & Updates (Pop-up after login while online)
// ---------------------------------------------------------------------------
export function loadSeenReleaseIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_SEEN_RELEASES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function markReleaseSeen(releaseId: string): void {
  try {
    const existing = loadSeenReleaseIds();
    if (!existing.includes(releaseId)) {
      localStorage.setItem(
        STORAGE_SEEN_RELEASES,
        JSON.stringify([releaseId, ...existing].slice(0, 50))
      );
    }
  } catch {
    // Ignore storage errors
  }
}

function mapReleaseNoteDoc(id: string, data: Record<string, unknown>): ReleaseNoteRecord {
  const highlights = Array.isArray(data.highlights)
    ? data.highlights.filter((h): h is string => typeof h === 'string' && Boolean(h.trim()))
    : [];
  const rawUrl = String(data.updateUrl || '').trim();
  return {
    id: String(data.id || id),
    version: String(data.version || ''),
    title: String(data.title || ''),
    summary: String(data.summary || ''),
    highlights,
    updateUrl: isSafeUpdateUrl(rawUrl) ? rawUrl : '',
    active: Boolean(data.active),
    publishedBy: String(data.publishedBy || ''),
    createdAt: formatTs(data.createdAt),
    updatedAt: formatTs(data.updatedAt),
  };
}

export async function listActiveReleaseNotes(maxCount = 10): Promise<ReleaseNoteRecord[]> {
  try {
    // Single-field where clause avoids requiring a composite index
    const q = query(
      collection(db, RELEASE_NOTES_COLLECTION),
      where('active', '==', true),
      limit(Math.max(1, Math.min(20, maxCount)))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapReleaseNoteDoc(d.id, d.data() || {}))
      .sort((a, b) => {
        const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return tb - ta;
      });
  } catch {
    // Fail gracefully for secondary users if offline or rules temporarily unreachable
    return [];
  }
}

export async function fetchLatestGitHubReleaseNote(): Promise<ReleaseNoteRecord | null> {
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      updated_at?: string;
      assets?: Array<{ updated_at?: string; browser_download_url?: string; name?: string }>;
    };
    const tag = String(data.tag_name || '').trim();
    if (!tag) return null;
    const version = tag.replace(/^v/i, '').slice(0, 32);
    const bodyText = String(data.body || '').trim();
    const lines = bodyText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const bulletLines = lines
      .filter((l) => /^[-*•]\s+/.test(l))
      .map((l) => l.replace(/^[-*•]\s+/, '').trim());
    const buildMatch = bodyText.match(/Build #(\d+)/i);
    const latestAssetStamp = Array.isArray(data.assets)
      ? data.assets
          .map((a) => String(a?.updated_at || ''))
          .sort()
          .pop() || ''
      : '';
    const stampSource = buildMatch
      ? `b${buildMatch[1]}`
      : (latestAssetStamp || String(data.published_at || '')).replace(/[^0-9]/g, '').slice(0, 12);
    const slugTag = tag.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 24);
    const id = `gh_${slugTag}${stampSource ? `_${stampSource}` : ''}`.slice(0, 64);

    const summaryLine =
      lines.find((l) => !/^[-*•]\s+/.test(l))?.replace(/\*\*/g, '') ||
      `New Windows desktop release (${tag}) is now available.`;
    const exeAsset = Array.isArray(data.assets)
      ? data.assets.find((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe'))
      : undefined;
    const preferredUrl = String(exeAsset?.browser_download_url || data.html_url || '').trim();

    return {
      id,
      version,
      title: String(data.name || `Payroll Reports Generator ${tag}`).trim().slice(0, 120),
      summary: summaryLine.slice(0, 600),
      highlights: normalizeHighlights(
        bulletLines.length > 0
          ? bulletLines
          : ['Click Download Update below to grab the latest Windows installer (.exe).']
      ),
      updateUrl: isSafeUpdateUrl(preferredUrl) ? preferredUrl : '',
      active: true,
      publishedBy: 'github-actions',
      createdAt: data.published_at || null,
      updatedAt: latestAssetStamp || data.updated_at || data.published_at || null,
    };
  } catch {
    return null;
  }
}

export async function listAllReleaseNotes(maxCount = 50): Promise<ReleaseNoteRecord[]> {
  try {
    const q = query(
      collection(db, RELEASE_NOTES_COLLECTION),
      orderBy('updatedAt', 'desc'),
      limit(Math.max(1, Math.min(100, maxCount)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapReleaseNoteDoc(d.id, d.data() || {}));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, RELEASE_NOTES_COLLECTION);
  }
}

export async function publishReleaseNote(input: {
  version: string;
  title: string;
  summary: string;
  highlights: string[];
  updateUrl: string;
  active: boolean;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Mother administrator sign-in is required to publish release notes.');
  }
  const version = clampStr(input.version, 32);
  const title = clampStr(input.title, 120);
  const summary = clampStr(input.summary, 600);
  const updateUrl = clampStr(input.updateUrl, 300);
  const highlights = normalizeHighlights(input.highlights);

  if (!version) throw new Error('Please enter a version number (e.g., 1.0.3).');
  if (!title) throw new Error('Please enter a release title.');
  if (!summary) throw new Error('Please enter a short release summary.');
  if (!isSafeUpdateUrl(updateUrl)) {
    throw new Error('Update URL must start with https:// or http:// (or leave it blank).');
  }

  const slug = version.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 20) || 'rel';
  const id = `rel_${slug}_${createRandomToken(10)}`;
  const path = `${RELEASE_NOTES_COLLECTION}/${id}`;

  try {
    await setDoc(doc(db, RELEASE_NOTES_COLLECTION, id), {
      id,
      version,
      title,
      summary,
      highlights,
      updateUrl,
      active: Boolean(input.active),
      publishedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReleaseNote(
  id: string,
  patch: {
    version: string;
    title: string;
    summary: string;
    highlights: string[];
    updateUrl: string;
    active: boolean;
  }
): Promise<void> {
  const version = clampStr(patch.version, 32);
  const title = clampStr(patch.title, 120);
  const summary = clampStr(patch.summary, 600);
  const updateUrl = clampStr(patch.updateUrl, 300);
  const highlights = normalizeHighlights(patch.highlights);

  if (!version) throw new Error('Version cannot be empty.');
  if (!title) throw new Error('Title cannot be empty.');
  if (!summary) throw new Error('Summary cannot be empty.');
  if (!isSafeUpdateUrl(updateUrl)) {
    throw new Error('Update URL must start with https:// or http:// (or leave it blank).');
  }

  const path = `${RELEASE_NOTES_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, RELEASE_NOTES_COLLECTION, id), {
      version,
      title,
      summary,
      highlights,
      updateUrl,
      active: Boolean(patch.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReleaseNote(id: string): Promise<void> {
  const path = `${RELEASE_NOTES_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, RELEASE_NOTES_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
