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
  Var SchoolNameVerified
  Var SchoolIdVerified
  Var SerialVerified

  !macro customInit
    StrCpy $SchoolNameInput ""
    StrCpy $SchoolIdInput ""
    StrCpy $SerialInput ""
    StrCpy $SchoolNameVerified ""
    StrCpy $SchoolIdVerified ""
    StrCpy $SerialVerified ""
    ${If} ${Silent}
      ReadRegStr $0 HKCU "Software\PayrollReportsGenerator" "ActivatedSerial"
      ReadRegStr $1 HKCU "Software\PayrollReportsGenerator" "ActivatedSchoolName"
      ReadRegStr $2 HKCU "Software\PayrollReportsGenerator" "ActivatedSchoolId"
      ${If} $0 == ""
      ${OrIf} $1 == ""
      ${OrIf} $2 == ""
        Abort
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom SerialNumberPageCreate SerialNumberPageLeave

    Function SerialNumberPageCreate
      !insertmacro MUI_HEADER_TEXT "School & Serial Verification" "Enter your School Name, School ID, and Serial Number to verify online before installing."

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

      ${NSD_CreateLabel} 0 85u 100% 24u "Active internet required. Your School Name, School ID, and Serial Number must all match before installation proceeds. Each key works once unless reactivated."
      Pop $0

      ${NSD_CreateLabel} 0 112u 100% 22u ""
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

      nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -ExecutionPolicy Bypass -NoProfile -NonInteractive -File "$PLUGINSDIR\verify-serial.ps1"'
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

      StrCpy $SchoolNameVerified "$SchoolNameInput"
      StrCpy $SchoolIdVerified "$SchoolIdInput"
      StrCpy $SerialVerified "$SerialInput"
      ${NSD_SetText} $SerialStatusLabel "Verified! Installing Payroll Reports Generator..."
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $SerialVerified != ""
      WriteRegStr HKCU "Software\PayrollReportsGenerator" "ActivatedSerial" "$SerialVerified"
      WriteRegStr HKCU "Software\PayrollReportsGenerator" "ActivatedSchoolName" "$SchoolNameVerified"
      WriteRegStr HKCU "Software\PayrollReportsGenerator" "ActivatedSchoolId" "$SchoolIdVerified"
    ${EndIf}
  !macroend
!endif
