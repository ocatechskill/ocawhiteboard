!include "MUI2.nsh"

Name "{{APP_NAME}}"
OutFile "{{OUTPUT_FILE}}"
InstallDir "$PROGRAMFILES64\{{APP_NAME}}"
RequestExecutionLevel admin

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

    ; Register .owb drawing file association
    WriteRegStr HKCR ".owb" "" "ocawhiteboard.owb"
    WriteRegStr HKCR "ocawhiteboard.owb" "" "ocawhiteboard drawing"
    WriteRegStr HKCR "ocawhiteboard.owb\DefaultIcon" "" "$INSTDIR\{{BINARY_NAME}},0"
    WriteRegStr HKCR "ocawhiteboard.owb\shell\open\command" "" '"$INSTDIR\{{BINARY_NAME}}" "%1"'

    ; Register .owblib library file association
    WriteRegStr HKCR ".owblib" "" "ocawhiteboard.owblib"
    WriteRegStr HKCR "ocawhiteboard.owblib" "" "ocawhiteboard library"
    WriteRegStr HKCR "ocawhiteboard.owblib\DefaultIcon" "" "$INSTDIR\{{BINARY_NAME}},0"
    WriteRegStr HKCR "ocawhiteboard.owblib\shell\open\command" "" '"$INSTDIR\{{BINARY_NAME}}" "%1"'

    ; Show ocawhiteboard in the "Open with" list for both file types
    WriteRegStr HKCR "Applications\{{BINARY_NAME}}\SupportedTypes" ".owb" ""
    WriteRegStr HKCR "Applications\{{BINARY_NAME}}\SupportedTypes" ".owblib" ""
    WriteRegStr HKCR "Applications\{{BINARY_NAME}}\shell\open\command" "" '"$INSTDIR\{{BINARY_NAME}}" "%1"'
    ; Explicit friendly name so "Open with" never shows a stale or stock
    ; Neutralino description, even after an in-place binary upgrade.
    WriteRegStr HKCR "Applications\{{BINARY_NAME}}" "FriendlyAppName" "{{APP_NAME}}"

    ; Tell Windows Explorer that file associations changed
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

    WriteUninstaller "$INSTDIR\uninstall.exe"

    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}" \
        "DisplayName" "{{APP_NAME}}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}" \
        "DisplayVersion" "{{APP_VERSION}}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}" \
        "DisplayIcon" "$INSTDIR\{{BINARY_NAME}},0"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}" \
        "Publisher" "ocawhiteboard"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}" \
        "UninstallString" "$INSTDIR\uninstall.exe"
SectionEnd

Section "Uninstall"
    Delete "$INSTDIR\{{BINARY_NAME}}"
    Delete "$INSTDIR\resources.neu"
    Delete "$INSTDIR\uninstall.exe"
    RMDir "$INSTDIR"

    Delete "$SMPROGRAMS\{{APP_NAME}}\{{APP_NAME}}.lnk"
    RMDir "$SMPROGRAMS\{{APP_NAME}}"
    Delete "$DESKTOP\{{APP_NAME}}.lnk"

    ; Remove file associations
    DeleteRegKey HKCR ".owb"
    DeleteRegKey HKCR "ocawhiteboard.owb"
    DeleteRegKey HKCR ".owblib"
    DeleteRegKey HKCR "ocawhiteboard.owblib"
    DeleteRegKey HKCR "Applications\{{BINARY_NAME}}"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

    DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{{APP_ID}}"
SectionEnd
