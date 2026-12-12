; Touchline / Dugout self-installing setup (NSIS, per-user, no admin rights needed).
; Build: makensis -DVERSION=1.0.0 -DSRC=<dir with Dugout.exe> -DOUT=<Setup.exe> -DICON=<icon.ico> installer.nsi
Unicode true
!include "MUI2.nsh"

!define APPNAME "Dugout"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Dugout"

Name "Touchline (Dugout)"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Dugout"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
BrandingText "Touchline Setup"
ShowInstDetails nevershow
AutoCloseWindow true

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Touchline Setup"
VIAddVersionKey "FileDescription" "Touchline and Dugout launcher installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT License"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_INSTFILESPAGE_PROGRESSBAR "smooth"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Turkish"

Section "Install"
  SetOutPath "$INSTDIR"
  ; clean upgrade: drop old program files, but never touch the user's saves (those live in %APPDATA%\Dugout)
  IfFileExists "$INSTDIR\Dugout.exe" 0 +2
    RMDir /r "$INSTDIR\resources"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Dugout.exe"

  ; Desktop: only the launcher and the game
  CreateShortCut "$DESKTOP\Dugout.lnk" "$INSTDIR\Dugout.exe" "" "$INSTDIR\Dugout.exe" 0
  CreateShortCut "$DESKTOP\Touchline.lnk" "$INSTDIR\Dugout.exe" "--play touchline" "$INSTDIR\resources\app\games\touchline\icon.ico" 0
  ; Start menu
  CreateDirectory "$SMPROGRAMS\Dugout"
  CreateShortCut "$SMPROGRAMS\Dugout\Dugout.lnk" "$INSTDIR\Dugout.exe" "" "$INSTDIR\Dugout.exe" 0
  CreateShortCut "$SMPROGRAMS\Dugout\Touchline.lnk" "$INSTDIR\Dugout.exe" "--play touchline" "$INSTDIR\resources\app\games\touchline\icon.ico" 0

  ; Apps & features entry
  SectionGetSize 0 $0
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "Dugout (Touchline)"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "alenmaryo"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\Dugout.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall Dugout.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall Dugout.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

; start the launcher when installation finishes (not in silent mode)
Function .onInstSuccess
  IfSilent +2
    Exec '"$INSTDIR\Dugout.exe"'
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\Dugout.lnk"
  Delete "$DESKTOP\Touchline.lnk"
  RMDir /r "$SMPROGRAMS\Dugout"
  ; only remove the folder if it really is a Dugout install
  IfFileExists "$INSTDIR\Dugout.exe" 0 +2
    RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
SectionEnd
