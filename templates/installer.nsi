!include "MUI2.nsh"

Name "{{APP_NAME}}"
OutFile "{{OUTPUT_FILE}}"
; Per-user installation: no elevation prompt and no machine-wide registry
; writes. Everything this installer owns lives under the current user's
; LocalAppData and HKCU\Software, so uninstalling cannot disturb another
; user's or another application's file associations.
InstallDir "$LOCALAPPDATA\Programs\{{APP_NAME}}"
RequestExecutionLevel user

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}"
!define CLASSES_KEY "Software\Classes"

VIProductVersion "{{APP_VERSION_NUM}}"
VIAddVersionKey /LANG=1033 "ProductName" "{{APP_NAME}}"
VIAddVersionKey /LANG=1033 "FileDescription" "{{APP_NAME}} installer"
VIAddVersionKey /LANG=1033 "FileVersion" "{{APP_VERSION}}"
VIAddVersionKey /LANG=1033 "ProductVersion" "{{APP_VERSION}}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "MIT License"

!define MUI_ICON "{{ICON_PATH}}"
!define MUI_UNICON "{{ICON_PATH}}"

{{SIDEBAR_BLOCK}}
{{HEADER_BLOCK}}
{{LICENSE_BLOCK}}

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install"
    SetOutPath "$INSTDIR"
    File "{{BINARY_PATH}}"
    {{RESOURCES_LINE}}

    CreateDirectory "$SMPROGRAMS\{{APP_NAME}}"
    CreateShortcut "$SMPROGRAMS\{{APP_NAME}}\{{APP_NAME}}.lnk" "$INSTDIR\{{BINARY_NAME}}"
    CreateShortcut "$DESKTOP\{{APP_NAME}}.lnk" "$INSTDIR\{{BINARY_NAME}}"

    ; Register .owb drawing file association under the current user only.
    WriteRegStr HKCU "${CLASSES_KEY}\.owb" "" "ocawhiteboard.owb"
    WriteRegStr HKCU "${CLASSES_KEY}\ocawhiteboard.owb" "" "ocawhiteboard drawing"
    WriteRegStr HKCU "${CLASSES_KEY}\ocawhiteboard.owb\DefaultIcon" "" "$INSTDIR\{{BINARY_NAME}},0"
    WriteRegStr HKCU "${CLASSES_KEY}\ocawhiteboard.owb\shell\open\command" "" '"$INSTDIR\{{BINARY_NAME}}" "%1"'

    ; Register .owblib library file association under the current user only.
    WriteRegStr HKCU "${CLASSES_KEY}\.owblib" "" "ocawhiteboard.owblib"
    WriteRegStr HKCU "${CLASSES_KEY}\ocawhiteboard.owblib" "" "ocawhiteboard library"
    WriteRegStr HKCU "${CLASSES_KEY}\ocawhiteboard.owblib\DefaultIcon" "" "$INSTDIR\{{BINARY_NAME}},0"
    WriteRegStr HKCU "${CLASSES_KEY}\ocawhiteboard.owblib\shell\open\command" "" '"$INSTDIR\{{BINARY_NAME}}" "%1"'

    ; Show ocawhiteboard in the "Open with" list for both file types
    WriteRegStr HKCU "${CLASSES_KEY}\Applications\{{BINARY_NAME}}\SupportedTypes" ".owb" ""
    WriteRegStr HKCU "${CLASSES_KEY}\Applications\{{BINARY_NAME}}\SupportedTypes" ".owblib" ""
    WriteRegStr HKCU "${CLASSES_KEY}\Applications\{{BINARY_NAME}}\shell\open\command" "" '"$INSTDIR\{{BINARY_NAME}}" "%1"'
    ; Explicit friendly name so "Open with" never shows a stale or stock
    ; Neutralino description, even after an in-place binary upgrade.
    WriteRegStr HKCU "${CLASSES_KEY}\Applications\{{BINARY_NAME}}" "FriendlyAppName" "{{APP_NAME}}"

    ; Tell Windows Explorer that file associations changed
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

    WriteUninstaller "$INSTDIR\uninstall.exe"

    WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "{{APP_NAME}}"
    WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "{{APP_VERSION}}"
    WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\{{BINARY_NAME}},0"
    WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "ocawhiteboard"
    WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
    WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
    Delete "$INSTDIR\{{BINARY_NAME}}"
    Delete "$INSTDIR\resources.neu"
    Delete "$INSTDIR\uninstall.exe"
    RMDir "$INSTDIR"

    Delete "$SMPROGRAMS\{{APP_NAME}}\{{APP_NAME}}.lnk"
    RMDir "$SMPROGRAMS\{{APP_NAME}}"
    Delete "$DESKTOP\{{APP_NAME}}.lnk"

    ; Remove only what this app registered. Extension keys are shared between
    ; handlers, so clear our default value only when it is still ours and let
    ; the key itself survive if another value or handler lives there.
    ReadRegStr $0 HKCU "${CLASSES_KEY}\.owb" ""
    StrCmp $0 "ocawhiteboard.owb" 0 +3
    DeleteRegValue HKCU "${CLASSES_KEY}\.owb" ""
    DeleteRegKey /ifempty HKCU "${CLASSES_KEY}\.owb"
    ReadRegStr $0 HKCU "${CLASSES_KEY}\.owblib" ""
    StrCmp $0 "ocawhiteboard.owblib" 0 +3
    DeleteRegValue HKCU "${CLASSES_KEY}\.owblib" ""
    DeleteRegKey /ifempty HKCU "${CLASSES_KEY}\.owblib"
    DeleteRegKey HKCU "${CLASSES_KEY}\ocawhiteboard.owb"
    DeleteRegKey HKCU "${CLASSES_KEY}\ocawhiteboard.owblib"
    DeleteRegKey HKCU "${CLASSES_KEY}\Applications\{{BINARY_NAME}}"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

    DeleteRegKey HKCU "${UNINST_KEY}"
SectionEnd
