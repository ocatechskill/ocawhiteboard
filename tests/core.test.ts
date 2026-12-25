import { describe, expect, it } from "vitest";
import { fileNameOf, parseScene, sceneFileText, withExtension } from "../src/desktop/files";
import {
  FRAME_ORDER_KEY,
  applyFrameOrder,
  compareFrames,
  deleteFrameElements,
  duplicateFrameElements,
  elementsInFrame,
  frameOrderOf,
  frameSpeakerNotes,
  sortFrames,
  updateFrame,
} from "../src/desktop/frameElements";
import { libraryFile, parseLibrary } from "../src/desktop/library";
import { buildMenu } from "../src/desktop/menu";
import { normalizeRecovery, normalizeSession } from "../src/desktop/session";
import {
  compareVersions,
  detectPlatform,
  downloadAndStartUpdate,
  normalizeDigest,
  parseRelease,
  sha256Hex,
  updatePromptMessage,
} from "../src/desktop/update";
import { filterPaletteItems } from "../src/ui/CommandPalette";
import { pdfPageSize } from "../src/desktop/pdfPage";
import { DEFAULT_SETTINGS, normalizeSettings } from "../src/desktop/settings";
import { DEFAULT_AI_SETTINGS, AI_PROVIDERS, getProviderPreset, normalizeAIElements } from "../src/desktop/ai";
import { mermaidToSkeletons, parseMermaid } from "../src/desktop/mermaid";
import {
  DEFAULT_SHORTCUTS,
  eventToShortcut,
  formatShortcut,
  parseShortcut,
  shortcutMatches,
  SHORTCUT_ACTIONS,
} from "../src/desktop/shortcuts";

const scene = {
  type: "owb",
  version: 2,
  elements: [{ id: "a", type: "rectangle" }],
  appState: { viewBackgroundColor: "#ffffff" },
  files: {},
};

describe("drawing files", () => {
  it("reads a valid .owb scene", () => {
    expect(parseScene(JSON.stringify(scene)).elements).toHaveLength(1);
  });

  it("rejects other JSON files", () => {
    expect(() => parseScene(JSON.stringify({ type: "excalidraw", elements: [] }))).toThrow();
    expect(() => parseScene(JSON.stringify({ type: "owb", elements: "no" }))).toThrow();
    expect(() => parseScene("not json")).toThrow();
  });

  it("marks saved scenes with type owb", () => {
    const saved = JSON.parse(sceneFileText(JSON.stringify({ type: "excalidraw", elements: [] })));
    expect(saved.type).toBe("owb");
  });

  it("keeps or adds the .owb extension", () => {
    expect(withExtension("drawing", "owb")).toBe("drawing.owb");
    expect(withExtension("drawing.OWB", "owb")).toBe("drawing.OWB");
  });

  it("reads Windows and POSIX file names", () => {
    expect(fileNameOf("C:\\Users\\me\\drawing.owb")).toBe("drawing.owb");
    expect(fileNameOf("/home/me/drawing.owb")).toBe("drawing.owb");
  });
});

describe("library files", () => {
  it("writes and reads owblib version 2", () => {
    const items = [{ id: "item-1", elements: [] }];
    const text = libraryFile(items as never);
    const file = JSON.parse(text);
    expect(file.type).toBe("owblib");
    expect(file.version).toBe(2);
    expect(parseLibrary(text).items).toHaveLength(1);
  });

  it("rejects other files and empty libraries", () => {
    expect(() => parseLibrary(JSON.stringify({ type: "excalidrawlib", libraryItems: [] }))).toThrow();
    expect(() => parseLibrary(JSON.stringify({ type: "owblib", version: 2, libraryItems: [] }))).toThrow();
  });
});

describe("menu", () => {
  it("shows recent files, update check and theme choices", () => {
    const menu = buildMenu({
      theme: "dark",
      recent: [{ path: "a.owb", name: "a.owb", openedAt: 1 }],
    });
    expect(menu.map((item) => item.id)).toEqual(["file", "tabs", "view", "tools", "help"]);
    const file = menu.find((item) => item.id === "file");
    const help = menu.find((item) => item.id === "help");
    const view = menu.find((item) => item.id === "view");
    const themeMenu = view?.menuItems?.find((item) => item.id === "theme");
    expect(JSON.stringify(file)).toContain("a.owb");
    expect(help?.menuItems?.some((item) => item.id === "check-updates")).toBe(true);
    expect(themeMenu?.menuItems?.find((item) => item.id === "theme-dark")?.isChecked).toBe(true);
    expect(themeMenu?.menuItems?.find((item) => item.id === "theme-light")?.isChecked).toBe(false);
  });

  it("uses live shortcut settings for menu labels", () => {
    const menu = buildMenu({
      theme: "system",
      recent: [],
      shortcuts: { new: "Ctrl+Alt+N", "save-as": "F6" },
    });
    const file = menu.find((item) => item.id === "file");
    expect(file?.menuItems?.find((item) => item.id === "new")?.shortcut).toBe("Ctrl+Alt+N");
    expect(file?.menuItems?.find((item) => item.id === "save-as")?.shortcut).toBe("F6");
  });

  it("groups exports and imports into submenus", () => {
    const menu = buildMenu({ theme: "system", recent: [] });
    const file = menu.find((item) => item.id === "file");
    const exportMenu = file?.menuItems?.find((item) => item.id === "export");
    const importMenu = file?.menuItems?.find((item) => item.id === "import");

    const exportIds = exportMenu?.menuItems?.map((item) => item.id) ?? [];
    expect(exportIds).toContain("export-png");
    expect(exportIds).toContain("export-svg");
    expect(exportIds).toContain("export-pdf");
    expect(exportIds).toContain("export-pptx");
    expect(exportIds).toContain("export-docx");
    expect(exportIds).toContain("export-pdf-frames");
    expect(exportIds).toContain("export-pptx-frames");
    expect(exportIds).toContain("library-export");
    expect(exportIds).toContain("copy-image");

    const importIds = importMenu?.menuItems?.map((item) => item.id) ?? [];
    expect(importIds).toContain("insert-pdf");
    expect(importIds).toContain("import-docx");
    expect(importIds).toContain("library-import");
  });

  it("puts widgets, diagram tools and shortcut editing in the Tools menu", () => {
    const menu = buildMenu({ theme: "system", recent: [] });
    const file = menu.find((item) => item.id === "file");
    const view = menu.find((item) => item.id === "view");
    const tools = menu.find((item) => item.id === "tools");
    const help = menu.find((item) => item.id === "help");
    const toolIds = tools?.menuItems?.map((item) => item.id) ?? [];

    expect(toolIds).toEqual(
      expect.arrayContaining([
        "timer",
        "voting",
        "code-block",
        "template-gallery",
        "mermaid-import",
        "ai-diagram",
        "shortcut-editor",
      ]),
    );
    expect(tools?.menuItems?.find((item) => item.id === "template-gallery")?.shortcut).toBe("F10");

    expect(view?.menuItems?.some((item) => item.id === "commands")).toBe(true);
    expect(view?.menuItems?.some((item) => item.id === "timer")).toBe(false);
    expect(file?.menuItems?.some((item) => item.id === "settings")).toBe(true);
    expect(help?.menuItems?.some((item) => ["settings", "commands", "mermaid-import", "ai-diagram"].includes(item.id ?? ""))).toBe(false);
  });
});

describe("frame element filtering", () => {
  const frame = { x: 100, y: 100, width: 400, height: 300 };

  it("includes elements fully inside the frame", () => {
    const inside = { type: "rectangle", x: 150, y: 150, width: 100, height: 100 };
    expect(elementsInFrame([inside], frame)).toEqual([inside]);
  });

  it("includes elements straddling the frame edge instead of dropping them", () => {
    const straddling = { type: "rectangle", x: 450, y: 150, width: 200, height: 100 };
    expect(elementsInFrame([straddling], frame)).toEqual([straddling]);
  });

  it("excludes elements that do not overlap", () => {
    const outside = { type: "rectangle", x: 600, y: 600, width: 50, height: 50 };
    expect(elementsInFrame([outside], frame)).toEqual([]);
  });

  it("excludes frames and deleted elements", () => {
    const nested = { type: "frame", x: 120, y: 120, width: 100, height: 100 };
    const deleted = { type: "rectangle", x: 120, y: 120, width: 50, height: 50, isDeleted: true };
    expect(elementsInFrame([nested, deleted], frame)).toEqual([]);
  });

  it("treats zero-size elements as touching only when inside", () => {
    const point = { type: "line", x: 200, y: 200, width: 0, height: 0 };
    const outsidePoint = { type: "line", x: 500, y: 500, width: 0, height: 0 };
    expect(elementsInFrame([point], frame)).toEqual([point]);
    expect(elementsInFrame([outsidePoint], frame)).toEqual([]);
  });
});

describe("frame operations", () => {
  const frame = (
    id: string,
    x: number,
    y: number,
    order?: number,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    type: "frame",
    x,
    y,
    width: 200,
    height: 120,
    version: 1,
    ...(order !== undefined ? { customData: { [FRAME_ORDER_KEY]: order } } : {}),
    ...extra,
  });

  it("sorts explicit frame order and falls back to geometry", () => {
    const ordered = sortFrames([
      frame("third", 0, 0, 2),
      frame("legacy-b", 0, 500),
      frame("first", 0, 900, 0),
      frame("legacy-a", 300, 400),
      frame("second", 0, 600, 1),
    ]);
    expect(ordered.map((f) => f.id)).toEqual([
      "first",
      "second",
      "third",
      "legacy-a",
      "legacy-b",
    ]);
    expect(frameOrderOf(frame("x", 0, 0, 4))).toBe(4);
    expect(frameOrderOf(frame("x", 0, 0))).toBeNull();
    expect(compareFrames(frame("a", 0, 0, 0), frame("b", 0, 0, 1))).toBeLessThan(0);
  });

  it("writes slide order onto frame elements only", () => {
    const text = { id: "t1", type: "text", x: 0, y: 0, frameId: "f2" };
    const out = applyFrameOrder(
      [frame("f1", 0, 0, 0), frame("f2", 100, 0, 1), text],
      ["f2", "f1"],
    );
    expect(frameOrderOf(out[0])).toBe(1);
    expect(frameOrderOf(out[1])).toBe(0);
    expect(out[0].version).toBe(2);
    expect(out[2]).toBe(text);
  });

  it("deletes a frame together with its children", () => {
    const elements = [
      frame("f1", 0, 0),
      { id: "t1", type: "text", x: 0, y: 0, frameId: "f1" },
      { id: "t2", type: "text", x: 0, y: 0, frameId: "f2" },
      frame("f2", 300, 0),
    ];
    expect(deleteFrameElements(elements, "f1").map((el) => el.id)).toEqual(["t2", "f2"]);
  });

  it("duplicates a frame with remapped children and fresh ids", () => {
    let next = 0;
    const elements = [
      frame("f1", 0, 0, undefined, { name: "Slide 1", customData: { note: "keep" } }),
      {
        id: "t1",
        type: "text",
        x: 10,
        y: 10,
        frameId: "f1",
        containerId: "f1",
        groupIds: ["g1"],
        boundElements: [{ id: "a1", type: "arrow" }],
        version: 2,
      },
      {
        id: "a1",
        type: "arrow",
        x: 20,
        y: 20,
        frameId: "f1",
        groupIds: ["g1"],
        startBinding: { elementId: "t1" },
        version: 2,
      },
    ];
    const out = duplicateFrameElements(elements, "f1", "f2", () => `new-${++next}`, 50);
    expect(out).toHaveLength(6);
    const frameCopy = out.find((el) => el.id === "f2")!;
    expect(frameCopy.x).toBe(50);
    expect(frameCopy.y).toBe(50);
    expect(frameCopy.name).toBe("Slide 1 (copy)");
    expect(frameCopy.version).toBe(2);
    const childCopies = out.filter((el) => el.frameId === "f2");
    expect(childCopies).toHaveLength(2);
    const textCopy = childCopies.find((el) => el.type === "text")!;
    const arrowCopy = childCopies.find((el) => el.type === "arrow")!;
    expect(textCopy.id).toMatch(/^new-/);
    expect(arrowCopy.id).toMatch(/^new-/);
    expect(textCopy.id).not.toBe(arrowCopy.id);
    expect(textCopy.containerId).toBe("f2");
    expect(textCopy.boundElements?.[0].id).toBe(arrowCopy.id);
    expect(arrowCopy.startBinding?.elementId).toBe(textCopy.id);
    expect(textCopy.groupIds?.[0]).not.toBe("g1");
    expect(textCopy.groupIds?.[0]).toBe(arrowCopy.groupIds?.[0]);
    // Originals are untouched.
    expect(elements[0].name).toBe("Slide 1");
    expect(elements[1].frameId).toBe("f1");
  });

  it("renames and stores speaker notes while bumping the version", () => {
    const original = frame("f1", 0, 0, undefined, { customData: { keep: true }, version: 3 });
    const [updated] = updateFrame([original], "f1", {
      name: "Intro",
      speakerNotes: "Welcome everyone",
    });
    expect(updated.name).toBe("Intro");
    expect(updated.version).toBe(4);
    expect(updated.customData?.keep).toBe(true);
    expect(frameSpeakerNotes(updated)).toBe("Welcome everyone");
    expect(frameSpeakerNotes(original)).toBe("");
    const [renamed] = updateFrame([updated], "f1", { name: "Opening" });
    expect(frameSpeakerNotes(renamed)).toBe("Welcome everyone");
    expect(renamed.name).toBe("Opening");
  });
});

describe("recovery", () => {
  it("reads the old single drawing record", () => {
    const record = normalizeRecovery({ path: "a.owb", name: "a.owb", savedAt: 5, scene });
    expect(record?.docs).toHaveLength(1);
    expect(record?.docs[0].name).toBe("a.owb");
    expect(record?.activeIndex).toBe(0);
  });

  it("reads a multi-tab record and clamps the active index", () => {
    const record = normalizeRecovery({
      savedAt: 10,
      activeIndex: 9,
      docs: [
        { path: "a.owb", name: "a.owb", scene },
        { path: null, name: "Untitled", scene },
      ],
    });
    expect(record?.docs).toHaveLength(2);
    expect(record?.activeIndex).toBe(1);
  });

  it("drops broken entries and rejects empty records", () => {
    expect(normalizeRecovery({ savedAt: 1, activeIndex: 0, docs: [{ name: "x" }] })).toBeNull();
    expect(normalizeRecovery(null)).toBeNull();
    expect(normalizeRecovery("bad")).toBeNull();
  });
});

describe("updates", () => {
  it("compares version numbers", () => {
    expect(compareVersions("0.2.0", "0.1.0")).toBe(1);
    expect(compareVersions("v0.1.0", "0.1.0")).toBe(0);
    expect(compareVersions("0.1.0", "0.1.1")).toBe(-1);
    expect(compareVersions("1.0.0", "0.9.9")).toBe(1);
  });

  it("turns a newer release into an update result", () => {
    expect(
      parseRelease({ tag_name: "v0.2.0", html_url: "https://example.com" }, "0.1.0"),
    ).toEqual({ status: "update", version: "0.2.0", url: "https://example.com", downloadUrl: undefined });
  });

  it("reports the current version for the same or an older release", () => {
    expect(
      parseRelease({ tag_name: "v0.1.0", html_url: "https://example.com" }, "0.1.0"),
    ).toEqual({ status: "current", version: "0.1.0" });
  });

  it("handles bad release data", () => {
    expect(parseRelease({}, "0.1.0")).toEqual({ status: "error" });
  });

  it("keeps the installer checksum from the release", () => {
    const hex = "b".repeat(64);
    const result = parseRelease(
      {
        tag_name: "v0.2.0",
        html_url: "https://example.com",
        assets: [
          {
            name: "ocawhiteboard-setup.exe",
            browser_download_url: "https://example.com/setup.exe",
            digest: `sha256:${hex.toUpperCase()}`,
          },
        ],
      },
      "0.1.0",
    );
    expect(result).toEqual({
      status: "update",
      version: "0.2.0",
      url: "https://example.com",
      downloadUrl: "https://example.com/setup.exe",
      digest: hex,
    });
  });

  it("does not offer a download without a valid digest", () => {
    const result = parseRelease(
      {
        tag_name: "v0.2.0",
        html_url: "https://example.com",
        assets: [
          {
            name: "ocawhiteboard-setup.exe",
            browser_download_url: "https://example.com/setup.exe",
          },
          {
            name: "ocawhiteboard-setup.exe",
            browser_download_url: "https://example.com/other.exe",
            digest: "sha256:not-hex",
          },
        ],
      },
      "0.1.0",
    );
    expect(result).toEqual({
      status: "update",
      version: "0.2.0",
      url: "https://example.com",
      downloadUrl: undefined,
    });
  });

  it("only auto-installs Windows installers on Windows", () => {
    const hex = "c".repeat(64);
    const release = {
      tag_name: "v0.2.0",
      html_url: "https://example.com",
      assets: [
        {
          name: "ocawhiteboard-setup.exe",
          browser_download_url: "https://example.com/setup.exe",
          digest: `sha256:${hex}`,
        },
      ],
    };
    expect(parseRelease(release, "0.1.0", "windows").downloadUrl).toBe(
      "https://example.com/setup.exe",
    );
    expect(parseRelease(release, "0.1.0", "linux").downloadUrl).toBeUndefined();
    expect(parseRelease(release, "0.1.0", "other").downloadUrl).toBeUndefined();
    expect(parseRelease({ ...release, assets: [] }, "0.1.0", "windows").downloadUrl).toBeUndefined();
  });

  it("fails closed when an update lacks a download URL or digest", async () => {
    const base = {
      status: "update" as const,
      version: "0.2.0",
      url: "https://example.com",
    };
    expect(await downloadAndStartUpdate(base, () => {})).toEqual({
      status: "failed",
      reason: "no-download",
    });
    expect(
      await downloadAndStartUpdate(
        { ...base, downloadUrl: "https://example.com/setup.exe" },
        () => {},
      ),
    ).toEqual({ status: "failed", reason: "checksum" });
  });

  it("detects the updater platform from the user agent", () => {
    expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectPlatform("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(detectPlatform("Mozilla/5.0 (Linux; Android 14)")).toBe("other");
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe("other");
  });

  it("explains when an update cannot be installed automatically", () => {
    const ready = updatePromptMessage("0.2.0", "0.1.0", "windows", true);
    expect(ready).toContain("Download and install it now");

    const windows = updatePromptMessage("0.2.0", "0.1.0", "windows", false);
    expect(windows).toContain("published SHA-256 checksum");
    expect(windows).toContain("Open the release page");

    const linux = updatePromptMessage("0.2.0", "0.1.0", "linux", false);
    expect(linux).toContain("only available for Windows builds");
    expect(linux).toContain("Linux package");

    const other = updatePromptMessage("0.2.0", "0.1.0", "other", false);
    expect(other).toContain("isn't available on this platform");
  });

  it("normalizes a valid SHA-256 digest", () => {
    const hex = "a".repeat(64);
    expect(normalizeDigest(`sha256:${hex.toUpperCase()}`)).toBe(hex);
    expect(normalizeDigest("sha256:not-hex")).toBeUndefined();
    expect(normalizeDigest(undefined)).toBeUndefined();
  });

  it("computes a SHA-256 digest", async () => {
    const bytes = new TextEncoder().encode("abc");
    expect(await sha256Hex(bytes.buffer as ArrayBuffer)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("command palette", () => {
  const items = [
    { id: "save", label: "Save", shortcut: "Ctrl+S" },
    { id: "save-as", label: "Save as...", shortcut: "Ctrl+Shift+S", keywords: "copy" },
    { id: "open", label: "Open drawing...", keywords: "load file" },
    { id: "export-png", label: "Export PNG...", keywords: "image picture" },
    { id: "quit", label: "Exit", keywords: "close app" },
  ];

  it("returns all items for an empty search", () => {
    expect(filterPaletteItems(items, "")).toHaveLength(items.length);
    expect(filterPaletteItems(items, "   ")).toHaveLength(items.length);
  });

  it("matches by label start and keeps the original order on ties", () => {
    expect(filterPaletteItems(items, "sav").map((item) => item.id)).toEqual(["save", "save-as"]);
  });

  it("does not depend on case", () => {
    expect(filterPaletteItems(items, "PNG").map((item) => item.id)).toEqual(["export-png", "open"]);
  });

  it("matches keywords and hints", () => {
    expect(filterPaletteItems(items, "copy").map((item) => item.id)).toEqual(["save-as"]);
    expect(filterPaletteItems(items, "picture").map((item) => item.id)).toEqual(["export-png"]);
  });

  it("ranks a start-of-word match above a mid-word match", () => {
    const ranked = filterPaletteItems(
      [
        { id: "inword", label: "Unsaved changes" },
        { id: "wordstart", label: "Save drawing" },
      ],
      "sav",
    );
    expect(ranked.map((item) => item.id)).toEqual(["wordstart", "inword"]);
  });

  it("accepts scattered letters in order", () => {
    expect(filterPaletteItems(items, "sv").map((item) => item.id)).toContain("save");
  });

  it("returns an empty list for no match", () => {
    expect(filterPaletteItems(items, "zzzz")).toEqual([]);
  });
});

describe("session", () => {
  it("reads tabs with their snapshots and clamps the active index", () => {
    const record = normalizeSession({
      savedAt: 20,
      activeIndex: 9,
      tabs: [
        { path: "a.owb", name: "a.owb", snapshot: "{ }" },
        { path: null, name: "Untitled", snapshot: null },
      ],
    });
    expect(record?.tabs).toHaveLength(2);
    expect(record?.tabs[0].snapshot).toBe("{ }");
    expect(record?.tabs[1].path).toBeNull();
    expect(record?.activeIndex).toBe(1);
  });

  it("drops broken entries and rejects empty records", () => {
    expect(normalizeSession({ tabs: [{ path: "a.owb" }] })).toBeNull();
    expect(normalizeSession({ tabs: [] })).toBeNull();
    expect(normalizeSession(null)).toBeNull();
    expect(normalizeSession("bad")).toBeNull();
    expect(normalizeSession({ savedAt: 1 })).toBeNull();
  });

  it("fills a missing snapshot with null", () => {
    const record = normalizeSession({ tabs: [{ name: "a.owb" }] });
    expect(record?.tabs[0].snapshot).toBeNull();
  });

  it("preserves dirty state and defaults legacy tabs to dirty", () => {
    const record = normalizeSession({
      tabs: [
        { name: "clean.owb", dirty: false },
        { name: "dirty.owb", dirty: true },
        { name: "legacy.owb" },
      ],
    });
    expect(record?.tabs.map((tab) => tab.dirty)).toEqual([false, true, true]);
  });
});

describe("pdf page size", () => {
  it("makes a landscape page for a wide drawing", () => {
    expect(pdfPageSize(2000, 1000)).toEqual({ width: 594, height: 297, orientation: "landscape" });
  });

  it("makes a portrait page for a tall drawing", () => {
    expect(pdfPageSize(1000, 2000)).toEqual({ width: 297, height: 594, orientation: "portrait" });
  });

  it("makes a square landscape page for a square drawing", () => {
    expect(pdfPageSize(1000, 1000)).toEqual({ width: 297, height: 297, orientation: "landscape" });
  });

  it("guards zero, negative and non-finite sizes", () => {
    expect(pdfPageSize(0, 0)).toEqual({ width: 297, height: 297, orientation: "landscape" });
    expect(pdfPageSize(-5, -5)).toEqual({ width: 297, height: 297, orientation: "landscape" });
    expect(pdfPageSize(Number.NaN, Number.NaN)).toEqual({ width: 297, height: 297, orientation: "landscape" });
    expect(pdfPageSize(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toEqual({ width: 297, height: 297, orientation: "landscape" });
  });
});

describe("settings", () => {
  it("uses defaults for empty or bad values", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("bad")).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps good values and floors the autosave time", () => {
    expect(normalizeSettings({ theme: "dark", autosaveMs: 15000 })).toEqual({
      theme: "dark",
      autosaveMs: 15000,
      shortcuts: DEFAULT_SETTINGS.shortcuts,
      ai: DEFAULT_AI_SETTINGS,
      settingsVersion: DEFAULT_SETTINGS.settingsVersion,
    });
    expect(normalizeSettings({ theme: "light", autosaveMs: 5999.9 }).autosaveMs).toBe(5999);
    expect(normalizeSettings({ theme: "dark", autosaveMs: 0 }).autosaveMs).toBe(0);
  });

  it("fixes bad fields one by one", () => {
    expect(normalizeSettings({ theme: "blue", autosaveMs: 30000 })).toEqual({
      theme: "system",
      autosaveMs: 30000,
      shortcuts: DEFAULT_SETTINGS.shortcuts,
      ai: DEFAULT_AI_SETTINGS,
      settingsVersion: DEFAULT_SETTINGS.settingsVersion,
    });
    expect(normalizeSettings({ theme: "dark", autosaveMs: -5 }).autosaveMs).toBe(5000);
    expect(normalizeSettings({ theme: "dark", autosaveMs: Number.NaN }).autosaveMs).toBe(5000);
    expect(normalizeSettings({ theme: "dark", autosaveMs: "5000" }).autosaveMs).toBe(5000);
  });

  it("shows Settings in the File menu", () => {
    const menu = buildMenu({ theme: "system", recent: [] });
    const file = menu.find((item) => item.id === "file");
    const help = menu.find((item) => item.id === "help");
    expect(file?.menuItems?.some((item) => item.id === "settings")).toBe(true);
    expect(help?.menuItems?.some((item) => item.id === "settings")).toBe(false);
  });
});

describe("shortcuts", () => {
  it("parses modifier-plus-key shortcuts", () => {
    expect(parseShortcut("Ctrl+N")).toEqual({
      ctrl: true,
      shift: false,
      alt: false,
      meta: false,
      key: "n",
    });
    expect(parseShortcut("Ctrl+Shift+S")).toEqual({
      ctrl: true,
      shift: true,
      alt: false,
      meta: false,
      key: "s",
    });
    expect(parseShortcut("F2")).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: false,
      key: "f2",
    });
    expect(parseShortcut("Ctrl+Alt+K")).toEqual({
      ctrl: true,
      shift: false,
      alt: true,
      meta: false,
      key: "k",
    });
  });

  it("rejects invalid shortcuts", () => {
    expect(parseShortcut("")).toBeNull();
    expect(parseShortcut("Foo+Bar")).toBeNull();
    expect(parseShortcut("Ctrl+")).toBeNull();
  });

  it("formats parsed shortcuts back to display strings", () => {
    expect(formatShortcut(parseShortcut("Ctrl+N")!)).toBe("Ctrl+N");
    expect(formatShortcut(parseShortcut("Ctrl+Shift+S")!)).toBe("Ctrl+Shift+S");
    expect(formatShortcut(parseShortcut("F2")!)).toBe("F2");
  });

  it("matches keyboard events against configured shortcuts", () => {
    const ctrlN = { key: "n", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false };
    const ctrlShiftS = { key: "s", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false };
    const f2 = { key: "F2", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
    const plainN = { key: "n", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };

    expect(shortcutMatches("Ctrl+N", ctrlN as KeyboardEvent)).toBe(true);
    expect(shortcutMatches("Ctrl+N", plainN as KeyboardEvent)).toBe(false);
    expect(shortcutMatches("Ctrl+Shift+S", ctrlShiftS as KeyboardEvent)).toBe(true);
    expect(shortcutMatches("F2", f2 as KeyboardEvent)).toBe(true);
    expect(shortcutMatches("Ctrl+N", ctrlShiftS as KeyboardEvent)).toBe(false);
    expect(shortcutMatches(undefined, ctrlN as KeyboardEvent)).toBe(false);
  });

  it("converts keyboard events to shortcut strings", () => {
    const ctrlN = { key: "n", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false };
    const ctrlShiftS = { key: "s", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false };
    const plainN = { key: "n", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };

    expect(eventToShortcut(ctrlN as KeyboardEvent)).toBe("Ctrl+N");
    expect(eventToShortcut(ctrlShiftS as KeyboardEvent)).toBe("Ctrl+Shift+S");
    expect(eventToShortcut(plainN as KeyboardEvent)).toBeNull();
    const key = (k: string) =>
      eventToShortcut({ key: k, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } as KeyboardEvent);
    expect(key("F2")).toBe("F2");
    expect(key("Delete")).toBe("Delete");
    expect(key("ArrowDown")).toBe("ArrowDown");
    expect(key("Control")).toBeNull();
    expect(key("Shift")).toBeNull();
    expect(key("a")).toBeNull();
  });

  it("exposes default actions and shortcuts", () => {
    expect(SHORTCUT_ACTIONS.length).toBeGreaterThan(0);
    expect(DEFAULT_SHORTCUTS.new).toBe("Ctrl+N");
    expect(DEFAULT_SHORTCUTS["save-as"]).toBe("Ctrl+Shift+S");
    expect(DEFAULT_SHORTCUTS["rename-tab"]).toBe("F2");
  });
});

describe("AI settings", () => {
  it("has 8 provider presets plus custom", () => {
    expect(AI_PROVIDERS.length).toBe(9);
    const ids = AI_PROVIDERS.map((p) => p.id);
    expect(ids).toContain("openai");
    expect(ids).toContain("anthropic");
    expect(ids).toContain("google");
    expect(ids).toContain("groq");
    expect(ids).toContain("deepseek");
    expect(ids).toContain("ollama");
    expect(ids).toContain("lmstudio");
    expect(ids).toContain("together");
    expect(ids).toContain("custom");
  });

  it("local providers do not require a key", () => {
    const ollama = getProviderPreset("ollama");
    const lmstudio = getProviderPreset("lmstudio");
    expect(ollama.requiresKey).toBe(false);
    expect(lmstudio.requiresKey).toBe(false);
  });

  it("cloud providers require a key", () => {
    const openai = getProviderPreset("openai");
    const anthropic = getProviderPreset("anthropic");
    expect(openai.requiresKey).toBe(true);
    expect(anthropic.requiresKey).toBe(true);
  });

  it("default AI settings are disabled with empty credentials", () => {
    expect(DEFAULT_AI_SETTINGS.enabled).toBe(false);
    expect(DEFAULT_AI_SETTINGS.provider).toBe("openai");
    expect(DEFAULT_AI_SETTINGS.endpoint).toBe("");
    expect(DEFAULT_AI_SETTINGS.apiKey).toBe("");
    expect(DEFAULT_AI_SETTINGS.model).toBe("");
  });

  it("normalizeSettings preserves AI fields", () => {
    const result = normalizeSettings({
      theme: "dark",
      autosaveMs: 10000,
      ai: { enabled: true, provider: "ollama", endpoint: "http://localhost:11434", apiKey: "", model: "llama3.2" },
    });
    expect(result.ai.enabled).toBe(true);
    expect(result.ai.provider).toBe("ollama");
    expect(result.ai.endpoint).toBe("http://localhost:11434");
    expect(result.ai.model).toBe("llama3.2");
  });

  it("normalizeSettings drops unknown AI provider", () => {
    const result = normalizeSettings({
      ai: { enabled: true, provider: "not-a-real-provider" as any },
    });
    expect(result.ai.provider).toBe("custom"); // falls back to custom
  });

  it("normalizeAIElements fills in missing required properties", () => {
    const result = normalizeAIElements([
      { id: "abc-123", type: "rectangle", x: 200, y: 100 },
    ]);
    expect(result.length).toBe(1);
    expect(result[0].id).toBe("abc-123");
    expect(result[0].type).toBe("rectangle");
    expect(result[0].x).toBe(200);
    expect(result[0].y).toBe(100);
    expect(result[0].width).toBe(120);
    expect(result[0].height).toBe(80);
    expect(result[0].strokeColor).toBe("#000000");
    expect(result[0].backgroundColor).toBe("#e0e0e0");
    expect(result[0].groupIds).toEqual([]);
    expect(result[0].isDeleted).toBe(false);
    expect(result[0].boundElementIds).toBe(null);
    expect(result[0].locked).toBe(false);
    expect(typeof result[0].versionNonce).toBe("string");
    expect(typeof result[0].updated).toBe("number");
  });

  it("normalizeAIElements generates IDs for elements without them", () => {
    const result = normalizeAIElements([
      { type: "rectangle", x: 50, y: 50, width: 100, height: 60 },
    ]);
    expect(result.length).toBe(1);
    expect(typeof result[0].id).toBe("string");
    expect(result[0].id.length).toBeGreaterThan(0);
  });

  it("normalizeAIElements preserves large diagram coordinates", () => {
    const result = normalizeAIElements([
      { id: "a", type: "rectangle", x: -500, y: -300, width: 100, height: 60 },
      { id: "b", type: "rectangle", x: 5000, y: 5000, width: 100, height: 60 },
    ]);
    expect(result[0].x).toBe(-500);
    expect(result[0].y).toBe(-300);
    expect(result[1].x).toBe(5000);
    expect(result[1].y).toBe(5000);
  });

  it("normalizeAIElements uses defaults for invalid dimensions", () => {
    const result = normalizeAIElements([
      { id: "a", type: "rectangle", x: 100, y: 100, width: 0, height: -50 },
    ]);
    expect(result[0].width).toBe(120);
    expect(result[0].height).toBe(80);
  });

  it("normalizeAIElements preserves text element fields", () => {
    const result = normalizeAIElements([
      { id: "a", type: "text", x: 100, y: 100, width: 100, height: 30, text: "Hello", fontSize: 18 },
    ]);
    expect(result[0].text).toBe("Hello");
    expect(result[0].fontSize).toBe(18);
    expect(result[0].textAlign).toBe("center");
    expect(result[0].verticalAlign).toBe("middle");
  });

  it("normalizeAIElements preserves arrow element fields", () => {
    const result = normalizeAIElements([
      {
        id: "a",
        type: "arrow",
        x: 0,
        y: 0,
        width: 100,
        height: 60,
        startingPoint: { x: 10, y: 10 },
        endingPoint: { x: 90, y: 50 },
      },
    ]);
    expect(result[0].startingPoint).toEqual({ x: 10, y: 10 });
    expect(result[0].endingPoint).toEqual({ x: 90, y: 50 });
    expect(result[0].startBinding).toEqual({ elementId: null, focus: 0.5, gap: 0 });
    expect(result[0].endBinding).toEqual({ elementId: null, focus: 0.5, gap: 0 });
  });

  it("normalizeAIElements includes elementIdType", () => {
    const result = normalizeAIElements([
      { id: "a", type: "rectangle", x: 100, y: 100, width: 100, height: 60 },
    ]);
    expect(result[0].elementIdType).toBe("id");
  });
});

describe("mermaid conversion", () => {
  it("parses quoted labels and every declared node", () => {
    const parsed = parseMermaid(`flowchart TD
      Document["Document"]
      TitleText["Text: 'Page Title'"]
      Document --> TitleText`);
    expect(parsed.elements).toHaveLength(2);
    expect(parsed.elements[0].label).toBe("Document");
    expect(parsed.elements[1].label).toBe("Text: 'Page Title'");
    expect(parsed.edges).toEqual([{ from: "Document", to: "TitleText", label: undefined }]);
  });

  it("parses inline nodes and edges on the same line", () => {
    const parsed = parseMermaid(`graph TD
      A[Collect Data] --> B[Analyze Results]
      B --> C[Generate Report]`);
    expect(parsed.elements.map((e) => e.label)).toEqual([
      "Collect Data",
      "Analyze Results",
      "Generate Report",
    ]);
    expect(parsed.edges).toHaveLength(2);
  });

  it("lays out sibling branches horizontally instead of one vertical column", () => {
    const result = mermaidToSkeletons(`flowchart TD
      Root["Root"]
      A["Child A"]
      B["Child B"]
      C["Child C"]
      Root --> A
      Root --> B
      Root --> C`);
    const shapes = result.elements.filter((el) => el.type !== "arrow");
    expect(shapes).toHaveLength(4);
    const xs = shapes.map((el) => Number(el.x));
    expect(new Set(xs).size).toBeGreaterThan(1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(200);
    const arrows = result.elements.filter((el) => el.type === "arrow");
    expect(arrows).toHaveLength(3);
  });

  it("binds every arrow to its shape IDs like Excalidraw's own converter", () => {
    const result = mermaidToSkeletons(`flowchart TD
      A["Start"] --> B["Finish"]
      B --> C["Done"]`);
    const shapes = result.elements.filter((el) => el.type !== "arrow");
    const shapeIds = new Set(shapes.map((el) => String(el.id)));
    expect(shapeIds).toEqual(new Set(["m_A", "m_B", "m_C"]));
    for (const shape of shapes) {
      expect(shape.label).toMatchObject({ text: expect.any(String), textAlign: "center" });
    }
    const arrows = result.elements.filter((el) => el.type === "arrow");
    expect(arrows).toHaveLength(2);
    expect(Array.isArray(arrows[0].points)).toBe(true);
    expect(arrows[0].start).toEqual({ id: "m_A" });
    expect(arrows[0].end).toEqual({ id: "m_B" });
    expect(arrows[1].start).toEqual({ id: "m_B" });
    expect(arrows[1].end).toEqual({ id: "m_C" });
    for (const arrow of arrows) {
      expect(shapeIds.has(String((arrow.start as { id: string }).id))).toBe(true);
      expect(shapeIds.has(String((arrow.end as { id: string }).id))).toBe(true);
    }
  });

  it("handles a complex DOM tree with quoted labels", () => {
    const parsed = parseMermaid(`flowchart TD
      Document["Document"]
      Doctype["DOCTYPE html"]
      Root["Element: html"]
      Head["Element: head"]
      Body["Element: body"]
      Title["Element: title"]
      TitleText["Text: 'Page Title'"]
      Header["Element: header"]
      Nav["Element: nav"]
      Main["Element: main"]
      Footer["Element: footer"]
      Document --> Doctype
      Document --> Root
      Root --> Head
      Root --> Body
      Head --> Title
      Title --> TitleText
      Body --> Header
      Body --> Main
      Body --> Footer
      Header --> Nav`);
    expect(parsed.elements).toHaveLength(11);
    expect(parsed.edges).toHaveLength(10);
    expect(parsed.elements.find((e) => e.id === "TitleText")?.label).toBe("Text: 'Page Title'");

    const converted = mermaidToSkeletons(`flowchart TD
      Document["Document"]
      Root["Element: html"]
      Head["Element: head"]
      Body["Element: body"]
      Header["Element: header"]
      Nav["Element: nav"]
      Main["Element: main"]
      Footer["Element: footer"]
      Document --> Root
      Root --> Head
      Root --> Body
      Body --> Header
      Body --> Main
      Body --> Footer
      Header --> Nav`);
    const shapes = converted.elements.filter((el) => el.type !== "arrow");
    const xs = shapes.map((el) => Number(el.x));
    expect(new Set(xs).size).toBeGreaterThan(2);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(400);
    const arrows = converted.elements.filter((el) => el.type === "arrow");
    expect(arrows).toHaveLength(7);
    expect(arrows.every((el) => Boolean(el.start && el.end))).toBe(true);
  });
});
