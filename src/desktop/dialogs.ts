export const APP_VERSION = __APP_VERSION__;

export function shortcutsText(): string {
  return [
    "New drawing: Ctrl+N",
    "Open drawing: Ctrl+O",
    "Save: Ctrl+S",
    "Save as: Ctrl+Shift+S",
    "Copy as image: Ctrl+Shift+C",
    "Command palette: Ctrl+Shift+P or Ctrl+K",
    "Rename tab: F2 or double-click a tab",
    "Reopen closed tab: Ctrl+Shift+T",
    "",
    "The editor also supports its own shortcuts.",
  ].join("\n");
}

export function aboutText(version: string = APP_VERSION): string {
  return [
    `ocawhiteboard ${version}`,
    "An offline whiteboard for the desktop.",
    "",
    "Built with Neutralinojs and open-source parts.",
    "See LICENSE for the third-party notices.",
  ].join("\n");
}
