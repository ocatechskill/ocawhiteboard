# ocawhiteboard

Offline-first desktop whiteboard built with [Neutralinojs](https://neutralino.js.org/).

## Requirements

- Node.js 22+ (CI and release builds use Node.js 24)
- Windows: WebView2 runtime (preinstalled on Windows 11); `curl` is included with Windows 10 1803+
- Linux: WebKitGTK and `curl`; macOS: WKWebView and `curl` (both usually preinstalled)

## Setup

```bash
npm install
npx neu update   # downloads the Neutralino runtime + client library
```

## Run

```bash
npm run desktop  # build the frontend, then launch the native window
npm test         # run the unit tests for core desktop logic
```

`npm run dev` serves the UI in a browser, where file actions fall back to upload/download (useful for quick UI work).

## Package

```bash
npm run package        # emits dist/ocawhiteboard/ with one binary per platform
npm run installer      # package, then build dist/installer/ocawhiteboard-setup.exe
npm run linux-deb      # package, then build the Debian package (on Linux)
npm run linux-appimage # package, then build the AppImage with AppStream metadata (on Linux)
```

The Windows installer is per-user: it installs under `%LOCALAPPDATA%\Programs\ocawhiteboard`, registers `.owb`/`.owblib` under `HKCU` without an elevation prompt, and the uninstaller removes only associations the app still owns.

The installer uses NSIS. Install NSIS 3 from <https://nsis.sourceforge.io/Download> and put `makensis` on your `PATH`, or add its folder for the run:

```bash
export PATH="/c/Program Files (x86)/NSIS:$PATH"
npm run installer
```

The app icon lives in `public/icons/appIcon.svg`. After an edit, run `npm run icons` to redraw `appIcon.png` (256 px), `window.png` (64 px) and `appIcon.ico`. The build copies them to `resources/icons/`, where the window and the binary read them. Keep the window icon at 64 px: a larger one draws cropped in the Windows taskbar.

## Layout

| Path | Purpose |
| --- | --- |
| `src/App.tsx` | Editor shell: toolbar, dirty state, open/save/export, recovery |
| `src/desktop/files.ts` | Native open/save dialogs and file I/O (browser fallback included) |
| `src/desktop/export.ts` | PNG/SVG/PDF generation through the editor API |
| `src/desktop/env.ts` | Neutralino detection, init, app version, window title, external links |
| `src/desktop/menu.ts` | In-app File/Tabs/View/Tools/Help menu and the actions it sends |
| `src/desktop/session.ts` | Data folder, autosave snapshots, recent-file list |
| `src/desktop/window.ts` | Save and restore window size and position |
| `src/desktop/timer.ts` | Pure countdown state, presets, formatting and persistence helpers |
| `src/desktop/poll.ts` | Pure voting/editing state, persistence and board summary formatting |
| `src/desktop/widgetPosition.ts` | Clamp and persistence helpers for draggable floating widgets |
| `src/desktop/update.ts` | Check GitHub, explain platform options, download/verify the installer and launch it |
| `src/desktop/templates.ts` | Pure template element builders shared by the template gallery and tests |
| `src/desktop/settings.ts` | Theme and autosave settings stored in local storage |
| `src/desktop/singleInstance.ts` | Single-instance lock and file handoff between windows |
| `src/desktop/close.ts` | Window-close event and app exit |
| `src/desktop/dialogs.ts` | Text for the About and shortcut dialogs |
| `src/desktop/library.ts` | Library file read/write through the native dialogs |
| `src/desktop/thumbs.ts` | Small SVG previews of recent drawings |
| `src/ui/TitleBar.tsx` | Custom title bar: app name, file name, window buttons, drag area |
| `src/ui/ResizeHandles.tsx` | Border grips that resize the borderless window |
| `src/ui/Tabs.tsx` | Row of open drawings: switch, close, new |
| `src/ui/RecentPanel.tsx` | Recent drawings with thumbnails |
| `src/ui/Dialog.tsx` | In-app dialog used for prompts |
| `scripts/sync-excalidraw-assets.mjs` | Vendors the editor fonts/locales into `public/assets` |
| `scripts/clean-resources.mjs` | Clears old build output before a build (keeps `resources/js`) |
| `scripts/make-icons.mjs` | Draws the app icon PNGs and `.ico` from `public/icons/appIcon.svg` |
| `scripts/build-appimage.mjs` | AppImage build wrapper that adds AppStream metadata and the desktop entry to the AppDir |
| `scripts/release-notes.mjs` | Generates release notes from commits since the previous tag and the staged release assets |
| `packaging/linux/dev.ocawhiteboard.app.appdata.xml` | AppStream metadata template for the Linux AppImage |
| `neutralino.config.json` | Native allow-list, window mode, resource paths |
| `tests/` | Unit tests (Vitest) for file parsing, menus, recovery and updates |

## Desktop behaviour

- **Local data folder:** recovery and recent-file data live in `<user data folder>/ocawhiteboard` (`%APPDATA%\ocawhiteboard` on Windows). The install folder stays read-only.
- **Autosave:** while any drawing has unsaved changes, a snapshot of all dirty drawings is written on the interval chosen in Settings (5 seconds by default, or off). It is removed when no drawing has unsaved changes or after a clean exit.
- **Crash recovery:** if a snapshot exists at start-up, the app asks whether to recover it. All unsaved drawings come back as tabs, with the same drawing active as before.
- **Tabs:** each drawing opens in its own tab. Click a tab to switch, × or middle-click to close it, and + (or New) to add one. A dirty tab shows a dot; closing it asks to save first. Switching tabs keeps the scene, scroll position, and files in memory.
- **Unsaved changes:** closing the window, or closing a dirty tab, asks to save first. When you exit with more than one unsaved drawing, all of them are saved in turn.
- **Recent files:** the File menu lists up to 8 recent drawings. A missing file asks to be removed from the list.
- **Recent drawings view:** the Recent button on the toolbar shows a grid of up to 8 recent drawings with small previews. Click one to open it, or click its × to remove it from the list. A missing file shows "No preview".
- **Drag and drop:** drop a `.owb` drawing on the window to open it in a tab. The dropped copy has no file path, so the first save asks for a location.
- **Library:** `File > Import > Import Library...` and `File > Export > Export Library...` handle `.owblib` files. Import adds the file's items to the library panel; Export writes the current library to a file.
- **Window:** the native title bar is off (`borderless`). The app draws its own bar with the name, file name, and Minimize/Maximize/Close buttons. Drag the bar to move the window; double-click it to maximize. Drag any edge or corner to resize it. The app remembers the last size and position.
- **Updates:** at start-up the app asks GitHub for the latest release. If a newer version exists on Windows and the release publishes a valid SHA-256 digest for its installer, the app offers to download it, verify the checksum, and launch it. On other platforms, or when no verified installer is published, the dialog explains why and offers the release page instead. `Help > Check for Updates` runs the same check by hand. Results are cached for an hour and revalidated with ETags, so repeated checks stay under GitHub's rate limit. The app stays quiet if the check fails.
- **Menu:** the in-app menu bar has File (new/open/save, import/export, settings, exit), Tabs, View (command palette, theme, presentation mode, frame thumbnails), Tools (Timer, Voting / Polling, Code Block, Template Gallery, diagram tools, Shortcut Editor) and Help (keyboard shortcuts, timer and voting help, updates, feedback, About). Shortcuts are handled in JavaScript because Neutralino does not register Windows/Linux accelerators.
- **Draggable widgets:** Timer and Voting open in the bottom-right corner. Drag their header to move them anywhere on screen, or focus the header with `Tab` and nudge it with the arrow keys (`Shift` for larger steps). The position is remembered, clamped to the window, and keeps the header reachable on resize. Opening one closes the other.

## Classroom tools

The classroom widgets open from the Tools menu, the command palette, or their function keys. `Help > Timer & Voting Help` shows a quick reminder, and `Help > Keyboard Shortcuts` lists F5–F10.

### Timer (`F7`)

- Pick a preset from 1 to 60 minutes, or enter custom minutes and seconds. Presets and custom time live behind the expand toggle in the timer header; the expanded state is remembered.
- Start or pause with the round button or `Space`, reset with `↻` or `R`, and close with `Esc`. Shortcuts are ignored while you are typing.
- `+1 min` extends a running, paused, or finished timer; at zero it starts a fresh one-minute countdown.
- When time runs out, the timer flashes and plays a short chime. The display turns amber in the last minute and red in the last 10 seconds; after finishing, the round button restarts the timer.
- Tick **Hide timer when time is up** in the expanded panel to close the widget after the chime; press `F7` to open it again.
- The last duration and timer preferences are remembered locally across closes and restarts.

### Voting / polling (`F8`)

- Click the question or the pencil button to edit the question and options. `+ Add Option` adds a choice (2–10 options), `Enter` or `✓ Done` saves the edits, and `Esc` leaves editing without closing the widget.
- `Vote` adds one vote to an option and `−` removes one, so multiple students can tally onto the same poll. Each option shows its share of the total votes, and the current leader (or tie) is highlighted.
- The eye button hides or shows results; `↻` resets all votes. **New poll** asks to confirm, then clears the question, options, and votes and opens an empty Yes/No poll for editing (`Esc` cancels the confirmation).
- **Insert results to board** adds the question, vote counts, percentages, total, and winner/tie to the whiteboard as editable text below existing content, then scrolls to it.
- **Copy Markdown** and **Copy CSV** copy the results to the clipboard for notes, documents, or a spreadsheet. Both copy buttons are disabled until at least one vote is cast.
- The question, options, votes, results visibility, and widget position are saved locally between sessions.

Both widgets can also be moved from the keyboard: tab to the widget header and use the arrow keys (10 px per press, or 50 px with `Shift`).

Drawings are plain JSON with images embedded, saved as `.owb` files. The scene has the usual open shape, but its `type` is `owb`, so other drawing tools may refuse the file. Library files use `.owblib` and the `type` `owblib`.

## Offline guarantees

- `window.EXCALIDRAW_ASSET_PATH` points at bundled `/assets/`, so fonts and locales load from disk.
- Fonts, locales, and editor assets are copied from the installed package at build time.
- Collaboration, share links, and AI features (which need a server) are not wired up. The only network request the app makes is the update check against the GitHub releases API; everything else runs from the local bundle.

## Security and release packaging

- Mermaid diagrams render with `securityLevel: "strict"` and preview SVG is sanitized with DOMPurify before it is shown.
- `index.html` sets a Content-Security-Policy; `neutralino.config.json`'s `nativeAllowList` lists only the native APIs the app calls, guarded by `tests/native-allowlist.test.ts`.
- The AI API key is stored only in the app data settings file, not mirrored to `localStorage`.
- Auto-update fails closed without a published SHA-256 digest, downloads to a unique temp file, verifies before launch, and only auto-installs Windows installers.
- Releases attach `SHA256SUMS.txt` for all packages; tag builds generate release notes from commits since the previous tag.

## From GitHub

```bash
git clone https://github.com/ocatechskill/ocawhiteboard.git
cd ocawhiteboard
npm install
npx neu update   # downloads the Neutralino runtime + client library
npm run desktop
```

The `bin/`, `resources/` and `public/assets/` folders are build output and are not committed. `npx neu update` fetches the runtime and `neutralino.js` again.

The CI workflow (`.github/workflows/build.yml`) runs on every push and pull request to `main`, using Node.js 24. It builds the Windows installer and the Linux packages (with AppStream-validated AppImage metadata). When you push a tag like `v0.1.5`, it also creates a GitHub release with generated release notes, those files, and `SHA256SUMS.txt`. The installer and uninstall entry show the version from `neutralino.config.json`.

## License

MIT. See `LICENSE`, which also holds the notice for the bundled editor and other third-party parts.

## Limits

- In-app auto-install is Windows-only and requires a published SHA-256 checksum for the installer. Linux (and other non-Windows) users are sent to the release page.
- The app is built and tested on Windows. Linux packages come from CI but are not checked by hand.
- There is no macOS package yet.
- The command palette, settings, tabs, recent drawings and library import/export are covered by the in-app menu and the toolbar.
- Collaboration, share links and AI features need a server and are not included.

See `PLAN.md` for the full plan.
