import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
const legacy = new Map<string, string>();

const neutralino = {
  os: {
    getPath: vi.fn(async () => "C:\\Users\\Test\\AppData\\Roaming"),
  },
  filesystem: {
    createDirectory: vi.fn(async () => undefined),
    readFile: vi.fn(async (path: string) => {
      const value = files.get(path);
      if (value === undefined) throw new Error("missing file");
      return value;
    }),
    writeFile: vi.fn(async (path: string, data: string) => {
      files.set(path, data);
    }),
  },
};

const store = {
  getItem: (key: string) => legacy.get(key) ?? null,
  setItem: (key: string, value: string) => {
    legacy.set(key, value);
  },
};

const global = globalThis as unknown as Record<string, unknown>;
global.window = { Neutralino: neutralino };
global.localStorage = store;

describe("settings persistence", () => {
  beforeEach(() => {
    files.clear();
    legacy.clear();
  });

  it("writes settings to the persistent data directory and reads them back", async () => {
    const { DEFAULT_SETTINGS, loadSettings, saveSettings } = await import(
      "../src/desktop/settings"
    );
    await saveSettings({
      ...DEFAULT_SETTINGS,
      theme: "dark",
      autosaveMs: 30000,
      ai: { ...DEFAULT_SETTINGS.ai, enabled: true, apiKey: "sk-test" },
    });

    const path = "C:\\Users\\Test\\AppData\\Roaming/ocawhiteboard/settings.json";
    expect(files.has(path)).toBe(true);
    expect(JSON.parse(files.get(path)!).ai.apiKey).toBe("sk-test");

    legacy.clear();
    const loaded = await loadSettings();
    expect(loaded.theme).toBe("dark");
    expect(loaded.autosaveMs).toBe(30000);
    expect(loaded.ai.apiKey).toBe("sk-test");
  });

  it("never mirrors the AI API key into localStorage", async () => {
    const { DEFAULT_SETTINGS, saveSettings } = await import("../src/desktop/settings");
    await saveSettings({
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, enabled: true, apiKey: "sk-secret" },
    });

    const mirrored = legacy.get("ocawhiteboard.settings") ?? "";
    expect(mirrored).not.toContain("sk-secret");
    expect(JSON.parse(mirrored).ai.apiKey).toBe("");
  });

  it("migrates old localStorage settings into the data directory", async () => {
    const { DEFAULT_SETTINGS, loadSettings } = await import("../src/desktop/settings");
    legacy.set(
      "ocawhiteboard.settings",
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        theme: "light",
        shortcuts: { ...DEFAULT_SETTINGS.shortcuts, "app.new": "Ctrl+N" },
      }),
    );

    const loaded = await loadSettings();
    expect(loaded.theme).toBe("light");
    expect(loaded.shortcuts["app.new"]).toBe("Ctrl+N");
    expect(files.has("C:\\Users\\Test\\AppData\\Roaming/ocawhiteboard/settings.json")).toBe(true);
  });
});
