export const APP_VERSION = __APP_VERSION__;

export function shortcutsText(shortcuts: Record<string, string> = {}): string {
  const s = (id: string, fallback: string) => shortcuts[id] ?? fallback;
  return [
    `New drawing: ${s("new", "Ctrl+N")}`,
    `Open drawing: ${s("open", "Ctrl+O")}`,
    `Save: ${s("save", "Ctrl+S")}`,
    `Save as: ${s("save-as", "Ctrl+Shift+S")}`,
    `Copy as image: ${s("copy-image", "Ctrl+Shift+C")}`,
    `Command palette: ${s("commands", "Ctrl+Shift+P")}`,
    `Rename tab: ${s("rename-tab", "F2")}`,
    `Reopen closed tab: ${s("reopen-tab", "Ctrl+Shift+T")}`,
    "",
    "Open the Shortcut editor from the command palette to change these.",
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
