import type { ThemeChoice } from "./menu";
import { DEFAULT_SHORTCUTS } from "./shortcuts";
import { DEFAULT_AI_SETTINGS, AI_PROVIDERS, type AIProviderId, type AISettings } from "./ai";

const THEME_KEY = "ocawhiteboard.theme";
const SETTINGS_KEY = "ocawhiteboard.settings";

/** Settings schema version. Bump when the shape changes to trigger migration. */
const SETTINGS_VERSION = 1;

export type Settings = {
  theme: ThemeChoice;
  autosaveMs: number;
  shortcuts: Record<string, string>;
  ai: AISettings;
  settingsVersion: number;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  autosaveMs: 5000,
  shortcuts: { ...DEFAULT_SHORTCUTS },
  ai: { ...DEFAULT_AI_SETTINGS },
  settingsVersion: SETTINGS_VERSION,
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

/** Turn any value into valid settings. Bad fields become the defaults.
 *
 * Unknown fields are preserved so settings survive version changes.
 * Missing fields fall back to defaults.
 */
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

  const rawAI = record.ai;
  const ai: AISettings = { ...DEFAULT_AI_SETTINGS };
  if (rawAI && typeof rawAI === "object" && !Array.isArray(rawAI)) {
    const recordAI = rawAI as Record<string, unknown>;
    if (typeof recordAI.enabled === "boolean") ai.enabled = recordAI.enabled;
    const rawProvider = recordAI.provider;
    if (typeof rawProvider === "string") {
      if (AI_PROVIDERS.some((p) => p.id === rawProvider)) {
        ai.provider = rawProvider as AIProviderId;
      } else {
        ai.provider = "custom";
      }
    }
    if (typeof recordAI.endpoint === "string") ai.endpoint = recordAI.endpoint;
    if (typeof recordAI.apiKey === "string") ai.apiKey = recordAI.apiKey;
    if (typeof recordAI.model === "string") ai.model = recordAI.model;
  }

  const rawVersion = record.settingsVersion;
  const settingsVersion =
    typeof rawVersion === "number" && Number.isFinite(rawVersion) && rawVersion > 0
      ? rawVersion
      : SETTINGS_VERSION;

  return { theme, autosaveMs, shortcuts, ai, settingsVersion };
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
