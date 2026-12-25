import type { ThemeChoice } from "./menu";
import { DEFAULT_SHORTCUTS } from "./shortcuts";
import { DEFAULT_AI_SETTINGS, AI_PROVIDERS, type AIProviderId, type AISettings } from "./ai";
import { isDesktop, nl } from "./env";
import { dataDir } from "./session";

const THEME_KEY = "ocawhiteboard.theme";
const SETTINGS_KEY = "ocawhiteboard.settings";
const SETTINGS_FILE = "settings.json";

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

/** Read settings from localStorage as a fallback/migration source. */
function readLegacySettings(): Settings {
  let parsed: unknown = null;
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) parsed = JSON.parse(stored);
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
  if (isThemeChoice(legacyTheme) && !parsed) settings.theme = legacyTheme;
  return settings;
}

function readSettingsFile(): Promise<Settings | null> {
  return (async () => {
    if (!isDesktop()) return null;
    try {
      const text = await nl().filesystem.readFile(`${await dataDir()}/${SETTINGS_FILE}`);
      return normalizeSettings(JSON.parse(text));
    } catch {
      return null;
    }
  })();
}

/**
 * Save to localStorage as a browser fallback. The AI API key is deliberately
 * excluded: localStorage is readable by any page script, so the key is kept
 * only in the app data file (and read back from there on desktop).
 */
function writeLegacySettings(settings: Settings): void {
  try {
    const redacted: Settings = {
      ...settings,
      ai: { ...settings.ai, apiKey: "" },
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(redacted));
    localStorage.setItem(THEME_KEY, settings.theme);
  } catch {
    // Storage can be full or blocked. The panel still works for this session.
  }
}

/** Read settings synchronously for initial render. The on-disk value is loaded in
 * `loadSettings()` after Neutralino initializes, which is the value used going forward. */
export function readSettings(): Settings {
  return readLegacySettings();
}

/** Load the authoritative settings from the persistent app data directory.
 * Migrates old localStorage settings on first run. */
export async function loadSettings(): Promise<Settings> {
  const fromFile = await readSettingsFile();
  if (fromFile) return fromFile;
  const legacy = readLegacySettings();
  await saveSettings(legacy);
  return legacy;
}

/** Save settings persistently. Writes to the data directory so they survive
 * restarts and app updates, and mirrors to localStorage for compatibility. */
export async function saveSettings(settings: Settings): Promise<void> {
  const clean = normalizeSettings(settings);
  writeLegacySettings(clean);
  if (isDesktop()) {
    try {
      await nl().filesystem.writeFile(`${await dataDir()}/${SETTINGS_FILE}`, JSON.stringify(clean));
    } catch {
      // Keep the in-memory session working even if disk write fails.
    }
  }
}

export function getInitialTheme(): ThemeChoice {
  return readSettings().theme;
}
