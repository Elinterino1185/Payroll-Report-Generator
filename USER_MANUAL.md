# Payroll Report Generator User Guide

**Easy Step-by-Step Guide for Schools (Beginner to Average Users)**

Welcome! This guide walks you through everything in **Payroll Reports Generator** using simple everyday steps—from downloading your blank Excel staff list and uploading DTR PDFs, to adding employee photos, checking lates and leaves, generating all reports in PDF or Excel, emailing DTRs, saving backups, customizing themes, and contacting the developer.

---

## Your 4 Simple Steps Every Month

1. **Add Your Staff List (`DataSet`)** — Download the blank Excel template, fill in your school’s teachers and staff, and upload it into the app.
2. **Upload DTR PDFs (`Import PDF DTRs`)** — Drop in your Form 48 or biometric PDF files all at once and review the Uploaded DTRs Report.
3. **Check Lates & Leaves (`Employee Worksheets`)** — Fix any red late/undertime alerts, optionally add employee photos, and apply approved leaves, OB, or CTO.
4. **Save & Generate Reports (`Generate All Reports`)** — Download all official reports together in PDF or Excel and keep a backup copy.

---

## Chapter 01 — First-Time Setup & Getting Around

### Your First 3 Steps After Opening the App
- **Step 1 — Create your sign-in account**: On first launch, create your administrator username, **email address** (your DepEd, school, or Gmail address—not restricted to any fixed email), password (at least 8 characters), and 2 security questions. Once registered, sign-up closes and future launches show the normal Sign In screen.
- **Step 2 — Add your school details**: All text fields in **School Settings** start completely blank after installation (only standard DepEd computation rules like ₱2,000 PERA/ACA and 22 working days/month are pre-set). Open **School Settings** in the left menu to enter your **School Name**, **Station Code**, **Region & Division**, signatories, and school logo.
- **Step 3 — If you ever forget your password**: On the sign-in screen, click **Forgot password?**, enter your username, and answer your 2 security questions (not case-sensitive) to set a new password right away—no internet needed. Other active sessions are signed out automatically while all your school data stays untouched.

### Finding Buttons in the Top Bar & Left Menu
- **`Employees DataSet Template.xlsx` (top middle button)**: Click this anytime to download a blank Excel roster template straight to your Downloads folder—no OneDrive or email sign-in needed.
- **`Save History`, `Restore History` & `Generate All Reports` (top-right)**: Save the current month, jump directly to **Report History** to restore previous periods or worksheets, or export all 6 official reports together in PDF or Excel.
- **Offline / Online switch (bottom-left)**: Keep it on **Offline Mode** during normal DTR work. Switch to **Online Mode** when emailing DTRs, reading camera photos of DTRs, sending/receiving Contact Developer messages, viewing Release Notes pop-ups, or checking for app updates.
- **Day / Dusk & 6 Selectable Themes**: Use the quick **Day / Dusk** toggle at the bottom-left anytime, or open **School Settings → Appearance & Theme** to choose from 6 themes (`Day`, `Dusk`, `Royal`, `Parchment`, `Midnight`, and `Graphite`).
- **Contact Developer (bottom-left)**: Opens a floating box to send suggestions, questions, bug reports, or licensing requests and check direct developer replies.

---

## Chapter 02 — Adding Your Teachers & Staff (DataSet)

### How to Prepare and Upload Your Staff List
1. Click **`Employees DataSet Template.xlsx`** at the top of the screen and open it in Excel.
2. Type your employees starting at **Row 5**: Name (`LAST, FIRST M.`), Employee Number, Position (e.g., `Teacher I`), Department (`JHS`, `SHS`, or `NTP`), Basic Monthly Salary, Birthday, Email, and Monday–Friday work hours. Email columns are detected automatically even if columns are rearranged. Save the Excel file.
3. Go to **Dashboard (Step 01)** or **DataSet** and drop your saved Excel file into the upload box.

### Work Schedules & Leave Options Made Simple
- **Individual Teacher Schedules (Read from DataSet)**: Each employee's own Monday–Friday AM IN / AM OUT / PM IN / PM OUT hours are read directly from your DataSet Excel file and checked separately per weekday. Blank weekdays are treated as unscheduled days.
- **Regular (Fixed) Schedule**: Any row with explicit work times (for example, `7:00 AM` to `4:15 PM`) is automatically treated as fixed hours unless marked **FLEX** or **Flextime**.
- **Flextime Schedule (`7:00–9:00 AM` arrival)**: Staff marked **FLEX** or **Flextime** can arrive anytime from 7:00 AM to 9:00 AM with zero late. Their required time-out automatically shifts to 9 hours after arrival (for example, in at 8:15 AM means out at 5:15 PM).
- **Teaching vs. Non-Teaching & Personal Info**: Setting Teaching vs. Non-Teaching (plus Gender, Civil Status, and Solo Parent) helps the app show only the CSC leave types each person is allowed to take.
- **Leave / Service Credits (VSC & VL/SL)**: Enter beginning balances directly in **DataSet** (Edit Employee modal) or via the optional **VSC Credits**, **VL Credits**, and **SL Credits** columns in the DataSet Excel template. **Teaching** personnel track **Vacation Service Credits (VSC)**; **Non-Teaching Personnel (NTP)** track **Vacation Leave (VL)** and **Sick Leave (SL)** credits.

---

## Chapter 03 — Loading Form 48 & Biometric DTR PDFs

- **Automatic Month & Year Selection**: The app reads the month and year straight from the uploaded DTR header (or from the filename such as `November 2026` if the header is missing) and automatically switches your active Month & Year view to match the uploaded batch.
- **Digital DTR PDFs (Works Without Internet)**: Drop one or many Form 48 / biometric PDFs into **Dashboard (Step 02)** or **Import PDF DTRs**. If a page shows 2 DTR copies side by side, the app automatically reads the left copy cleanly.
- **Roster-Only Loading**: Only DTRs matching employees listed in your **DataSet** roster are loaded. Trailing biometric IDs like `(3)` or `(67)`, `MA.` vs `MARIA`, and spaced compound names are handled automatically. Files for people who are **not** in your DataSet roster are automatically skipped and listed under **Disregarded**.
- **Uploaded DTRs Report**: Right below the upload box on **Import PDF DTRs**, a report table shows every uploaded DTR (matched staff, loaded days, disregarded files, and any errors) so you can verify everything immediately and open any worksheet.
- **Scanned PDFs or Camera Photos (`PNG`, `JPG`, `WebP`)**: If your DTR is a picture or a paper scan where text cannot be highlighted, switch the bottom-left toggle to **Online Mode** so the app can read the numbers from the image. If DTRs exist under another month/year, use the quick switch button to jump to that period.

---

## Chapter 04 — Checking Daily Times, Lates & Leaves

- Click any employee on the **Dashboard** or open **Employee Worksheets** to inspect their monthly sheet. You can also change **Month & Year** right on the worksheet header.
- **Employee Photo Placeholder**: Click the square portrait placeholder beside the employee’s name to upload or replace their photo for quick identification (automatically resized and cropped). Click the trash icon on the photo to remove it anytime.
- **Red times** show late arrivals or early departures compared to the employee's schedule.
- Click directly inside any **AM IN**, **AM OUT**, **PM IN**, or **PM OUT** box to fix a typo or missing punch.
- **Shortcut buttons**: **Fill from Schedule** fills blank weekdays with normal hours; **Undo** steps back one change; **Email Employee** emails only that particular employee’s DTR summary; **Clear Worksheet** resets that employee’s month.
- **Marking Leaves, OB & CTO**: Use the **Type** dropdown on any date for Rest Day, Holiday, **OB** (Official Business), **CTO** (Compensatory Time Off), Half-Day, or Absent, or pick an approved paid leave under **CSC Eligible Leaves**.
- **Automatic Leave / Service Credits Deduction**: Right above the schedule bar on every worksheet, the **Leave / Service Credits Status** card shows Beginning balance (editable inline), live automatic deductions, and Remaining balance. Tagging **Sick Leave With Pay** automatically deducts **1 day** from **VSC** (for Teachers) or from **SL Credits** (for Non-Teaching Personnel); tagging **Vacation Leave With Pay** deducts from **VL Credits** for Non-Teaching Personnel. If deductions exceed the available balance, a shortfall warning appears suggesting you tag excess days without pay.

---

## Chapter 05 — How Lates, Absences & Deductions Are Computed

- **What `D/HH/MM` means**: DepEd Form 7 counts total lates, undertime, and absences as **Days / Hours / Minutes**. Every 8 hours (`480 minutes`) equals 1 full day (`1/00/00`).
- **Estimated Salary Deduction**: The app divides Basic Monthly Salary by 22 working days to get the daily rate, then multiplies by the deductible days/hours/minutes.
- **Holidays & School Rules (`School Settings → Rules & Holidays` or Dashboard button)**: Click **Rules & Holidays** on the Dashboard (or open **School Settings → Rules & Holidays**) to select a month and year, click **Auto-Fill National Holidays**, or add custom events and suspensions. Choose who each event **Applies To** (**All Employees**, **All Teachers Only**, **All Non-Teaching Personnel**, **JHS Personnel Only**, or **SHS Personnel Only**) when adding or editing a row, then click **Apply Rules in Dashboard** to load them automatically onto blank employee DTR dates for their assigned groups without overriding existing entries, punches, or approved leaves. Click **Event History** on the Dashboard or inside **Rules & Holidays** to view the saved audit log of every event action.
- **Opening Actual Uploaded DTRs**: Uploaded DTR files are saved automatically. Click the **"Open Actual DTR"** button in any employee worksheet to view the original uploaded DTR document anytime.

---

## Chapter 06 — Creating Form 7, MPWRS & Transmittal Reports (PDF & Excel)

- Use the left menu to check **JHS Form 7**, **SHS Form 7**, **JHS-MPWRS**, **SHS-MPWRS**, **JHS Transmittal**, and **SHS Transmittal**.
- Click directly inside **Cause** or **Division Action** cells to add remarks (or add status notes like Transferred, Resigned, Retired, or Promoted).
- Turn on **Hide "NONE"** on MPWRS if you only want to show staff with absences, lates, or notes.
- **Generate All Reports (One-Time PDF or Excel)**: Click the green **Generate All Reports** button at the top-right to export all 6 official reports together while preserving official DepEd formatting:
  - **All Reports — PDF (`.pdf`)** for print-ready exact folio pages.
  - **All Reports — Excel (`.xlsx`)** with 6 formatted sheets.
  - **Form 7 & MPWRS Only (`.xlsx`)** or **Full Workbook + Worksheets (`.xlsx`)**.
- Single-sheet **Export Excel** buttons are also available inside each individual report page. Exporting automatically saves a copy to **Report History**.

---

## Chapter 07 — Sending DTR Copies to Staff via Gmail

1. Make sure each employee’s email address is filled in under **DataSet** (read automatically from your DataSet Excel file).
2. Switch the bottom-left toggle to **Online Mode**.
3. Click **Email DTRs** on the **Dashboard** to send to multiple staff, or click **Email Employee** inside a specific **Employee Worksheet** to email just that employee.
4. Sign in with any school, DepEd, or personal Google account, review the list, check or uncheck **Include Leave / Service Credits status in email** (optional), and click **Send**. When checked, each email includes the employee's daily DTR summary, deductions, and **Leave / Service Credits Status** (VSC for Teachers; VL/SL for Non-Teaching Personnel showing beginning balance, days deducted, and remaining balance), plus the official notice instructing staff to submit any written justification and accomplished Manual DTR within three (3) business days from receipt. The email attaches **only** the individual DTR (the uploaded source DTR or Civil Service Form 48 DTR)—administrative payroll reports (Form 7, MPWRS, Transmittals) are strictly excluded from employee emails.

---

## Chapter 08 — Saving Monthly History & Backing Up Your Files

- **Save & Restore History**: Click **Save History** at the top-right when a month is finished. Click **Restore History** in the top bar (or open **Report History**), pick any saved period, and restore previous worksheets safely—unsaved current work is backed up first, and live employee portrait photos are preserved automatically without filling up browser storage.
- **Backup to a Flash Drive or New Computer (`School Settings → Advanced`)**:
  - Click **Download Database (`.db`)** to save one single backup file containing all your staff, DTRs, settings, and history.
  - Click **Restore Database (`.db`)** on another PC running the software to bring all your school records back immediately.

---

## Chapter 09 — School Settings, Themes & Updating the Software

- **School Profile**: Set your School Seal/Logo, School Name, Station Code, Region & Division, and default PERA/ACA.
- **Appearance & Theme**: Choose from **6 eye-comfort themes** (`Day`, `Dusk`, `Royal`, `Parchment`, `Midnight`, and `Graphite`) with live preview cards.
- **Rules & Holidays**: Manage holidays, suspensions, grace period, and half-day computation rules.
- **Signatories**: Enter Prepared By, Certified Correct By, Approved By, HRMO, District, and PSDS names.
- **Security & Advanced**: Update your password/security questions, download backups, or click **Check for Updates** (in **Online Mode**) to check updates (*"Checking new updates releases..."*). When a newer version is available, the app asks for your confirmation (**Download Update**) before downloading—once finished, click **Restart & Install**, and your saved school records and photos remain safe.
- **Release Notes Pop-Up**: When signed in while connected online, any newly published release announcement pops up automatically with highlights and an optional update link.

---

## Chapter 10 — Contact Developer & Support

- Click **Contact Developer** at the bottom-left to open the floating support box.
- Pick a subject category (Suggestions, Questions, Bug Reports, Licensing, etc.), enter your message, and click **Send to Developer Inbox** while in **Online Mode**.
- Open the **My Inquiries** tab to read direct replies from the developer. A number badge appears on the **Contact Developer** button whenever a new reply arrives.
- You can also send via your email app, Gmail, or copy your formatted message if you are offline.

---

## Chapter 11 — Quick Answers When Something Looks Wrong

- **A scanned PDF or photo did not read offline**: Digital PDFs work offline; camera photos and scanned paper PDFs need **Online Mode** turned on at the bottom-left.
- **Temporary connection error during a large upload**: If a scanned file shows a temporary connection error during a big batch, simply re-upload the skipped file.
- **A DTR PDF was skipped as "not in roster"**: Only employees listed in your **DataSet** roster are loaded. If that person should be included, check their name spelling or add them in **DataSet**, then upload their DTR again.
- **Windows shows "Windows protected your PC" during install**: Click **More info**, then click **Run anyway** to install normally.
- **Installing asks for School Name, School ID & Serial Number**: Connect to the internet before running the Windows installer and enter your assigned **School Name**, **School ID**, and active **Serial Number** (`PRG-XXXX-XXXX-XXXX`) provided by the software provider. All three must match, and each key works one time unless reactivated.
- **Clear school details to start fresh**: Click **Reset to School Defaults** in **School Settings** to clear school headers, signatories, and holidays back to blank without erasing DTR entries.
