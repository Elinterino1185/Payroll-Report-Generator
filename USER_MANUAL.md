# Payroll Reports Generator — User Manual

**DepEd DTR, Form 7, MPWRS & Transmittal Software**

This manual covers every module in **Payroll Reports Generator** (Web & Windows Desktop App) — from loading your employee roster and importing Form 48 / biometric DTR PDFs to computing deductions, assigning CSC leaves, generating Form 7 / MPWRS / Transmittals, dispatching Gmail DTR emails, and backing up your SQLite `.db` database.

---

## Standard Monthly Workflow

1. **Load Roster (`DataSet`)** — Import your DepEd `DataSet` Excel workbook or manage individual staff profiles and Mon–Fri schedules.
2. **Import DTRs (`Import PDF DTRs`)** — Drag and drop Form 48 / biometric PDFs (works offline for text PDFs) or scanned DTR images (Online Mode).
3. **Verify Worksheets & Leaves (`Employee Worksheets`)** — Review red late/undertime indicators, apply eligible CSC leaves / OB / CTO, and verify monthly holidays.
4. **Export & Save (`Form 7`, `MPWRS`, `Transmittal`, `Report History`)** — Finalize Cause/Division Action or Personnel Movement Notes, export official `.xlsx` files, and back up your `.db` file.

---

## Chapter 01 — Getting Started & Workspace Navigation

### First-Time Administrator Setup
- On first launch, create your Administrator **Username** and **Password** (at least 8 characters) and configure **2 Security Recovery Questions**.
- If you forget your password later, click **Forgot Password** on the login screen to reset it offline using your 2 security answers.

### Top Header Bar & Sidebar Controls
- **Download Template (`Employees DataSet Template.xlsx`)**: Located in the center of the top header bar; opens the DepEd SharePoint template directly in your browser.
- **Month / Year Selector**: Found on the Dashboard. Changing periods isolates attendance logs for that month while preserving your roster, schedules, and school settings.
- **Top-Right Quick Actions**:
  - **Save History / Update History**: Saves a frozen snapshot of the current payroll period.
  - **Import DTRs**: Jumps directly to bulk DTR upload.
  - **Export Excel**: Generates the full multi-sheet DepEd workbook (`.xlsx`).
- **Sidebar Mode Toggles**:
  - **Offline / Online**: Keep **Offline Mode** active during daily preparation. Toggle **Online Mode** when emailing DTRs via Gmail, scanning photo/image DTRs, or checking software updates.
  - **Day / Dusk**: Switches between light and dark workspace themes.

---

## Chapter 02 — Preparing & Uploading the Employee DataSet

### Uploading Your Workbook
- Supports `.xlsx`, `.xlsm`, `.xls`, and `.csv` workbooks.
- Default range starts at **`DataSet!A5:A`**; adjust the Start Row or End Row inside **DataSet** if your roster layout differs.
- Core fields: **Name** (`LAST, FIRST M.`), **Emp No.**, **Position Title**, **Department** (`JHS`, `SHS`, or `NTP`), **Payroll Group** (`JHS` or `SHS`), **Basic Monthly Salary**, **PERA/ACA**, **Email**, and **Mon–Fri Schedules**.

### Fixed vs. Full Flextime Schedules
- **Fixed Schedule**: Uses exact Mon–Fri AM IN, AM OUT, PM IN, and PM OUT times.
- **Full Flextime (7:00–9:00 AM / 4:00–6:00 PM)**:
  - Arrivals between 7:00 AM and 9:00 AM incur zero tardiness.
  - Required afternoon departure shifts dynamically based on arrival (`AM IN + 9 hours` including 1-hour lunch, within the 4:00–6:00 PM band).

### CSC Leave Profiles
Assign **Personnel Category** (`Teaching` vs. `Non-Teaching`), **Gender**, **Civil Status**, and **Solo Parent** status per employee. Worksheets automatically filter eligible CSC leave types accordingly (e.g., PVP/VSC for teaching vs. VL/SL/SPL/FL for non-teaching, Paternity Leave for married males, Maternity/VAWC/SLBW for females).

---

## Chapter 03 — Importing Form 48 & Biometric DTR Files

- **Text-Based PDFs (100% Offline)**: Processed directly on your computer without internet access.
- **Two-Up Form 48 PDFs**: Automatically reads the **left DTR copy** when two copies appear side-by-side so afternoon punches are preserved.
- **Scanned Image PDFs / Photos (`PNG`, `JPG`, `WebP`)**: Switch to **Online Mode** to scan non-text images using server OCR.
- **Matching & Staging**: Matched employees display `Exact`, `Surname`, or `Emp No.` confidence badges. Unmatched PDFs can be manually assigned to a staff member or disregarded before clicking **Apply Imported DTRs**.

---

## Chapter 04 — Editing Employee Worksheets & CSC Leaves

- Click any staff row on the Dashboard or open **Employee Worksheets** to inspect daily punches.
- **Red Timestamps** indicate late arrival or early departure vs. the employee's schedule.
- **Toolbar Actions**:
  - **Fill from Schedule**: Populates blank weekdays using the employee's Mon–Fri schedule.
  - **Undo**: Reverts individual edits step-by-step.
  - **Clear Worksheet**: Resets entries for the active month and employee.
- **Day Types & CSC Leaves**: Mark dates as Present, Rest Day, Holiday, **OB** (Official Business), **CTO** (Compensatory Time Off), Absent, Half-Day, or select eligible paid CSC leaves (VL, SL, FL, SPL, Wellness Leave, Solo Parent Leave, Maternity, Paternity, SLBW, VAWC, Calamity Leave).

---

## Chapter 05 — Attendance Computation & Deduction Rules

- **DepEd Standard**: `480 minutes (8 hours) = 1 full day (1/00/00)` in **`D/HH/MM`** format; default `22 working days/month`.
- **Salary Deduction Estimate**:
  `Estimated Deduction = (Basic Monthly Salary / Working Days per Month) × (Total Deductible Minutes / Minutes per Full Day)`
- **Customizable Rules (`School Settings → Rules & Holidays`)**: Configure Working Days/Month, Minutes per Full Day, Late Grace Period (minutes), Half-Day Absence Rule (`Exact scheduled AM/PM mins` vs. `Fixed 4 hours`), Weekend Rest Day handling, and specific **Holidays & Class Suspensions** per month.

---

## Chapter 06 — Form 7, MPWRS & Transmittals

- **Separate Group Reports**: **JHS Form 7**, **SHS Form 7**, **JHS-MPWRS**, **SHS-MPWRS**, **JHS Transmittal**, and **SHS Transmittal**.
- **Form 7 Format**: Splits **Absences & Paid Leaves (`A`)** from **Tardiness & Undertime (`T/U`)**, formatted cleanly with day numbers only.
- **Inline Annotations**: Edit **Cause** and **Division Action** inline, or add a **Personnel Status / Movement Note** (Transferred, Deployed Out/In, Promoted, Reassigned, Resigned, Retired, Deceased) with merged-column formatting.
- **Excel Exports**: Export individual sheets (with optional **Hide "NONE"** toggle), the **Form 7 & MPWRS** pair, or the **Full Workbook** (`.xlsx`). Every export auto-saves a snapshot to **Report History**.

---

## Chapter 07 — Emailing Individual DTRs via Gmail

1. Confirm employee email addresses are listed in **DataSet**.
2. Switch the sidebar Internet toggle to **Online Mode**.
3. On the **Dashboard**, click **Email DTRs**, connect your Gmail / DepEd Google account, review recipients, and send individual DTR summaries in one batch.

---

## Chapter 08 — Report History & SQLite Database (`.db`) Backups

- **Report History**: Manually save monthly snapshots via **Save History**, or restore/duplicate/update any saved period without losing current drafts.
- **SQLite Persistence (`payroll-reports.db`)**: All rosters, worksheets, settings, and snapshots automatically save to disk.
- **Portable Backup & Restore (`School Settings → Advanced`)**:
  - Click **Download Database (`.db`)** to save a single portable backup file.
  - Click **Restore Database (`.db`)** on any computer running the software to restore all school records immediately.

---

## Chapter 09 — School Settings & Desktop Software Updates

**School Settings** is organized into five tabs:
1. **School Profile**: Official School Logo (PNG/JPG/WebP up to 5 MB), School Name, Station Code, Region & Division, Default PERA/ACA.
2. **Rules & Holidays**: Deduction parameters and monthly non-working / suspension dates.
3. **Signatories**: Prepared By, Certified Correct By, Approved By, HRMO, District Name, and PSDS Transmittal details.
4. **Security**: Change Administrator Password and update Security Recovery Questions.
5. **Advanced**: Standalone mode status, **Offline / Online Mode** switch, **Check for Updates** (with **Restart & Install** for Windows desktop v1.0.1+), and **SQLite Database Backup/Restore**.

---

## Chapter 10 — Troubleshooting & FAQ

- **Text PDF vs. Scanned PDF**: Text-based Form 48 PDFs always import offline; image scans or photos require **Online Mode** and a configured server Gemini API key.
- **Upgrading Desktop Versions**: Installing a newer Setup `.exe` or applying an in-app update upgrades program files only—your `payroll-reports.db` database and admin account remain intact.
- **Unmatched DTR Files**: Check surname spelling in **DataSet**, or manually match the employee in the **Import PDF DTRs** staging card.
