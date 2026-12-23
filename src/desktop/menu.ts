import type { RecentEntry } from "./session";

export type ThemeChoice = "system" | "light" | "dark";

export type MenuAction =
  | "new"
  | "open"
  | "save"
  | "save-as"
  | "export-png"
  | "export-svg"
  | "export-pdf"
  | "export-pptx"
  | "export-pdf-frames"
  | "export-pptx-frames"
  | "export-docx"
  | "copy-image"
  | "library-import"
  | "library-export"
  | "insert-pdf"
  | "import-docx"
  | "shortcuts"
  | "classroom-help"
  | "shortcut-editor"
  | "ai-diagram"
  | "mermaid-import"
  | "about"
  | "check-updates"
  | "feedback"
  | "quit"
  | "theme-system"
  | "theme-light"
  | "theme-dark"
  | "recent-clear"
  | "rename-tab"
  | "close-other"
  | "close-all"
  | "reopen-tab"
  | "commands"
  | "settings"
  | "presentation-mode"
  | "frame-thumbnails"
  | "toggle-frame-thumbnails"
  | "timer"
  | "voting"
  | "code-block"
  | "template-gallery";

export type MenuItem = {
  id?: string;
  text: string;
  shortcut?: string;
  isChecked?: boolean;
  isDisabled?: boolean;
  menuItems?: MenuItem[];
};

export type MenuContext = {
  theme: ThemeChoice;
  recent: RecentEntry[];
};

function recentMenuItems(recent: RecentEntry[]): MenuItem[] {
  if (recent.length === 0) {
    return [{ text: "No recent files", isDisabled: true }];
  }
  return [
    ...recent.map((entry, index) => ({ id: `recent:${index}`, text: entry.name })),
    { text: "-" },
    { id: "recent-clear", text: "Clear recent files" },
  ];
}

export function buildMenu(context: MenuContext): MenuItem[] {
  return [
    {
      id: "file",
      text: "File",
      menuItems: [
        { id: "new", text: "New", shortcut: "Ctrl+N" },
        { id: "open", text: "Open...", shortcut: "Ctrl+O" },
        { id: "recent", text: "Open Recent", menuItems: recentMenuItems(context.recent) },
        { text: "-" },
        { id: "save", text: "Save", shortcut: "Ctrl+S" },
        { id: "save-as", text: "Save As...", shortcut: "Ctrl+Shift+S" },
        { text: "-" },
        {
          id: "export",
          text: "Export",
          menuItems: [
            { id: "export-png", text: "Export PNG..." },
            { id: "export-svg", text: "Export SVG..." },
            { id: "export-pdf", text: "Export PDF..." },
            { id: "export-pptx", text: "Export PPTX..." },
            { id: "export-docx", text: "Export DOCX..." },
            { id: "library-export", text: "Export library..." },
            { text: "-" },
            { id: "copy-image", text: "Copy as image", shortcut: "Ctrl+Shift+C" },
          ],
        },
        {
          id: "import",
          text: "Import",
          menuItems: [
            { id: "insert-pdf", text: "Insert PDF..." },
            { id: "import-docx", text: "Import DOCX..." },
            { id: "library-import", text: "Import library..." },
          ],
        },
        { text: "-" },
        { id: "quit", text: "Exit" },
      ],
    },
    {
      id: "tabs",
      text: "Tabs",
      menuItems: [
        { id: "rename-tab", text: "Rename tab...", shortcut: "F2" },
        { text: "-" },
        { id: "close-other", text: "Close other tabs" },
        { id: "close-all", text: "Close all tabs" },
        { id: "reopen-tab", text: "Reopen closed tab", shortcut: "Ctrl+Shift+T" },
      ],
    },
    {
      id: "view",
      text: "View",
      menuItems: [
        { id: "theme-system", text: "Theme: System", isChecked: context.theme === "system" },
        { id: "theme-light", text: "Theme: Light", isChecked: context.theme === "light" },
        { id: "theme-dark", text: "Theme: Dark", isChecked: context.theme === "dark" },
        { text: "-" },
        { id: "presentation-mode", text: "Presentation Mode", shortcut: "F5" },
        { id: "frame-thumbnails", text: "Frame Thumbnails", shortcut: "F6" },
        { id: "toggle-frame-thumbnails", text: "Toggle Frame Thumbnails" },
        { text: "-" },
        { id: "timer", text: "Timer", shortcut: "F7" },
        { id: "voting", text: "Voting / Polling", shortcut: "F8" },
        { id: "code-block", text: "Code Block", shortcut: "F9" },
      ],
    },
    {
      id: "help",
      text: "Help",
      menuItems: [
        { id: "commands", text: "Command palette...", shortcut: "Ctrl+Shift+P" },
        { id: "settings", text: "Settings..." },
        { id: "shortcuts", text: "Keyboard shortcuts" },
        { id: "classroom-help", text: "Timer & voting help" },
        { id: "mermaid-import", text: "Mermaid to ocawhiteboard" },
        { id: "ai-diagram", text: "Text To Diagram" },
        { id: "check-updates", text: "Check for updates" },
        { id: "feedback", text: "Feedback" },
        { id: "about", text: "About ocawhiteboard" },
      ],
    },
  ];
}