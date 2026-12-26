!ifndef BUILD_UNINSTALLER
  !include "nsDialogs.nsh"
  !include "LogicLib.nsh"

  Var SerialDialog
  Var SchoolNameBox
  Var SchoolIdBox
  Var SerialInputBox
  Var SerialStatusLabel
  Var SchoolNameInput
  Var SchoolIdInput
  Var SerialInput
  Var SerialVerified

  !macro customInit
    StrCpy $SchoolNameInput ""
    StrCpy $SchoolIdInput ""
    StrCpy $SerialInput ""
    StrCpy $SerialVerified ""
    ${If} ${Silent}
      InitPluginsDir
      File "/oname=$PLUGINSDIR\verify-serial.ps1" "${PROJECT_DIR}\installer\verify-serial.ps1"
      nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -ExecutionPolicy Bypass -NoProfile -NonInteractive -File "$PLUGINSDIR\verify-serial.ps1" -Mode verifyExisting'
      Pop $1
      Pop $2
      ${If} $1 != 0
        Abort
      ${EndIf}
      StrCpy $SerialVerified "SILENT_VERIFIED"
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom SerialNumberPageCreate SerialNumberPageLeave

    Function SerialNumberPageCreate
      !insertmacro MUI_HEADER_TEXT "Single-PC License Verification" "Enter your School Name, School ID, and Serial Number to bind and activate this PC."

      StrCpy $4 ""
      ${If} $SchoolNameInput == ""
      ${AndIf} $SchoolIdInput == ""
      ${AndIf} $SerialInput == ""
        InitPluginsDir
        File "/oname=$PLUGINSDIR\verify-serial.ps1" "${PROJECT_DIR}\installer\verify-serial.ps1"
        nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -ExecutionPolicy Bypass -NoProfile -NonInteractive -File "$PLUGINSDIR\verify-serial.ps1" -Mode writeSavedIni -OutFile "$PLUGINSDIR\saved.ini"'
        Pop $1
        Pop $2
        ${If} $1 == 0
          ReadINIStr $SchoolNameInput "$PLUGINSDIR\saved.ini" "Saved" "SchoolName"
          ReadINIStr $SchoolIdInput "$PLUGINSDIR\saved.ini" "Saved" "SchoolId"
          ReadINIStr $SerialInput "$PLUGINSDIR\saved.ini" "Saved" "SerialKey"
          Delete "$PLUGINSDIR\saved.ini"
          ${If} $SerialInput != ""
            StrCpy $4 "Existing license on this PC loaded — click Next to confirm without reactivating."
          ${EndIf}
        ${EndIf}
      ${EndIf}

      nsDialogs::Create 1018
      Pop $SerialDialog
      ${If} $SerialDialog == error
        Abort
      ${EndIf}

      ${NSD_CreateLabel} 0 0u 100% 10u "School Name:"
      Pop $0

      ${NSD_CreateText} 0 11u 100% 13u "$SchoolNameInput"
      Pop $SchoolNameBox

      ${NSD_CreateLabel} 0 28u 100% 10u "School ID (e.g., 301982):"
      Pop $0

      ${NSD_CreateText} 0 39u 100% 13u "$SchoolIdInput"
      Pop $SchoolIdBox

      ${NSD_CreateLabel} 0 56u 100% 10u "Serial Number (format: PRG-XXXX-XXXX-XXXX):"
      Pop $0

      ${NSD_CreateText} 0 67u 100% 13u "$SerialInput"
      Pop $SerialInputBox

      ${NSD_CreateLabel} 0 85u 100% 24u "Active internet required. Locked to this single PC's hardware. Reinstalling on the same PC with the same credentials does not require SN reactivation."
      Pop $0

      ${NSD_CreateLabel} 0 112u 100% 22u "$4"
      Pop $SerialStatusLabel

      ${NSD_SetFocus} $SchoolNameBox
      nsDialogs::Show
    FunctionEnd

    Function SerialNumberPageLeave
      ${NSD_GetText} $SchoolNameBox $SchoolNameInput
      ${NSD_GetText} $SchoolIdBox $SchoolIdInput
      ${NSD_GetText} $SerialInputBox $SerialInput

      ${If} $SchoolNameInput == ""
        MessageBox MB_ICONEXCLAMATION|MB_OK "Please enter your School Name before installing."
        ${NSD_SetFocus} $SchoolNameBox
        Abort
      ${EndIf}

      ${If} $SchoolIdInput == ""
        MessageBox MB_ICONEXCLAMATION|MB_OK "Please enter your School ID before installing."
        ${NSD_SetFocus} $SchoolIdBox
        Abort
      ${EndIf}

      ${If} $SerialInput == ""
        MessageBox MB_ICONEXCLAMATION|MB_OK "Please enter your Serial Number before installing."
        ${NSD_SetFocus} $SerialInputBox
        Abort
      ${EndIf}

      GetDlgItem $0 $HWNDPARENT 1
      EnableWindow $0 0
      ${NSD_SetText} $SerialStatusLabel "Verifying School Name, School ID, and Serial Number online..."

      InitPluginsDir
      File "/oname=$PLUGINSDIR\verify-serial.ps1" "${PROJECT_DIR}\installer\verify-serial.ps1"

      StrCpy $0 "$SchoolNameInput"
      System::Call 'Kernel32::SetEnvironmentVariable(t "PRG_SCHOOL_NAME", t r0)'
      StrCpy $0 "$SchoolIdInput"
      System::Call 'Kernel32::SetEnvironmentVariable(t "PRG_SCHOOL_ID", t r0)'
      StrCpy $0 "$SerialInput"
      System::Call 'Kernel32::SetEnvironmentVariable(t "PRG_SERIAL_KEY", t r0)'

      nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -ExecutionPolicy Bypass -NoProfile -NonInteractive -File "$PLUGINSDIR\verify-serial.ps1" -Mode activate'
      Pop $1
      Pop $2

      GetDlgItem $0 $HWNDPARENT 1
      EnableWindow $0 1

      ${If} $1 != 0
        ${NSD_SetText} $SerialStatusLabel "Verification failed. Please check your School Name, School ID, Serial Number, and internet."
        ${If} $2 == ""
          StrCpy $2 "Online verification failed. Ensure your PC is connected to the internet and all three entries match."
        ${EndIf}
        MessageBox MB_ICONSTOP|MB_OK "$2"
        Abort
      ${EndIf}

      StrCpy $SerialVerified "$SerialInput"
      ${NSD_SetText} $SerialStatusLabel "Verified and bound to this PC! Installing Payroll Reports Generator..."
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $SerialVerified == ""
      Abort
    ${EndIf}
    ; Remove legacy plaintext registry activation keys so only DPAPI hardware-bound LicenseData is used
    DeleteRegValue HKCU "Software\PayrollReportsGenerator" "ActivatedSerial"
    DeleteRegValue HKCU "Software\PayrollReportsGenerator" "ActivatedSchoolName"
    DeleteRegValue HKCU "Software\PayrollReportsGenerator" "ActivatedSchoolId"
  !macroend
!endif
