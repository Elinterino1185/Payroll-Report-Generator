export interface VisualCallout {
  num: number;
  label: string;
  desc: string;
}

export interface ManualVisualSpec {
  sectionId: string;
  figureNumber: string;
  caption: string;
  callouts: VisualCallout[];
}

export const MANUAL_VISUAL_SPECS: Record<string, ManualVisualSpec> = {
  'getting-started': {
    sectionId: 'getting-started',
    figureNumber: 'Figure 1',
    caption: 'Main screen map — where to find your template button, sidebar menu, Offline/Online toggle, and Day/Dusk theme.',
    callouts: [
      { num: 1, label: 'Left Sidebar Menu', desc: 'Click any page here to switch between Dashboard, DataSet, DTRs, Reports, Settings, and User Manual.' },
      { num: 2, label: 'Employees DataSet Template.xlsx', desc: 'Downloads a blank Excel staff list straight to your computer—no OneDrive sign-in needed.' },
      { num: 3, label: 'Save History & Export Excel', desc: 'Saves a monthly snapshot or downloads the complete Excel report workbook.' },
      { num: 4, label: 'Offline / Online & Day / Dusk', desc: 'Stay on Offline Mode for daily work. Switch to Dusk if you prefer softer dark colors.' },
    ],
  },
  dataset: {
    sectionId: 'dataset',
    figureNumber: 'Figure 2',
    caption: 'Preparing your Excel roster starting at Row 5, then managing teachers and work schedules inside DataSet.',
    callouts: [
      { num: 1, label: 'Start Typing at Row 5', desc: 'Leave header Rows 1–4 intact. Put each person’s Name, Employee No., Position, Dept, Salary, Email, and Hours.' },
      { num: 2, label: 'Upload Saved Excel File', desc: 'Drop your finished .xlsx file into the upload box in DataSet or Step 01 on the Dashboard.' },
      { num: 3, label: 'Fixed vs. Flextime Schedule', desc: 'Flextime staff arriving 7:00–9:00 AM are NOT marked late; their time-out shifts by 9 hours.' },
      { num: 4, label: 'Add / Edit One Person', desc: 'Add a new hire or edit a salary anytime without re-uploading the whole Excel file.' },
    ],
  },
  'import-dtr': {
    sectionId: 'import-dtr',
    figureNumber: 'Figure 3',
    caption: 'Import PDF DTRs screen — auto-selects Month & Year, loads matched roster employees, and skips non-roster files.',
    callouts: [
      { num: 1, label: 'Auto-Selected Month & Year', desc: 'Reads Month & Year from each DTR header (or filename like November 2026) and switches view automatically.' },
      { num: 2, label: 'Drag & Drop DTR Files', desc: 'Both digital and scanned PDFs parse offline automatically on any PC without API setup.' },
      { num: 3, label: 'Loaded Roster Match', desc: 'Handles device IDs like (3)/(67), MA. vs MARIA, and saves matches straight to their worksheet.' },
      { num: 4, label: 'Non-Roster Auto-Skipped', desc: 'Files for people not in your DataSet roster are listed under Disregarded and never loaded.' },
    ],
  },
  worksheets: {
    sectionId: 'worksheets',
    figureNumber: 'Figure 4',
    caption: 'Employee Worksheet view — spot red late/undertime entries, edit punches directly, and mark leaves or OB.',
    callouts: [
      { num: 1, label: 'Pick an Employee', desc: 'Switch between teachers and staff using the employee selector dropdown at the top.' },
      { num: 2, label: 'Quick Action Buttons', desc: 'Use Fill from Schedule to auto-fill blank weekdays, Undo to step back, or Clear to restart.' },
      { num: 3, label: 'Red Late / Undertime Cells', desc: 'Click inside any AM IN / AM OUT / PM IN / PM OUT box to correct a typo or missing punch.' },
      { num: 4, label: 'Type & CSC Leave Menu', desc: 'Mark OB, CTO, Holiday, Rest Day, Absent, or approved paid CSC leaves right on that date row.' },
    ],
  },
  computation: {
    sectionId: 'computation',
    figureNumber: 'Figure 5',
    caption: 'Plain-English D/HH/MM conversion guide and where to manage monthly holidays, suspensions, and grace periods.',
    callouts: [
      { num: 1, label: '8 Hours = 1 Full Day', desc: 'DepEd Form 7 rolls every 480 minutes (8 hours) into 1 day: e.g., 135 minutes = 0/02/15.' },
      { num: 2, label: '22 Working Days Formula', desc: 'Daily rate = Basic Monthly Salary ÷ 22. Deductions update automatically when you edit punches.' },
      { num: 3, label: 'Rules & Holidays Tab', desc: 'Add holidays or class suspensions here so blank lines on those dates are never marked absent.' },
      { num: 4, label: 'Grace Period & Half-Day', desc: 'Set optional late grace minutes and choose how half-day absences are calculated.' },
    ],
  },
  'reports-transmittal': {
    sectionId: 'reports-transmittal',
    figureNumber: 'Figure 6',
    caption: 'Official Form 7, MPWRS, and Transmittal reports — add remarks directly and export ready-to-print Excel files.',
    callouts: [
      { num: 1, label: 'JHS & SHS Report Tabs', desc: 'Open Form 7, MPWRS, or Transmittals separately from the left Official Reports menu.' },
      { num: 2, label: 'Hide "NONE" Switch', desc: 'Filter MPWRS to show only employees who have absences, lates, undertime, or remarks.' },
      { num: 3, label: 'Editable Remarks Columns', desc: 'Click inside Cause, Division Action, or Status Note cells (e.g., With Full Pay, Transferred).' },
      { num: 4, label: 'Export Sheet or Full File', desc: 'Export just this single report sheet, or use the top-right green button for the full workbook.' },
    ],
  },
  'email-dispatch': {
    sectionId: 'email-dispatch',
    figureNumber: 'Figure 7',
    caption: 'Sending individual monthly DTR summaries to teachers and staff using your Google or DepEd email account.',
    callouts: [
      { num: 1, label: 'Turn On Online Mode', desc: 'Switch the bottom-left toggle from Offline Mode to Online Mode before opening Email DTRs.' },
      { num: 2, label: 'Connect Google Account', desc: 'Sign in with your school or DepEd Gmail account inside the Email DTRs window.' },
      { num: 3, label: 'Check Recipients', desc: 'Only staff with an email address saved in DataSet will be selected for sending.' },
      { num: 4, label: 'Send DTR Summaries', desc: 'Click Send once to email each employee their own private monthly summary.' },
    ],
  },
  'history-sqlite': {
    sectionId: 'history-sqlite',
    figureNumber: 'Figure 8',
    caption: 'Report History snapshots and single-file database backups (.db) for moving records to a USB drive or new PC.',
    callouts: [
      { num: 1, label: 'Save History Button', desc: 'Click at the top-right once a month is finished to save a protected copy in Report History.' },
      { num: 2, label: 'Safe Load Button', desc: 'Reopening an old month automatically backs up your current work first so nothing is lost.' },
      { num: 3, label: 'Download Database (.db)', desc: 'Saves all staff, DTRs, settings, and history into one backup file you can keep on a USB drive.' },
      { num: 4, label: 'Restore Database (.db)', desc: 'On another PC with the app installed, pick your .db backup file to bring everything back.' },
    ],
  },
  'settings-updates': {
    sectionId: 'settings-updates',
    figureNumber: 'Figure 9',
    caption: 'School Settings tabs and in-app software updates (Windows desktop app) that keep all your school data safe.',
    callouts: [
      { num: 1, label: '4 Settings Tabs', desc: 'Switch between School Profile, Rules & Holidays, Signatories, and Security & Advanced.' },
      { num: 2, label: 'School Seal & Details', desc: 'Upload your school logo and type your School Name, Station Code, and Division.' },
      { num: 3, label: 'Signatories Block', desc: 'Enter Prepared By, Certified Correct, Approved By, HRMO, and PSDS names for reports.' },
      { num: 4, label: 'Check for Updates', desc: 'Switch to Online Mode, download the newer version, and click Restart & Install—no uninstall needed.' },
    ],
  },
  troubleshooting: {
    sectionId: 'troubleshooting',
    figureNumber: 'Figure 10',
    caption: 'Windows setup screens you will see when installing: SmartScreen warning and School/Serial online verification.',
    callouts: [
      { num: 1, label: 'Click "More info"', desc: 'If Windows displays "Windows protected your PC", click the small underlined More info link.' },
      { num: 2, label: 'Click "Run anyway"', desc: 'Opens the normal Payroll Reports Generator setup wizard safely.' },
      { num: 3, label: 'School Name & School ID', desc: 'Enter your exact assigned School Name and School ID first—both must match your key.' },
      { num: 4, label: 'Serial Number & Internet', desc: 'Type PRG-XXXX-XXXX-XXXX while connected online. Each key works once unless reactivated.' },
    ],
  },
};

const PALETTE = {
  bg: '#f4f7f5',
  windowFrame: '#e6ece8',
  white: '#ffffff',
  sidebar: '#14362c',
  sidebarHover: '#1f4b3e',
  sidebarActive: '#0f766e',
  sidebarText: '#d4e6df',
  sidebarMuted: '#89aa9e',
  topbar: '#ffffff',
  border: '#d0dbd5',
  borderStrong: '#b5c6bd',
  ink: '#182621',
  inkSec: '#445750',
  inkMuted: '#687d75',
  teal: '#0f766e',
  tealDark: '#115e59',
  tealSoft: '#e6f4f0',
  tealBorder: '#9fd3c4',
  amberBg: '#fef3c7',
  amberInk: '#92400e',
  amberBorder: '#f59e0b',
  redBg: '#fee2e2',
  redInk: '#b91c1c',
  redBorder: '#ef4444',
  blueBg: '#1e5091',
  blueDark: '#153a6b',
  grayWin: '#f0f0f0',
  pin: '#d97706',
  pinRing: '#ffffff',
};

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = '"Consolas", "Courier New", monospace';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fillRound(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5
) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight: 'normal' | '600' | 'bold' = 'normal',
  align: CanvasTextAlign = 'left',
  family = FONT
) {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, num: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(x, y, 16, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.pin;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(x, y, 16, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.pinRing;
  ctx.stroke();

  drawText(ctx, String(num), x, y + 0.5, 16, '#ffffff', 'bold', 'center');
}

function drawHighlightBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 8
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = PALETTE.pin;
  ctx.setLineDash([7, 4]);
  ctx.stroke();
  ctx.restore();
}

function drawAppWindowFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  title: string
) {
  fillRound(ctx, 12, 12, W - 24, H - 24, 14, PALETTE.bg, PALETTE.borderStrong, 2);
  // Titlebar chrome
  ctx.save();
  roundRect(ctx, 12, 12, W - 24, 38, 14);
  ctx.clip();
  ctx.fillStyle = PALETTE.windowFrame;
  ctx.fillRect(12, 12, W - 24, 38);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(12, 50);
  ctx.lineTo(W - 12, 50);
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Window dots
  ['#e57373', '#f5b041', '#52be80'].forEach((c, i) => {
    ctx.beginPath();
    ctx.arc(38 + i * 20, 31, 6, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  });
  drawText(ctx, title, W / 2, 31, 14, PALETTE.inkSec, '600', 'center');
}

function drawMiniSidebar(
  ctx: CanvasRenderingContext2D,
  activeItem: string,
  bottomToggleMode: 'offline' | 'online' = 'offline'
) {
  const sx = 14;
  const sy = 51;
  const sw = 216;
  const sh = 495;
  ctx.save();
  ctx.fillStyle = PALETTE.sidebar;
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();

  drawText(ctx, 'Payroll Reports', sx + 22, sy + 30, 16, '#ffffff', 'bold');
  drawText(ctx, 'Generator v1.0.2', sx + 22, sy + 50, 12, PALETTE.sidebarMuted, 'normal');

  const items = [
    { group: 'WORKSPACE', labels: ['Dashboard', 'Import PDF DTRs', 'Employee Worksheets', 'DataSet', 'Report History'] },
    { group: 'OFFICIAL REPORTS', labels: ['JHS Form 7', 'SHS Form 7', 'JHS-MPWRS', 'SHS-MPWRS', 'Transmittals'] },
    { group: 'SYSTEM', labels: ['School Settings', 'User Manual'] },
  ];

  let cy = sy + 82;
  for (const grp of items) {
    drawText(ctx, grp.group, sx + 18, cy, 10, PALETTE.sidebarMuted, 'bold');
    cy += 18;
    for (const label of grp.labels) {
      const isAct = label === activeItem;
      if (isAct) {
        fillRound(ctx, sx + 10, cy - 12, sw - 20, 26, 6, PALETTE.sidebarActive);
      }
      drawText(ctx, label, sx + 22, cy + 1, 12.5, isAct ? '#ffffff' : PALETTE.sidebarText, isAct ? 'bold' : 'normal');
      cy += 27;
    }
    cy += 8;
  }

  // Bottom toggles
  const by = sy + sh - 78;
  fillRound(
    ctx,
    sx + 12,
    by,
    sw - 24,
    28,
    7,
    bottomToggleMode === 'online' ? '#0d9488' : PALETTE.sidebarHover,
    '#2f6152',
    1
  );
  drawText(
    ctx,
    bottomToggleMode === 'online' ? 'Online Mode (Connected)' : 'Offline Mode (Local PC)',
    sx + sw / 2,
    by + 14,
    11.5,
    '#ffffff',
    '600',
    'center'
  );
  fillRound(ctx, sx + 12, by + 36, (sw - 30) / 2, 26, 6, '#f8fafc');
  drawText(ctx, 'Day', sx + 12 + (sw - 30) / 4, by + 49, 11.5, PALETTE.ink, 'bold', 'center');
  fillRound(ctx, sx + 18 + (sw - 30) / 2, by + 36, (sw - 30) / 2, 26, 6, PALETTE.sidebarHover);
  drawText(ctx, 'Dusk', sx + 18 + (sw - 30) * 0.75, by + 49, 11.5, PALETTE.sidebarText, '600', 'center');
}

function drawTopbar(ctx: CanvasRenderingContext2D, pageTitle: string) {
  const tx = 230;
  const ty = 51;
  const tw = 876;
  ctx.fillStyle = PALETTE.topbar;
  ctx.fillRect(tx, ty, tw, 54);
  ctx.beginPath();
  ctx.moveTo(tx, ty + 54);
  ctx.lineTo(tx + tw, ty + 54);
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawText(ctx, pageTitle, tx + 22, ty + 27, 17, PALETTE.ink, 'bold');
  // Template button
  fillRound(ctx, tx + 270, ty + 11, 250, 32, 7, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Employees DataSet Template.xlsx', tx + 395, ty + 27, 12, PALETTE.tealDark, '600', 'center');
  // Save History button
  fillRound(ctx, tx + 545, ty + 11, 130, 32, 7, PALETTE.white, PALETTE.borderStrong, 1.5);
  drawText(ctx, 'Save History', tx + 610, ty + 27, 12, PALETTE.ink, '600', 'center');
  // Export Excel button
  fillRound(ctx, tx + 690, ty + 11, 162, 32, 7, PALETTE.teal);
  drawText(ctx, 'Export Excel (All)', tx + 771, ty + 27, 12, '#ffffff', 'bold', 'center');
}

function drawGettingStarted(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — Main Workspace');
  drawMiniSidebar(ctx, 'Dashboard', 'offline');
  drawTopbar(ctx, 'Dashboard');

  // Content area
  const cx = 256;
  const cy = 128;
  fillRound(ctx, cx, cy, 822, 68, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Select Payroll Month & Year:', cx + 22, cy + 34, 14, PALETTE.ink, '600');
  fillRound(ctx, cx + 260, cy + 16, 150, 36, 7, PALETTE.bg, PALETTE.borderStrong, 1.5);
  drawText(ctx, 'December  v', cx + 335, cy + 34, 13, PALETTE.ink, '600', 'center');
  fillRound(ctx, cx + 425, cy + 16, 100, 36, 7, PALETTE.bg, PALETTE.borderStrong, 1.5);
  drawText(ctx, '2026  v', cx + 475, cy + 34, 13, PALETTE.ink, '600', 'center');
  fillRound(ctx, cx + 650, cy + 16, 148, 36, 7, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Email DTRs', cx + 724, cy + 34, 13, PALETTE.tealDark, 'bold', 'center');

  // 4 step cards
  const steps = [
    ['STEP 01', 'Upload Staff List', 'Import your saved Excel DataSet'],
    ['STEP 02', 'Import PDF DTRs', 'Drop Form 48 or biometric PDFs'],
    ['STEP 03', 'Check Worksheets', 'Review red lates & add leaves'],
    ['STEP 04', 'Export Reports', 'Download Form 7, MPWRS & more'],
  ];
  steps.forEach(([num, title, sub], i) => {
    const sx = cx + i * 210;
    const sy = 222;
    fillRound(ctx, sx, sy, 194, 118, 10, PALETTE.white, PALETTE.border, 1.5);
    drawText(ctx, num, sx + 18, sy + 26, 11, PALETTE.teal, 'bold');
    drawText(ctx, title, sx + 18, sy + 56, 15, PALETTE.ink, 'bold');
    drawText(ctx, sub, sx + 18, sy + 82, 11.5, PALETTE.inkMuted);
  });

  // Mini Sign-in tip box
  fillRound(ctx, cx, 366, 822, 150, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'First-Time Sign-In Tip (Offline Security)', cx + 24, 398, 15, PALETTE.ink, 'bold');
  drawText(ctx, '1. Choose a username and password (8+ characters) when opening the app for the first time.', cx + 24, 430, 13, PALETTE.inkSec);
  drawText(ctx, '2. Pick 2 security questions so you can reset your password anytime using "Forgot password?".', cx + 24, 458, 13, PALETTE.inkSec);
  drawText(ctx, '3. Your records auto-save automatically on this computer—no internet required for daily work.', cx + 24, 486, 13, PALETTE.tealDark, '600');

  // Highlights & pins
  drawHighlightBox(ctx, 20, 128, 204, 300, 8);
  drawPin(ctx, 18, 150, 1);

  drawHighlightBox(ctx, 496, 59, 258, 38, 8);
  drawPin(ctx, 625, 112, 2);

  drawHighlightBox(ctx, 771, 59, 315, 38, 8);
  drawPin(ctx, 930, 112, 3);

  drawHighlightBox(ctx, 22, 464, 200, 72, 8);
  drawPin(ctx, 228, 500, 4);
}

function drawDataSet(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — DataSet (Staff Roster)');
  drawMiniSidebar(ctx, 'DataSet', 'offline');
  drawTopbar(ctx, 'DataSet');

  const cx = 256;
  // Excel Template preview card
  fillRound(ctx, cx, 122, 824, 174, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Excel File: Employees DataSet Template.xlsx (Type starting at Row 5)', cx + 18, 146, 13.5, '#1d6f42', 'bold');

  const cols = ['Row', 'Full Name (LAST, FIRST)', 'Emp. No.', 'Position', 'Class.', 'Dept', 'Salary', 'Schedule'];
  const colX = [0, 40, 222, 298, 396, 488, 540, 622, 788];
  const tx = cx + 18;
  const ty = 166;
  // Header row (row 4)
  ctx.fillStyle = '#1d6f42';
  ctx.fillRect(tx, ty, 788, 28);
  cols.forEach((c, i) => {
    drawText(ctx, c, tx + colX[i] + 6, ty + 14, 11, '#ffffff', 'bold');
  });

  const rows = [
    ['5', 'DELA CRUZ, JUAN M.', '401122', 'Teacher I', 'Teaching', 'JHS', '27,000', 'Fixed 7:00-4:15'],
    ['6', 'SANTOS, MARIA L.', '401145', 'Teacher III', 'Teaching', 'SHS', '30,500', 'Flex 7:00-9:00'],
    ['7', 'REYES, ANA P.', '401189', 'Admin Asst II', 'Non-Teach', 'SHS', '21,300', 'Fixed 8:00-5:00'],
  ];
  rows.forEach((r, ri) => {
    const ry = ty + 28 + ri * 30;
    ctx.fillStyle = ri === 0 ? '#f0fdf4' : PALETTE.white;
    ctx.fillRect(tx, ry, 788, 30);
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx, ry, 788, 30);
    r.forEach((cell, ci) => {
      drawText(
        ctx,
        cell,
        tx + colX[ci] + 6,
        ry + 15,
        11,
        ci === 7 && ri === 1 ? PALETTE.tealDark : PALETTE.ink,
        ci === 0 || (ci === 7 && ri === 1) ? 'bold' : 'normal'
      );
    });
  });

  // Upload box + action bar
  fillRound(ctx, cx, 314, 412, 116, 10, PALETTE.tealSoft, PALETTE.tealBorder, 2);
  drawText(ctx, 'Upload Filled Excel DataSet (.xlsx)', cx + 206, 354, 15, PALETTE.tealDark, 'bold', 'center');
  drawText(ctx, 'Drag & drop file here or click to browse', cx + 206, 382, 12.5, PALETTE.inkSec, 'normal', 'center');

  // Schedule explanation box
  fillRound(ctx, cx + 430, 314, 394, 116, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Schedule Options', cx + 448, 338, 13.5, PALETTE.ink, 'bold');
  drawText(ctx, 'Fixed: Late if arriving after start time (e.g. 7:00 AM).', cx + 448, 368, 12, PALETTE.inkSec);
  drawText(ctx, 'Flextime: Arrive 7:00-9:00 AM with NO late;', cx + 448, 392, 12, PALETTE.tealDark, '600');
  drawText(ctx, 'out-time shifts automatically (+9 hrs).', cx + 448, 410, 12, PALETTE.inkSec);

  // Add employee bar
  fillRound(ctx, cx, 448, 824, 72, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Need to update just one teacher later? No need to re-upload Excel:', cx + 20, 484, 13, PALETTE.inkSec);
  fillRound(ctx, cx + 602, 466, 200, 36, 7, PALETTE.teal);
  drawText(ctx, '+ Add / Edit Employee', cx + 702, 484, 13, '#ffffff', 'bold', 'center');

  // Highlights & pins
  drawHighlightBox(ctx, tx - 2, ty + 26, 792, 94, 6);
  drawPin(ctx, tx + 10, ty + 28, 1);

  drawHighlightBox(ctx, cx - 2, 312, 416, 120, 10);
  drawPin(ctx, cx + 206, 308, 2);

  drawHighlightBox(ctx, cx + 428, 312, 398, 120, 10);
  drawPin(ctx, cx + 816, 314, 3);

  drawHighlightBox(ctx, cx + 598, 462, 208, 44, 8);
  drawPin(ctx, cx + 600, 456, 4);
}

function drawImportDtr(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — Import PDF DTRs');
  drawMiniSidebar(ctx, 'Import PDF DTRs', 'offline');
  drawTopbar(ctx, 'Import PDF DTRs');

  const cx = 256;
  // Month banner
  fillRound(ctx, cx, 120, 824, 52, 9, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Detected Period:', cx + 20, 146, 13.5, PALETTE.ink, '600');
  fillRound(ctx, cx + 165, 130, 195, 32, 6, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Auto: November 2026', cx + 262, 146, 13, PALETTE.tealDark, 'bold', 'center');
  drawText(ctx, 'Digital PDFs work offline. Switch Online for photos/scans.', cx + 382, 146, 11.5, PALETTE.inkMuted);

  // Dropzone
  fillRound(ctx, cx, 186, 824, 108, 10, PALETTE.tealSoft, PALETTE.tealBorder, 2);
  drawText(ctx, 'Drop Form 48 / Biometric PDF Files Here', cx + 412, 224, 17, PALETTE.tealDark, 'bold', 'center');
  drawText(ctx, 'Only employees in your DataSet roster are loaded  |  2-copy PDFs auto-read the left copy', cx + 412, 256, 12.5, PALETTE.inkSec, 'normal', 'center');

  // Matched preview list
  fillRound(ctx, cx, 310, 824, 152, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Import Results (Roster-Only Check)', cx + 18, 334, 13.5, PALETTE.ink, 'bold');

  // Row 1 matched
  fillRound(ctx, cx + 18, 354, 788, 42, 7, '#f0fdf4', '#bbf7d0', 1.2);
  drawText(ctx, 'dela_cruz_nov2026.pdf', cx + 34, 375, 12.5, PALETTE.ink, '600', 'left', MONO);
  drawText(ctx, 'LOADED', cx + 320, 375, 11.5, '#15803d', 'bold');
  drawText(ctx, 'DELA CRUZ, JUAN M.  (saved to worksheet)', cx + 425, 375, 12.5, PALETTE.ink, '600');

  // Row 2 non-roster skipped
  fillRound(ctx, cx + 18, 406, 788, 42, 7, PALETTE.amberBg, PALETTE.amberBorder, 1.5);
  drawText(ctx, 'visitor_nov2026.pdf', cx + 34, 427, 12.5, PALETTE.ink, '600', 'left', MONO);
  drawText(ctx, 'SKIPPED', cx + 320, 427, 11.5, PALETTE.amberInk, 'bold');
  drawText(ctx, 'Not in DataSet roster — listed under Disregarded', cx + 425, 427, 12.5, PALETTE.amberInk, '600');

  // Disregarded summary note
  fillRound(ctx, cx + 480, 476, 344, 40, 8, PALETTE.bg, PALETTE.border, 1.5);
  drawText(ctx, 'Disregarded Files (Non-Roster)', cx + 652, 496, 13, PALETTE.inkSec, 'bold', 'center');

  // Highlights & pins
  drawHighlightBox(ctx, cx + 160, 126, 205, 40, 8);
  drawPin(ctx, cx + 152, 122, 1);

  drawHighlightBox(ctx, cx - 2, 184, 828, 112, 10);
  drawPin(ctx, cx + 810, 190, 2);

  drawHighlightBox(ctx, cx + 14, 350, 796, 50, 7);
  drawPin(ctx, cx + 802, 375, 3);

  drawHighlightBox(ctx, cx + 14, 402, 796, 50, 7);
  drawPin(ctx, cx + 802, 427, 4);
}

function drawWorksheets(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — Employee Worksheets');
  drawMiniSidebar(ctx, 'Employee Worksheets', 'offline');
  drawTopbar(ctx, 'Employee Worksheets');

  const cx = 256;
  // Controls bar
  fillRound(ctx, cx, 120, 824, 56, 9, PALETTE.white, PALETTE.border, 1.5);
  fillRound(ctx, cx + 16, 131, 290, 34, 7, PALETTE.bg, PALETTE.borderStrong, 1.5);
  drawText(ctx, 'DELA CRUZ, JUAN M. (JHS)   v', cx + 30, 148, 12.5, PALETTE.ink, 'bold');

  const btns = [
    ['Fill from Schedule', 324, 152, PALETTE.tealSoft, PALETTE.tealDark],
    ['Undo', 488, 76, PALETTE.white, PALETTE.ink],
    ['Clear Sheet', 576, 104, PALETTE.white, PALETTE.redInk],
  ] as const;
  btns.forEach(([label, bx, bw, bg, fg]) => {
    fillRound(ctx, cx + bx, 131, bw, 34, 7, bg, PALETTE.borderStrong, 1.2);
    drawText(ctx, label, cx + bx + bw / 2, 148, 12, fg, '600', 'center');
  });

  // Table
  fillRound(ctx, cx, 192, 824, 240, 10, PALETTE.white, PALETTE.border, 1.5);
  const headers = ['Day', 'AM IN', 'AM OUT', 'PM IN', 'PM OUT', 'Day Type / CSC Leave', 'Late / UT'];
  const hx = [0, 74, 174, 274, 374, 474, 704, 824];
  ctx.fillStyle = '#e7efeb';
  ctx.fillRect(cx + 1, 193, 822, 34);
  headers.forEach((h, i) => {
    drawText(ctx, h, cx + hx[i] + 10, 210, 12, PALETTE.ink, 'bold');
  });

  const rows = [
    { d: '1 Tue', ai: '6:58 AM', ao: '12:00 PM', pi: '1:00 PM', po: '4:15 PM', t: 'Regular Workday', lu: '—', late: false },
    { d: '2 Wed', ai: '7:22 AM', ao: '12:00 PM', pi: '1:00 PM', po: '4:15 PM', t: 'Regular Workday', lu: '22 min', late: true },
    { d: '3 Thu', ai: '—', ao: '—', pi: '—', po: '—', t: 'OB / Official Business   v', lu: 'Paid', late: false, ob: true },
    { d: '4 Fri', ai: '—', ao: '—', pi: '—', po: '—', t: 'CSC: Sick Leave   v', lu: 'Paid', late: false, leave: true },
    { d: '5 Sat', ai: '—', ao: '—', pi: '—', po: '—', t: 'Rest Day', lu: '—', late: false },
  ];
  rows.forEach((r, idx) => {
    const ry = 227 + idx * 40;
    ctx.fillStyle = idx % 2 === 1 ? '#f9fbfa' : PALETTE.white;
    ctx.fillRect(cx + 1, ry, 822, 40);
    ctx.beginPath();
    ctx.moveTo(cx, ry + 40);
    ctx.lineTo(cx + 824, ry + 40);
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    drawText(ctx, r.d, cx + 10, ry + 20, 12.5, PALETTE.ink, '600');
    if (r.late) {
      fillRound(ctx, cx + hx[1] + 4, ry + 6, 90, 28, 5, PALETTE.redBg, PALETTE.redBorder, 1.5);
      drawText(ctx, r.ai, cx + hx[1] + 49, ry + 20, 12, PALETTE.redInk, 'bold', 'center');
    } else {
      drawText(ctx, r.ai, cx + hx[1] + 10, ry + 20, 12, PALETTE.inkSec);
    }
    drawText(ctx, r.ao, cx + hx[2] + 10, ry + 20, 12, PALETTE.inkSec);
    drawText(ctx, r.pi, cx + hx[3] + 10, ry + 20, 12, PALETTE.inkSec);
    drawText(ctx, r.po, cx + hx[4] + 10, ry + 20, 12, PALETTE.inkSec);
    if (r.ob || r.leave) {
      fillRound(ctx, cx + hx[5] + 4, ry + 6, 218, 28, 5, PALETTE.tealSoft, PALETTE.tealBorder, 1.2);
      drawText(ctx, r.t, cx + hx[5] + 14, ry + 20, 11.5, PALETTE.tealDark, '600');
    } else {
      drawText(ctx, r.t, cx + hx[5] + 10, ry + 20, 12, PALETTE.inkMuted);
    }
    drawText(ctx, r.lu, cx + hx[6] + 14, ry + 20, 12, r.late ? PALETTE.redInk : PALETTE.tealDark, r.late ? 'bold' : '600');
  });

  // Totals footer
  fillRound(ctx, cx, 450, 824, 68, 10, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Monthly Auto-Total (updates instantly as you edit):', cx + 22, 484, 13.5, PALETTE.ink, '600');
  drawText(ctx, 'Tardy/UT: 0/00/22   |   Absences: 0/00/00   |   Paid Leaves/OB: 2 days', cx + 430, 484, 13, PALETTE.tealDark, 'bold');

  // Highlights & pins
  drawHighlightBox(ctx, cx + 12, 127, 298, 42, 8);
  drawPin(ctx, cx + 12, 120, 1);

  drawHighlightBox(ctx, cx + 320, 127, 364, 42, 8);
  drawPin(ctx, cx + 502, 116, 2);

  drawHighlightBox(ctx, cx + hx[1], 269, 98, 36, 6);
  drawPin(ctx, cx + hx[1] + 49, 322, 3);

  drawHighlightBox(ctx, cx + hx[5], 309, 226, 78, 7);
  drawPin(ctx, cx + hx[5] + 112, 404, 4);
}

function drawComputation(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'How Lates, Absences & Deductions Work + Rules & Holidays');
  drawMiniSidebar(ctx, 'School Settings', 'offline');
  drawTopbar(ctx, 'Rules & Holidays');

  const cx = 256;
  // Visual formula block 1
  fillRound(ctx, cx, 126, 396, 170, 12, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Understanding D / HH / MM', cx + 22, 154, 15, PALETTE.ink, 'bold');
  const boxes = [
    ['D', 'Days', '8 hrs = 1 day'],
    ['HH', 'Hours', '60 min = 1 hr'],
    ['MM', 'Minutes', 'Leftover mins'],
  ];
  boxes.forEach(([k, name, sub], i) => {
    const bx = cx + 22 + i * 120;
    fillRound(ctx, bx, 176, 108, 74, 8, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
    drawText(ctx, k, bx + 54, 198, 22, PALETTE.tealDark, 'bold', 'center', MONO);
    drawText(ctx, name, bx + 54, 220, 12, PALETTE.ink, '600', 'center');
    drawText(ctx, sub, bx + 54, 237, 10.5, PALETTE.inkMuted, 'normal', 'center');
  });
  drawText(ctx, 'Example: 135 mins late = 2 hrs 15 mins = 0/02/15', cx + 22, 274, 12, PALETTE.tealDark, '600');

  // Visual formula block 2
  fillRound(ctx, cx + 418, 126, 406, 170, 12, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Salary Deduction Estimate', cx + 440, 154, 15, PALETTE.ink, 'bold');
  fillRound(ctx, cx + 440, 178, 362, 50, 8, PALETTE.bg, PALETTE.borderStrong, 1.5);
  drawText(ctx, 'Daily Rate  =  Basic Monthly Salary  /  22', cx + 621, 203, 13.5, PALETTE.ink, 'bold', 'center', MONO);
  drawText(ctx, 'Example:  PHP 27,000 / 22  =  PHP 1,227.27 per day', cx + 440, 248, 12.5, PALETTE.inkSec);
  drawText(ctx, 'Hourly Rate = Daily Rate / 8  |  Minute Rate = Daily / 480', cx + 440, 272, 11.5, PALETTE.inkMuted);

  // Rules & Holidays card
  fillRound(ctx, cx, 316, 824, 204, 12, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'School Settings  ->  Rules & Holidays Tab', cx + 22, 344, 14.5, PALETTE.ink, 'bold');

  // Holidays list
  fillRound(ctx, cx + 22, 366, 390, 132, 8, PALETTE.bg, PALETTE.border, 1.2);
  drawText(ctx, 'Monthly Holidays & Suspensions', cx + 38, 390, 13, PALETTE.ink, 'bold');
  fillRound(ctx, cx + 38, 408, 358, 30, 6, PALETTE.white, PALETTE.border, 1);
  drawText(ctx, 'Dec 8 — Feast of Immaculate Conception (Holiday)', cx + 50, 423, 11.5, PALETTE.tealDark, '600');
  fillRound(ctx, cx + 38, 446, 358, 30, 6, PALETTE.white, PALETTE.border, 1);
  drawText(ctx, 'Dec 25 — Christmas Day (Regular Holiday)', cx + 50, 461, 11.5, PALETTE.tealDark, '600');

  // Grace period box
  fillRound(ctx, cx + 432, 366, 370, 132, 8, PALETTE.bg, PALETTE.border, 1.2);
  drawText(ctx, 'Late Grace Period & Half-Day Rules', cx + 448, 390, 13, PALETTE.ink, 'bold');
  drawText(ctx, 'Grace Period (minutes):', cx + 448, 422, 12, PALETTE.inkSec);
  fillRound(ctx, cx + 630, 408, 70, 28, 6, PALETTE.white, PALETTE.borderStrong, 1.2);
  drawText(ctx, '0', cx + 665, 422, 12.5, PALETTE.ink, 'bold', 'center');
  drawText(ctx, 'Half-Day Absence:', cx + 448, 462, 12, PALETTE.inkSec);
  fillRound(ctx, cx + 600, 448, 178, 28, 6, PALETTE.white, PALETTE.borderStrong, 1.2);
  drawText(ctx, '4 hrs (0/04/00)  v', cx + 689, 462, 11.5, PALETTE.ink, '600', 'center');

  // Highlights & pins
  drawPin(ctx, cx + 10, 134, 1);
  drawPin(ctx, cx + 428, 134, 2);
  drawHighlightBox(ctx, cx + 18, 362, 398, 140, 9);
  drawPin(ctx, cx + 216, 356, 3);
  drawHighlightBox(ctx, cx + 428, 362, 378, 140, 9);
  drawPin(ctx, cx + 616, 356, 4);
}

function drawReports(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — Form 7, MPWRS & Transmittal');
  drawMiniSidebar(ctx, 'JHS Form 7', 'offline');
  drawTopbar(ctx, 'JHS Form 7');

  const cx = 256;
  // Toolbar
  fillRound(ctx, cx, 122, 824, 52, 9, PALETTE.white, PALETTE.border, 1.5);
  const tabs = ['JHS Form 7', 'SHS Form 7', 'JHS-MPWRS', 'SHS-MPWRS', 'Transmittal'];
  tabs.forEach((t, i) => {
    const active = i === 0;
    fillRound(ctx, cx + 14 + i * 102, 132, 96, 32, 6, active ? PALETTE.teal : PALETTE.bg);
    drawText(ctx, t, cx + 62 + i * 102, 148, 11.5, active ? '#ffffff' : PALETTE.inkSec, active ? 'bold' : '600', 'center');
  });
  fillRound(ctx, cx + 540, 132, 126, 32, 6, PALETTE.amberBg, PALETTE.amberBorder, 1.2);
  drawText(ctx, '[x] Hide NONE', cx + 603, 148, 11.5, PALETTE.amberInk, 'bold', 'center');
  fillRound(ctx, cx + 678, 132, 132, 32, 6, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Export Sheet', cx + 744, 148, 12, PALETTE.tealDark, 'bold', 'center');

  // Official Report Table
  fillRound(ctx, cx, 192, 824, 240, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'MONTHLY REPORT OF SERVICE (DEPED FORM 7 — JHS) — DECEMBER 2026', cx + 412, 218, 13, PALETTE.ink, 'bold', 'center');

  const hdrs = ['Employee Name', 'Days A', 'T/U (D/HH/MM)', 'Cause (Editable)', 'Division Action (Editable)'];
  const gx = [0, 210, 290, 415, 610, 800];
  ctx.fillStyle = '#e7efeb';
  ctx.fillRect(cx + 12, 238, 800, 32);
  hdrs.forEach((h, i) => {
    drawText(ctx, h, cx + 12 + gx[i] + 8, 254, 11.5, PALETTE.ink, 'bold');
  });

  const repRows = [
    ['DELA CRUZ, JUAN M.', '1 (4)', '0/00/22', 'Sick Leave (SL)', 'With Full Pay'],
    ['SANTOS, MARIA L.', '—', '0/01/05', 'Late arrival (Dec 9)', 'Deducted from Pay'],
    ['REYES, PEDRO R.', '—', '0/00/00', 'Transferred Dec 15', 'Noted'],
  ];
  repRows.forEach((r, ri) => {
    const ry = 270 + ri * 46;
    ctx.fillStyle = ri % 2 === 1 ? '#f9fbfa' : PALETTE.white;
    ctx.fillRect(cx + 12, ry, 800, 46);
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 12, ry, 800, 46);
    r.forEach((val, ci) => {
      if (ci >= 3) {
        fillRound(ctx, cx + 12 + gx[ci] + 6, ry + 8, gx[ci + 1] - gx[ci] - 12, 30, 5, '#fefce8', '#e5e7eb', 1);
      }
      drawText(ctx, val, cx + 12 + gx[ci] + 12, ry + 23, 12, ci === 2 && ri < 2 ? PALETTE.redInk : PALETTE.ink, ci === 0 ? 'bold' : 'normal');
    });
  });

  // Footer info
  fillRound(ctx, cx, 452, 824, 62, 10, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Paper-Ready Output:', cx + 22, 483, 13, PALETTE.tealDark, 'bold');
  drawText(ctx, 'All exported Excel sheets are pre-formatted for Legal / Folio printing with your school seal & signatories.', cx + 178, 483, 12.5, PALETTE.inkSec);

  // Highlights & pins
  drawHighlightBox(ctx, 20, 290, 204, 150, 8);
  drawPin(ctx, 224, 326, 1);

  drawHighlightBox(ctx, cx + 536, 128, 134, 40, 7);
  drawPin(ctx, cx + 603, 114, 2);

  drawHighlightBox(ctx, cx + 426, 268, 386, 142, 8);
  drawPin(ctx, cx + 620, 424, 3);

  drawHighlightBox(ctx, cx + 674, 128, 140, 40, 7);
  drawPin(ctx, cx + 744, 114, 4);
}

function drawEmailDispatch(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — Email DTRs via Gmail');
  drawMiniSidebar(ctx, 'Dashboard', 'online');
  drawTopbar(ctx, 'Dashboard');

  // Dimmed backdrop behind modal
  ctx.fillStyle = 'rgba(20, 54, 44, 0.25)';
  ctx.fillRect(230, 105, 876, 441);

  // Email modal
  const mx = 310;
  const my = 132;
  const mw = 700;
  const mh = 382;
  fillRound(ctx, mx, my, mw, mh, 14, PALETTE.white, PALETTE.borderStrong, 2);
  ctx.fillStyle = PALETTE.teal;
  ctx.save();
  roundRect(ctx, mx, my, mw, 52, 14);
  ctx.clip();
  ctx.fillRect(mx, my, mw, 52);
  ctx.restore();
  drawText(ctx, 'Send Monthly DTR Summaries via Gmail', mx + 24, my + 26, 16, '#ffffff', 'bold');

  // Google sign-in row
  fillRound(ctx, mx + 24, my + 72, mw - 48, 52, 8, PALETTE.bg, PALETTE.border, 1.5);
  drawText(ctx, 'Google Account:', mx + 40, my + 98, 13, PALETTE.inkSec, '600');
  fillRound(ctx, mx + 170, my + 82, 230, 32, 6, PALETTE.white, PALETTE.borderStrong, 1.2);
  drawText(ctx, 'school.admin@deped.gov.ph', mx + 285, my + 98, 12, PALETTE.ink, '600', 'center');
  fillRound(ctx, mx + 520, my + 82, 138, 32, 6, PALETTE.tealSoft, PALETTE.tealBorder, 1.2);
  drawText(ctx, 'Connected', mx + 589, my + 98, 12, PALETTE.tealDark, 'bold', 'center');

  // Recipients list
  drawText(ctx, 'Recipients (from DataSet emails):', mx + 24, my + 148, 13, PALETTE.ink, 'bold');
  const recips = [
    ['[x]  DELA CRUZ, JUAN M.', 'juan.delacruz@deped.gov.ph', 'Ready'],
    ['[x]  SANTOS, MARIA L.', 'maria.santos@deped.gov.ph', 'Ready'],
    ['[ ]  REYES, ANA P.', 'No email saved in DataSet', 'Skipped'],
  ];
  recips.forEach(([name, mail, st], i) => {
    const ry = my + 168 + i * 42;
    fillRound(ctx, mx + 24, ry, mw - 48, 36, 6, i === 2 ? '#f8fafc' : '#f0fdf4', i === 2 ? PALETTE.border : '#bbf7d0', 1);
    drawText(ctx, name, mx + 38, ry + 18, 12.5, PALETTE.ink, '600');
    drawText(ctx, mail, mx + 300, ry + 18, 12, PALETTE.inkMuted);
    drawText(ctx, st, mx + mw - 50, ry + 18, 11.5, i === 2 ? PALETTE.inkMuted : '#15803d', 'bold', 'right');
  });

  // Send button
  fillRound(ctx, mx + mw - 210, my + mh - 62, 186, 40, 8, PALETTE.teal);
  drawText(ctx, 'Send DTR Emails (2)', mx + mw - 117, my + mh - 42, 13.5, '#ffffff', 'bold', 'center');

  // Highlights & pins
  drawHighlightBox(ctx, 22, 464, 200, 36, 8);
  drawPin(ctx, 226, 482, 1);

  drawHighlightBox(ctx, mx + 166, my + 76, 496, 44, 8);
  drawPin(ctx, mx + 670, my + 80, 2);

  drawHighlightBox(ctx, mx + 20, my + 164, mw - 40, 128, 8);
  drawPin(ctx, mx + 10, my + 228, 3);

  drawHighlightBox(ctx, mx + mw - 214, my + mh - 66, 194, 48, 9);
  drawPin(ctx, mx + mw - 224, my + mh - 42, 4);
}

function drawHistory(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — Report History & Backups');
  drawMiniSidebar(ctx, 'Report History', 'offline');
  drawTopbar(ctx, 'Report History');

  const cx = 256;
  // Saved snapshots card
  fillRound(ctx, cx, 124, 824, 212, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Saved Monthly Report Snapshots', cx + 22, 152, 15, PALETTE.ink, 'bold');

  const snaps = [
    ['December 2026 Payroll Reports', 'Saved Dec 25, 2026  |  42 staff  |  Auto-saved on Export'],
    ['November 2026 Payroll Reports', 'Saved Nov 30, 2026  |  42 staff  |  Manual Snapshot'],
    ['October 2026 Payroll Reports', 'Saved Oct 31, 2026  |  41 staff  |  Manual Snapshot'],
  ];
  snaps.forEach(([title, meta], i) => {
    const ry = 176 + i * 50;
    fillRound(ctx, cx + 22, ry, 780, 42, 7, PALETTE.bg, PALETTE.border, 1);
    drawText(ctx, title, cx + 38, ry + 15, 13, PALETTE.ink, 'bold');
    drawText(ctx, meta, cx + 38, ry + 31, 11, PALETTE.inkMuted);
    fillRound(ctx, cx + 686, ry + 7, 100, 28, 6, PALETTE.teal);
    drawText(ctx, 'Load', cx + 736, ry + 21, 12, '#ffffff', 'bold', 'center');
  });

  // Backup/Restore card
  fillRound(ctx, cx, 356, 824, 162, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Backup File (.db) — Save to USB Drive or Move to a New Computer', cx + 22, 384, 14.5, PALETTE.ink, 'bold');

  fillRound(ctx, cx + 22, 408, 376, 88, 9, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Download Database (.db)', cx + 210, 440, 14.5, PALETTE.tealDark, 'bold', 'center');
  drawText(ctx, 'Saves ALL staff, DTRs, settings & history in 1 file', cx + 210, 468, 11.5, PALETTE.inkSec, 'normal', 'center');

  fillRound(ctx, cx + 426, 408, 376, 88, 9, PALETTE.bg, PALETTE.borderStrong, 1.5);
  drawText(ctx, 'Restore Database (.db)', cx + 614, 440, 14.5, PALETTE.ink, 'bold', 'center');
  drawText(ctx, 'Pick your saved .db file to restore on a new PC', cx + 614, 468, 11.5, PALETTE.inkMuted, 'normal', 'center');

  // Highlights & pins
  drawHighlightBox(ctx, 771, 59, 138, 38, 8);
  drawPin(ctx, 840, 112, 1);

  drawHighlightBox(ctx, cx + 682, 179, 108, 36, 7);
  drawPin(ctx, cx + 670, 197, 2);

  drawHighlightBox(ctx, cx + 18, 404, 384, 96, 10);
  drawPin(ctx, cx + 210, 398, 3);

  drawHighlightBox(ctx, cx + 422, 404, 384, 96, 10);
  drawPin(ctx, cx + 614, 398, 4);
}

function drawSettings(ctx: CanvasRenderingContext2D, W: number, H: number) {
  drawAppWindowFrame(ctx, W, H, 'Payroll Reports Generator — School Settings & Updates');
  drawMiniSidebar(ctx, 'School Settings', 'online');
  drawTopbar(ctx, 'School Settings');

  const cx = 256;
  // Tabs bar
  fillRound(ctx, cx, 122, 824, 46, 9, PALETTE.white, PALETTE.border, 1.5);
  const stabs = ['School Profile', 'Rules & Holidays', 'Signatories', 'Security & Advanced'];
  stabs.forEach((t, i) => {
    const active = i === 0;
    fillRound(ctx, cx + 12 + i * 200, 129, 190, 32, 6, active ? PALETTE.teal : PALETTE.bg);
    drawText(ctx, t, cx + 107 + i * 200, 145, 12, active ? '#ffffff' : PALETTE.inkSec, active ? 'bold' : '600', 'center');
  });

  // Left card: School Profile
  fillRound(ctx, cx, 186, 402, 200, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'School Profile', cx + 20, 212, 14, PALETTE.ink, 'bold');
  // Seal placeholder
  ctx.beginPath();
  ctx.arc(cx + 58, 266, 30, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.tealSoft;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PALETTE.tealBorder;
  ctx.stroke();
  drawText(ctx, 'SEAL', cx + 58, 266, 10.5, PALETTE.tealDark, 'bold', 'center');
  fillRound(ctx, cx + 102, 238, 280, 30, 6, PALETTE.bg, PALETTE.borderStrong, 1);
  drawText(ctx, 'School Name (e.g., Sample NHS)', cx + 114, 253, 11.5, PALETTE.inkMuted);
  fillRound(ctx, cx + 102, 278, 280, 30, 6, PALETTE.bg, PALETTE.borderStrong, 1);
  drawText(ctx, 'Station Code  |  Division', cx + 114, 293, 11.5, PALETTE.inkMuted);
  drawText(ctx, 'Upload your school logo PNG/JPG to show on reports.', cx + 20, 344, 11.5, PALETTE.inkMuted);

  // Right card: Signatories
  fillRound(ctx, cx + 422, 186, 402, 200, 10, PALETTE.white, PALETTE.border, 1.5);
  drawText(ctx, 'Signatories (Bottom of Reports)', cx + 442, 212, 14, PALETTE.ink, 'bold');
  ['Prepared By (DTR In-Charge)', 'Certified Correct / Principal', 'Approved By / PSDS / HRMO'].forEach((s, i) => {
    fillRound(ctx, cx + 442, 238 + i * 44, 362, 34, 6, PALETTE.bg, PALETTE.borderStrong, 1);
    drawText(ctx, s, cx + 456, 255 + i * 44, 12, PALETTE.inkSec);
  });

  // Bottom card: App updates (Advanced tab)
  fillRound(ctx, cx, 404, 824, 112, 10, PALETTE.tealSoft, PALETTE.tealBorder, 1.5);
  drawText(ctx, 'Desktop App Updates (Under Advanced Tab — Online Mode)', cx + 22, 434, 14, PALETTE.tealDark, 'bold');
  drawText(ctx, 'Updates refresh only the app. Your saved staff list, DTRs, and school settings stay completely safe.', cx + 22, 466, 12.5, PALETTE.inkSec);
  fillRound(ctx, cx + 610, 442, 192, 40, 8, PALETTE.teal);
  drawText(ctx, 'Check for Updates', cx + 706, 462, 13, '#ffffff', 'bold', 'center');

  // Highlights & pins
  drawHighlightBox(ctx, cx + 8, 125, 808, 40, 8);
  drawPin(ctx, cx + 412, 112, 1);

  drawHighlightBox(ctx, cx - 2, 184, 406, 204, 10);
  drawPin(ctx, cx + 14, 192, 2);

  drawHighlightBox(ctx, cx + 420, 184, 406, 204, 10);
  drawPin(ctx, cx + 810, 192, 3);

  drawHighlightBox(ctx, cx + 606, 438, 200, 48, 9);
  drawPin(ctx, cx + 594, 462, 4);
}

function drawTroubleshooting(ctx: CanvasRenderingContext2D, W: number, H: number) {
  fillRound(ctx, 12, 12, W - 24, H - 24, 14, '#e9eef2', PALETTE.borderStrong, 2);
  drawText(ctx, 'Windows Installation Screens You Will See', W / 2, 42, 16, PALETTE.ink, 'bold', 'center');

  // Left: SmartScreen dialog
  const lx = 44;
  const ly = 72;
  const lw = 480;
  const lh = 440;
  fillRound(ctx, lx, ly, lw, lh, 10, PALETTE.blueBg, PALETTE.blueDark, 2);
  drawText(ctx, 'Windows protected your PC', lx + 34, ly + 84, 24, '#ffffff', 'bold');
  drawText(ctx, 'Microsoft Defender SmartScreen prevented an', lx + 34, ly + 132, 14, '#e2edff');
  drawText(ctx, 'unrecognized app from starting. Running this app', lx + 34, ly + 156, 14, '#e2edff');
  drawText(ctx, 'might put your PC at risk.', lx + 34, ly + 180, 14, '#e2edff');

  // More info link
  drawText(ctx, 'More info', lx + 34, ly + 226, 15, '#ffffff', 'bold');
  ctx.beginPath();
  ctx.moveTo(lx + 34, ly + 236);
  ctx.lineTo(lx + 105, ly + 236);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Buttons at bottom
  fillRound(ctx, lx + 210, ly + 356, 118, 40, 4, 'rgba(255,255,255,0.18)', '#ffffff', 1.5);
  drawText(ctx, 'Run anyway', lx + 269, ly + 376, 13.5, '#ffffff', 'bold', 'center');
  fillRound(ctx, lx + 340, ly + 356, 110, 40, 4, '#ffffff');
  drawText(ctx, "Don't run", lx + 395, ly + 376, 13.5, PALETTE.ink, 'bold', 'center');

  // Right: NSIS Installer School & Serial dialog
  const rx = 562;
  const ry = 72;
  const rw = 514;
  const rh = 440;
  fillRound(ctx, rx, ry, rw, rh, 10, PALETTE.grayWin, '#9aa5a0', 2);
  // White header
  ctx.save();
  roundRect(ctx, rx + 2, ry + 2, rw - 4, 72, 9);
  ctx.clip();
  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(rx + 2, ry + 2, rw - 4, 72);
  ctx.restore();
  drawText(ctx, 'School & Serial Verification', rx + 24, ry + 28, 16, PALETTE.ink, 'bold');
  drawText(ctx, 'Enter your School Name, School ID, and Serial Number.', rx + 24, ry + 52, 12, PALETTE.inkMuted);

  // Fields
  drawText(ctx, 'School Name:', rx + 28, ry + 104, 13, PALETTE.ink, '600');
  fillRound(ctx, rx + 28, ry + 118, rw - 56, 36, 4, PALETTE.white, '#767676', 1.5);
  drawText(ctx, 'Your School Name', rx + 40, ry + 136, 13, PALETTE.inkSec);

  drawText(ctx, 'School ID (e.g., 301982):', rx + 28, ry + 174, 13, PALETTE.ink, '600');
  fillRound(ctx, rx + 28, ry + 188, rw - 56, 36, 4, PALETTE.white, '#767676', 1.5);
  drawText(ctx, '301982', rx + 40, ry + 206, 13, PALETTE.inkSec, 'bold', 'left', MONO);

  drawText(ctx, 'Serial Number (format: PRG-XXXX-XXXX-XXXX):', rx + 28, ry + 244, 13, PALETTE.ink, '600');
  fillRound(ctx, rx + 28, ry + 258, rw - 56, 36, 4, PALETTE.white, '#767676', 1.5);
  drawText(ctx, 'PRG-7K2M-9P4R-X8Q3', rx + 40, ry + 276, 13, PALETTE.tealDark, 'bold', 'left', MONO);

  drawText(ctx, 'Active internet required. Both School Name and School ID must', rx + 28, ry + 318, 11.5, PALETTE.inkMuted);
  drawText(ctx, 'match the Serial Number before installation can complete.', rx + 28, ry + 336, 11.5, PALETTE.inkMuted);

  // Installer footer buttons
  ctx.beginPath();
  ctx.moveTo(rx + 2, ry + 372);
  ctx.lineTo(rx + rw - 2, ry + 372);
  ctx.strokeStyle = '#c8c8c8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  fillRound(ctx, rx + 260, ry + 388, 108, 34, 4, PALETTE.white, '#888888', 1.2);
  drawText(ctx, 'Install >', rx + 314, ry + 405, 13, PALETTE.ink, 'bold', 'center');
  fillRound(ctx, rx + 382, ry + 388, 104, 34, 4, PALETTE.white, '#888888', 1.2);
  drawText(ctx, 'Cancel', rx + 434, ry + 405, 13, PALETTE.ink, 'normal', 'center');

  // Highlights & pins
  drawHighlightBox(ctx, lx + 26, ly + 206, 92, 40, 6);
  drawPin(ctx, lx + 132, ly + 226, 1);

  drawHighlightBox(ctx, lx + 204, ly + 350, 130, 52, 7);
  drawPin(ctx, lx + 269, ly + 334, 2);

  drawHighlightBox(ctx, rx + 22, ry + 112, rw - 44, 118, 7);
  drawPin(ctx, rx + 12, ry + 172, 3);

  drawHighlightBox(ctx, rx + 22, ry + 252, rw - 44, 48, 7);
  drawPin(ctx, rx + rw - 16, ry + 276, 4);
}

const RENDERERS: Record<string, (ctx: CanvasRenderingContext2D, W: number, H: number) => void> = {
  'getting-started': drawGettingStarted,
  dataset: drawDataSet,
  'import-dtr': drawImportDtr,
  worksheets: drawWorksheets,
  computation: drawComputation,
  'reports-transmittal': drawReports,
  'email-dispatch': drawEmailDispatch,
  'history-sqlite': drawHistory,
  'settings-updates': drawSettings,
  troubleshooting: drawTroubleshooting,
};

const cachedDataUrls = new Map<string, string>();

export const MANUAL_VISUAL_WIDTH = 1120;
export const MANUAL_VISUAL_HEIGHT = 560;

export function renderManualVisualDataUrl(sectionId: string): string | null {
  if (typeof document === 'undefined') return null;
  const cached = cachedDataUrls.get(sectionId);
  if (cached) return cached;

  const renderer = RENDERERS[sectionId];
  if (!renderer) return null;

  const canvas = document.createElement('canvas');
  canvas.width = MANUAL_VISUAL_WIDTH;
  canvas.height = MANUAL_VISUAL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(0, 0, MANUAL_VISUAL_WIDTH, MANUAL_VISUAL_HEIGHT);
  renderer(ctx, MANUAL_VISUAL_WIDTH, MANUAL_VISUAL_HEIGHT);

  const dataUrl = canvas.toDataURL('image/png');
  cachedDataUrls.set(sectionId, dataUrl);
  return dataUrl;
}
