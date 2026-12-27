import { buildAllReportsPdfDoc } from './allReportsPdf';
import { loadDepEdSealDataUrl } from './depedSeal';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { ComputedEmployeeSummary, SchoolSettings } from '../types/dtr';
import { formatPHP, formatTime12h, MONTH_NAMES } from './dtrEngine';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

// Strictly in-memory OAuth access token and connected Google email (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;
let cachedGoogleEmail: string | null = null;
let authInstance: Auth | null = null;

function getFirebaseAuthInstance(): Auth {
  if (authInstance) return authInstance;
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  return authInstance;
}

export function getGmailConnection(): { connected: boolean; email: string | null } {
  return {
    connected: Boolean(cachedAccessToken),
    email: cachedGoogleEmail,
  };
}

const STORAGE_PREFERRED_SENDER_EMAIL = 'payroll_reports_preferred_sender_email_v1';

export function loadPreferredSenderEmail(): string {
  try {
    return (localStorage.getItem(STORAGE_PREFERRED_SENDER_EMAIL) || '').trim();
  } catch {
    return '';
  }
}

export function savePreferredSenderEmail(email: string): void {
  try {
    const clean = email.trim();
    if (clean) localStorage.setItem(STORAGE_PREFERRED_SENDER_EMAIL, clean);
    else localStorage.removeItem(STORAGE_PREFERRED_SENDER_EMAIL);
  } catch {
    // Ignore storage errors
  }
}

export async function connectGmailForSending(loginHint?: string): Promise<{ email: string }> {
  const auth = getFirebaseAuthInstance();
  const provider = new GoogleAuthProvider();
  provider.addScope(GMAIL_SEND_SCOPE);
  const cleanHint = (loginHint || '').trim();
  const params: Record<string, string> = { prompt: 'select_account' };
  if (cleanHint && isValidEmailAddress(cleanHint)) {
    params.login_hint = cleanHint;
  }
  provider.setCustomParameters(params);

  if (typeof window !== 'undefined' && window.desktopApp?.signInWithGoogleDesktop) {
    const res = await window.desktopApp.signInWithGoogleDesktop({
      scopes: [GMAIL_SEND_SCOPE],
      loginHint: cleanHint && isValidEmailAddress(cleanHint) ? cleanHint : undefined,
    });
    if (!res?.ok) {
      throw new Error(
        res?.cancelled
          ? 'Google sign-in was cancelled before finishing. Click Sign in with Google to try again.'
          : res?.error || 'Google sign-in failed. Please try again.'
      );
    }
    let emailFromAuth = res.email || '';
    if (res.idToken || res.accessToken) {
      const credential = GoogleAuthProvider.credential(
        res.idToken || undefined,
        res.accessToken || undefined
      );
      const result = await signInWithCredential(auth, credential);
      emailFromAuth = result.user.email || emailFromAuth;
    }
    const desktopAccessToken = res.accessToken || null;
    if (!desktopAccessToken) {
      throw new Error(
        'Google did not return a Gmail sending token. Please try signing in again and approve the Gmail send permission.'
      );
    }
    cachedAccessToken = desktopAccessToken;
    cachedGoogleEmail = emailFromAuth || cleanHint || 'Connected Google Account';
    return { email: cachedGoogleEmail };
  }

  let result;
  try {
    result = await signInWithPopup(auth, provider);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked') {
      throw new Error('The Google sign-in window was blocked. Please allow pop-ups and try again.');
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in was cancelled before finishing. Click Sign in with Google to try again.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `This app address (${window.location.hostname}) is not authorized yet for Google Sign-In. Please open the web app URL or add this host to your authorized domains.`
      );
    }
    throw err;
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;

  if (!accessToken) {
    throw new Error(
      'Google did not return a Gmail sending token. Please try signing in again and approve the Gmail send permission.'
    );
  }

  cachedAccessToken = accessToken;
  cachedGoogleEmail = result.user.email || cleanHint || 'Connected Google Account';
  return { email: cachedGoogleEmail };
}

export async function disconnectGmail(): Promise<void> {
  cachedAccessToken = null;
  cachedGoogleEmail = null;
  try {
    const auth = getFirebaseAuthInstance();
    await signOut(auth);
  } catch {
    // Ignore sign-out errors
  }
}

export function clearGmailAccessToken(): void {
  cachedAccessToken = null;
  cachedGoogleEmail = null;
}

const EMAIL_RE = /^[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']+$/;

export function isValidEmailAddress(email: string | undefined | null): boolean {
  if (!email) return false;
  return EMAIL_RE.test(email.trim());
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeMimeHeaderUtf8(text: string): string {
  const clean = sanitizeHeaderValue(text);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function toBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface DtrEmailTemplate {
  subjectTemplate: string;
  openingNote: string;
  correctionNote: string;
}

export const DEFAULT_DTR_EMAIL_TEMPLATE: DtrEmailTemplate = {
  subjectTemplate: 'Individual DTR Summary — {month} | {employee}',
  openingNote:
    'Please review your recorded daily AM/PM timestamps, absences, and deductions carefully.',
  correctionNote:
    'If you notice any missing punch, discrepancy, or error requiring correction, please reply directly to this email with your written justification and attach/accomplish the Manual DTR form for verification and adjustment.',
};

const STORAGE_DTR_EMAIL_TEMPLATE = 'payroll_reports_dtr_email_template_v1';

export function loadSavedEmailTemplate(): DtrEmailTemplate {
  try {
    const raw = localStorage.getItem(STORAGE_DTR_EMAIL_TEMPLATE);
    if (!raw) return DEFAULT_DTR_EMAIL_TEMPLATE;
    const parsed = JSON.parse(raw) as Partial<DtrEmailTemplate>;
    return {
      subjectTemplate:
        typeof parsed.subjectTemplate === 'string' && parsed.subjectTemplate.trim()
          ? parsed.subjectTemplate
          : DEFAULT_DTR_EMAIL_TEMPLATE.subjectTemplate,
      openingNote:
        typeof parsed.openingNote === 'string' && parsed.openingNote.trim()
          ? parsed.openingNote
          : DEFAULT_DTR_EMAIL_TEMPLATE.openingNote,
      correctionNote:
        typeof parsed.correctionNote === 'string' && parsed.correctionNote.trim()
          ? parsed.correctionNote
          : DEFAULT_DTR_EMAIL_TEMPLATE.correctionNote,
    };
  } catch {
    return DEFAULT_DTR_EMAIL_TEMPLATE;
  }
}

export function saveEmailTemplate(template: DtrEmailTemplate): void {
  try {
    localStorage.setItem(STORAGE_DTR_EMAIL_TEMPLATE, JSON.stringify(template));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatEmailSubjectPreview(
  subjectTemplate: string,
  monthLabel: string,
  employeeName: string,
  schoolName: string
): string {
  const base = (subjectTemplate || '').trim() || DEFAULT_DTR_EMAIL_TEMPLATE.subjectTemplate;
  return base
    .replace(/\{month\}/gi, monthLabel)
    .replace(/\{employee\}/gi, employeeName)
    .replace(/\{school\}/gi, schoolName);
}

export interface DtrEmailContent {
  subject: string;
  plainText: string;
  htmlBody: string;
}

export function buildEmployeeDtrEmail(
  summary: ComputedEmployeeSummary,
  settings: SchoolSettings,
  month: number,
  year: number,
  template?: DtrEmailTemplate
): DtrEmailContent {
  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const schoolName = settings.schoolName || 'School';
  const emp = summary.employee;
  const tpl = template || loadSavedEmailTemplate();
  const openingNote = tpl.openingNote.trim() || DEFAULT_DTR_EMAIL_TEMPLATE.openingNote;
  const correctionNote = tpl.correctionNote.trim() || DEFAULT_DTR_EMAIL_TEMPLATE.correctionNote;

  const subject = formatEmailSubjectPreview(
    tpl.subjectTemplate,
    monthLabel,
    emp.name,
    schoolName
  );

  const activeDays = summary.days.filter((d) => d.status !== 'weekend');

  const textLines: string[] = [
    `Dear ${emp.name},`,
    '',
    `Please find below your individual Daily Time Record (DTR) summary from ${schoolName}${settings.regionDivision ? ` (${settings.regionDivision})` : ''} for ${monthLabel}.`,
    openingNote,
    '',
    `Employee No.: ${emp.empNo || '—'}`,
    `Position: ${emp.positionTitle || '—'}`,
    `Department: ${emp.department}`,
    `DTR Status: ${summary.hasAnyDtrLog ? 'Imported' : 'No DTR recorded yet'}`,
    `Absent Days: ${summary.totalAbsentDaysCount}`,
    `Late / Undertime: ${summary.totalLateMins + summary.totalUtMins} min(s)`,
    `Total Deduction (D/HH/MM): ${summary.totalDedFormatted}`,
    `Estimated Salary Deduction: ${formatPHP(summary.estimatedSalaryDeduction)}`,
    `Form 7 Remark: ${summary.remarksText}`,
    '',
    'Daily Time Record Entries:',
    'Day | Date | AM IN | AM OUT | PM IN | PM OUT | DED | Remarks',
    '------------------------------------------------------------------------',
  ];

  for (const d of activeDays) {
    const amIn = formatTime12h(d.entry.amIn) || '—';
    const amOut = formatTime12h(d.entry.amOut) || '—';
    const pmIn = formatTime12h(d.entry.pmIn) || '—';
    const pmOut = formatTime12h(d.entry.pmOut) || '—';
    const remark = d.entry.rawRemark || d.note || (d.status === 'full_present' ? 'On time' : '');
    const dayStr = `${String(d.day).padStart(2, '0')} (${d.weekdayLabel.slice(0, 3)})`;
    textLines.push(
      `${dayStr} | ${monthLabel.slice(0, 3)} ${d.day} | ${amIn} | ${amOut} | ${pmIn} | ${pmOut} | ${d.dedFormatted || '—'} | ${remark}`
    );
  }

  textLines.push(
    '',
    'IMPORTANT — CORRECTION OF ENTRIES:',
    correctionNote,
    '',
    'Thank you,',
    settings.preparedByName || 'Administration',
    settings.preparedByTitle || '',
    schoolName
  );

  const tableRowsHtml = activeDays
    .map((d) => {
      const amIn = escapeHtml(formatTime12h(d.entry.amIn) || '—');
      const amOut = escapeHtml(formatTime12h(d.entry.amOut) || '—');
      const pmIn = escapeHtml(formatTime12h(d.entry.pmIn) || '—');
      const pmOut = escapeHtml(formatTime12h(d.entry.pmOut) || '—');
      const ded = escapeHtml(d.dedFormatted || '—');
      const remarkText =
        d.entry.rawRemark || d.note || (d.status === 'full_present' ? 'On time' : '');
      const remark = escapeHtml(remarkText);
      const isAlert =
        d.status === 'absent' ||
        d.status === 'half_day_absent' ||
        d.status === 'late_or_ut' ||
        d.status === 'incomplete';
      const rowBg =
        d.status === 'absent' || d.status === 'half_day_absent'
          ? '#fff1f2'
          : d.status === 'incomplete'
          ? '#fffbeb'
          : '#ffffff';
      const dedColor = d.totalDedMins > 0 ? '#b91c1c' : '#115e59';

      return `<tr style="background:${rowBg};">
        <td style="border:1px solid #d5dbd7;padding:6px 8px;font-family:monospace;white-space:nowrap;">${escapeHtml(String(d.day).padStart(2, '0'))} ${escapeHtml(d.weekdayLabel.slice(0, 3))}</td>
        <td style="border:1px solid #d5dbd7;padding:6px 8px;text-align:center;font-family:monospace;white-space:nowrap;">${amIn}</td>
        <td style="border:1px solid #d5dbd7;padding:6px 8px;text-align:center;font-family:monospace;white-space:nowrap;">${amOut}</td>
        <td style="border:1px solid #d5dbd7;padding:6px 8px;text-align:center;font-family:monospace;white-space:nowrap;">${pmIn}</td>
        <td style="border:1px solid #d5dbd7;padding:6px 8px;text-align:center;font-family:monospace;white-space:nowrap;">${pmOut}</td>
        <td style="border:1px solid #d5dbd7;padding:6px 8px;text-align:center;font-family:monospace;font-weight:600;color:${dedColor};white-space:nowrap;">${ded}</td>
        <td style="border:1px solid #d5dbd7;padding:6px 8px;font-size:11px;color:${isAlert ? '#9a3412' : '#4a5c54'};">${remark}</td>
      </tr>`;
    })
    .join('');

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:16px;background:#f4f3ef;font-family:Arial,Helvetica,sans-serif;color:#1d2823;">
    <div style="max-width:680px;margin:0 auto;background:#fbfaf7;border:1px solid #d8ded9;border-radius:10px;overflow:hidden;">
      <div style="background:#1a2c25;color:#f2f7f4;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#93aba1;">${escapeHtml(settings.regionDivision)}</div>
        <div style="font-size:18px;font-weight:bold;margin-top:3px;">${escapeHtml(schoolName)}</div>
        <div style="font-size:12px;color:#cfe2da;margin-top:4px;">Individual Daily Time Record (DTR) — ${escapeHtml(monthLabel)}</div>
      </div>

      <div style="padding:20px 22px;font-size:13px;line-height:1.5;">
        <p style="margin:0 0 12px;">Dear <strong>${escapeHtml(emp.name)}</strong>,</p>
        <p style="margin:0 0 16px;color:#4a5c54;">
          Below is your individual Daily Time Record summary for <strong>${escapeHtml(monthLabel)}</strong>.
          ${escapeHtml(openingNote)}
        </p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;background:#eff2ef;border:1px solid #d8ded9;font-size:12px;">
          <tr>
            <td style="padding:8px 12px;border-right:1px solid #d8ded9;"><strong>Employee No.:</strong> ${escapeHtml(emp.empNo || '—')}</td>
            <td style="padding:8px 12px;"><strong>Department:</strong> ${escapeHtml(emp.department)}</td>
          </tr>
          <tr style="border-top:1px solid #d8ded9;">
            <td style="padding:8px 12px;border-right:1px solid #d8ded9;"><strong>Absent Days:</strong> ${escapeHtml(String(summary.totalAbsentDaysCount))}</td>
            <td style="padding:8px 12px;"><strong>Late / UT:</strong> ${escapeHtml(String(summary.totalLateMins + summary.totalUtMins))} min(s)</td>
          </tr>
          <tr style="border-top:1px solid #d8ded9;">
            <td style="padding:8px 12px;border-right:1px solid #d8ded9;"><strong>Total Deduction (D/HH/MM):</strong> <span style="font-family:monospace;font-weight:bold;color:${summary.totalDedMins > 0 ? '#b91c1c' : '#115e59'};">${escapeHtml(summary.totalDedFormatted)}</span></td>
            <td style="padding:8px 12px;"><strong>Est. Salary Ded.:</strong> ${escapeHtml(formatPHP(summary.estimatedSalaryDeduction))}</td>
          </tr>
          <tr style="border-top:1px solid #d8ded9;">
            <td colspan="2" style="padding:8px 12px;"><strong>Form 7 Remark:</strong> ${escapeHtml(summary.remarksText)}</td>
          </tr>
        </table>

        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead>
              <tr style="background:#e6ece8;color:#1d2823;">
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:left;">Day</th>
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:center;">AM IN</th>
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:center;">AM OUT</th>
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:center;">PM IN</th>
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:center;">PM OUT</th>
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:center;">DED</th>
                <th style="border:1px solid #c9d2cc;padding:6px 8px;text-align:left;">Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>
        </div>

        <div style="margin-top:18px;padding:12px 14px;background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;font-size:12px;color:#78350f;">
          <strong>Request for Correction of Entries:</strong><br/>
          ${escapeHtml(correctionNote)}
        </div>

        <p style="margin:18px 0 0;font-size:12px;color:#4a5c54;">
          Thank you,<br/>
          <strong style="color:#1d2823;">${escapeHtml(settings.preparedByName || 'Administration')}</strong><br/>
          ${escapeHtml(settings.preparedByTitle || '')}<br/>
          ${escapeHtml(schoolName)}
        </p>
      </div>
    </div>
  </body>
</html>`;

  return {
    subject,
    plainText: textLines.join('\n'),
    htmlBody,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function sendEmployeeDtrEmail(
  summary: ComputedEmployeeSummary,
  settings: SchoolSettings,
  month: number,
  year: number,
  template?: DtrEmailTemplate
): Promise<{ id: string }> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Gmail is not connected. Please sign in with Google first.');
  }

  const recipient = sanitizeHeaderValue(summary.employee.email || '');
  if (!isValidEmailAddress(recipient)) {
    throw new Error(`Invalid or missing email address for ${summary.employee.name}.`);
  }

  const { subject, plainText, htmlBody } = buildEmployeeDtrEmail(
    summary,
    settings,
    month,
    year,
    template
  );

  // 1. Build individual report PDF attachment
  const reportDoc = buildAllReportsPdfDoc([summary], settings, month, year, false);
  const reportPdfBytes = reportDoc.output('arraybuffer');
  const reportPdfBase64 = arrayBufferToBase64(reportPdfBytes);
  const safeName = (summary.employee.name || 'Employee').replace(/[^a-zA-Z0-9]/g, '_');
  const reportFilename = `DTR_Summary_${safeName}_${MONTH_NAMES[month - 1]}_${year}.pdf`;

  // 2. Original uploaded DTR source attachment if present
  let sourceAttachment: { filename: string; mimeType: string; base64Data: string } | null = null;
  if (summary.sourceFileDataUrl) {
    const parts = summary.sourceFileDataUrl.split(',');
    if (parts.length === 2) {
      const mimeMatch = parts[0].match(/:(.*?);/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'application/pdf';
      const base64Data = parts[1];
      const ext = mimeType.includes('image') ? 'jpg' : 'pdf';
      const filename = summary.sourceFileName || `Original_DTR_${safeName}.${ext}`;
      sourceAttachment = { filename, mimeType, base64Data };
    }
  }

  const mixedBoundary = `mixed_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const altBoundary = `alt_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  const mimeParts: string[] = [
    `To: ${recipient}`,
    `Subject: ${encodeMimeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    plainText,
    '',
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    htmlBody,
    '',
    `--${altBoundary}--`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: application/pdf; name="${reportFilename}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${reportFilename}"`,
    '',
    reportPdfBase64,
  ];

  if (sourceAttachment) {
    mimeParts.push(
      '',
      `--${mixedBoundary}`,
      `Content-Type: ${sourceAttachment.mimeType}; name="${sourceAttachment.filename}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${sourceAttachment.filename}"`,
      '',
      sourceAttachment.base64Data
    );
  }

  mimeParts.push('', `--${mixedBoundary}--`);

  const rawMime = mimeParts.join('\r\n');
  const raw = toBase64UrlUtf8(rawMime);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401) {
    clearGmailAccessToken();
    throw new Error(
      'Your Gmail session expired. Please sign in with Google again to continue sending.'
    );
  }

  if (!res.ok) {
    let errText = `Gmail API returned HTTP ${res.status}.`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errText = json.error.message;
    } catch {
      // Ignore
    }
    throw new Error(errText);
  }

  const data = (await res.json()) as { id?: string };
  return { id: String(data.id || '') };
}

export async function sendPlainEmailViaGmail(params: {
  to: string;
  subject: string;
  plainText: string;
  replyTo?: string;
}): Promise<{ id: string }> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Gmail is not connected. Please use Send via Email App or connect Gmail first.');
  }
  const recipient = sanitizeHeaderValue(params.to);
  if (!isValidEmailAddress(recipient)) {
    throw new Error('Invalid recipient email address.');
  }
  const headers: string[] = [
    `To: ${recipient}`,
    `Subject: ${encodeMimeHeaderUtf8(params.subject)}`,
  ];
  const replyTo = sanitizeHeaderValue(params.replyTo || '');
  if (replyTo && isValidEmailAddress(replyTo)) {
    headers.push(`Reply-To: ${replyTo}`);
  }
  headers.push(
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.plainText
  );

  const raw = toBase64UrlUtf8(headers.join('\r\n'));
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401) {
    clearGmailAccessToken();
    throw new Error('Your Gmail session expired. Please reconnect Gmail or use Send via Email App.');
  }
  if (!res.ok) {
    let errText = `Gmail API returned HTTP ${res.status}.`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errText = json.error.message;
    } catch {
      // Ignore
    }
    throw new Error(errText);
  }
  const data = (await res.json()) as { id?: string };
  return { id: String(data.id || '') };
}
