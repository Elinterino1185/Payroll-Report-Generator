# One-Click Windows Installer Guide

The Windows setup (`Payroll Reports Generator Setup 1.0.0.exe`) is configured as a **one-click installer**: double-clicking the `.exe` installs the app automatically, adds Desktop & Start Menu shortcuts, and opens **Payroll Reports Generator** offline without a browser.

## Option A — Build Automatically on GitHub (No Terminal Needed)
1. Push your project to GitHub using the **GitHub** icon at the top right of AI Studio.
2. Open your repository on **github.com** and go to the **Actions** tab.
3. Wait ~2–3 minutes for **Build Windows One-Click Installer** to finish (or click **Run workflow**).
4. Download **Payroll-Reports-Generator-Windows-Installer** at the bottom of the workflow summary and unzip it to get your `.exe`.

## Option B — Build on Your Windows PC (Double-Click)
1. Download/unzip the project on a Windows PC with Node.js 20+ installed (`nodejs.org`).
2. Double-click **`Build_Windows_Installer.bat`** in the main folder.
3. When finished, the `desktop\release\` folder opens automatically with your `.exe` installer inside.
