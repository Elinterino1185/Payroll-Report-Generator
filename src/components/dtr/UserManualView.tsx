import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  HelpCircle,
  History,
  Laptop,
  Mail,
  Search,
  Settings,
  ShieldCheck,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { DtrAppSection } from '../../types/dtr';

interface UserManualViewProps {
  appVersion?: string;
  onNavigate?: (section: DtrAppSection) => void;
}

interface ManualPoint {
  lead: string;
  detail: string;
}

interface ManualBlock {
  heading: string;
  points: ManualPoint[];
}

interface ManualSection {
  id: string;
  number: string;
  shortTitle: string;
  title: string;
  summary: string;
  icon: typeof BookOpen;
  targetSection?: DtrAppSection;
  targetLabel?: string;
  keywords: string[];
  blocks: ManualBlock[];
  tip?: string;
}

const MANUAL_SECTIONS: ManualSection[] = [
  {
    id: 'getting-started',
    number: '01',
    shortTitle: 'Getting Started',
    title: 'First-Time Setup & Getting Around',
    summary:
      'Set up your password, fill out your school name and seal, and learn where the main buttons are.',
    icon: ShieldCheck,
    targetSection: 'dashboard',
    targetLabel: 'Open Dashboard',
    keywords: [
      'login',
      'password',
      'setup',
      'forgot password',
      'security questions',
      'offline',
      'online',
      'day',
      'dusk',
      'dark mode',
      'template',
      'school name',
    ],
    blocks: [
      {
        heading: 'Your First 3 Steps After Opening the App',
        points: [
          {
            lead: 'Step 1 — Create your sign-in account',
            detail:
              'Type a username you will remember and a password with at least 8 letters or numbers. Pick 2 security questions and write down your answers just in case you forget your password later.',
          },
          {
            lead: 'Step 2 — Add your school details',
            detail:
              'Once signed in, click School Settings in the left menu. Type your School Name, Station Code, Region & Division, and upload your school logo. Leave the fields blank only if you are still testing.',
          },
          {
            lead: 'Step 3 — If you ever forget your password',
            detail:
              'On the sign-in screen, click Forgot password? and answer your 2 security questions to make a new password—no internet needed.',
          },
        ],
      },
      {
        heading: 'Finding Buttons in the Top Bar & Left Menu',
        points: [
          {
            lead: 'Employees DataSet Template.xlsx (top middle button)',
            detail:
              'Click this button anytime to download a blank Excel roster template straight to your Downloads folder—no OneDrive or email sign-in needed.',
          },
          {
            lead: 'Month & Year picker (on the Dashboard)',
            detail:
              'Pick the month and year you are working on. Each month keeps its own DTR records separate so your older months stay untouched.',
          },
          {
            lead: 'Offline / Online switch (bottom-left)',
            detail:
              'Keep it on Offline Mode while doing normal DTR work—your data stays safely on your own computer. Switch to Online Mode only when emailing DTRs, reading camera photos of DTRs, or checking for app updates.',
          },
          {
            lead: 'Day / Dusk switch (bottom-left)',
            detail:
              'Switches the screen between a bright light background (Day) and a softer dark background (Dusk) if your eyes get tired.',
          },
        ],
      },
    ],
    tip: 'Do not worry about saving every time you type—the app automatically saves your work on your computer as you go.',
  },
  {
    id: 'dataset',
    number: '02',
    shortTitle: 'Staff Roster (DataSet)',
    title: 'Adding Your Teachers & Staff (DataSet)',
    summary:
      'Fill out the Excel template with your school staff list, upload it once, and update people anytime.',
    icon: Users,
    targetSection: 'dataset',
    targetLabel: 'Open DataSet',
    keywords: [
      'dataset',
      'excel',
      'xlsx',
      'template',
      'staff',
      'teachers',
      'schedule',
      'flextime',
      'fixed',
      'salary',
      'pera',
      'jhs',
      'shs',
      'ntp',
      'teaching',
      'non-teaching',
      'leave profile',
    ],
    blocks: [
      {
        heading: 'How to Prepare and Upload Your Staff List',
        points: [
          {
            lead: 'Step 1 — Download the blank Excel file',
            detail:
              'Click Employees DataSet Template.xlsx at the top of the screen. Open the downloaded file in Excel.',
          },
          {
            lead: 'Step 2 — Type your employees starting at Row 5',
            detail:
              'Put each person’s Name (LAST, FIRST M.), Employee Number, Position (e.g., Teacher I), Department (JHS, SHS, or NTP), Basic Monthly Salary, Birthday, Email, and Monday–Friday work hours. Save the Excel file.',
          },
          {
            lead: 'Step 3 — Upload the file into the app',
            detail:
              'Go to Dashboard (Step 01) or DataSet and drop your saved Excel file into the upload box. All your staff and schedules will appear right away.',
          },
        ],
      },
      {
        heading: 'Work Schedules & Leave Options Made Simple',
        points: [
          {
            lead: 'Regular (Fixed) Schedule',
            detail:
              'Use this for staff who have exact start and end times (for example, 7:00 AM to 4:15 PM). Arriving after their start time counts as late.',
          },
          {
            lead: 'Flextime Schedule (7:00–9:00 AM arrival)',
            detail:
              'If a staff member is on Flextime, arriving anytime from 7:00 AM to 9:00 AM is NOT late. Their required time-out simply shifts to 9 hours after they arrived (for example, in at 8:15 AM means out at 5:15 PM).',
          },
          {
            lead: 'Teaching vs. Non-Teaching & Personal Info',
            detail:
              'Choosing whether a person is Teaching or Non-Teaching (plus Gender, Civil Status, and Solo Parent) helps the app show only the CSC leave types they are allowed to take.',
          },
        ],
      },
    ],
    tip: 'If a new teacher joins or someone transfers mid-year, you do not have to re-upload the whole Excel file—just click Add Employee or edit their row directly inside DataSet.',
  },
  {
    id: 'import-dtr',
    number: '03',
    shortTitle: 'Import DTR Files',
    title: 'Loading Form 48 & Biometric DTR PDFs',
    summary:
      'Upload DTR PDF files all at once instead of typing daily time-ins and time-outs by hand.',
    icon: FileUp,
    targetSection: 'import-dtr',
    targetLabel: 'Open Import PDF DTRs',
    keywords: [
      'import',
      'pdf',
      'dtr',
      'form 48',
      'biometric',
      'two copies',
      'scan',
      'photo',
      'picture',
      'png',
      'jpg',
      'match',
      'unmatched',
    ],
    blocks: [
      {
        heading: 'Uploading Digital DTR PDFs (Works Without Internet)',
        points: [
          {
            lead: 'Step 1 — Pick the right month first',
            detail:
              'Make sure the Month and Year at the top of the screen match the DTRs you are about to load.',
          },
          {
            lead: 'Step 2 — Drop all your PDFs at once',
            detail:
              'Open Import PDF DTRs and drag one or many Form 48 / biometric PDF files into the box. If a page has 2 DTR copies side by side, the app automatically reads the left copy cleanly.',
          },
          {
            lead: 'Step 3 — Check who matched and click Apply',
            detail:
              'The app matches each PDF to the right person on your staff list. If a file says Unmatched (for example, because of a nickname or different spelling), just pick the person’s name from the dropdown box, then click Apply Imported DTRs.',
          },
        ],
      },
      {
        heading: 'What If Your DTR Is a Scanned PDF or Camera Photo?',
        points: [
          {
            lead: 'Turn on Online Mode for photos & scans',
            detail:
              'If a DTR file is a picture (PNG/JPG) or a paper scan where you cannot highlight the text with your mouse, switch the bottom-left toggle to Online Mode so the app can read the numbers from the image.',
          },
          {
            lead: 'Double-check before saving',
            detail:
              'Always glance at the preview times shown on screen before clicking Apply Imported DTRs so you can fix any blurry numbers right away.',
          },
        ],
      },
    ],
    tip: 'If you accidentally upload a March PDF while April is selected, the app will warn you before saving so months do not get mixed up.',
  },
  {
    id: 'worksheets',
    number: '04',
    shortTitle: 'Check & Edit DTRs',
    title: 'Checking Daily Times, Lates & Leaves',
    summary:
      'Spot red late/undertime alerts quickly, fix missing punches, and mark Official Business, CTO, or CSC leaves.',
    icon: Table2,
    targetSection: 'worksheets',
    targetLabel: 'Open Employee Worksheets',
    keywords: [
      'worksheet',
      'time',
      'edit',
      'late',
      'undertime',
      'absent',
      'leave',
      'ob',
      'cto',
      'wellness',
      'maternity',
      'paternity',
      'vawc',
      'solo parent',
      'undo',
      'fill',
      'red',
    ],
    blocks: [
      {
        heading: 'Reading & Fixing a Staff Member’s Monthly Sheet',
        points: [
          {
            lead: 'Open anyone’s DTR sheet',
            detail:
              'Click any employee’s name on the Dashboard or go to Employee Worksheets and pick their name from the list.',
          },
          {
            lead: 'Watch for red numbers',
            detail:
              'Times shown in red mean the employee arrived late or left early compared to their schedule. Normal on-time entries stay regular color.',
          },
          {
            lead: 'Fixing a typo or missing punch',
            detail:
              'Click directly inside any AM IN, AM OUT, PM IN, or PM OUT box and type the correct time (like 7:30 AM or 4:15 PM). Your totals update right away.',
          },
          {
            lead: 'Handy shortcut buttons at the top',
            detail:
              'Click Fill from Schedule to auto-fill blank weekdays with their normal hours, Undo to step back if you made a mistake, or Clear Worksheet to start that person’s month over.',
          },
        ],
      },
      {
        heading: 'Marking Leaves, OB, CTO & Absences',
        points: [
          {
            lead: 'Choose a Day Type',
            detail:
              'On any date row, use the Type dropdown to mark Rest Day, Holiday, OB (Official Business), CTO (Compensatory Time Off), Half-Day, or Absent.',
          },
          {
            lead: 'Pick Paid CSC Leaves',
            detail:
              'If a staff member filed an approved leave (Sick Leave, Vacation Leave, Special Privilege Leave, Wellness Leave, Solo Parent, Maternity, Paternity, etc.), select it from the CSC Eligible Leaves menu so it is counted properly with pay.',
          },
        ],
      },
    ],
  },
  {
    id: 'computation',
    number: '05',
    shortTitle: 'How Totals Work',
    title: 'How Lates, Absences & Deductions Are Computed',
    summary:
      'A simple explanation of Days / Hours / Minutes (D/HH/MM), holidays, and school rules.',
    icon: Calculator,
    targetSection: 'settings',
    targetLabel: 'Open Rules & Holidays',
    keywords: [
      'formula',
      'compute',
      'deduction',
      'd/hh/mm',
      'days',
      'hours',
      'minutes',
      '480',
      '22 days',
      'grace period',
      'half-day',
      'holiday',
      'typhoon',
      'suspension',
      'salary',
    ],
    blocks: [
      {
        heading: 'Understanding D/HH/MM in Plain English',
        points: [
          {
            lead: 'What D/HH/MM means',
            detail:
              'DepEd Form 7 counts total lates, undertime, and absences as Days / Hours / Minutes. Every 8 hours (480 minutes) equals 1 full day (1/00/00). For example, 2 hours and 15 minutes late shows as 0/02/15.',
          },
          {
            lead: 'How salary deduction is estimated',
            detail:
              'The app divides the person’s Basic Monthly Salary by 22 working days to get their daily rate, then multiplies by how many days/hours/minutes are deductible.',
          },
        ],
      },
      {
        heading: 'Adding Holidays & Adjusting School Rules',
        points: [
          {
            lead: 'Mark monthly holidays & class suspensions',
            detail:
              'Go to School Settings → Rules & Holidays and add any holidays or typhoon/work suspensions for that month. Blank DTR lines on those dates will NOT be marked absent.',
          },
          {
            lead: 'Change grace period or half-day rules',
            detail:
              'In the same tab, you can set a Late Grace Period (in minutes), choose how Half-Day absences are counted, and pick which weekend days are Rest Days.',
          },
        ],
      },
    ],
  },
  {
    id: 'reports-transmittal',
    number: '06',
    shortTitle: 'Reports & Excel',
    title: 'Creating Form 7, MPWRS & Transmittal Excel Files',
    summary:
      'Review JHS and SHS reports, type reasons or status notes, and download ready-to-print Excel files.',
    icon: FileSpreadsheet,
    targetSection: 'jhs-form7',
    targetLabel: 'Open JHS Form 7',
    keywords: [
      'form 7',
      'mpwrs',
      'transmittal',
      'cause',
      'division action',
      'status note',
      'transferred',
      'resigned',
      'retired',
      'export',
      'excel',
      'print',
      'hide none',
    ],
    blocks: [
      {
        heading: 'Checking Your Reports Before Exporting',
        points: [
          {
            lead: 'Separate tabs for JHS and SHS',
            detail:
              'Use the left menu to open JHS Form 7, SHS Form 7, JHS-MPWRS, SHS-MPWRS, and Transmittals. The dates of Absences/Leaves ("A") and Lates/Undertime ("T/U") are listed clearly for each person.',
          },
          {
            lead: 'Type Cause, Division Action & Movement Notes',
            detail:
              'Click directly in the Cause or Division Action columns to type notes (for example, "With Full Pay" or "Sick Leave"). You can also add special notes like Transferred, Resigned, Retired, or Promoted.',
          },
          {
            lead: 'Optional "Hide NONE" switch',
            detail:
              'On MPWRS, turn on Hide "NONE" if you only want to show staff members who have absences, lates, or remarks.',
          },
        ],
      },
      {
        heading: 'Downloading Your Excel Reports',
        points: [
          {
            lead: 'Download one report at a time',
            detail:
              'Inside any Form 7, MPWRS, or Transmittal page, click its Export Excel button to save just that sheet, ready for printing on Legal/Folio paper.',
          },
          {
            lead: 'Download everything in one Excel file',
            detail:
              'Click the green Export Excel button at the top-right of the screen to download a complete workbook containing the DataSet, every staff member’s DTR sheet, Form 7, MPWRS, and Transmittals together.',
          },
        ],
      },
    ],
    tip: 'Every time you click the top-right Export Excel button, the app also saves a copy in Report History automatically.',
  },
  {
    id: 'email-dispatch',
    number: '07',
    shortTitle: 'Email DTRs',
    title: 'Sending DTR Copies to Staff via Gmail',
    summary:
      'Email each teacher or staff member their own monthly DTR summary in a few clicks.',
    icon: Mail,
    targetSection: 'dashboard',
    targetLabel: 'Open Dashboard',
    keywords: ['email', 'gmail', 'send', 'online mode', 'teachers', 'staff'],
    blocks: [
      {
        heading: 'How to Send DTR Emails',
        points: [
          {
            lead: 'Step 1 — Make sure staff emails are filled in',
            detail:
              'Check DataSet to make sure each employee has their email address entered.',
          },
          {
            lead: 'Step 2 — Turn on Online Mode',
            detail:
              'Switch the bottom-left toggle from Offline Mode to Online Mode so the app can connect to Gmail.',
          },
          {
            lead: 'Step 3 — Sign in & send',
            detail:
              'On the Dashboard, click Email DTRs, sign in with your school or DepEd Google account, check the list of people who will receive emails, and click Send.',
          },
        ],
      },
    ],
    tip: 'You can sign out of your Gmail account inside the Email DTRs window anytime once you finish sending.',
  },
  {
    id: 'history-sqlite',
    number: '08',
    shortTitle: 'Save & Backups',
    title: 'Saving Monthly History & Backing Up Your Files',
    summary:
      'Keep snapshots of finished months and save a single backup file to move your records to another PC.',
    icon: History,
    targetSection: 'history',
    targetLabel: 'Open Report History',
    keywords: [
      'history',
      'save',
      'backup',
      'restore',
      'database',
      'db',
      'usb',
      'flash drive',
      'new computer',
      'transfer',
    ],
    blocks: [
      {
        heading: 'Using Report History (Monthly Snapshots)',
        points: [
          {
            lead: 'Save a finished month',
            detail:
              'Click Save History at the top-right when a month is complete. This locks in a copy you can reopen anytime under Report History.',
          },
          {
            lead: 'Reopen an old month safely',
            detail:
              'Clicking Load on a saved report will automatically save a backup of what you are currently working on first, so nothing gets overwritten by accident.',
          },
        ],
      },
      {
        heading: 'Saving a Backup Copy to a Flash Drive or Another PC',
        points: [
          {
            lead: 'Download your single backup file',
            detail:
              'Go to School Settings → Advanced (or Report History) and click Download Database (.db). Save this file to a USB flash drive or Google Drive as your school backup.',
          },
          {
            lead: 'Move your records to a new computer',
            detail:
              'Install the app on the new computer, open School Settings → Advanced, click Restore Database (.db), and pick your backup file. All staff, DTRs, settings, and history will appear immediately.',
          },
        ],
      },
    ],
  },
  {
    id: 'settings-updates',
    number: '09',
    shortTitle: 'Settings & Updates',
    title: 'School Settings & Updating the Software',
    summary:
      'Update your school seal, signatories, password, and check for newer versions of the desktop app.',
    icon: Settings,
    targetSection: 'settings',
    targetLabel: 'Open School Settings',
    keywords: [
      'settings',
      'logo',
      'seal',
      'signatories',
      'principal',
      'psds',
      'hrmo',
      'updates',
      'check for updates',
      'restart',
      'password',
    ],
    blocks: [
      {
        heading: 'What Each Tab in School Settings Does',
        points: [
          {
            lead: 'School Profile',
            detail:
              'Set your School Seal/Logo, School Name, Station Code, Region & Division, and default PERA/ACA amount.',
          },
          {
            lead: 'Rules & Holidays',
            detail:
              'Add holidays/suspensions and choose late grace periods or half-day computation rules.',
          },
          {
            lead: 'Signatories',
            detail:
              'Type the names and titles of Prepared By, Certified Correct By, Approved By, HRMO, District, and PSDS that appear at the bottom of your Form 7, MPWRS, and Transmittals.',
          },
          {
            lead: 'Security & Advanced',
            detail:
              'Change your password or security questions under Security. Under Advanced, download backups or check for app updates.',
          },
        ],
      },
      {
        heading: 'Updating to a Newer Version (Windows App)',
        points: [
          {
            lead: 'Update inside the app—no need to uninstall',
            detail:
              'Switch to Online Mode, go to School Settings → Advanced, and click Check for Updates. If a newer version is ready, wait for the download bar to finish, then click Restart & Install.',
          },
          {
            lead: 'Your school data stays safe',
            detail:
              'Updating only refreshes the program itself—your saved staff list, DTRs, and school settings remain untouched.',
          },
        ],
      },
    ],
  },
  {
    id: 'troubleshooting',
    number: '10',
    shortTitle: 'Common Questions',
    title: 'Quick Answers When Something Looks Wrong',
    summary:
      'Simple fixes for Windows warnings, unmatched names, scanned photos, and starting fresh.',
    icon: HelpCircle,
    keywords: [
      'troubleshoot',
      'help',
      'error',
      'warning',
      'antivirus',
      'smartscreen',
      'run anyway',
      'scanned pdf',
      'unmatched',
      'reset',
      'blank',
    ],
    blocks: [
      {
        heading: 'Everyday Fixes',
        points: [
          {
            lead: 'A scanned PDF or photo did not read offline',
            detail:
              'Normal digital PDFs work offline. If your DTR is a camera photo or paper scan, switch to Online Mode at the bottom-left and try uploading it again.',
          },
          {
            lead: 'A DTR PDF says "Unmatched"',
            detail:
              'Check if the employee’s last name in DataSet is spelled the same way as on the PDF. If not, just pick their name manually from the dropdown next to the file before clicking Apply.',
          },
          {
            lead: 'Windows shows "Windows protected your PC" during install',
            detail:
              'For new school desktop apps, Windows may show this screen the first time you open the installer. Click More info, then click Run anyway to continue installing normally.',
          },
          {
            lead: 'Installing asks for a Serial Number',
            detail:
              'Before installing the Windows desktop app, connect to the internet and enter a valid Serial Number (PRG-XXXX-XXXX-XXXX) provided by the software owner. Each Serial Number works once unless reactivated.',
          },
          {
            lead: 'Want to clear old school name/signatories to set up a different school?',
            detail:
              'Open School Settings and click Reset to School Defaults at the top-right to wipe school details back to blank without deleting any saved DTR entries.',
          },
        ],
      },
    ],
  },
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDownloadableGuideHtml(appVersion: string): string {
  const tocHtml = MANUAL_SECTIONS.map(
    (s) =>
      `<li><a href="#${escapeHtml(s.id)}"><span>${escapeHtml(s.number)}</span> ${escapeHtml(s.shortTitle)} — ${escapeHtml(s.title)}</a></li>`
  ).join('\n');

  const bodyHtml = MANUAL_SECTIONS.map((s) => {
    const blocksHtml = s.blocks
      .map(
        (b) => `
        <div class="block">
          <h3>${escapeHtml(b.heading)}</h3>
          <ul>
            ${b.points
              .map(
                (p) =>
                  `<li><strong>${escapeHtml(p.lead)}:</strong> ${escapeHtml(p.detail)}</li>`
              )
              .join('')}
          </ul>
        </div>`
      )
      .join('');

    const tipHtml = s.tip
      ? `<div class="tip"><strong>Helpful Tip:</strong> ${escapeHtml(s.tip)}</div>`
      : '';

    return `
      <section id="${escapeHtml(s.id)}" class="chapter">
        <div class="chapter-num">Chapter ${escapeHtml(s.number)}</div>
        <h2>${escapeHtml(s.title)}</h2>
        <p class="summary">${escapeHtml(s.summary)}</p>
        ${blocksHtml}
        ${tipHtml}
      </section>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Payroll Report Generator User Guide (v${escapeHtml(appVersion)})</title>
  <style>
    :root {
      --bg: #f6f8f7;
      --card: #ffffff;
      --ink: #1b2823;
      --muted: #55665f;
      --accent: #186452;
      --accent-soft: #e9f4f0;
      --border: #dce5e0;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 20px 64px;
      background: var(--bg);
      color: var(--ink);
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      font-size: 15.5px;
      line-height: 1.75;
    }
    .container {
      max-width: 820px;
      margin: 0 auto;
    }
    header {
      background: #14362c;
      color: #f3faf7;
      border-radius: 14px;
      padding: 28px 32px;
      margin-bottom: 24px;
    }
    header .badge {
      display: inline-block;
      font-size: 12px;
      font-weight: 600;
      color: #9ed7c3;
      margin-bottom: 6px;
    }
    header h1 {
      margin: 0;
      font-size: 26px;
      line-height: 1.25;
    }
    header p {
      margin: 8px 0 0;
      color: #cfe1da;
      font-size: 14.5px;
    }
    .toc {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 24px;
    }
    .toc h2 {
      margin: 0 0 12px;
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
    }
    .toc ul {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 8px 18px;
    }
    .toc a {
      color: var(--ink);
      text-decoration: none;
      font-size: 14px;
    }
    .toc a:hover { color: var(--accent); text-decoration: underline; }
    .toc span {
      font-weight: 700;
      color: var(--accent);
      margin-right: 4px;
    }
    .chapter {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 24px 28px;
      margin-bottom: 18px;
      page-break-inside: avoid;
    }
    .chapter-num {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--accent);
    }
    .chapter h2 {
      margin: 4px 0 6px;
      font-size: 20px;
      color: var(--ink);
    }
    .summary {
      margin: 0 0 16px;
      color: var(--muted);
      font-size: 14.5px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 12px;
    }
    .block { margin-bottom: 16px; }
    .block:last-of-type { margin-bottom: 0; }
    .block h3 {
      margin: 0 0 8px;
      font-size: 15.5px;
      color: var(--ink);
    }
    .block ul {
      margin: 0;
      padding-left: 20px;
    }
    .block li {
      margin-bottom: 9px;
    }
    .tip {
      margin-top: 16px;
      background: var(--accent-soft);
      border-left: 4px solid var(--accent);
      border-radius: 8px;
      padding: 12px 14px;
      font-size: 14px;
      color: #144337;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      header { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="badge">Easy Step-by-Step Guide · Version ${escapeHtml(appVersion)}</div>
      <h1>Payroll Report Generator User Guide</h1>
      <p>Written for everyday school users—no technical background needed. Open anytime offline, or press Ctrl+P to print.</p>
    </header>
    <nav class="toc">
      <h2>Jump to a Topic</h2>
      <ul>${tocHtml}</ul>
    </nav>
    ${bodyHtml}
  </div>
</body>
</html>`;
}

export function UserManualView({
  appVersion = '1.0.2',
  onNavigate,
}: UserManualViewProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('all');

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MANUAL_SECTIONS.filter((sec) => {
      if (!q && selectedId !== 'all' && sec.id !== selectedId) return false;
      if (!q) return true;
      const hay = [
        sec.title,
        sec.shortTitle,
        sec.summary,
        ...sec.keywords,
        ...sec.blocks.flatMap((b) => [
          b.heading,
          ...b.points.map((p) => `${p.lead} ${p.detail}`),
        ]),
        sec.tip || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [query, selectedId]);

  const handleDownloadGuide = () => {
    const html = buildDownloadableGuideHtml(appVersion);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Payroll Report Generator User Guide.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div className="space-y-6">
      {/* Calm Header Bar */}
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--app-border)] pb-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-100/90 text-teal-800 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-[var(--app-ink)]">
                User Manual
              </h2>
              <span className="font-mono text-xs font-semibold text-teal-700 dark:text-[#7fd4b8]">
                v{appVersion}
              </span>
            </div>
            <p className="mt-1 text-sm text-[var(--app-ink-muted)]">
              Friendly, step-by-step instructions for beginners and everyday school users.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadGuide}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Download User Guide
        </button>
      </div>

      {/* Quick Workflow Overview */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--app-ink-muted)] uppercase">
          <Laptop className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
          <span>Your 4 Simple Steps Every Month (Click any step to open it)</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { step: '1. Add Staff List', desc: 'Fill & upload your Excel template', sec: 'dataset' as DtrAppSection },
            { step: '2. Upload DTR PDFs', desc: 'Drop Form 48 or biometric PDFs', sec: 'import-dtr' as DtrAppSection },
            { step: '3. Check Lates & Leaves', desc: 'Fix red times & pick paid leaves', sec: 'worksheets' as DtrAppSection },
            { step: '4. Save & Export Excel', desc: 'Download Form 7, MPWRS & backup', sec: 'jhs-form7' as DtrAppSection },
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={() => onNavigate?.(item.sec)}
              className="flex flex-col items-start rounded-lg border border-[var(--app-border)]/80 bg-[var(--app-surface-muted)]/70 px-4 py-3 text-left transition-colors hover:border-teal-600/50 hover:bg-[var(--app-surface)]"
            >
              <span className="text-xs font-semibold text-teal-800 dark:text-[#7fd4b8]">
                {item.step}
              </span>
              <span className="mt-1 text-xs text-[var(--app-ink-secondary)]">
                {item.desc}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Column Reader Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[250px_1fr] lg:items-start">
        {/* Sticky Table of Contents + Search */}
        <aside className="space-y-4 lg:sticky lg:top-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-ink-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search help topics..."
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] py-2.5 pr-8 pl-9 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--app-ink-muted)] hover:text-[var(--app-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <nav
            aria-label="Manual chapters"
            className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-2"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedId('all');
                setQuery('');
              }}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                selectedId === 'all' && !query
                  ? 'bg-teal-700 text-white dark:bg-teal-600'
                  : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
              }`}
            >
              <span>All Topics</span>
              <span className="font-mono text-[11px] opacity-80">
                {MANUAL_SECTIONS.length}
              </span>
            </button>

            <div className="mt-1 space-y-0.5">
              {MANUAL_SECTIONS.map((sec) => {
                const active = selectedId === sec.id && !query;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(sec.id);
                      setQuery('');
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-teal-50 font-semibold text-teal-800 dark:bg-[#193028] dark:text-[#7fd4b8]'
                        : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                      {sec.number}
                    </span>
                    <span className="truncate">{sec.shortTitle}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </aside>

        {/* Comfortable Single-Column Reading Pane */}
        <div className="max-w-3xl space-y-5">
          {filteredSections.length === 0 ? (
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-10 text-center">
              <Database className="mx-auto h-7 w-7 text-[var(--app-ink-muted)]" />
              <p className="mt-2.5 text-sm font-semibold text-[var(--app-ink)]">
                No topics match &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-xs text-[var(--app-ink-muted)]">
                Try a simpler word like &ldquo;late&rdquo;, &ldquo;PDF&rdquo;, &ldquo;leave&rdquo;, or clear your search.
              </p>
            </div>
          ) : (
            filteredSections.map((sec) => {
              const Icon = sec.icon;
              return (
                <article
                  key={sec.id}
                  className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-6 sm:p-7"
                >
                  <div className="flex flex-col justify-between gap-3 border-b border-[var(--app-border)]/70 pb-4 sm:flex-row sm:items-start">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-bold tracking-wider text-teal-700 uppercase dark:text-[#7fd4b8]">
                          Chapter {sec.number}
                        </div>
                        <h3 className="mt-0.5 text-lg font-semibold tracking-tight text-[var(--app-ink)]">
                          {sec.title}
                        </h3>
                        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--app-ink-muted)]">
                          {sec.summary}
                        </p>
                      </div>
                    </div>

                    {sec.targetSection && sec.targetLabel && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(sec.targetSection!)}
                        className="shrink-0 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink)] transition-colors hover:border-teal-600/50 hover:bg-[var(--app-surface)] whitespace-nowrap"
                      >
                        {sec.targetLabel} →
                      </button>
                    )}
                  </div>

                  <div className="mt-5 space-y-5">
                    {sec.blocks.map((block) => (
                      <div key={block.heading}>
                        <h4 className="text-sm font-semibold text-[var(--app-ink)]">
                          {block.heading}
                        </h4>
                        <ul className="mt-2.5 space-y-2.5 text-[14px] leading-[1.75] text-[var(--app-ink-secondary)]">
                          {block.points.map((point, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600 dark:bg-[#7fd4b8]" />
                              <span>
                                <strong className="font-semibold text-[var(--app-ink)]">
                                  {point.lead}:
                                </strong>{' '}
                                {point.detail}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  {sec.tip && (
                    <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-teal-200/80 bg-teal-50/70 px-4 py-3 text-[13.5px] leading-relaxed text-teal-950 dark:border-teal-800/80 dark:bg-[#193028]/80 dark:text-[#b7e8d6]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                      <span>
                        <strong>Helpful tip:</strong> {sec.tip}
                      </span>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
