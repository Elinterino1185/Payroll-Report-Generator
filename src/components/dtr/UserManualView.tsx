import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileUp,
  HelpCircle,
  History,
  Laptop,
  Mail,
  Printer,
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

interface ManualSection {
  id: string;
  number: string;
  title: string;
  summary: string;
  icon: typeof BookOpen;
  targetSection?: DtrAppSection;
  targetLabel?: string;
  keywords: string[];
  blocks: {
    heading: string;
    items: string[];
  }[];
  tip?: string;
}

const MANUAL_SECTIONS: ManualSection[] = [
  {
    id: 'getting-started',
    number: '01',
    title: 'Getting Started & Workspace Navigation',
    summary:
      'Logging in as Administrator, setting recovery questions, using the top bar, and toggling Offline/Online and Day/Dusk modes.',
    icon: ShieldCheck,
    targetSection: 'dashboard',
    targetLabel: 'Open Dashboard',
    keywords: [
      'login',
      'password',
      'admin',
      'security questions',
      'offline',
      'online',
      'theme',
      'day',
      'dusk',
      'header',
      'template',
    ],
    blocks: [
      {
        heading: 'First-Time Administrator Setup',
        items: [
          'On first launch, create your Administrator username and password (minimum 8 characters) and choose 2 password recovery security questions.',
          'All local employee rosters, DTR worksheets, and saved snapshots remain protected behind your administrator session.',
          'If you forget your password later, use Forgot Password on the login screen to reset it offline using your 2 security questions.',
        ],
      },
      {
        heading: 'Top Header Bar & Sidebar Controls',
        items: [
          'Download Template: Click Employees DataSet Template.xlsx in the center of the top header bar anytime to open the official Excel roster template.',
          'Period Selector (Month & Year): Located on the Dashboard; switching months automatically isolates DTR logs while preserving your school roster and schedules.',
          'Top Right Actions: Save History creates or updates a snapshot, Import DTRs jumps straight to PDF/image DTR importing, and Export Excel generates the complete DepEd workbook.',
          'Sidebar Toggles: Switch between Offline Mode (safe for daily DTR preparation) and Online Mode (required for Gmail DTR dispatch, photo/scan OCR, and software updates), or Day and Dusk themes.',
        ],
      },
    ],
    tip: 'Keep Offline Mode active during regular monthly DTR preparation so the app runs strictly offline on your PC, and toggle Online Mode only when emailing DTRs, scanning image DTRs, or checking updates.',
  },
  {
    id: 'dataset',
    number: '02',
    title: 'Preparing & Uploading the Employee DataSet',
    summary:
      'Downloading the Excel template, configuring fixed vs. flextime schedules, and setting CSC Leave eligibility profiles.',
    icon: Users,
    targetSection: 'dataset',
    targetLabel: 'Open DataSet',
    keywords: [
      'dataset',
      'excel',
      'xlsx',
      'roster',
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
      'csc',
      'template',
    ],
    blocks: [
      {
        heading: 'Uploading Your DataSet Excel (.xlsx / .xlsm / .csv)',
        items: [
          'Click Employees DataSet Template.xlsx in the top bar if you need a fresh copy of the DepEd roster workbook.',
          'Drag and drop your workbook into Upload DataSet Excel on the Dashboard or click Import DataSet Excel inside the DataSet view.',
          'Adjust the Start Row (default row 5: DataSet!A5:A) and optional End Row if your template starts or stops on specific rows.',
          'Required data includes Employee Name (LAST, FIRST M.), Employee No., Position Title, Department (JHS, SHS, or NTP), Payroll Group (JHS or SHS Form 7/MPWRS), Basic Monthly Salary, PERA/ACA, Email, and Mon–Fri schedules.',
        ],
      },
      {
        heading: 'Fixed vs. Full Flextime Schedules & CSC Leave Profiles',
        items: [
          'Fixed Schedule: Uses exact Monday–Friday AM IN, AM OUT, PM IN, and PM OUT times from the DataSet.',
          'Full Flextime (7:00–9:00 AM / 4:00–6:00 PM): Ideal for non-teaching or qualified personnel; arrival up to 9:00 AM is allowed without tardiness, and required afternoon departure shifts dynamically (arrival time + 9 hours total including lunch, capped within 4:00–6:00 PM).',
          'CSC Leave Profile: Set Personnel Category (Teaching vs. Non-Teaching), Gender, Civil Status, and Solo Parent flag per employee so worksheets automatically filter only legally eligible CSC leave types (e.g., PVP/VSC for teaching vs. VL/SL/SPL/FL for non-teaching, Paternity for married males, Maternity/VAWC/SLBW for females).',
        ],
      },
    ],
    tip: 'You can add, edit, or delete individual employees directly inside the DataSet tab without re-uploading the entire Excel workbook.',
  },
  {
    id: 'import-dtr',
    number: '03',
    title: 'Importing Form 48 & Biometric DTR Files',
    summary:
      'Bulk importing text-based PDFs offline, scanning image/photo DTRs online, and reviewing employee confidence matches.',
    icon: FileUp,
    targetSection: 'import-dtr',
    targetLabel: 'Open Import PDF DTRs',
    keywords: [
      'import',
      'pdf',
      'dtr',
      'form 48',
      'biometric',
      'two-up',
      'scan',
      'ocr',
      'photo',
      'png',
      'jpg',
      'match',
      'surname',
    ],
    blocks: [
      {
        heading: 'Bulk Upload & Automatic Matching',
        items: [
          'Drop one or dozens of Form 48 / biometric DTR PDFs at once onto Import PDF DTRs (or Step 02 on the Dashboard).',
          'Text-based PDFs are parsed 100% locally and offline inside your computer with zero internet required.',
          'Two-Up Form 48 PDFs: When a PDF contains duplicate left/right DTR copies side by side, the importer reads the left copy automatically so afternoon punches are never dropped.',
          'Matched Confidence Badges: Employees match automatically by Exact Name, Surname, or Employee Number. Non-roster PDFs are flagged so you can manually assign them to a staff member or disregard them.',
        ],
      },
      {
        heading: 'Scanned Image PDFs & Photos (PNG / JPG / WebP)',
        items: [
          'If a PDF is an image scan without selectable text (or is a camera photo of a printed Form 48), switch to Online Mode so AI OCR can extract the daily AM/PM timestamps.',
          'Review staged timestamps in the preview cards before clicking Apply Imported DTRs to fill the selected month’s employee worksheets.',
        ],
      },
    ],
    tip: 'The importer automatically detects the Month and Year written inside the DTR PDF header and warns you if files belong to a different payroll period.',
  },
  {
    id: 'worksheets',
    number: '04',
    title: 'Editing Employee Worksheets & CSC Leaves',
    summary:
      'Adjusting daily timestamps, marking CSC leaves/OB/CTO, filling schedules, undoing changes, and checking tardiness/undertime.',
    icon: Table2,
    targetSection: 'worksheets',
    targetLabel: 'Open Employee Worksheets',
    keywords: [
      'worksheet',
      'timestamps',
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
      'fill schedule',
    ],
    blocks: [
      {
        heading: 'Daily Timestamp Editing & Visual Indicators',
        items: [
          'Select any staff member from the left roster list (filterable by search, All, JHS, SHS, or NTP).',
          'Edit AM IN, AM OUT, PM IN, or PM OUT directly in 12-hour or 24-hour time formats.',
          'Red Timestamps indicate a late arrival or early departure compared to the employee’s DataSet schedule (or flextime departure window).',
          'Quick Toolbar: Fill from Schedule populates blank weekdays with expected punches for testing/OB adjustments, Undo reverts recent edits step-by-step, and Clear Worksheet resets the month for that employee.',
        ],
      },
      {
        heading: 'Day Types, Excuses & CSC Leave Menu',
        items: [
          'Use the Type / Remark selector on any date to mark Present, Rest Day, Holiday, OB (Official Business), CTO (Compensatory Time Off), Absent, or Half-Day.',
          'Hover or open CSC Eligible Leaves to apply paid leave credits filtered to that employee’s profile (e.g., Vacation Leave, Sick Leave, Forced Leave, SPL, Wellness Leave, Solo Parent Leave, Maternity, Paternity, SLBW, VAWC, or Calamity Leave).',
          'Paid CSC leaves count cleanly under Form 7 absence-date tracking without triggering salary deductions.',
        ],
      },
    ],
  },
  {
    id: 'computation',
    number: '05',
    title: 'Attendance Computation & Deduction Rules',
    summary:
      'Understanding D/HH/MM formatting, 22 working days, 480 minutes/day, half-day rules, grace periods, and monthly holidays.',
    icon: Calculator,
    targetSection: 'settings',
    targetLabel: 'Open Rules & Holidays',
    keywords: [
      'formula',
      'computation',
      'deduction',
      'd/hh/mm',
      '480',
      '22 days',
      'grace period',
      'half-day',
      'holiday',
      'suspension',
      'salary',
    ],
    blocks: [
      {
        heading: 'DepEd Standard Conversion & Salary Estimate',
        items: [
          'Standard Full Day = 480 minutes (8 hours), formatted as D/HH/MM where 1/00/00 equals 1 full day.',
          'Estimated Salary Deduction = (Basic Monthly Salary / Working Days per Month) × (Total Deductible Minutes / Minutes per Full Day), using the default DepEd 22 working days/month.',
          'Flextime Computation: Arrivals before or at Flex End incur 0 tardiness; departures earlier than (AM IN + 9 hours, clamped within Flex Out window) count as undertime.',
        ],
      },
      {
        heading: 'Customizing Rules & Monthly Holidays',
        items: [
          'Open School Settings → Rules & Holidays to configure Working Days/Month, Minutes per Full Day, Late Grace Period (minutes), Half-Day Absence Rule (Exact scheduled AM/PM minutes vs. Fixed 4 hours), and Weekend Rest Day toggle.',
          'Add specific Day of Month entries (e.g., Special Non-Working Day or Typhoon Suspension) per active month/year so those dates are excluded from absences across all staff worksheets.',
        ],
      },
    ],
  },
  {
    id: 'reports-transmittal',
    number: '06',
    title: 'Form 7, MPWRS & Transmittal Exports',
    summary:
      'Reviewing JHS/SHS Form 7, MPWRS, Cause & Division Action, Personnel Movement Notes, and exporting official Excel workbooks.',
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
      'deployed',
      'export',
      'excel',
      'with full pay',
    ],
    blocks: [
      {
        heading: 'Official Report Columns & Sub-Rows',
        items: [
          'JHS and SHS Form 7 separate Absence / Paid Leave dates ("A" sub-row) from Tardiness / Undertime dates ("T/U" sub-row), listing day numbers cleanly without repeating month names.',
          'Dy/Hr/Mi reflects total leave/absence/tardiness duration, while MPWRS highlights deductible totals and estimated pay impact.',
          'Click any row’s Cause or Division Action field to edit inline, or attach a Personnel Status / Movement Note (Transferred, Deployed Out/In, Promoted, Reassigned, Resigned, Retired, Deceased) with automatic merged-column formatting.',
        ],
      },
      {
        heading: 'Exporting Single Reports or Full DepEd Workbook',
        items: [
          'Use Export Excel in any Form 7, MPWRS, or Transmittal view to download that single sheet (with an optional toggle to hide "NONE" values for cleaner printing).',
          'Use Form 7 & MPWRS on the Dashboard to export the combined monthly Form 7 + MPWRS pair, or Full Workbook / Export Excel in the top header to export DataSet, all individual employee DTR tabs, JHS/SHS Form 7, MPWRS, and Transmittals in one .xlsx file.',
          'Every Excel export automatically creates an auto-saved snapshot in Report History for audit safety.',
        ],
      },
    ],
  },
  {
    id: 'email-dispatch',
    number: '07',
    title: 'Emailing Individual DTRs via Gmail',
    summary:
      'Connecting your Gmail account in Online Mode and sending monthly DTR summaries directly to employees.',
    icon: Mail,
    targetSection: 'dashboard',
    targetLabel: 'Go to Dashboard',
    keywords: [
      'email',
      'gmail',
      'send',
      'dispatch',
      'online mode',
      'oauth',
    ],
    blocks: [
      {
        heading: 'Sending Employee DTR Emails',
        items: [
          'Ensure each employee has a valid email address saved in their DataSet profile.',
          'Switch the sidebar Internet toggle to Online Mode.',
          'On the Dashboard, click Email DTRs, connect your Google / DepEd Gmail account via the secure sign-in popup, verify the recipient list, and send individual DTR summaries in batch.',
        ],
      },
    ],
    tip: 'Gmail tokens stay strictly in your current browser/app session for security and can be disconnected anytime inside the Email DTRs dialog.',
  },
  {
    id: 'history-sqlite',
    number: '08',
    title: 'Report History & SQLite (.db) Backups',
    summary:
      'Saving monthly snapshots, restoring past months, and exporting/importing your portable SQLite database file.',
    icon: History,
    targetSection: 'history',
    targetLabel: 'Open Report History',
    keywords: [
      'history',
      'snapshot',
      'sqlite',
      'database',
      'db',
      'backup',
      'restore',
      'transfer',
      'pc',
    ],
    blocks: [
      {
        heading: 'Working with Monthly Snapshots (Report History)',
        items: [
          'Click Save History in the top bar (or inside Report History) to freeze a complete monthly snapshot of your DataSet, DTR logs, holidays, and school settings.',
          'Loading a snapshot opens it for review or re-export without discarding your active draft—the system auto-backs up unsaved workspace changes first.',
          'Use Update History to overwrite an open snapshot after corrections, or Duplicate to branch a copy.',
        ],
      },
      {
        heading: 'Portable SQLite Database (.db) Backup & Restore',
        items: [
          'All employees, monthly DTR sheets, settings, and snapshots persist automatically on disk inside payroll-reports.db.',
          'Go to School Settings → Advanced (or Report History) and click Download Database (.db) to save a single portable backup file to a USB drive or cloud storage.',
          'When moving to another Windows PC, install Payroll Reports Generator, open School Settings → Advanced → Restore Database (.db), and select your saved .db file to restore all months and rosters immediately.',
        ],
      },
    ],
  },
  {
    id: 'settings-updates',
    number: '09',
    title: 'School Settings & Desktop Software Updates',
    summary:
      'Configuring logos, signatories, security questions, and updating the Windows desktop app directly inside Advanced settings.',
    icon: Settings,
    targetSection: 'settings',
    targetLabel: 'Open School Settings',
    keywords: [
      'settings',
      'logo',
      'signatories',
      'psds',
      'hrmo',
      'updates',
      'check for updates',
      'desktop',
      'installer',
      'advanced',
    ],
    blocks: [
      {
        heading: 'Five Organized Settings Tabs',
        items: [
          'School Profile: Upload your school seal/logo (PNG/JPG/WebP up to 5 MB) and edit School Name, Station Code, Region/Division, and Default PERA/ACA.',
          'Rules & Holidays: Adjust DepEd attendance thresholds and monthly holiday/suspension dates.',
          'Signatories: Configure Prepared By, Certified Correct By, Approved By, HRMO, District Name, and PSDS Transmittal header labels.',
          'Security: Update your Administrator Password and refresh your 2 offline Security Recovery Questions.',
          'Advanced: Switch Offline/Online Mode, Check for Updates (and Restart & Install in desktop mode), and Download/Restore your SQLite .db backup.',
        ],
      },
      {
        heading: 'Direct In-App Windows Updates',
        items: [
          'Starting from desktop v1.0.1+, switch to Online Mode and open School Settings → Advanced → Check for Updates.',
          'When a newer release is available on GitHub, it downloads automatically and displays a Restart & Install button—your SQLite data stays untouched during updates.',
        ],
      },
    ],
  },
  {
    id: 'troubleshooting',
    number: '10',
    title: 'Troubleshooting & Quick FAQ',
    summary:
      'Answers for scanned PDF imports, unmatched employees, offline mode blocks, and migrating data safely.',
    icon: HelpCircle,
    keywords: [
      'troubleshoot',
      'faq',
      'error',
      'scanned pdf',
      'offline',
      'unmatched',
      'api',
      '503',
      'restore',
    ],
    blocks: [
      {
        heading: 'Common Questions & Solutions',
        items: [
          '“Offline Mode” or photo/scan PDF error when uploading DTRs: Text-based Form 48 PDFs always import offline. Only scanned image PDFs or phone photos require Online Mode and a configured server Gemini API key.',
          'Employee appears as Unmatched during DTR import: Verify the surname in your DataSet matches the Form 48 header, or manually pick the employee in the staging dropdown before clicking Apply.',
          'Upgrading the Windows desktop software: Installing a newer Setup .exe or using Check for Updates never deletes your database; your records live separately in your user AppData folder.',
          'Downloading the Employees DataSet Template: Click Employees DataSet Template.xlsx in the center of the top bar (requires internet access to DepEd SharePoint).',
        ],
      },
    ],
  },
];

export function UserManualView({
  appVersion = '1.0.1',
  onNavigate,
}: UserManualViewProps) {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string>('all');

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MANUAL_SECTIONS.filter((sec) => {
      if (activeId !== 'all' && sec.id !== activeId) return false;
      if (!q) return true;
      const hay = [
        sec.title,
        sec.summary,
        ...sec.keywords,
        ...sec.blocks.flatMap((b) => [b.heading, ...b.items]),
        sec.tip || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [query, activeId]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-[var(--app-ink)]">
                User Manual &amp; Operations Guide
              </h2>
              <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-[#7fd4b8]">
                v{appVersion}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--app-ink-muted)]">
              Complete offline-ready reference for DepEd DTR import, CSC leave tracking, Form 7, MPWRS, Transmittals, and SQLite backups.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-ink)] transition-colors hover:border-teal-600/50 hover:bg-[var(--app-surface-muted)] whitespace-nowrap shrink-0"
        >
          <Printer className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
          Print / Save PDF
        </button>
      </div>

      {/* Quick Workflow Strip */}
      <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--app-ink-muted)]">
          <Laptop className="h-3.5 w-3.5 text-teal-700 dark:text-[#7fd4b8]" />
          <span>Standard Monthly Payroll Workflow</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { step: '1. Load Roster', desc: 'Upload DataSet Excel & schedules', sec: 'dataset' as DtrAppSection },
            { step: '2. Import DTRs', desc: 'Drop Form 48 / biometric PDFs', sec: 'import-dtr' as DtrAppSection },
            { step: '3. Verify Leaves', desc: 'Check red punches & CSC leaves', sec: 'worksheets' as DtrAppSection },
            { step: '4. Export & Save', desc: 'Export Form 7/MPWRS & .db backup', sec: 'jhs-form7' as DtrAppSection },
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={() => onNavigate?.(item.sec)}
              className="flex flex-col items-start rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-2.5 text-left transition-colors hover:border-teal-600/50 hover:bg-[var(--app-surface)]"
            >
              <span className="text-xs font-semibold text-teal-800 dark:text-[#7fd4b8]">
                {item.step}
              </span>
              <span className="mt-0.5 text-[11px] text-[var(--app-ink-secondary)]">
                {item.desc}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Search + Chapter Filter */}
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--app-ink-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search manual (e.g., flextime, CSC, SQLite, Form 7)..."
            className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] py-2 pl-8 pr-8 text-xs text-[var(--app-ink)] placeholder:text-[var(--app-ink-muted)] focus:border-teal-600 focus:outline-none dark:focus:border-teal-400"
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

        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--app-border)] pb-1 lg:border-b-0 lg:pb-0">
          <button
            type="button"
            onClick={() => setActiveId('all')}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeId === 'all'
                ? 'bg-teal-700 text-white dark:bg-teal-600'
                : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
            }`}
          >
            All Chapters ({MANUAL_SECTIONS.length})
          </button>
          {MANUAL_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveId(sec.id)}
              className={`rounded-md px-2 py-1.5 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                activeId === sec.id
                  ? 'bg-teal-700 text-white dark:bg-teal-600'
                  : 'text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]'
              }`}
              title={sec.title}
            >
              {sec.number}
            </button>
          ))}
        </div>
      </div>

      {/* Chapters */}
      {filteredSections.length === 0 ? (
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-8 text-center">
          <Database className="mx-auto h-7 w-7 text-[var(--app-ink-muted)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--app-ink)]">
            No manual sections match &ldquo;{query}&rdquo;
          </p>
          <p className="mt-1 text-xs text-[var(--app-ink-muted)]">
            Try clearing your search or selecting All Chapters.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredSections.map((sec) => {
            const Icon = sec.icon;
            return (
              <section
                key={sec.id}
                className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 break-inside-avoid"
              >
                <div className="flex flex-col justify-between gap-3 border-b border-[var(--app-border)]/80 pb-3.5 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700 dark:bg-[#1e352d] dark:text-[#7fd4b8]">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-teal-700 dark:text-[#7fd4b8]">
                          CHAPTER {sec.number}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-[var(--app-ink)]">
                        {sec.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--app-ink-secondary)]">
                        {sec.summary}
                      </p>
                    </div>
                  </div>

                  {sec.targetSection && sec.targetLabel && onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(sec.targetSection!)}
                      className="no-print shrink-0 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--app-ink)] transition-colors hover:border-teal-600/50 hover:bg-[var(--app-surface)] whitespace-nowrap"
                    >
                      {sec.targetLabel} →
                    </button>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {sec.blocks.map((block) => (
                    <div
                      key={block.heading}
                      className="rounded-lg border border-[var(--app-border)]/70 bg-[var(--app-surface-muted)]/60 p-3.5"
                    >
                      <h4 className="text-xs font-semibold text-[var(--app-ink)]">
                        {block.heading}
                      </h4>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--app-ink-secondary)]">
                        {block.items.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600 dark:bg-[#7fd4b8]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {sec.tip && (
                  <div className="mt-3.5 flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-xs text-teal-950 dark:border-teal-800 dark:bg-[#193028] dark:text-[#b7e8d6]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-[#7fd4b8]" />
                    <span>
                      <strong>Tip:</strong> {sec.tip}
                    </span>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
