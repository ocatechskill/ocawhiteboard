/** Shortcut parsing, matching, and default action definitions. */

/** Parsed representation of a shortcut like "Ctrl+Shift+S" or "F2". */
export type ParsedShortcut = {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
  key: string; // lowercase, e.g. "s", "f2"
};

/** An action the user can bind a keyboard shortcut to. */
export type ShortcutAction = {
  id: string;
  label: string;
  default: string;
};

/** Actions eligible for user-customizable shortcuts, in display order. */
export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  { id: "new", label: "New drawing", default: "Ctrl+N" },
  { id: "open", label: "Open drawing...", default: "Ctrl+O" },
  { id: "save", label: "Save", default: "Ctrl+S" },
  { id: "save-as", label: "Save as...", default: "Ctrl+Shift+S" },
  { id: "copy-image", label: "Copy as image", default: "Ctrl+Shift+C" },
  { id: "rename-tab", label: "Rename tab", default: "F2" },
  { id: "reopen-tab", label: "Reopen closed tab", default: "Ctrl+Shift+T" },
  { id: "commands", label: "Command palette", default: "Ctrl+Shift+P" },
  { id: "presentation-mode", label: "Presentation mode", default: "F5" },
  { id: "frame-thumbnails", label: "Frame thumbnails", default: "F6" },
  { id: "timer", label: "Timer", default: "F7" },
  { id: "voting", label: "Voting / polling", default: "F8" },
  { id: "code-block", label: "Code block", default: "F9" },
  { id: "template-gallery", label: "Template gallery", default: "F10" },
];

/** Default shortcuts keyed by action id. */
export const DEFAULT_SHORTCUTS: Record<string, string> = Object.fromEntries(
  SHORTCUT_ACTIONS.map((action) => [action.id, action.default]),
);

/** Parse a shortcut string into modifiers + key, or null when invalid. */
export function parseShortcut(value: string): ParsedShortcut | null {
  const parts = value.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  const key = parts.pop()!.toLowerCase();
  const MODIFIER_NAMES = new Set(["ctrl", "control", "shift", "alt", "option", "meta", "cmd", "command"]);
  if (!key || MODIFIER_NAMES.has(key)) return null;
  const modifiers = parts;

  let ctrl = false;
  let shift = false;
  let alt = false;
  let meta = false;

  for (const mod of modifiers) {
    const m = mod.toLowerCase();
    if (m === "ctrl" || m === "control") {
      ctrl = true;
    } else if (m === "shift") {
      shift = true;
    } else if (m === "alt" || m === "option") {
      alt = true;
    } else if (m === "meta" || m === "cmd" || m === "command") {
      meta = true;
    } else {
      return null; // unknown modifier
    }
  }

  return { ctrl, shift, alt, meta, key };
}

const KEY_LABELS: Record<string, string> = {
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  arrowup: "ArrowUp",
  backspace: "Backspace",
  delete: "Delete",
  end: "End",
  enter: "Enter",
  escape: "Escape",
  home: "Home",
  insert: "Insert",
  pageup: "PageUp",
  pagedown: "PageDown",
  space: "Space",
  tab: "Tab",
};

function displayKey(key: string): string {
  const lower = key.toLowerCase();
  return KEY_LABELS[lower] ?? lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** Format a ParsedShortcut back into a display string. */
export function formatShortcut(parsed: ParsedShortcut): string {
  const parts: string[] = [];
  if (parsed.ctrl) parts.push("Ctrl");
  if (parsed.shift) parts.push("Shift");
  if (parsed.alt) parts.push("Alt");
  if (parsed.meta) parts.push("Meta");
  parts.push(displayKey(parsed.key));
  return parts.join("+");
}

/** Check whether a keyboard event matches a configured shortcut string. */
export function shortcutMatches(shortcut: string | undefined, event: KeyboardEvent): boolean {
  if (!shortcut) return false;
  const parsed = parseShortcut(shortcut);
  if (!parsed) return false;

  // Ctrl and Meta are treated as equivalent (Windows/Linux vs macOS).
  const ctrlOrMeta = event.ctrlKey || event.metaKey;
  if (parsed.ctrl || parsed.meta) {
    if (!ctrlOrMeta) return false;
  } else if (ctrlOrMeta) {
    return false;
  }

  if (parsed.shift !== event.shiftKey) return false;
  if (parsed.alt !== event.altKey) return false;

  return parsed.key === event.key.toLowerCase();
}

/** Convert a keyboard event into a user-facing shortcut string, or null. */
export function eventToShortcut(event: KeyboardEvent): string | null {
  const key = event.key.toLowerCase();
  // Ignore modifier-only events.
  if (
    key === "control" ||
    key === "shift" ||
    key === "alt" ||
    key === "meta" ||
    key === "os"
  ) {
    return null;
  }
  const hasModifier = event.ctrlKey || event.shiftKey || event.altKey || event.metaKey;
  // Ignore printable keys without a modifier (avoid capturing ordinary typing),
  // but allow unmodified non-printable keys such as F2, Delete or arrows.
  if (!hasModifier && key.length === 1) return null;

  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("Ctrl");
  if (event.shiftKey) parts.push("Shift");
  if (event.altKey) parts.push("Alt");
  parts.push(displayKey(key));
  return parts.join("+");
}
