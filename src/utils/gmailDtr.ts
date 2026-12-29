import { jsPDF } from 'jspdf';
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
import { formatCreditValue, formatPHP, formatTime12h, MONTH_NAMES } from './dtrEngine';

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
  includeCredits?: boolean;
}

export const DEFAULT_DTR_EMAIL_TEMPLATE: DtrEmailTemplate = {
  subjectTemplate: 'Individual DTR Summary — {month} | {employee}',
  openingNote:
    'Please review your recorded daily AM/PM timestamps, absences, and deductions carefully.',
  correctionNote:
    'If you notice any missing punch, discrepancy, or error requiring correction, please reply directly within three (3) business days from receipt of this email with your written justification and supporting documents. Attach the accomplished Manual DTR form for verification and adjustment. Otherwise, it will be deemed final and reported accordingly to the payroll report for the period covered. No further disputes shall be entertained once submitted to the higher office.',
  includeCredits: true,
};

const STORAGE_DTR_EMAIL_TEMPLATE = 'payroll_reports_dtr_email_template_v1';

export function loadSavedEmailTemplate(): DtrEmailTemplate {
  try {
    const raw = localStorage.getItem(STORAGE_DTR_EMAIL_TEMPLATE);
    if (!raw) return DEFAULT_DTR_EMAIL_TEMPLATE;
    const parsed = JSON.parse(raw) as Partial<DtrEmailTemplate>;
    const savedCorrection =
      typeof parsed.correctionNote === 'string' ? parsed.correctionNote.trim() : '';

    // If stored template uses the previous shorter default, automatically upgrade to the new official policy
    const isOldDefault =
      !savedCorrection ||
      savedCorrection ===
        'If you notice any missing punch, discrepancy, or error requiring correction, please reply directly to this email with your written justification and attach/accomplish the Manual DTR form for verification and adjustment.';

    return {
      subjectTemplate:
        typeof parsed.subjectTemplate === 'string' && parsed.subjectTemplate.trim()
          ? parsed.subjectTemplate
          : DEFAULT_DTR_EMAIL_TEMPLATE.subjectTemplate,
      openingNote:
        typeof parsed.openingNote === 'string' && parsed.openingNote.trim()
          ? parsed.openingNote
          : DEFAULT_DTR_EMAIL_TEMPLATE.openingNote,
      correctionNote: isOldDefault
        ? DEFAULT_DTR_EMAIL_TEMPLATE.correctionNote
        : savedCorrection,
      includeCredits:
        typeof parsed.includeCredits === 'boolean' ? parsed.includeCredits : true,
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
  const includeCredits = tpl.includeCredits !== false;
  const lc = summary.leaveCredits;
  const isNonTeaching = lc.category === 'non_teaching';

  const creditTextLines: string[] = [];
  if (includeCredits) {
    creditTextLines.push('', 'Leave / Service Credits Status:');
    if (isNonTeaching) {
      creditTextLines.push(
        `Vacation Leave (VL) Credits: Beginning ${lc.vl.beginning !== undefined ? formatCreditValue(lc.vl.beginning) : 'Not yet encoded'} | Deducted (${lc.forcedLeaveDays > 0 ? 'VL-WP/FL' : 'VL-WP'}): ${formatCreditValue(lc.vl.deducted)} day(s) | Remaining: ${lc.vl.remaining !== undefined ? formatCreditValue(lc.vl.remaining) : '—'}${lc.vl.shortfall > 0 ? ` [Shortfall: ${formatCreditValue(lc.vl.shortfall)} day(s)]` : ''}`,
        `Sick Leave (SL) Credits: Beginning ${lc.sl.beginning !== undefined ? formatCreditValue(lc.sl.beginning) : 'Not yet encoded'} | Deducted (Sick Leave With Pay): ${formatCreditValue(lc.sl.deducted)} day(s) | Remaining: ${lc.sl.remaining !== undefined ? formatCreditValue(lc.sl.remaining) : '—'}${lc.sl.shortfall > 0 ? ` [Shortfall: ${formatCreditValue(lc.sl.shortfall)} day(s)]` : ''}`,
        `Special Privilege Leave (SPL): Beginning ${formatCreditValue(lc.spl.beginning)} | Deducted (SPL): ${formatCreditValue(lc.spl.deducted)} day(s) | Remaining: ${formatCreditValue(lc.spl.remaining)}${lc.spl.shortfall > 0 ? ` [Shortfall: ${formatCreditValue(lc.spl.shortfall)} day(s)]` : ''}`
      );
    } else {
      creditTextLines.push(
        `Vacation Service Credits (VSC): Beginning ${lc.vsc.beginning !== undefined ? formatCreditValue(lc.vsc.beginning) : 'Not yet encoded'} | Deducted (Sick Leave With Pay): ${formatCreditValue(lc.vsc.deducted)} day(s) | Remaining: ${lc.vsc.remaining !== undefined ? formatCreditValue(lc.vsc.remaining) : '—'}${lc.vsc.shortfall > 0 ? ` [Shortfall: ${formatCreditValue(lc.vsc.shortfall)} day(s)]` : ''}`
      );
    }
    creditTextLines.push(
      `Wellness Leave (WL): Beginning ${formatCreditValue(lc.wellness.beginning)} | Deducted (WL): ${formatCreditValue(lc.wellness.deducted)} day(s) | Remaining: ${formatCreditValue(lc.wellness.remaining)}${lc.wellness.shortfall > 0 ? ` [Shortfall: ${formatCreditValue(lc.wellness.shortfall)} day(s)]` : ''}`
    );
    if (lc.isSoloParent) {
      creditTextLines.push(
        `Solo Parent Leave (SOLO): Beginning ${formatCreditValue(lc.soloParent.beginning)} | Deducted (SOLO): ${formatCreditValue(lc.soloParent.deducted)} day(s) | Remaining: ${formatCreditValue(lc.soloParent.remaining)}${lc.soloParent.shortfall > 0 ? ` [Shortfall: ${formatCreditValue(lc.soloParent.shortfall)} day(s)]` : ''}`
      );
    }
  }

  const textLines: string[] = [
    `Dear ${emp.name},`,
    '',
    `Please find below your individual Daily Time Record (DTR) summary${includeCredits ? ' and leave/service credits status' : ''} from ${schoolName}${settings.regionDivision ? ` (${settings.regionDivision})` : ''} for ${monthLabel}.`,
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
    ...creditTextLines,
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

  const makeCreditRowHtml = (label: string, snap: typeof lc.vsc) => `
      <tr>
        <td style="border:1px solid #d8ded9;padding:7px 10px;font-weight:bold;">${escapeHtml(label)}</td>
        <td style="border:1px solid #d8ded9;padding:7px 10px;text-align:center;font-family:monospace;">${escapeHtml(snap.beginning !== undefined ? formatCreditValue(snap.beginning) : 'Not yet encoded')}</td>
        <td style="border:1px solid #d8ded9;padding:7px 10px;text-align:center;font-family:monospace;color:${snap.deducted > 0 ? '#b45309' : '#4a5c54'};">${escapeHtml(formatCreditValue(snap.deducted))} day(s)</td>
        <td style="border:1px solid #d8ded9;padding:7px 10px;text-align:center;font-family:monospace;font-weight:bold;color:${snap.shortfall > 0 ? '#b91c1c' : '#115e59'};">${escapeHtml(snap.remaining !== undefined ? formatCreditValue(snap.remaining) : '—')}</td>
      </tr>`;

  const creditRowsHtml = [
    ...(isNonTeaching
      ? [
          makeCreditRowHtml('Vacation Leave (VL) Credits', lc.vl),
          makeCreditRowHtml('Sick Leave (SL) Credits', lc.sl),
          makeCreditRowHtml('Special Privilege Leave (SPL)', lc.spl),
        ]
      : [makeCreditRowHtml('Vacation Service Credits (VSC)', lc.vsc)]),
    makeCreditRowHtml('Wellness Leave (WL)', lc.wellness),
    ...(lc.isSoloParent
      ? [makeCreditRowHtml('Solo Parent Leave (SOLO)', lc.soloParent)]
      : []),
  ].join('');

  const shortfallItems: string[] = [];
  if (isNonTeaching) {
    if (lc.vl.shortfall > 0) shortfallItems.push(`VL is short by ${formatCreditValue(lc.vl.shortfall)} day(s)`);
    if (lc.sl.shortfall > 0) shortfallItems.push(`SL is short by ${formatCreditValue(lc.sl.shortfall)} day(s)`);
    if (lc.spl.shortfall > 0) shortfallItems.push(`SPL is short by ${formatCreditValue(lc.spl.shortfall)} day(s)`);
  } else if (lc.vsc.shortfall > 0) {
    shortfallItems.push(`VSC is short by ${formatCreditValue(lc.vsc.shortfall)} day(s)`);
  }
  if (lc.wellness.shortfall > 0) shortfallItems.push(`Wellness Leave is short by ${formatCreditValue(lc.wellness.shortfall)} day(s)`);
  if (lc.isSoloParent && lc.soloParent.shortfall > 0) {
    shortfallItems.push(`Solo Parent Leave is short by ${formatCreditValue(lc.soloParent.shortfall)} day(s)`);
  }

  const creditsShortfallHtml = shortfallItems.length
    ? `<div style="margin-top:6px;padding:7px 10px;background:#fff1f2;border:1px solid #fecdd3;border-radius:6px;font-size:11px;color:#9f1239;">
        <strong>Insufficient Credits Notice:</strong> ${escapeHtml(shortfallItems.join('; '))}. Excess days may be tagged without pay pending verification.
      </div>`
    : '';

  const creditsNoteText = isNonTeaching
    ? 'Per CSC Omnibus Rules on Leave: SL deducts on SL-WP; VL deducts on VL-WP & Forced Leave; SPL (3d/yr) & Wellness (5d/yr) are non-cumulative.'
    : 'Per CSC Omnibus Rules on Leave: VSC deducts on SL-WP; Teachers do not earn VL/FL/SPL; Wellness (5d/yr) is non-cumulative.';

  const creditsSectionHtml = includeCredits
    ? `
        <div style="margin-bottom:16px;">
          <div style="font-size:11px;font-weight:bold;letter-spacing:0.04em;text-transform:uppercase;color:#115e59;margin-bottom:6px;">
            Leave / Service Credits Status
          </div>
          <table style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #d8ded9;font-size:12px;">
            <thead>
              <tr style="background:#e6ece8;color:#1d2823;">
                <th style="border:1px solid #c9d2cc;padding:6px 10px;text-align:left;">Credit Type</th>
                <th style="border:1px solid #c9d2cc;padding:6px 10px;text-align:center;">Beginning</th>
                <th style="border:1px solid #c9d2cc;padding:6px 10px;text-align:center;">Deducted</th>
                <th style="border:1px solid #c9d2cc;padding:6px 10px;text-align:center;">Remaining</th>
              </tr>
            </thead>
            <tbody>
              ${creditRowsHtml}
            </tbody>
          </table>
          <div style="margin-top:4px;font-size:11px;color:#64746b;">${escapeHtml(creditsNoteText)}</div>
          ${creditsShortfallHtml}
        </div>`
    : '';

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:16px;background:#f4f3ef;font-family:Arial,Helvetica,sans-serif;color:#1d2823;">
    <div style="max-width:680px;margin:0 auto;background:#fbfaf7;border:1px solid #d8ded9;border-radius:10px;overflow:hidden;">
      <div style="background:#1a2c25;color:#f2f7f4;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#93aba1;">${escapeHtml(settings.regionDivision)}</div>
        <div style="font-size:18px;font-weight:bold;margin-top:3px;">${escapeHtml(schoolName)}</div>
        <div style="font-size:12px;color:#cfe2da;margin-top:4px;">Individual Daily Time Record (DTR)${includeCredits ? ' &amp; Leave Credits' : ''} — ${escapeHtml(monthLabel)}</div>
      </div>

      <div style="padding:20px 22px;font-size:13px;line-height:1.5;">
        <p style="margin:0 0 12px;">Dear <strong>${escapeHtml(emp.name)}</strong>,</p>
        <p style="margin:0 0 16px;color:#4a5c54;">
          Below is your individual Daily Time Record summary${includeCredits ? ' and leave/service credits status' : ''} for <strong>${escapeHtml(monthLabel)}</strong>.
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

        ${creditsSectionHtml}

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

export function buildCivilServiceForm48Pdf(
  summary: ComputedEmployeeSummary,
  settings: SchoolSettings,
  month: number,
  year: number
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter', // 612 x 792 pt
    compress: true,
  });

  const emp = summary.employee;
  const monthName = MONTH_NAMES[month - 1];

  // Header
  doc.setFont('times', 'italic');
  doc.setFontSize(8);
  doc.text('Civil Service Form No. 48', 306, 38, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('DAILY TIME RECORD', 306, 54, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(8);
  doc.text('-----o0o-----', 306, 66, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text(emp.name, 306, 82, { align: 'center' });
  const nameW = Math.max(160, doc.getTextWidth(emp.name) + 20);
  doc.setLineWidth(0.75);
  doc.line(306 - nameW / 2, 85, 306 + nameW / 2, 85);

  doc.setFont('times', 'italic');
  doc.setFontSize(7.5);
  doc.text('(Name)', 306, 94, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(8.5);
  doc.text(`For the month of: ${monthName} ${year}`, 306, 107, { align: 'center' });

  doc.setFontSize(7);
  doc.text(
    'Official hours for arrival and departure: Regular days: 8:00 AM - 12:00 PM / 1:00 PM - 5:00 PM | Saturdays: None',
    306,
    119,
    { align: 'center' }
  );

  // Table setup
  const startX = 66;
  const startY = 128;
  const colWidths = [24, 60, 60, 60, 60, 48, 48, 120]; // Total = 480 pt
  const rowHeight = 13.5;
  const totalW = 480;

  // Header Row: Day | A.M. | P.M. | Undertime | Remarks
  doc.setFillColor(245, 245, 245);
  doc.rect(startX, startY, totalW, 20, 'F');
  doc.setDrawColor(80, 80, 80);
  doc.setLineWidth(0.5);
  doc.rect(startX, startY, totalW, 20);

  doc.setFont('times', 'bold');
  doc.setFontSize(7.5);
  doc.text('Day', startX + 12, startY + 13, { align: 'center' });
  doc.text('A.M.', startX + 24 + 60, startY + 9, { align: 'center' });
  doc.text('P.M.', startX + 144 + 60, startY + 9, { align: 'center' });
  doc.text('UNDERTIME', startX + 264 + 48, startY + 9, { align: 'center' });
  doc.text('REMARKS / STATUS', startX + 360 + 60, startY + 13, { align: 'center' });

  // Subheaders: Arrival | Departure | Arrival | Departure | Hours | Minutes
  doc.setFontSize(6.5);
  doc.text('Arrival', startX + 24 + 30, startY + 18, { align: 'center' });
  doc.text('Departure', startX + 84 + 30, startY + 18, { align: 'center' });
  doc.text('Arrival', startX + 144 + 30, startY + 18, { align: 'center' });
  doc.text('Departure', startX + 204 + 30, startY + 18, { align: 'center' });
  doc.text('Hours', startX + 264 + 24, startY + 18, { align: 'center' });
  doc.text('Mins', startX + 312 + 24, startY + 18, { align: 'center' });

  // Draw col vertical lines in header
  let curX = startX;
  for (const w of colWidths) {
    curX += w;
    if (curX < startX + totalW) {
      doc.line(curX, startY, curX, startY + 20);
    }
  }

  // Days 1 to 31
  let y = startY + 20;
  let totalUndertimeMins = 0;

  for (let dayNum = 1; dayNum <= 31; dayNum++) {
    const dayData = summary.days.find((d) => d.day === dayNum);
    const dayMins = dayData
      ? dayData.amLateMins + dayData.amUtMins + dayData.pmLateMins + dayData.pmUtMins
      : 0;
    totalUndertimeMins += dayMins;

    const utHours = dayMins >= 60 ? String(Math.floor(dayMins / 60)) : '';
    const utRemMins = dayMins > 0 ? String(dayMins % 60) : '';

    let remark = '';
    if (dayData) {
      if (dayData.status === 'weekend') {
        remark = dayData.weekdayLabel === 'Saturday' ? 'Saturday' : 'Sunday';
      } else if (dayData.status === 'holiday') {
        remark = dayData.note || 'Holiday';
      } else if (dayData.status === 'absent') {
        remark = dayData.note || 'Absent';
      } else if (dayData.entry.rawRemark) {
        remark = dayData.entry.rawRemark;
      }
    }

    doc.rect(startX, y, totalW, rowHeight);

    let cellX = startX;
    colWidths.forEach((w, colIdx) => {
      if (colIdx < colWidths.length - 1) {
        doc.line(cellX + w, y, cellX + w, y + rowHeight);
      }
      cellX += w;
    });

    doc.setFont('times', 'normal');
    doc.setFontSize(7.5);

    // Day number
    doc.text(String(dayNum), startX + 12, y + 9.5, { align: 'center' });

    if (dayData && dayData.status !== 'weekend' && dayData.status !== 'holiday' && dayData.status !== 'absent') {
      const amIn = formatTime12h(dayData.entry.amIn) || '';
      const amOut = formatTime12h(dayData.entry.amOut) || '';
      const pmIn = formatTime12h(dayData.entry.pmIn) || '';
      const pmOut = formatTime12h(dayData.entry.pmOut) || '';
      doc.text(amIn, startX + 24 + 30, y + 9.5, { align: 'center' });
      doc.text(amOut, startX + 84 + 30, y + 9.5, { align: 'center' });
      doc.text(pmIn, startX + 144 + 30, y + 9.5, { align: 'center' });
      doc.text(pmOut, startX + 204 + 30, y + 9.5, { align: 'center' });
      if (utHours) doc.text(utHours, startX + 264 + 24, y + 9.5, { align: 'center' });
      if (utRemMins) doc.text(utRemMins, startX + 312 + 24, y + 9.5, { align: 'center' });
    }

    if (remark) {
      doc.setFontSize(6.5);
      doc.text(remark.slice(0, 32), startX + 364, y + 9.5);
      doc.setFontSize(7.5);
    }

    y += rowHeight;
  }

  // TOTAL Row
  doc.setFillColor(245, 245, 245);
  doc.rect(startX, y, totalW, 16, 'F');
  doc.rect(startX, y, totalW, 16);
  let totalCellX = startX;
  colWidths.forEach((w, colIdx) => {
    if (colIdx < colWidths.length - 1) {
      doc.line(totalCellX + w, y, totalCellX + w, y + 16);
    }
    totalCellX += w;
  });

  doc.setFont('times', 'bold');
  doc.setFontSize(7.5);
  doc.text('TOTAL', startX + 144, y + 11, { align: 'center' });
  const totHrs = Math.floor(totalUndertimeMins / 60);
  const totRemMins = totalUndertimeMins % 60;
  if (totHrs > 0) doc.text(String(totHrs), startX + 264 + 24, y + 11, { align: 'center' });
  if (totRemMins > 0) doc.text(String(totRemMins), startX + 312 + 24, y + 11, { align: 'center' });

  // Certification Footer
  const certY = y + 26;
  doc.setFont('times', 'italic');
  doc.setFontSize(7.5);
  doc.text(
    'I certify on my honor that the above is a true and correct report of the hours of work performed, record of which was made daily at the time of arrival and departure from office.',
    startX,
    certY,
    { maxWidth: totalW }
  );

  const sigY = certY + 36;
  doc.setLineWidth(0.5);
  doc.line(startX + 280, sigY, startX + 460, sigY);
  doc.setFont('times', 'normal');
  doc.setFontSize(7.5);
  doc.text('Signature of Employee', startX + 370, sigY + 10, { align: 'center' });

  const verY = sigY + 22;
  doc.setFont('times', 'italic');
  doc.setFontSize(7.5);
  doc.text('Verified as to the prescribed office hours:', startX, verY);

  const headY = verY + 26;
  const headName = settings.certifiedByName || settings.preparedByName || 'School Head';
  const headTitle = settings.certifiedByTitle || settings.preparedByTitle || 'Principal';
  doc.line(startX, headY, startX + 200, headY);
  doc.setFont('times', 'bold');
  doc.setFontSize(8.5);
  doc.text(headName, startX + 100, headY + 10, { align: 'center' });
  doc.setFont('times', 'normal');
  doc.setFontSize(7.5);
  doc.text(headTitle, startX + 100, headY + 20, { align: 'center' });

  return doc;
}

function wrapBase6476(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  if (clean.length <= 76) return clean;
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += 76) {
    lines.push(clean.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

const ALLOWED_EMAIL_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function sanitizeAttachmentFilename(rawName: string, fallback: string): string {
  const clean = sanitizeHeaderValue(rawName || fallback)
    .replace(/[\x00-\x1F\x7F/\\"]/g, '_')
    .slice(0, 160);
  return clean || fallback;
}

function parseDataUrlAttachment(
  dataUrl: string,
  preferredFileName: string | undefined,
  safeEmpName: string
): { filename: string; mimeType: string; base64Data: string } | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx <= 0) return null;
  const header = dataUrl.slice(0, commaIdx);
  const rawBase64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!rawBase64) return null;

  const mimeMatch = header.match(/^data:([^;,]+)/i);
  let mimeType = (mimeMatch ? mimeMatch[1] : '').trim().toLowerCase();
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
  if (!mimeType || mimeType === 'application/octet-stream') {
    const lowerName = (preferredFileName || '').toLowerCase();
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mimeType = 'image/jpeg';
    else if (lowerName.endsWith('.png')) mimeType = 'image/png';
    else if (lowerName.endsWith('.webp')) mimeType = 'image/webp';
    else if (lowerName.endsWith('.pdf')) mimeType = 'application/pdf';
    else return null;
  }
  if (!ALLOWED_EMAIL_ATTACHMENT_MIMES.has(mimeType)) {
    return null;
  }
  const ext = mimeType === 'image/jpeg'
    ? 'jpg'
    : mimeType === 'image/png'
    ? 'png'
    : mimeType === 'image/webp'
    ? 'webp'
    : 'pdf';
  const fallback = `DTR_${safeEmpName}.${ext}`;
  const filename = sanitizeAttachmentFilename(preferredFileName || fallback, fallback);
  return { filename, mimeType, base64Data: rawBase64 };
}

export async function sendEmployeeDtrEmail(
  summary: ComputedEmployeeSummary,
  settings: SchoolSettings,
  month: number,
  year: number,
  template?: DtrEmailTemplate,
  overrideAttachment?: { fileName: string; dataUrl: string }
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

  // Attachment: ONLY the DTR is attached. Do not include Form 7, MPWRS, Transmittals or other reports.
  let dtrAttachment: { filename: string; mimeType: string; base64Data: string } | null = null;
  const safeName = (summary.employee.name || 'Employee').replace(/[^a-zA-Z0-9]/g, '_');

  const sourceDataUrl = overrideAttachment?.dataUrl || summary.sourceFileDataUrl;
  const sourceFileName = overrideAttachment?.fileName || summary.sourceFileName;

  if (sourceDataUrl) {
    dtrAttachment = parseDataUrlAttachment(sourceDataUrl, sourceFileName, safeName);
  }

  // Fallback: If no uploaded source DTR file is saved, generate the official Civil Service Form 48 DTR
  if (!dtrAttachment) {
    const form48Doc = buildCivilServiceForm48Pdf(summary, settings, month, year);
    const form48Bytes = form48Doc.output('arraybuffer');
    const form48Base64 = arrayBufferToBase64(form48Bytes);
    const filename = `Form48_DTR_${safeName}_${MONTH_NAMES[month - 1]}_${year}.pdf`;
    dtrAttachment = {
      filename,
      mimeType: 'application/pdf',
      base64Data: form48Base64,
    };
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
  ];

  if (dtrAttachment) {
    const encodedName = encodeMimeHeaderUtf8(dtrAttachment.filename);
    mimeParts.push(
      '',
      `--${mixedBoundary}`,
      `Content-Type: ${dtrAttachment.mimeType}; name="${encodedName}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${encodedName}"`,
      '',
      wrapBase6476(dtrAttachment.base64Data)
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
