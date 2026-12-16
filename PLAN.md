# ocawhiteboard — offline Excalidraw-based whiteboard for the desktop

Working title: **ocawhiteboard**. Status: Phase 0, Phase 1 and Phase 2 done; Phase 3 packaging, release workflow and in-app updates done; Phase 4 polish done; Phase 5 improvements in progress (see below).

## Decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Editor | Embed `@excalidraw/excalidraw` (MIT) in a Vite + React app | Full editor feature set, offline, maintained upstream; reimplementing it would take months |
| Desktop shell | Neutralinojs 6.x (system webview) | ~4 MB binary, no Node runtime, native menus since v6.1, filesystem + clipboard + dialogs + updater APIs |
| Build | Vite → `resources/` | Produces a plain static bundle the Neutralino server can host |
| Platforms | Windows first, then macOS/Linux | Fastest path to a usable build; webview differences need per-platform testing |
| Document format | `.owb` JSON only, `type: "owb"` (library: `.owblib`, `type: "owblib"`) | Own name and extension, open JSON inside, images embedded as data URLs |
| Collaboration | Out of scope for v1 | Requires a websocket server; conflicts with the offline-first goal |
| Branding | Own name/icon, keep MIT license notice | MIT requires attribution; avoid implying an official Excalidraw build |
| App icon | White board with an amber stroke on a dark rounded square | Stays clear at 16 px; source is `public/icons/appIcon.svg` |

## Feature inventory (source of truth for parity)

### Included offline via the npm package

- Infinite canvas, zoom/pan, minimap, grid, canvas background color, zen mode, light/dark/system theme
- Tools: selection, rectangle, diamond, ellipse, arrow, line, free draw, text, image, eraser, frame, web embed, laser pointer, hand, sticky notes
- Properties: stroke/background color, fill styles (hachure, cross-hatch, solid, zigzag), stroke width, stroke style, sloppiness, edge rounding, opacity, arrow styles (sharp/curved/elbow), arrow binding and labels, fonts (hand-drawn/normal/code), font size, text alignment, layers, group, lock, align, distribute, flip, duplicate
- Flowchart-from-keyboard (Ctrl/Cmd+Arrow), element linking, Mermaid → editable shapes, spreadsheet paste → charts
- Images: insert, crop, resize; shape library with add/import/export
- Files: `.owb` JSON save/load, PNG export (scale, transparent background), SVG export, clipboard copy, drag-drop open
- Command palette, in-scene text search, keyboard shortcut reference, i18n, touch/stylus support

### Excalidraw.com app only (needs a server — excluded)

- Real-time collaboration and end-to-end encrypted rooms, shareable read-only links, PWA install

### Excalidraw+ cloud only (excluded)

- Cloud scenes/collections, team workspaces, comments/voice/screenshare, PDF/PPTX presentation export, AI text-to-diagram and wireframe-to-code, MCP/REST API, SSO/audit

## Architecture

```
Neutralinojs binary (window, native menu, dialogs, FS, clipboard, updater)
└── resources/  (Vite build output, served from 127.0.0.1)
    ├── index.html, assets/*.js|css
    ├── assets/fonts/**           self-hosted Excalifont / Nunito / Cascadia
    ├── js/neutralino.js          Neutralino client library
    └── app
        ├── App.tsx               Excalidraw + small app chrome (file name, actions)
        └── desktop/              bridge layer
            ├── env.ts            isNeutralino detection + browser fallback
            ├── files.ts          open/save/recent, path handling, validation
            ├── export.ts         PNG/SVG via exportToBlob/exportToSvg
            └── menu.ts           native main menu → editor commands
```

- `window.EXCALIDRAW_ASSET_PATH` points at the local `assets/` directory so fonts never hit a CDN.
- No network calls at runtime: no collab, no AI, no share links, locales bundled locally. Verify with a CSP/network check.
- Filesystem access follows the user's dialog choices; validate `.owb` extension and JSON shape before writing.
- Autosave lives in a per-user data directory (`%APPDATA%` / `Application Support` / `$XDG_DATA_HOME`), not in the install path, because installed app directories are read-only.

## Phases

### Phase 0 — feasibility spike (done)

- Vite + React + Excalidraw renders inside a Neutralino window
- Local fonts/assets, zero external requests
- Minimal Open / Save / Save As / Export PNG wired through the Neutralino APIs
- Confirm the app builds with `neu build` and launches

Verified over WebView2 remote debugging: editor canvas and toolbar render, 234 fonts loaded from disk, no resource loads outside `127.0.0.1`, filesystem write/read round-trip succeeds, dialog/export APIs present, and `neu build` emits binaries for all platforms. Native dialogs and drag-drop still need a manual click-through.

### Phase 1 — MVP (core done)

- [x] Native File / View / Help menu; shortcuts shown in the menu and handled in JS
- [x] Dirty-state window title and toolbar dot, based on the Excalidraw scene version
- [x] Unsaved-changes prompt on close, New and Open (Save / Don't save / Cancel)
- [x] Autosave every 5 s while dirty, to the per-user data folder
- [x] Crash recovery prompt at start-up; snapshot removed after save or clean exit
- [x] Recent files (8 max) in the File menu, with missing-file removal
- [x] PNG / SVG export, Copy as image, theme choice (System / Light / Dark), About and shortcut dialogs
- [x] CI build check on GitHub Actions (workflow runs `npm ci`, tests, build, Windows installer and Linux packages)
- [x] Windows packaging: `npm run package` writes `dist/ocawhiteboard/` with the exe, the other platform binaries and `resources.neu`
- [x] Windows installer: `npm run installer` runs the Neutralinojs builder and writes `dist/installer/ocawhiteboard-setup.exe` (~18 MB; needs NSIS on `PATH`). A test install to `C:\Program Files\ocawhiteboard` worked: the app started, and it made a desktop shortcut, a Start menu shortcut and an entry in Apps & features. The installer now shows its version (FileVersion/ProductVersion) in Properties.
- [x] Release workflow that attaches the setup file and Linux packages to a GitHub release on tags

Prompts use an in-app dialog, not `os.showMessageBox`: the native message box closed by itself on WebView2 when tested. Native open/save dialogs are still used for files, and they work when checked by hand: library export wrote a v2 library file, library import read it back, and Save in the exit prompt wrote one file per dirty tab.

### Phase 2 — parity polish

- [x] Multi-document tabs: switch, close (with a save prompt), New opens a tab
- [x] Drag-drop open: drop a `.owb` drawing to open it in a tab
- [x] Image insert/crop flow check on WebView2
- [x] Library import/export through the native file dialogs
- [x] Mermaid paste
- [x] Recent-file thumbnails
- [x] Command palette audit

The Excalidraw command palette is not in 0.18.1's editor: `Ctrl+Shift+P` and `Ctrl+/` do nothing, and the main menu has no entry for it. The code is in the package but not mounted, so there is no dead button to remove. A palette would need our own dialog.

The editor main menu had an "Excalidraw links" group (GitHub, Follow us, Discord chat). A click loaded the web page into the app window and replaced the whiteboard. A capture-phase click handler now sends `http(s)` links to the system browser with `Neutralino.os.open`, so the window stays on the app.

Mermaid text on the clipboard pastes as editable Excalidraw shapes (flowchart and sequence diagram). Checked over WebView2 with a real Ctrl+V paste. Tight diagrams can wrap a label inside a diamond ("Ready?" became "Read / y?"); the layout and the text are still editable. The page made no request outside the local host.

Image insert uses WebView2's own file picker (`showOpenFilePicker`), so CDP cannot feed it a file. Verified by typing a PNG path into the picker: the image loaded, Double click opened crop mode, a drag cropped it to 78×80 of 120×80, and the autosave kept the cropped image and its data.

### Phase 3 — distribution

- [x] File associations and single-instance open
- [x] Windows installer with file associations, version text and uninstall details
- [x] Linux packages (deb, AppImage) in CI; not checked by hand yet
- [x] Update check at start-up and in Help > Check for updates; opens the release page
- [x] Download and install updates inside the app: the Windows installer is downloaded, its SHA-256 checksum is verified against GitHub's release metadata, and it is launched. Opening the release page remains the fallback, and Linux users use it.
- [ ] macOS packaging, signing and notarization

### Phase 4 — polish and hardening

- [x] Window edge resize and remembered size/position
- [x] Crash recovery for all dirty tabs, not only the active one
- [x] Automated tests for parsing, menus, recovery and version checks
- [x] Clean build output before each build so old bundles do not bloat the installer
- [x] Branded welcome screen, main menu and display text
- [x] Command palette for app actions
- [x] PDF export option
- [x] Tab rename and reorder
- [x] Settings panel (default theme, autosave interval)

### Phase 5 — selected improvements and future features

Selected by the user on 15 Dec 2026. Work in this phase one item at a time.

#### Suggested improvements (selected)

- [x] In-app update install: download and install a new version inside the app. The release check is cached and ETag-revalidated, the installer checksum is verified before launch, and failures fall back to the release page (see Phase 3).
- [x] Command palette: search dialog for app actions (theme change, check for updates, open recent files). Basic palette is done in Phase 4; expand its actions if needed.
- [x] File association: double-click `.owb` opens the app._done in Phase 3; verify by hand on Windows, and add the same check for Linux and macOS when those packages are tested.
- [x] Recent thumbnails: small preview for each recent file. Done in Phase 2; make a new thumbnail at each save.
- [x] Feedback link: Help > Feedback opens GitHub Issues, pre-filled with the app version and the OS name/version.
- [ ] Shortcut editor: a small screen (panel) where the user can change toolbar shortcut keys. Keep the old keys as the default.

#### Future features (selected)

- [ ] AI diagram from text: the user types words; the app draws a diagram. This needs a service and a key. It will not work fully offline, so ask the user first and keep it optional.
- [ ] PPTX presentation export: export the whiteboard as presentation slides (`.pptx`), one slide per frame. PDF export is already done in Phase 4.
- [ ] Dark-mode fixes: check all icons and images. Fix any that look wrong in Dark theme. The theme switch already works.

#### Not selected (do not do now)

- macOS packaging, signing and notarization — not selected. The item stays open in Phase 3.
- Optional usage ping — not selected.
- Real-time collaboration, cloud scenes, user accounts, plug-in system, and a full Linux/Mac test pass as a separate item — not selected. Note: check the Linux packages from CI by hand when time allows (see Phase 3), even though it was not selected here.

## Risks

1. **Webview divergence** — clipboard image writes, drag-drop, IME, stylus behaviour differ across WebView2 / WebKitGTK / WKWebView. Test on each target.
2. **Native menu accelerators** — `window.setMainMenu` provides menus but not shortcuts; app-level shortcuts must be handled in JS alongside Excalidraw's own.
3. **File associations / double-click open** — not confirmed as declarative config; may need a spike or an extension.
4. **Writable data directory** — must be resolved at runtime, not under the install path.
5. **Asset paths** — a wrong `EXCALIDRAW_ASSET_PATH` silently falls back to a CDN and breaks offline mode.
6. **Upstream drift** — pin the Excalidraw version; asset layout and exported helpers change between minors.
7. **Licensing/branding** — keep the MIT notice; ship under our own name and icon.
