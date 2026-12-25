import type { RecentEntry } from "./session";
import { DEFAULT_SHORTCUTS } from "./shortcuts";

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
  /** Live user-configured shortcuts keyed by action id. */
  shortcuts?: Record<string, string>;
};

/** Resolve the shortcut label shown in menus from the user's live settings. */
function shortcutLabel(context: MenuContext, actionId: string): string | undefined {
  const value = context.shortcuts?.[actionId] ?? DEFAULT_SHORTCUTS[actionId];
  return value || undefined;
}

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
        { id: "new", text: "New", shortcut: shortcutLabel(context, "new") },
        { id: "open", text: "Open...", shortcut: shortcutLabel(context, "open") },
        { id: "recent", text: "Open Recent", menuItems: recentMenuItems(context.recent) },
        { text: "-" },
        { id: "save", text: "Save", shortcut: shortcutLabel(context, "save") },
        { id: "save-as", text: "Save As...", shortcut: shortcutLabel(context, "save-as") },
        { text: "-" },
        {
          id: "import",
          text: "Import",
          menuItems: [
            { id: "insert-pdf", text: "Insert PDF..." },
            { id: "import-docx", text: "Import DOCX..." },
            { id: "library-import", text: "Import Library..." },
          ],
        },
        {
          id: "export",
          text: "Export",
          menuItems: [
            { id: "export-png", text: "Export PNG..." },
            { id: "export-svg", text: "Export SVG..." },
            { id: "export-pdf", text: "Export PDF..." },
            { id: "export-pptx", text: "Export PPTX..." },
            { id: "export-docx", text: "Export DOCX..." },
            { text: "-" },
            { id: "export-pdf-frames", text: "Export Frames as PDF..." },
            { id: "export-pptx-frames", text: "Export Frames as PPTX..." },
            { text: "-" },
            { id: "library-export", text: "Export Library..." },
            { id: "copy-image", text: "Copy as Image", shortcut: shortcutLabel(context, "copy-image") },
          ],
        },
        { text: "-" },
        { id: "settings", text: "Settings..." },
        { text: "-" },
        { id: "quit", text: "Exit" },
      ],
    },
    {
      id: "tabs",
      text: "Tabs",
      menuItems: [
        { id: "rename-tab", text: "Rename Tab...", shortcut: shortcutLabel(context, "rename-tab") },
        { text: "-" },
        { id: "close-other", text: "Close Other Tabs" },
        { id: "close-all", text: "Close All Tabs" },
        { id: "reopen-tab", text: "Reopen Closed Tab", shortcut: shortcutLabel(context, "reopen-tab") },
      ],
    },
    {
      id: "view",
      text: "View",
      menuItems: [
        { id: "commands", text: "Command Palette...", shortcut: shortcutLabel(context, "commands") },
        { text: "-" },
        {
          id: "theme",
          text: "Theme",
          menuItems: [
            { id: "theme-system", text: "System", isChecked: context.theme === "system" },
            { id: "theme-light", text: "Light", isChecked: context.theme === "light" },
            { id: "theme-dark", text: "Dark", isChecked: context.theme === "dark" },
          ],
        },
        { text: "-" },
        { id: "presentation-mode", text: "Presentation Mode", shortcut: shortcutLabel(context, "presentation-mode") },
        { id: "frame-thumbnails", text: "Frame Thumbnails", shortcut: shortcutLabel(context, "frame-thumbnails") },
        { id: "toggle-frame-thumbnails", text: "Toggle Frame Thumbnails" },
      ],
    },
    {
      id: "tools",
      text: "Tools",
      menuItems: [
        { id: "timer", text: "Timer", shortcut: shortcutLabel(context, "timer") },
        { id: "voting", text: "Voting / Polling", shortcut: shortcutLabel(context, "voting") },
        { id: "code-block", text: "Code Block", shortcut: shortcutLabel(context, "code-block") },
        { id: "template-gallery", text: "Template Gallery", shortcut: shortcutLabel(context, "template-gallery") },
        { text: "-" },
        { id: "mermaid-import", text: "Mermaid to ocawhiteboard" },
        { id: "ai-diagram", text: "Text To Diagram" },
        { text: "-" },
        { id: "shortcut-editor", text: "Shortcut Editor..." },
      ],
    },
    {
      id: "help",
      text: "Help",
      menuItems: [
        { id: "shortcuts", text: "Keyboard Shortcuts" },
        { id: "classroom-help", text: "Timer & Voting Help" },
        { text: "-" },
        { id: "check-updates", text: "Check for Updates" },
        { id: "feedback", text: "Feedback" },
        { text: "-" },
        { id: "about", text: "About ocawhiteboard" },
      ],
    },
  ];
}