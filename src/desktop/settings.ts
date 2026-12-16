import type { ThemeChoice } from "./menu";
import { DEFAULT_SHORTCUTS } from "./shortcuts";

const THEME_KEY = "ocawhiteboard.theme";
const SETTINGS_KEY = "ocawhiteboard.settings";

export type Settings = {
  theme: ThemeChoice;
  autosaveMs: number;
  shortcuts: Record<string, string>;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  autosaveMs: 5000,
  shortcuts: { ...DEFAULT_SHORTCUTS },
};

/** Autosave choices shown in the settings panel. 0 means off. */
export const AUTOSAVE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Off" },
  { value: 5000, label: "Every 5 seconds" },
  { value: 15000, label: "Every 15 seconds" },
  { value: 30000, label: "Every 30 seconds" },
  { value: 60000, label: "Every 60 seconds" },
];

function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "system" || value === "light" || value === "dark";
}

/** Turn any value into valid settings. Bad fields become the defaults. */
export function normalizeSettings(value: unknown): Settings {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_SETTINGS };
  }
  const record = value as Record<string, unknown>;
  const theme = isThemeChoice(record.theme) ? record.theme : DEFAULT_SETTINGS.theme;
  const rawMs = record.autosaveMs;
  let autosaveMs = DEFAULT_SETTINGS.autosaveMs;
  if (typeof rawMs === "number" && Number.isFinite(rawMs) && rawMs >= 0) {
    autosaveMs = Math.floor(rawMs);
  }
  const rawShortcuts = record.shortcuts;
  const shortcuts: Record<string, string> = { ...DEFAULT_SHORTCUTS };
  if (rawShortcuts && typeof rawShortcuts === "object" && !Array.isArray(rawShortcuts)) {
    for (const [key, value] of Object.entries(rawShortcuts as Record<string, unknown>)) {
      if (typeof value === "string" && value.trim().length > 0) {
        shortcuts[key] = value.trim();
      }
    }
  }
  return { theme, autosaveMs, shortcuts };
}

/** Read settings from local storage. The old theme key still wins for the theme. */
export function readSettings(): Settings {
  let parsed: unknown = null;
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) {
      parsed = JSON.parse(stored);
    }
  } catch {
    parsed = null;
  }
  const settings = normalizeSettings(parsed);
  let legacyTheme: string | null = null;
  try {
    legacyTheme = localStorage.getItem(THEME_KEY);
  } catch {
    legacyTheme = null;
  }
  if (isThemeChoice(legacyTheme)) {
    settings.theme = legacyTheme;
  }
  return settings;
}

/** Save settings. Also writes the old theme key so older builds keep the theme. */
export function saveSettings(settings: Settings): void {
  const clean = normalizeSettings(settings);
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
    localStorage.setItem(THEME_KEY, clean.theme);
  } catch {
    // Storage can be full or blocked. The panel still works for this session.
  }
}

export function getInitialTheme(): ThemeChoice {
  return readSettings().theme;
}
