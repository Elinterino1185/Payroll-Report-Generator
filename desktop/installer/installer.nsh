!ifndef BUILD_UNINSTALLER
  !include "nsDialogs.nsh"
  !include "LogicLib.nsh"

  Var SerialDialog
  Var SerialInputBox
  Var SerialStatusLabel
  Var SerialInput
  Var SerialVerified

  !macro customInit
    StrCpy $SerialInput ""
    StrCpy $SerialVerified ""
    ${If} ${Silent}
      ReadRegStr $0 HKCU "Software\PayrollReportsGenerator" "ActivatedSerial"
      ${If} $0 == ""
        Abort
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom SerialNumberPageCreate SerialNumberPageLeave

    Function SerialNumberPageCreate
      !insertmacro MUI_HEADER_TEXT "Serial Number Activation" "Online verification is required before installing Payroll Reports Generator."

      nsDialogs::Create 1018
      Pop $SerialDialog
      ${If} $SerialDialog == error
        Abort
      ${EndIf}

      ${NSD_CreateLabel} 0 8u 100% 16u "Enter your Serial Number (format: PRG-XXXX-XXXX-XXXX):"
      Pop $0

      ${NSD_CreateText} 0 28u 100% 15u "$SerialInput"
      Pop $SerialInputBox

      ${NSD_CreateLabel} 0 54u 100% 34u "An active internet connection is required to verify your Serial Number. Each Serial Number can be used one time unless reactivated by the software owner."
      Pop $0

      ${NSD_CreateLabel} 0 96u 100% 24u ""
      Pop $SerialStatusLabel

      ${NSD_SetFocus} $SerialInputBox
      nsDialogs::Show
    FunctionEnd

    Function SerialNumberPageLeave
      ${NSD_GetText} $SerialInputBox $SerialInput
      ${If} $SerialInput == ""
        MessageBox MB_ICONEXCLAMATION|MB_OK "Please enter your Serial Number before installing."
        Abort
      ${EndIf}

      GetDlgItem $0 $HWNDPARENT 1
      EnableWindow $0 0
      ${NSD_SetText} $SerialStatusLabel "Verifying Serial Number online, please wait..."

      InitPluginsDir
      File "/oname=$PLUGINSDIR\verify-serial.ps1" "${PROJECT_DIR}\installer\verify-serial.ps1"

      StrCpy $0 "$SerialInput"
      System::Call 'Kernel32::SetEnvironmentVariable(t "PRG_SERIAL_KEY", t r0)'
      nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -ExecutionPolicy Bypass -NoProfile -NonInteractive -File "$PLUGINSDIR\verify-serial.ps1"'
      Pop $1
      Pop $2

      GetDlgItem $0 $HWNDPARENT 1
      EnableWindow $0 1

      ${If} $1 != 0
        ${NSD_SetText} $SerialStatusLabel "Verification failed. Please check your Serial Number and internet connection."
        ${If} $2 == ""
          StrCpy $2 "Online verification failed. Ensure your PC is connected to the internet and try again."
        ${EndIf}
        MessageBox MB_ICONSTOP|MB_OK "$2"
        Abort
      ${EndIf}

      StrCpy $SerialVerified "$SerialInput"
      ${NSD_SetText} $SerialStatusLabel "Serial Number verified! Installing..."
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $SerialVerified != ""
      WriteRegStr HKCU "Software\PayrollReportsGenerator" "ActivatedSerial" "$SerialVerified"
    ${EndIf}
  !macroend
!endif
