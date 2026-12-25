# Building the Windows Standalone Installer (.exe)

**Payroll Reports Generator** works in two standalone ways:

1. **Instant Browser-Free Standalone App (Ready Now)**
   - Click **Install Standalone App** in the sidebar or **School Settings**, or choose your browser's **Install** menu option.
   - Launches in its own desktop window with no browser address bar and caches files locally for offline work.

2. **Native Windows `.exe` Setup Installer (NSIS)**
   The `desktop/` folder packages the application with Electron + `electron-builder` into a standard `Payroll Reports Generator Setup 1.0.0.exe` installer for Windows 10/11 (offline Desktop & Start Menu shortcuts, zero browser needed).

## Steps on a Windows PC (with Node.js 20+ installed)

```bash
# 1. Install root dependencies
npm install

# 2. Install desktop packager dependencies
cd desktop
npm install

# 3. Build the Windows .exe installer
npm run build:win
```

The installer `.exe` is generated inside `desktop/release/`.

### Notes on Offline vs. Online Mode
- **Offline**: DataSet Excel upload, text-based Form 48 PDF DTR import, Employee Worksheets, JHS/SHS Form 7, JHS/SHS MPWRS, JHS/SHS Transmittals, Excel downloads, and PDF printing all run locally with no internet.
- **Online**: Switch **Internet** to **Online** in the sidebar or **School Settings** when emailing employees via Gmail, scanning photo/image-only DTRs, or checking for software updates.
