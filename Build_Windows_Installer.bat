@echo off
setlocal
title Building Payroll Reports Generator One-Click Installer
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Please install Node.js LTS from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

echo [1/4] Installing app dependencies...
call npm install
if errorlevel 1 goto :error

echo [2/4] Installing desktop packager dependencies...
pushd desktop
call npm install
if errorlevel 1 (
  popd
  goto :error
)

echo [3/4] Building app and one-click Windows .exe installer...
call npm run build:win
if errorlevel 1 (
  popd
  goto :error
)
popd

echo.
echo [4/4] Done! Your one-click installer is ready in:
echo %~dp0desktop\release
start "" "%~dp0desktop\release"
pause
exit /b 0

:error
echo.
echo Build failed. Check the error message above.
pause
exit /b 1
