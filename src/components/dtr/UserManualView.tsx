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
  Loader2,
  Mail,
  Maximize2,
  Search,
  Settings,
  ShieldCheck,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { DtrAppSection } from '../../types/dtr';
import {
  MANUAL_VISUAL_SPECS,
  renderManualVisualDataUrl,
} from '../../utils/manualVisuals';
import { downloadUserManualPdf } from '../../utils/manualPdfExport';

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
      'theme',
      'themes',
      'appearance',
      'day',
      'dusk',
      'royal',
      'parchment',
      'midnight',
      'graphite',
      'dark mode',
      'template',
      'school name',
      'email',
      'release notes',
    ],
    blocks: [
      {
        heading: 'Your First 3 Steps After Opening the App',
        points: [
          {
            lead: 'Step 1 — Create your sign-in account',
            detail:
              'On first launch, create your administrator username, email address (your DepEd, school, or Gmail address — not limited to any fixed address), password (at least 8 characters), and 2 security questions. Once registered, sign-up closes and future launches show the normal Sign In screen.',
          },
          {
            lead: 'Step 2 — Add your school details',
            detail:
              'All text fields in School Settings start completely blank after installation (only standard DepEd rules like ₱2,000 PERA/ACA and 22 working days/month are pre-set). Open School Settings in the left menu to enter your School Name, Station Code, Region & Division, signatories, and school logo.',
          },
          {
            lead: 'Step 3 — If you ever forget your password',
            detail:
              'On the sign-in screen, click Forgot password?, enter your username, and answer your 2 security questions (not case-sensitive) to set a new password right away—no internet needed. Other active sessions sign out automatically while all your school data stays untouched.',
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
            lead: 'Save History, Restore History & Generate All Reports (top-right)',
            detail:
              'Save a snapshot of your current month, jump straight to Report History to restore a previous month or worksheet, or click Generate All Reports to export all 6 official reports at once in PDF or Excel.',
          },
          {
            lead: 'Offline / Online switch (bottom-left)',
            detail:
              'Keep it on Offline Mode while doing normal DTR work—your data stays safely on your own computer. Switch to Online Mode when emailing DTRs, reading camera photos of DTRs, receiving release note pop-ups, sending developer inquiries, or checking for app updates.',
          },
          {
            lead: 'Day / Dusk & 8 paired color themes',
            detail:
              'Use the quick Day / Dusk toggle at the bottom-left anytime—it keeps your chosen color theme while switching brightness. Open School Settings → Appearance & Theme to pick from 8 themes (Pine Ledger, DepEd Royal, Warm Parchment, Midnight Indigo, Minimal Graphite, Burgundy Archive, Coastal Slate, and Olive Studio), each with its own Day and Dusk mode.',
          },
          {
            lead: 'Contact Developer & Release Notes pop-up',
            detail:
              'Click Contact Developer at the bottom-left to open the floating support box and receive direct replies. When you sign in while online, newly published Release Notes automatically pop up so you stay informed of updates.',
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
              'Put each person’s Name (LAST, FIRST M.), Employee Number, Position Title, Classification (Teaching or Non-Teaching), Dept. (JHS or SHS), Basic Monthly Salary, DOB, Sex, Civil Status, Solo Parent (Yes/No), Email Address, and Monday–Friday work hours. Both Teaching and Non-Teaching personnel belong to either JHS or SHS so they route to the right payroll and transmittal sheet automatically. Save the Excel file.',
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
            lead: 'Individual Teacher Schedules (Read from DataSet)',
            detail:
              'Each employee’s own Monday–Friday AM IN / AM OUT / PM IN / PM OUT hours are read directly from your DataSet Excel file and checked separately per weekday. Blank weekdays are treated as unscheduled days.',
          },
          {
            lead: 'Regular (Fixed) Schedule',
            detail:
              'Any row with explicit work times (for example, 7:00 AM to 4:15 PM) is automatically treated as fixed hours unless marked FLEX or Flextime.',
          },
          {
            lead: 'Flextime Schedule (7:00–9:00 AM arrival)',
            detail:
              'If a staff member is marked FLEX or Flextime, arriving anytime from 7:00 AM to 9:00 AM is NOT late. Their required time-out simply shifts to 9 hours after they arrived (for example, in at 8:15 AM means out at 5:15 PM).',
          },
          {
            lead: 'Classification (Teaching vs. Non-Teaching) & Personal Info',
            detail:
              'Setting Classification to Teaching or Non-Teaching—along with Sex, Civil Status, and optional Solo Parent—automatically determines eligible CSC leave options while Dept. (JHS or SHS) assigns the employee to the right Form 7 and MPWRS sheet.',
          },
          {
            lead: 'Leave / Service Credits (VSC & VL/SL)',
            detail:
              'Encode beginning credit balances directly in DataSet (Edit Employee) or in the optional VSC Credits, VL Credits, SL Credits, Wellness Leave, SPL Credits, and Solo Parent Leave columns of the DataSet Excel template. Per CSC Omnibus Rules on Leave: Teachers track VSC, Wellness Leave (5d/yr), and Solo Parent Leave (7d/yr if entitled); Non-Teaching Personnel track VL, SL, SPL (3d/yr), Wellness Leave (5d/yr), and Solo Parent Leave (7d/yr if entitled).',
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
            lead: 'Step 1 — Drop all your DTR PDFs at once',
            detail:
              'Open Dashboard (Step 02) or Import PDF DTRs and drag one or many Form 48 / biometric PDF files into the box. If a page has 2 DTR copies side by side, the app automatically reads the left copy cleanly.',
          },
          {
            lead: 'Step 2 — Month & Year are selected automatically',
            detail:
              'The app reads the printed Month and Year from the DTR header (or from the filename such as November 2026 if the header is missing) and switches your view automatically to the uploaded month.',
          },
          {
            lead: 'Step 3 — Only roster employees are loaded',
            detail:
              'Trailing biometric IDs like (3) or (67), MA. vs MARIA, and spaced compound names are matched automatically. Files for people who are not in your DataSet roster are automatically skipped and listed under Disregarded.',
          },
          {
            lead: 'Step 4 — Review the Uploaded DTRs Report',
            detail:
              'Below the upload box on Import PDF DTRs, a full report table lists every uploaded DTR (matched employees, loaded days, skipped files, and any errors) so you can verify your batch right away and jump straight to any worksheet.',
          },
        ],
      },
      {
        heading: 'What If Your DTR Is a Scanned PDF or Camera Photo?',
        points: [
          {
            lead: 'Built-in Offline OCR works automatically on any PC',
            detail:
              'If a DTR file is a scanned/image PDF or picture (PNG/JPG) where text cannot be highlighted, the app automatically uses its built-in offline OCR reader—no internet connection or extra API setup required on any PC. Switching to Online Mode is optional for blurry camera photos.',
          },
          {
            lead: 'Double-check before saving',
            detail:
              'Always glance at the preview times shown on screen before clicking Apply Imported DTRs so you can fix any blurry numbers right away. If DTRs were loaded under another month/year, click the quick switch button to jump to that period.',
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
      'photo',
      'picture',
      'portrait',
      'email employee',
      'actual dtr',
      'open actual dtr',
      'floating',
      'preview',
      'pop-out',
      'done',
      'cancel',
      'lock',
    ],
    blocks: [
      {
        heading: 'Reading & Fixing a Staff Member’s Monthly Sheet',
        points: [
          {
            lead: 'Open anyone’s DTR sheet',
            detail:
              'Click any employee’s name on the Dashboard or go to Employee Worksheets and pick their name from the list. You can also switch Month & Year right on the worksheet header.',
          },
          {
            lead: 'Add an Employee Photo for quick identification',
            detail:
              'Click the portrait photo placeholder beside the employee’s name to upload their picture (automatically cropped and resized for fast loading). Click the small trash icon on the photo to remove it anytime.',
          },
          {
            lead: 'Watch for red numbers',
            detail:
              'Times shown in red mean the employee arrived late or left early compared to their schedule. Normal on-time entries stay regular color.',
          },
          {
            lead: 'View the Actual Uploaded DTR in a floating box',
            detail:
              'When an employee has an uploaded PDF or image DTR, click Open Actual DTR near the top of their worksheet. A draggable floating preview window pops out so you can inspect the original DTR side-by-side beside the worksheet. Drag the title bar to move it, use Zoom (− / +) or Maximize, click Download to save a copy, or press Esc to close. If you switch to another employee while it is open, the preview automatically follows them.',
          },
          {
            lead: 'Editing rows safely with the per-row Edit button',
            detail:
              'To prevent accidental changes, every workday row is locked as read-only by default. Click the Edit button on the right side of a row to unlock its AM IN, AM OUT, PM IN, PM OUT times, Type dropdown, and Remarks field. Click Done (or press Enter) to keep your changes, or click Cancel (or press Esc) to revert that row back to how it started. The Action column is automatically hidden when printing.',
          },
          {
            lead: 'Adjust table zoom for any monitor or laptop screen',
            detail:
              'Use the Zoom bar above the Daily Time Record grid (−, slider, +, or 75% / 85% / 100% / 115% presets) to shrink or enlarge the worksheet to fit your screen cleanly without horizontal scrolling. Your zoom choice stays saved automatically while printed copies always render at 100%.',
          },
          {
            lead: 'Handy shortcut buttons at the top',
            detail:
              'Click Fill On-Time to auto-fill blank weekdays with their normal hours, Undo to step back if you made a mistake, Email Employee to send only that person’s DTR summary, or Clear to start that person’s month over.',
          },
        ],
      },
      {
        heading: 'Marking Leaves, OB, CTO & Absences',
        points: [
          {
            lead: 'Choose a Day Type',
            detail:
              'Click Edit on a date row first, then use the Type dropdown to mark Regular, OB / Travel, CTO (Compensatory Time Off), Holiday, Leave, or Custom. Click Done when finished or Cancel to discard.',
          },
          {
            lead: 'Pick Paid CSC Leaves',
            detail:
              'If a staff member filed an approved leave (Sick Leave, Vacation Leave, Special Privilege Leave, Wellness Leave, Solo Parent, Maternity, Paternity, etc.), hover or click Leave inside the Type dropdown and select it from the CSC Eligible Leaves menu so it is counted properly with pay.',
          },
          {
            lead: 'Automatic Leave / Service Credits Deduction',
            detail:
              'Every worksheet includes a Leave & Service Credits Status card matching CSC Omnibus Rules on Leave: SL-WP deducts from VSC (Teachers) or SL (Non-Teaching); VL-WP and Forced Leave (FL) deduct from VL (Non-Teaching); Wellness Leave (5d/yr, max 3 consecutive) applies to all staff; SPL (3d/yr) applies to Non-Teaching only; and Solo Parent Leave (7d/yr) appears only when Solo Parent is set to Yes. Balances carry forward automatically across months and update live whenever earlier months are edited (VSC/VL/SL cumulative; WL, SPL, and Solo Parent reset every January 1). Shortfall warnings appear whenever tagged days exceed the available balance.',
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
            lead: 'Mark monthly holidays, suspensions & target groups',
            detail:
              'Click Rules & Holidays on the Dashboard (or open School Settings → Rules & Holidays) to auto-fill national holidays or add custom events. Pick who each event Applies To (All Employees, All Teachers Only, All Non-Teaching Personnel, JHS Personnel Only, or SHS Personnel Only), then click Apply Rules in Dashboard to fill blank DTR dates for the selected groups without overriding existing punches, leaves, or entries. Open Event History anytime to review the saved log of changes and applications.',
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
            lead: 'Type Cause, Division Action, School/Assignment & Movement Notes',
            detail:
              'Click directly in the Cause or Division Action columns to type notes (for example, "With Full Pay" or "Sick Leave"). On Transmittals, you can also edit each employee’s School / Assignment inline. You can add special notes like Transferred, Resigned, Retired, or Promoted.',
          },
          {
            lead: 'Optional "Hide NONE" switch',
            detail:
              'On MPWRS, turn on Hide "NONE" if you only want to show staff members who have absences, lates, or remarks.',
          },
        ],
      },
      {
        heading: 'Downloading Your Official Reports (PDF or Excel)',
        points: [
          {
            lead: 'Generate All Reports in one click (PDF or Excel)',
            detail:
              'Click the green Generate All Reports button at the top-right to export all 6 official reports together (JHS/SHS Form 7, JHS/SHS MPWRS, and JHS/SHS Transmittals) while preserving official DepEd formatting. Choose PDF (.pdf) for print-ready exact folio pages, or Excel (.xlsx) for 6 formatted spreadsheet tabs.',
          },
          {
            lead: 'Download one report or full workbook',
            detail:
              'Inside any report page, click its Export Excel button for that single sheet. From the Generate All Reports dropdown, you can also pick Form 7 & MPWRS Only (.xlsx) or Full Workbook + Worksheets (.xlsx).',
          },
        ],
      },
    ],
    tip: 'Every time you export reports from the top-right menu, the app also saves a copy in Report History automatically.',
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
        heading: 'How to Send DTR Emails (Batch or Individual)',
        points: [
          {
            lead: 'Step 1 — Make sure staff emails are filled in',
            detail:
              'Staff email addresses are read automatically from your DataSet Excel file (you can also view or edit them inside DataSet).',
          },
          {
            lead: 'Step 2 — Turn on Online Mode',
            detail:
              'Switch the bottom-left toggle from Offline Mode to Online Mode so the app can connect to Gmail.',
          },
          {
            lead: 'Step 3 — Use any school, DepEd, or Gmail account',
            detail:
              'Click Email DTRs on the Dashboard to send to multiple staff, or click Email Employee inside a specific Employee Worksheet to email just that person. The sender email defaults to the email entered during first-time setup and can be changed anytime. Use the optional Include Leave / Service Credits status in email checkbox to choose whether to include VSC (Teachers) or VL/SL (Non-Teaching Personnel) balances in the email body alongside the daily DTR summary, deductions, and official 3-business-day correction notice. Only the employee’s individual DTR (the uploaded source file or Civil Service Form 48 DTR) is attached—administrative reports like Form 7 and MPWRS are never attached to employee emails.',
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
            lead: 'Reopen & restore a previous period safely',
            detail:
              'Click Restore History in the top bar (or open Report History) and select a saved period to restore previous worksheets, Form 7, and MPWRS. Restoring automatically backs up your current unsaved work first and keeps live employee portrait photos intact.',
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
      'theme',
      'appearance',
      'royal',
      'parchment',
      'midnight',
      'graphite',
      'release notes',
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
            lead: 'Appearance & Theme',
            detail:
              'Pick from 8 eye-comfort theme families (Pine Ledger, DepEd Royal, Warm Parchment, Midnight Indigo, Minimal Graphite, Burgundy Archive, Coastal Slate, and Olive Studio), each with paired Day and Dusk modes and live preview cards. Your chosen theme applies immediately across the whole workspace.',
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
              'Switch to Online Mode, go to School Settings → Advanced, and click Check for Updates. While checking, the status displays "Checking new updates releases". When a newer version is available, the app asks for your confirmation (Download Update) before downloading—once finished, click Restart & Install.',
          },
          {
            lead: 'Release Notes Pop-Up after login',
            detail:
              'When connected online, any newly published release notes pop up automatically after sign-in so you can review what changed or open the update link right away.',
          },
          {
            lead: 'Your school data stays safe',
            detail:
              'Updating only refreshes the program itself—your saved staff list, DTRs, photos, and school settings remain untouched.',
          },
        ],
      },
    ],
  },
  {
    id: 'support',
    number: '10',
    shortTitle: 'Contact & Support',
    title: 'Contact Developer & Support',
    summary:
      'Send feedback, suggestions, or questions directly to the developer and check replies right inside the app.',
    icon: ShieldCheck,
    keywords: [
      'contact developer',
      'support',
      'feedback',
      'suggestion',
      'question',
      'bug report',
      'reply',
      'inbox',
      'help',
    ],
    blocks: [
      {
        heading: 'How to Reach the Developer',
        points: [
          {
            lead: 'Send an inquiry from the sidebar',
            detail:
              'Click Contact Developer at the bottom-left to open the floating support box. Choose a subject category (such as Suggestion, Question, Bug Report, or Licensing), enter your message, and click Send to Developer Inbox while in Online Mode.',
          },
          {
            lead: 'Read direct developer replies inside the app',
            detail:
              'Switch to the My Inquiries tab inside Contact Developer to check replies straight from the developer. When a new reply arrives, a number badge appears on the Contact Developer button.',
          },
          {
            lead: 'Backup email & copy options',
            detail:
              'If you are offline or prefer email, the support box also lets you open your email app, send via Gmail, or copy your formatted message.',
          },
        ],
      },
    ],
    tip: 'Switch to Online Mode before sending an inquiry so your message is delivered straight to the developer inbox.',
  },
  {
    id: 'troubleshooting',
    number: '11',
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
            lead: 'A scanned PDF or blurry camera photo was skipped',
            detail:
              'Digital and scanned PDFs work automatically offline on every PC without any API setup. If a dim or skewed smartphone photo had trouble reading, try uploading a clearer image or switch to Online Mode.',
          },
          {
            lead: 'Temporary connection error during a large upload',
            detail:
              'If a scanned DTR file shows a temporary connection error during a large batch, simply re-upload the skipped file.',
          },
          {
            lead: 'A DTR PDF was skipped as "not in roster"',
            detail:
              'Only employees listed in your DataSet roster are loaded. If that person belongs on your roster, check their name spelling or add them in DataSet, then upload their DTR again.',
          },
          {
            lead: 'Windows shows "Windows protected your PC" during install',
            detail:
              'For new school desktop apps, Windows may show this screen the first time you open the installer. Click More info, then click Run anyway to continue installing normally.',
          },
          {
            lead: 'Installing asks for School Name, School ID & Serial Number',
            detail:
              'Before installing the Windows desktop app, connect to the internet and enter your assigned School Name, School ID, and Serial Number (PRG-XXXX-XXXX-XXXX) provided by the software provider. All three must match, and each key works once unless reactivated.',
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

function ManualVisualFigure({
  sectionId,
  onZoom,
}: {
  sectionId: string;
  onZoom: (sectionId: string) => void;
}) {
  const spec = MANUAL_VISUAL_SPECS[sectionId];
  const src = useMemo(() => renderManualVisualDataUrl(sectionId), [sectionId]);

  if (!spec || !src) return null;

  return (
    <figure className="mt-5 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/40">
      <div className="relative group">
        <button
          type="button"
          onClick={() => onZoom(sectionId)}
          aria-label={`Enlarge ${spec.figureNumber}`}
          className="block w-full cursor-zoom-in text-left focus:outline-none focus:ring-2 focus:ring-teal-600/40"
        >
          <img
            src={src}
            alt={`${spec.figureNumber}: ${spec.caption}`}
            className="w-full h-auto bg-white object-contain"
          />
          <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm transition-opacity group-hover:border-teal-600 group-hover:text-teal-800">
            <Maximize2 className="h-3 w-3" />
            Click to enlarge
          </span>
        </button>
      </div>

      <figcaption className="border-t border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3.5 space-y-3">
        <p className="text-xs italic text-[var(--app-ink-muted)]">
          <strong className="not-italic font-semibold text-[var(--app-ink)]">
            {spec.figureNumber}:
          </strong>{' '}
          {spec.caption}
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {spec.callouts.map((c) => (
            <div
              key={c.num}
              className="flex items-start gap-2 text-xs leading-relaxed text-[var(--app-ink-secondary)]"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-[11px] font-bold text-white">
                {c.num}
              </span>
              <span>
                <strong className="font-semibold text-[var(--app-ink)]">
                  {c.label}:
                </strong>{' '}
                {c.desc}
              </span>
            </div>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}

export function UserManualView({
  appVersion = '1.0.2',
  onNavigate,
}: UserManualViewProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('all');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [zoomedSectionId, setZoomedSectionId] = useState<string | null>(null);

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

  const handleDownloadPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    // Yield briefly so the spinner paints before generating the multi-page PDF.
    setTimeout(() => {
      try {
        downloadUserManualPdf(
          MANUAL_SECTIONS,
          appVersion,
          'Payroll Report Generator User Guide.pdf'
        );
      } finally {
        setExportingPdf(false);
      }
    }, 40);
  };

  const zoomedSpec = zoomedSectionId ? MANUAL_VISUAL_SPECS[zoomedSectionId] : null;
  const zoomedSrc = zoomedSectionId ? renderManualVisualDataUrl(zoomedSectionId) : null;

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
              Illustrated, step-by-step instructions for beginners and everyday school users.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={exportingPdf}
          onClick={handleDownloadPdf}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-[#f3faf7] transition-colors hover:bg-teal-800 disabled:opacity-70 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
        >
          {exportingPdf ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {exportingPdf ? 'Preparing PDF...' : 'Download User Guide (PDF)'}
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

                  <ManualVisualFigure
                    sectionId={sec.id}
                    onZoom={setZoomedSectionId}
                  />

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

      {/* Enlarged Visual Lightbox Modal */}
      {zoomedSpec && zoomedSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setZoomedSectionId(null)}
        >
          <div
            className="w-full max-w-5xl overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-[var(--app-border)] px-5 py-3">
              <div className="text-sm font-semibold text-[var(--app-ink)]">
                {zoomedSpec.figureNumber}: {zoomedSpec.caption}
              </div>
              <button
                type="button"
                onClick={() => setZoomedSectionId(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-[var(--app-ink-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-slate-50 p-3 sm:p-4">
              <img
                src={zoomedSrc}
                alt={`${zoomedSpec.figureNumber}: ${zoomedSpec.caption}`}
                className="w-full h-auto rounded-lg border border-slate-200 bg-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 border-t border-[var(--app-border)] px-5 py-3.5 sm:grid-cols-2">
              {zoomedSpec.callouts.map((c) => (
                <div key={c.num} className="flex items-start gap-2 text-xs text-[var(--app-ink-secondary)]">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-[11px] font-bold text-white">
                    {c.num}
                  </span>
                  <span>
                    <strong className="font-semibold text-[var(--app-ink)]">
                      {c.label}:
                    </strong>{' '}
                    {c.desc}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
