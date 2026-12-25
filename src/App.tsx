import { useCallback, useEffect, useRef, useState } from "react";
import { Excalidraw, getSceneVersion, restore, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI, LibraryItem } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";

type FrameElement = {
  id: string;
  type: "frame";
  x: number;
  y: number;
  width: number;
  height: number;
  name?: string | null;
  customData?: Record<string, unknown> | null;
  [key: string]: unknown;
};
import { exitApp, setCloseHandler } from "./desktop/close";
import { aboutText, classroomHelpText, shortcutsText } from "./desktop/dialogs";
import { getAppVersion, isDesktop, nl, openExternal, setWindowTitle } from "./desktop/env";
import { createPdf, createPng, createPptx, createSvg, createPdfFromFrames, createPptxFromFrames, createDocxFromFrames, generateFrameThumbnail } from "./desktop/export";
import type { OpenedScene } from "./desktop/files";
import {
  chooseExportPath,
  chooseSavePath,
  downloadBlob,
  fileNameOf,
  launchFilePath,
  openScene,
  openSceneAt,
  parseScene,
  saveScene,
  sceneFileText,
  withExtension,
  writeBinaryFile,
  writeTextFile,
} from "./desktop/files";
import {
  chooseLibraryPath,
  chooseLibrarySavePath,
  readLibraryFile,
  writeLibraryFile,
} from "./desktop/library";
import { buildMenu, type MenuAction } from "./desktop/menu";
import {
  addRecent,
  clearRecent,
  clearRecovery,
  pathExists,
  readRecent,
  readRecovery,
  readSession,
  removeRecent,
  writeRecovery,
  writeSession,
  type RecentEntry,
} from "./desktop/session";
import { forgetThumbnail } from "./desktop/thumbs";
import {
  checkForUpdate,
  detectPlatform,
  downloadAndStartUpdate,
  updatePromptMessage,
  type UpdateCheck,
} from "./desktop/update";
import { releaseSingleInstance, watchHandoff } from "./desktop/singleInstance";
import { SHORTCUT_ACTIONS, shortcutMatches } from "./desktop/shortcuts";
import { Dialog, type DialogRequest } from "./ui/Dialog";
import { CommandPalette, type PaletteItem } from "./ui/CommandPalette";
import { RecentPanel } from "./ui/RecentPanel";
import { ShortcutEditorPanel } from "./ui/ShortcutEditorPanel";
import { Tabs } from "./ui/Tabs";
import { TitleBar } from "./ui/TitleBar";
import { MenuBar } from "./ui/MenuBar";
import { ResizeHandles } from "./ui/ResizeHandles";
import { BrandMenu } from "./ui/BrandMenu";
import { BrandWelcome } from "./ui/BrandWelcome";
import { SettingsPanel } from "./ui/SettingsPanel";
import { loadSettings, normalizeSettings, readSettings, saveSettings, type Settings } from "./desktop/settings";
import { AIDiagramChatPanel } from "./ui/AIDiagramChatPanel";
import { PresentationMode } from "./ui/PresentationMode";
import { FrameThumbnailsSidebar } from "./ui/FrameThumbnailsSidebar";
import { TimerWidget } from "./ui/TimerWidget";
import { VotingWidget } from "./ui/VotingWidget";
import { CodeBlock } from "./ui/CodeBlock";
import { TemplateGallery } from "./ui/TemplateGallery";
import { PdfImportDialog, type PdfImportResult } from "./ui/PdfImportDialog";
import { insertPdfPages } from "./desktop/pdfInsert";
import { importDocxBytes, pickDocxFile } from "./desktop/docxImport";
import {
  applyFrameOrder,
  deleteFrameElements,
  duplicateFrameElements,
  frameSpeakerNotes,
  sortFrames,
  updateFrame,
} from "./desktop/frameElements";

const UNTITLED = "Untitled";
const APP_NAME = "ocawhiteboard";

/** One open document. `snapshot` is the serialized scene kept while it is inactive. */
type Doc = {
  id: string;
  path: string | null;
  name: string;
  savedVersion: number;
  dirty: boolean;
  snapshot: string | null;
};

let docCounter = 0;

function newDoc(): Doc {
  docCounter += 1;
  return {
    id: `doc-${Date.now()}-${docCounter}`,
    path: null,
    name: UNTITLED,
    savedVersion: 0,
    dirty: false,
    snapshot: null,
  };
}

/** Convert a theme key to resolved theme for Excalidraw. */
function resolveTheme(theme: "system" | "light" | "dark", systemDark: boolean): "light" | "dark" {
  return theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

export default function App() {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const libraryRef = useRef<LibraryItem[]>([]);
  const [docs, setDocs] = useState<Doc[]>(() => [newDoc()]);
  const [activeId, setActiveId] = useState<string>(() => docs[0].id);
  const [message, setMessage] = useState<string | null>(null);
  const [theme, setTheme] = useState<"system" | "light" | "dark">(() => readSettings().theme);
  const [autosaveMs, setAutosaveMs] = useState<number>(() => readSettings().autosaveMs);
  const [shortcuts, setShortcuts] = useState<Record<string, string>>(() =>
    readSettings().shortcuts,
  );
  const [ai, setAI] = useState(() => readSettings().ai);
  const [settingsVersion, setSettingsVersion] = useState(() => readSettings().settingsVersion);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false,
  );
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const [editorReady, setEditorReady] = useState(false);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{ received: number; total: number } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [diagramOpen, setDiagramOpen] = useState(false);
  const [diagramInitialTab, setDiagramInitialTab] = useState<"ai" | "mermaid">("ai");
  const [, setClosedTabs] = useState<Doc[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [presentationMode, setPresentationMode] = useState(false);
  const [frameThumbnailsOpen, setFrameThumbnailsOpen] = useState(true);
  const [timerOpen, setTimerOpen] = useState(false);
  const [votingOpen, setVotingOpen] = useState(false);
  const [codeBlockOpen, setCodeBlockOpen] = useState(false);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);
  const [pdfInitialFile, setPdfInitialFile] = useState<{ name: string; bytes: ArrayBuffer } | null>(null);
  const [thumbnailCache, setThumbnailCache] = useState<Map<string, string>>(new Map());
  const updateAbortRef = useRef<AbortController | null>(null);

  const docsRef = useRef<Doc[]>(docs);
  const activeIdRef = useRef(activeId);
  const savedVersionRef = useRef(0);
  const saveRef = useRef<() => Promise<boolean>>(async () => false);
  const promptOpen = useRef(false);
  const quitStarted = useRef(false);
  const launchChecked = useRef(false);
  // Set while loadScene() pushes a restored scene into Excalidraw so its
  // synthetic onChange does not mark the freshly loaded document dirty.
  const suppressChangeRef = useRef(false);
  const dialogQueueRef = useRef<Array<{ request: DialogRequest; resolve: (id: string) => void }>>([]);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const restoreStarted = useRef(false);

  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    let cancelled = false;
    void loadSettings().then((loaded) => {
      if (cancelled) return;
      setTheme(loaded.theme);
      setAutosaveMs(loaded.autosaveMs);
      setShortcuts(loaded.shortcuts);
      setAI(loaded.ai);
      setSettingsVersion(loaded.settingsVersion);
      setSettingsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!settingsLoaded) return;
    void saveSettings({ theme, autosaveMs, shortcuts, ai, settingsVersion });
  }, [theme, autosaveMs, shortcuts, ai, settingsVersion, settingsLoaded]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const activeDoc = docs.find((doc) => doc.id === activeId) ?? docs[0];
  const fileName = activeDoc?.name ?? UNTITLED;
  const filePath = activeDoc?.path ?? null;
  const dirty = activeDoc?.dirty ?? false;

  // Frame helpers
  const getFrames = useCallback((): FrameElement[] => {
    const instance = apiRef.current;
    if (!instance) return [];
    const elements = instance.getSceneElements() as any[];
    const frames = elements.filter((el: any): el is FrameElement => el.type === "frame");
    return sortFrames(frames);
  }, []);

  const [activeFrameIndex, setActiveFrameIndex] = useState(0);
  const frames = getFrames();
  const currentFrame = frames[activeFrameIndex >= 0 && activeFrameIndex < frames.length ? activeFrameIndex : 0];

  // Update active frame index when frames change
  useEffect(() => {
    if (activeFrameIndex >= frames.length) {
      setActiveFrameIndex(Math.max(0, frames.length - 1));
    }
  }, [frames.length, activeFrameIndex]);

  useEffect(() => {
    void setWindowTitle(`${dirty ? "• " : ""}${fileName} — ${APP_NAME}`);
  }, [dirty, fileName]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 2500);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]");
      const href = anchor?.getAttribute("href") ?? "";
      if (!anchor || !/^https?:\/\//i.test(href)) return;
      event.preventDefault();
      event.stopPropagation();
      void openExternal(href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!isDesktop()) return;
    void readRecent().then(setRecent).catch(() => undefined);
  }, []);

  // Dialog requests are queued so a second prompt (startup update check,
  // recovery prompt, unsaved changes) never overwrites an unanswered one.
  const ask = useCallback((request: DialogRequest): Promise<string> => {
    return new Promise((resolve) => {
      dialogQueueRef.current.push({ request, resolve });
      if (dialogQueueRef.current.length === 1) setDialog(request);
    });
  }, []);

  const closeDialog = useCallback((id: string) => {
    const current = dialogQueueRef.current.shift();
    current?.resolve(id);
    const next = dialogQueueRef.current[0];
    setDialog(next ? next.request : null);
  }, []);

  const applySettings = useCallback((next: Settings) => {
    const clean = normalizeSettings(next);
    setTheme(clean.theme);
    setAutosaveMs(clean.autosaveMs);
    setAI(clean.ai);
    setSettingsVersion(clean.settingsVersion);
  }, []);

  const showInfo = useCallback(    async (title: string, body: string) => {
      await ask({
        title,
        body,
        actions: [{ id: "ok", label: "Close", primary: true }],
        cancelId: "ok",
      });
    },
    [ask],
  );

  const installUpdate = useCallback(
    async (update: Extract<UpdateCheck, { status: "update" }>): Promise<boolean> => {
      const controller = new AbortController();
      updateAbortRef.current = controller;
      setUpdateProgress({ received: 0, total: 0 });
      const outcome = await downloadAndStartUpdate(
        update,
        (received, total) => setUpdateProgress({ received, total }),
        controller.signal,
      );
      const aborted = controller.signal.aborted;
      if (!aborted) setUpdateProgress(null);
      updateAbortRef.current = null;
      if (outcome.status === "started") {
        setMessage("The installer will open. Close the app before you install.");
        return true;
      }
      if (aborted) return false;
      const body =
        outcome.reason === "checksum"
          ? "The downloaded installer did not match the published checksum, so it was not run. Open the release page to download it yourself?"
          : outcome.reason === "launch"
            ? "The installer downloaded but could not be started. Open the release page to download it yourself?"
            : outcome.reason === "no-download"
              ? "This update does not include an installer the app can download and verify. Open the release page to download it yourself?"
              : "The download did not work. Open the release page instead?";
      const answer = await ask({
        title: "Update failed",
        body,
        cancelId: "later",
        actions: [
          { id: "open", label: "Open download page", primary: true },
          { id: "later", label: "Later" },
        ],
      });
      if (answer === "open") void openExternal(update.url);
      return false;
    },
    [ask],
  );

  const showUpdateResult = useCallback(
    async (result: UpdateCheck, manual: boolean) => {
      const current = await getAppVersion();
      if (result.status === "update") {
        const canInstall = Boolean(result.downloadUrl);
        const answer = await ask({
          title: "Update available",
          body: updatePromptMessage(
            result.version,
            current,
            detectPlatform(navigator.userAgent),
            canInstall,
          ),
          cancelId: "later",
          actions: [
            ...(canInstall
              ? [{ id: "install", label: "Download and install", primary: true }]
              : []),
            { id: "open", label: "Open download page", primary: !canInstall },
            { id: "later", label: "Later" },
          ],
        });
        if (answer === "install") {
          await installUpdate(result);
        } else if (answer === "open") {
          void openExternal(result.url);
        }
        return;
      }
      if (!manual) return;
      if (result.status === "current") {
        await showInfo(
          "Up to date",
          `You have ocawhiteboard ${current}. This is the latest version.`,
        );
        return;
      }
      await showInfo(
        "Check for updates",
        result.reason === "rate-limit"
          ? "GitHub is limiting update checks right now. Please try again in a few minutes."
          : "The app could not check for updates. Check your connection and try again.",
      );
    },
    [ask, installUpdate, showInfo],
  );

  const handleCheckUpdates = useCallback(async () => {
    setMessage("Checking for updates...");
    const result = await checkForUpdate();
    setMessage(null);
    await showUpdateResult(result, true);
  }, [showUpdateResult]);

  const startDownloadAndInstall = useCallback(async () => {
    const result = await checkForUpdate();
    if (result.status !== "update") {
      if (result.status === "current") {
        setMessage(`Up to date (${result.version})`);
      } else {
        setMessage(
          result.reason === "rate-limit"
            ? "GitHub is limiting update checks. Try again shortly."
            : "Could not check for updates. Check your connection.",
        );
      }
      return;
    }
    await installUpdate(result);
  }, [installUpdate]);

  const resolvedTheme: "light" | "dark" = resolveTheme(theme, systemDark);

  // Drive the app chrome theme from the explicit (or system-resolved) theme,
  // not just the OS preference, so the light/dark/system setting applies
  // everywhere including the sidebar and dialogs.
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  const api = useCallback((): ExcalidrawImperativeAPI => {
    const instance = apiRef.current;
    if (!instance) {
      throw new Error("The editor is not ready yet.");
    }
    return instance;
  }, []);

  /** Serialize the live scene together with the Excalidraw scene version. */
  const snapshotScene = useCallback((): { json: string; version: number } => {
    const instance = api();
    const elements = instance.getSceneElements();
    return {
      json: sceneFileText(
        serializeAsJSON(
          elements,
          instance.getAppState(),
          instance.getFiles(),
          "local",
        ),
      ),
      version: getSceneVersion(elements),
    };
  }, [api]);

  /** Serialize writes so concurrent saves cannot complete out of order. */
  const enqueueSave = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = saveQueueRef.current.then(task, task);
    saveQueueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const setDocsList = useCallback((next: Doc[]) => {
    docsRef.current = next;
    setDocs(next);
  }, []);

  const setDoc = useCallback((id: string, patch: Partial<Doc>) => {
    setDocsList(docsRef.current.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc)));
  }, [setDocsList]);

  const loadScene = useCallback(
    (json: string | null) => {
      const instance = api();
      suppressChangeRef.current = true;
      try {
        if (!json) {
          instance.updateScene({ elements: [], appState: { viewBackgroundColor: "#ffffff" } });
          instance.history.clear();
          return;
        }
        const restored = restore(parseScene(json), null, null);
        instance.addFiles(Object.values(restored.files));
        instance.updateScene({ elements: restored.elements, appState: restored.appState });
        instance.history.clear();
        instance.scrollToContent(restored.elements, { fitToContent: true });
      } finally {
        suppressChangeRef.current = false;
      }
    },
    [api],
  );

  /** Save the live editor scene back into the active document before leaving it. */
  const detachActive = useCallback((): Doc[] => {
    const instance = apiRef.current;
    if (!instance) return docsRef.current;
    const id = activeIdRef.current;
    const elements = instance.getSceneElements();
    const version = getSceneVersion(elements);
    const next = docsRef.current.map((doc) =>
      doc.id === id
        ? {
            ...doc,
            snapshot: sceneFileText(
              serializeAsJSON(elements, instance.getAppState(), instance.getFiles(), "local"),
            ),
            dirty: version !== savedVersionRef.current,
          }
        : doc,
    );
    setDocsList(next);
    return next;
  }, [setDocsList]);

  const liveDirty = useCallback((): boolean => {
    const instance = apiRef.current;
    if (!instance) return false;
    return getSceneVersion(instance.getSceneElements()) !== savedVersionRef.current;
  }, []);

  /** Serialize the live editor scene once for callers that persist twice. */
  const serializeLiveScene = useCallback((): string | null => {
    const instance = apiRef.current;
    if (!instance) return null;
    try {
      return sceneFileText(
        serializeAsJSON(instance.getSceneElements(), instance.getAppState(), instance.getFiles(), "local"),
      );
    } catch {
      return null;
    }
  }, []);

  /** Write a recovery snapshot that holds every drawing with unsaved changes. */
  const persistRecovery = useCallback(async (liveSnapshot?: string | null): Promise<void> => {
    if (!isDesktop()) return;
    const instance = apiRef.current;
    if (!instance) return;
    const active = activeIdRef.current;
    const docs: { path: string | null; name: string; scene: ReturnType<typeof parseScene> }[] = [];
    let activeIndex = 0;
    for (const doc of docsRef.current) {
      const isActive = doc.id === active;
      const dirty = isActive ? liveDirty() : doc.dirty;
      if (!dirty) continue;
      let json = doc.snapshot;
      if (isActive) {
        json = liveSnapshot ?? serializeLiveScene() ?? doc.snapshot;
      }
      if (!json) continue;
      try {
        const scene = parseScene(json);
        if (isActive) activeIndex = docs.length;
        docs.push({ path: doc.path, name: doc.name, scene });
      } catch {
        // Skip a drawing that cannot be serialized; try again next time.
      }
    }
    try {
      if (docs.length === 0) {
        await clearRecovery();
        return;
      }
      await writeRecovery({ savedAt: Date.now(), activeIndex, docs });
    } catch {
      // Recovery is best-effort; a failed write must not block editing.
    }
  }, [liveDirty, serializeLiveScene]);

  const persistSession = useCallback(async (liveSnapshot?: string | null): Promise<void> => {
    if (!isDesktop()) return;
    const instance = apiRef.current;
    try {
      const docs = docsRef.current;
      const active = activeIdRef.current;
      const activeIndex = Math.max(0, docs.findIndex((d) => d.id === active));
      const tabs = docs.map((d) => {
        const isActive = d.id === active;
        let snapshot = d.snapshot;
        let dirty = d.dirty;
        if (isActive && instance) {
          try {
            snapshot = liveSnapshot ?? serializeLiveScene() ?? d.snapshot;
            dirty = liveDirty();
          } catch {
            snapshot = d.snapshot;
          }
        }
        return { path: d.path, name: d.name, snapshot, dirty };
      });
      await writeSession({ savedAt: Date.now(), activeIndex, tabs });
    } catch {
      // Best-effort.
    }
  }, [liveDirty, serializeLiveScene]);

  const switchTo = useCallback(
    (id: string) => {
      if (id === activeIdRef.current || !apiRef.current) return;
      const list = detachActive();
      const target = list.find((doc) => doc.id === id);
      if (!target) return;
      activeIdRef.current = id;
      setActiveId(id);
      savedVersionRef.current = target.savedVersion;
      loadScene(target.snapshot);
    },
    [detachActive, loadScene],
  );

  /**
   * Record a completed save against the document and scene version that were
   * actually written. Edits made while the write was in progress keep the
   * document dirty instead of being marked as saved.
   */
  const markSaved = useCallback((id: string, version: number) => {
    const instance = apiRef.current;
    const isActive = activeIdRef.current === id && instance !== null;
    let dirty: boolean;
    if (isActive) {
      dirty = getSceneVersion(instance.getSceneElements()) !== version;
      savedVersionRef.current = version;
    } else {
      const doc = docsRef.current.find((entry) => entry.id === id);
      if (doc?.snapshot) {
        try {
          dirty = getSceneVersion(parseScene(doc.snapshot).elements) !== version;
        } catch {
          dirty = doc.dirty;
        }
      } else {
        dirty = doc?.dirty ?? false;
      }
    }
    setDoc(id, { savedVersion: version, dirty });
  }, [setDoc]);

  const addTab = useCallback(
    (doc: Doc) => {
      const list = apiRef.current ? detachActive() : docsRef.current;
      setDocsList([...list, doc]);
      activeIdRef.current = doc.id;
      setActiveId(doc.id);
      savedVersionRef.current = doc.savedVersion;
      if (apiRef.current) loadScene(doc.snapshot);
    },
    [detachActive, loadScene, setDocsList],
  );

  /** Open a scene in the current tab if it is an untouched blank, else in a new tab. */
  const openDoc = useCallback(
    (opened: OpenedScene) => {
      const json = JSON.stringify(opened.scene);
      const instance = apiRef.current;
      if (!instance) return;
      const current = docsRef.current.find((doc) => doc.id === activeIdRef.current);
      const blank =
        current !== undefined &&
        current.path === null &&
        getSceneVersion(instance.getSceneElements()) === 0 &&
        !liveDirty();
      if (blank) {
        const id = activeIdRef.current;
        loadScene(json);
        const version = getSceneVersion(instance.getSceneElements());
        savedVersionRef.current = version;
        setDoc(id, {
          path: opened.path,
          name: opened.name,
          snapshot: json,
          savedVersion: version,
          dirty: false,
        });
      } else {
        const doc = newDoc();
        doc.path = opened.path;
        doc.name = opened.name;
        doc.snapshot = json;
        const list = detachActive();
        setDocsList([...list, doc]);
        activeIdRef.current = doc.id;
        setActiveId(doc.id);
        loadScene(json);
        const version = getSceneVersion(instance.getSceneElements());
        savedVersionRef.current = version;
        setDoc(doc.id, { savedVersion: version, dirty: false });
      }
      void persistRecovery().catch(() => undefined);
    },
    [detachActive, liveDirty, loadScene, persistRecovery, setDoc, setDocsList],
  );

  const handleNew = useCallback(() => {
    addTab(newDoc());
  }, [addTab]);

  const reopenClosedTab = useCallback(() => {
    setClosedTabs((prev) => {
      if (prev.length === 0) return prev;
      const doc = prev[prev.length - 1];
      const next = prev.slice(0, -1);
      // Rebuild a fresh doc with a new id so refs stay consistent.
      const restored: Doc = { ...doc, id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, dirty: doc.dirty };
      const list = apiRef.current ? detachActive() : docsRef.current;
      setDocsList([...list, restored]);
      activeIdRef.current = restored.id;
      setActiveId(restored.id);
      savedVersionRef.current = restored.savedVersion;
      if (apiRef.current) loadScene(restored.snapshot);
      setMessage(`Reopened ${restored.name}`);
      return next;
    });
  }, [detachActive, loadScene, setDocsList]);

  const startRename = useCallback((id: string) => {
    setRenamingId(id);
  }, []);

  const applyRename = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      setRenamingId(null);
      if (!clean) return;
      setDoc(id, { name: clean });
      void persistSession();
    },
    [persistSession, setDoc],
  );

  const cancelRename = useCallback(() => {
    setRenamingId(null);
  }, []);

  const moveTab = useCallback(
    (id: string, toIndex: number) => {
      const list = docsRef.current;
      const from = list.findIndex((doc) => doc.id === id);
      if (from < 0) return;
      const clamped = Math.max(0, Math.min(toIndex, list.length - 1));
      if (clamped === from) return;
      const next = [...list];
      const [moved] = next.splice(from, 1);
      next.splice(clamped, 0, moved);
      setDocsList(next);
      void persistSession();
    },
    [persistSession, setDocsList],
  );

  const handleSaveAs = useCallback((): Promise<boolean> => {
    const doc = docsRef.current.find((entry) => entry.id === activeIdRef.current);
    if (!doc) return Promise.resolve(false);
    const docId = doc.id;
    const suggested = withExtension(doc.name === UNTITLED ? "drawing" : doc.name, "owb");
    // Capture the drawing at the moment the command was invoked so a tab
    // switch while queued or while the file dialog is open cannot save the
    // wrong live scene into this document.
    let snapshot: { json: string; version: number };
    try {
      snapshot = snapshotScene();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the file.");
      return Promise.resolve(false);
    }
    return enqueueSave(async () => {
      try {
        const { json, version } = snapshot;
        if (!isDesktop()) {
          downloadBlob(new Blob([json], { type: "application/json" }), suggested);
          setDoc(docId, { name: suggested });
          markSaved(docId, version);
          setMessage("Downloaded");
          return true;
        }
        const path = await chooseSavePath(suggested);
        if (!path) return false;
        const target = withExtension(path, "owb");
        await saveScene(target, json);
        setDoc(docId, { path: target, name: fileNameOf(target) });
        markSaved(docId, version);
        void persistRecovery();
        const entries = await addRecent(target, fileNameOf(target)).catch(() => null);
        if (entries) setRecent(entries);
        setMessage("Saved");
        return true;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not save the file.");
        return false;
      }
    });
  }, [enqueueSave, markSaved, persistRecovery, setDoc, snapshotScene]);

  const handleSave = useCallback((): Promise<boolean> => {
    const doc = docsRef.current.find((entry) => entry.id === activeIdRef.current);
    if (!doc || !doc.path) {
      return handleSaveAs();
    }
    const docId = doc.id;
    const path = doc.path;
    let snapshot: { json: string; version: number };
    try {
      snapshot = snapshotScene();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the file.");
      return Promise.resolve(false);
    }
    return enqueueSave(async () => {
      try {
        const { json, version } = snapshot;
        await saveScene(path, json);
        markSaved(docId, version);
        void persistRecovery();
        setMessage("Saved");
        return true;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not save the file.");
        return false;
      }
    });
  }, [enqueueSave, handleSaveAs, markSaved, persistRecovery, snapshotScene]);

  useEffect(() => {
    saveRef.current = handleSave;
  }, [handleSave]);

  const confirmCloseTab = useCallback(
    async (id: string): Promise<boolean> => {
      const doc = docsRef.current.find((entry) => entry.id === id);
      if (!doc) return true;
      const isActive = id === activeIdRef.current;
      const isDirty = isActive ? liveDirty() : doc.dirty;
      if (!isDirty) return true;
      if (promptOpen.current) return false;
      promptOpen.current = true;
      try {
        const answer = await ask({
          title: "Unsaved changes",
          body: `Save changes to "${doc.name}" before you close this tab?`,
          cancelId: "cancel",
          actions: [
            { id: "save", label: "Save", primary: true },
            { id: "discard", label: "Don't save" },
            { id: "cancel", label: "Cancel" },
          ],
        });
        if (answer === "save") {
          if (!isActive) switchTo(id);
          return saveRef.current();
        }
        return answer === "discard";
      } finally {
        promptOpen.current = false;
      }
    },
    [ask, liveDirty, switchTo],
  );

  const closeTab = useCallback(
    async (id: string) => {
      if (!(await confirmCloseTab(id))) return;
      const closing = docsRef.current.find((doc) => doc.id === id);
      if (closing && closing.snapshot) {
        setClosedTabs((prev) => [...prev, closing].slice(-20));
      }
      const list = docsRef.current;
      if (list.length <= 1) {
        const fresh = newDoc();
        setDocsList([fresh]);
        activeIdRef.current = fresh.id;
        setActiveId(fresh.id);
        savedVersionRef.current = 0;
        loadScene(null);
        void clearRecovery().catch(() => undefined);
        void persistSession();
        return;
      }
      const index = list.findIndex((doc) => doc.id === id);
      const remaining = list.filter((doc) => doc.id !== id);
      if (id !== activeIdRef.current) {
        setDocsList(remaining);
        void persistRecovery();
        void persistSession();
        return;
      }
      const target = remaining[Math.min(index, remaining.length - 1)];
      setDocsList(remaining);
      activeIdRef.current = target.id;
      setActiveId(target.id);
      savedVersionRef.current = target.savedVersion;
      loadScene(target.snapshot);
      void persistRecovery();
      void persistSession();
    },
    [confirmCloseTab, loadScene, persistRecovery, persistSession, setDocsList],
  );

  const closeOtherTabs = useCallback(async (keepId: string) => {
    const otherIds = docsRef.current.filter((doc) => doc.id !== keepId).map((doc) => doc.id);
    const closed: Doc[] = [];
    for (const id of otherIds) {
      if (!(await confirmCloseTab(id))) return;
      // Re-read after the prompt: confirming "Save" can switch tabs and
      // rewrite snapshots, so a list captured before the await is stale.
      const current = docsRef.current.find((doc) => doc.id === id);
      if (current?.snapshot) closed.push(current);
    }
    if (closed.length > 0) setClosedTabs((prev) => [...prev, ...closed].slice(-20));
    if (activeIdRef.current !== keepId) switchTo(keepId);
    setDocsList(docsRef.current.filter((doc) => doc.id === keepId));
    void persistRecovery();
    void persistSession();
  }, [confirmCloseTab, persistRecovery, persistSession, setDocsList, switchTo]);

  const closeAllTabs = useCallback(async () => {
    const ids = docsRef.current.map((doc) => doc.id);
    const closed: Doc[] = [];
    for (const id of ids) {
      if (!(await confirmCloseTab(id))) return;
      const current = docsRef.current.find((doc) => doc.id === id);
      if (current?.snapshot) closed.push(current);
    }
    if (closed.length > 0) setClosedTabs((prev) => [...prev, ...closed].slice(-20));
    const fresh = newDoc();
    setDocsList([fresh]);
    activeIdRef.current = fresh.id;
    setActiveId(fresh.id);
    savedVersionRef.current = 0;
    loadScene(null);
    void clearRecovery().catch(() => undefined);
    void persistSession();
  }, [confirmCloseTab, loadScene, persistRecovery, persistSession, setDocsList]);

  const handleOpen = useCallback(
    async (recentPath?: string) => {
      try {
        if (recentPath) {
          if (!(await pathExists(recentPath))) {
            const answer = await ask({
              title: "File not found",
              body: `This file no longer exists:\n${recentPath}`,
              cancelId: "keep",
              actions: [
                { id: "remove", label: "Remove from list", primary: true },
                { id: "keep", label: "Keep" },
              ],
            });
            if (answer === "remove") {
              setRecent(await removeRecent(recentPath));
            }
            return;
          }
          openDoc(await openSceneAt(recentPath));
          setMessage("Opened");
          return;
        }
        const opened = await openScene();
        if (!opened) return;
        openDoc(opened);
        if (opened.path) {
          const entries = await addRecent(opened.path, opened.name).catch(() => null);
          if (entries) setRecent(entries);
        }
        setMessage("Opened");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not open that file.");
      }
    },
    [ask, openDoc],
  );

  const exportPng = useCallback(async (): Promise<Blob> => {
    return createPng(api());
  }, [api]);

  const handleExportPng = useCallback(async () => {
    try {
      const blob = await exportPng();
      if (!isDesktop()) {
        downloadBlob(blob, `${fileName}.png`);
        return;
      }
      const path = await chooseExportPath(`${fileName}.png`, "png");
      if (!path) return;
      await writeBinaryFile(path, await blob.arrayBuffer());
      setMessage("Exported PNG");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export PNG.");
    }
  }, [exportPng, fileName]);

  const handleExportSvg = useCallback(async () => {
    try {
      const svg = await createSvg(api());
      if (!isDesktop()) {
        downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${fileName}.svg`);
        return;
      }
      const path = await chooseExportPath(`${fileName}.svg`, "svg");
      if (!path) return;
      await writeTextFile(path, svg);
      setMessage("Exported SVG");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export SVG.");
    }
  }, [api, fileName]);

  const handleExportPdf = useCallback(async () => {
    try {
      const blob = await createPdf(api());
      if (!isDesktop()) {
        downloadBlob(blob, `${fileName}.pdf`);
        return;
      }
      const path = await chooseExportPath(`${fileName}.pdf`, "pdf");
      if (!path) return;
      await writeBinaryFile(path, await blob.arrayBuffer());
      setMessage("Exported PDF");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export PDF.");
    }
  }, [api, fileName]);

  const handleExportPptx = useCallback(async () => {
    try {
      const blob = await createPptx(api());
      if (!isDesktop()) {
        downloadBlob(blob, `${fileName}.pptx`);
        return;
      }
      const path = await chooseExportPath(`${fileName}.pptx`, "pptx");
      if (!path) return;
      await writeBinaryFile(path, await blob.arrayBuffer());
      setMessage("Exported PPTX");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export PPTX.");
    }
  }, [api, fileName]);

  const handleExportPdfFrames = useCallback(async () => {
    try {
      const blob = await createPdfFromFrames(api(), { includeSpeakerNotes: true, pageNumbers: true });
      if (!isDesktop()) {
        downloadBlob(blob, `${fileName}-frames.pdf`);
        return;
      }
      const path = await chooseExportPath(`${fileName}-frames.pdf`, "pdf");
      if (!path) return;
      await writeBinaryFile(path, await blob.arrayBuffer());
      setMessage("Exported frames as PDF");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export frames as PDF.");
    }
  }, [api, fileName]);

  const handleExportPptxFrames = useCallback(async () => {
    try {
      const blob = await createPptxFromFrames(api(), { includeSpeakerNotes: true, pageNumbers: true });
      if (!isDesktop()) {
        downloadBlob(blob, `${fileName}-frames.pptx`);
        return;
      }
      const path = await chooseExportPath(`${fileName}-frames.pptx`, "pptx");
      if (!path) return;
      await writeBinaryFile(path, await blob.arrayBuffer());
      setMessage("Exported frames as PPTX");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export frames as PPTX.");
    }
  }, [api, fileName]);

  const handleExportDocx = useCallback(async () => {
    try {
      const blob = await createDocxFromFrames(api(), { includeSpeakerNotes: true, pageNumbers: true });
      if (!isDesktop()) {
        downloadBlob(blob, `${fileName}.docx`);
        return;
      }
      const path = await chooseExportPath(`${fileName}.docx`, "docx");
      if (!path) return;
      await writeBinaryFile(path, await blob.arrayBuffer());
      setMessage("Exported DOCX");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export DOCX.");
    }
  }, [api, fileName]);

  const handlePresentationMode = useCallback(() => {
    setPresentationMode(true);
    // Jump the camera to the currently selected frame when entering.
    const instance = apiRef.current;
    const allFrames = getFrames();
    if (instance && allFrames.length > 0) {
      const index = Math.min(Math.max(activeFrameIndex, 0), allFrames.length - 1);
      requestAnimationFrame(() => {
        instance.scrollToContent([allFrames[index] as any], { animate: false });
      });
    }
  }, [activeFrameIndex, getFrames]);

  const handleExitPresentationMode = useCallback(() => {
    setPresentationMode(false);
  }, []);

  const handleNextFrame = useCallback(() => {
    const instance = apiRef.current;
    if (!instance) return;
    const allFrames = getFrames();
    if (allFrames.length === 0) return;
    const nextIndex = Math.min(activeFrameIndex + 1, allFrames.length - 1);
    setActiveFrameIndex(nextIndex);
    instance.scrollToContent([allFrames[nextIndex] as any], { animate: true });
  }, [getFrames, activeFrameIndex]);

  const handlePrevFrame = useCallback(() => {
    const instance = apiRef.current;
    if (!instance) return;
    const allFrames = getFrames();
    if (allFrames.length === 0) return;
    const prevIndex = Math.max(activeFrameIndex - 1, 0);
    setActiveFrameIndex(prevIndex);
    instance.scrollToContent([allFrames[prevIndex] as any], { animate: true });
  }, [getFrames, activeFrameIndex]);

  const handleToggleLaser = useCallback(() => {
    const instance = apiRef.current;
    if (!instance) return;
    // Toggle laser pointer by setting the active tool
    const currentTool = instance.getAppState().activeTool?.type;
    if (currentTool === "laser") {
      instance.setActiveTool({ type: "selection" });
    } else {
      instance.setActiveTool({ type: "laser" });
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!isDesktop()) return;
    const doc = document.documentElement;
    if (!document.fullscreenElement) {
      doc.requestFullscreen().catch(() => undefined);
    } else {
      document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  const handleGenerateThumbnail = useCallback(async (frame: FrameElement) => {
    try {
      const dataUrl = await generateFrameThumbnail(api(), frame as any);
      setThumbnailCache((prev) => new Map(prev).set(frame.id, dataUrl));
      return dataUrl;
    } catch {
      return "";
    }
  }, []);

  const handleSelectFrame = useCallback((index: number) => {
    const instance = apiRef.current;
    if (!instance || index < 0 || index >= frames.length) return;
    setActiveFrameIndex(index);
    instance.scrollToContent([frames[index] as any], { animate: true });
  }, [frames]);

  const handleReorderFrames = useCallback((newFrames: FrameElement[]) => {
    const instance = apiRef.current;
    if (!instance) return;
    const elements = instance.getSceneElements() as any[];
    const activeFrameId = frames[activeFrameIndex]?.id;
    // Persist slide order on the frames themselves (scene geometry is left
    // untouched so diagrams keep their positions).
    const updatedElements = applyFrameOrder(elements, newFrames.map((frame) => frame.id));
    instance.updateScene({ elements: updatedElements });
    if (activeFrameId) {
      const nextIndex = newFrames.findIndex((frame) => frame.id === activeFrameId);
      if (nextIndex >= 0) setActiveFrameIndex(nextIndex);
    }
  }, [activeFrameIndex, frames]);

  const handleAddFrame = useCallback(() => {
    const instance = apiRef.current;
    if (!instance) return;
    const elements = instance.getSceneElements() as any[];
    const maxY = elements.reduce((max, el) => Math.max(max, el.y + (el.height ?? 0)), 0);
    const newFrame = {
      id: `frame-${Date.now()}`,
      type: "frame",
      x: 100,
      y: maxY + 100,
      width: 800,
      height: 600,
      name: `Slide ${frames.length + 1}`,
      isDeleted: false,
      strokeColor: "#000000",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      roundness: null,
      seed: Date.now(),
      version: 1,
      versionNonce: Math.floor(Math.random() * 0x7fffffff),
      groupIds: [],
      boundElements: [],
      updated: Date.now(),
      link: null,
      locked: false,
    };
    // Give every frame an explicit slide order so the new frame lands last.
    const ordered = applyFrameOrder([...elements, newFrame], [
      ...frames.map((frame) => frame.id),
      newFrame.id,
    ]);
    instance.updateScene({ elements: ordered });
  }, [frames]);

  const handleDeleteFrame = useCallback((index: number) => {
    if (frames.length <= 1) return;
    const instance = apiRef.current;
    if (!instance) return;
    const frame = frames[index];
    if (!frame) return;
    // Delete the frame together with every element that belongs to it.
    const elements = instance.getSceneElements() as any[];
    instance.updateScene({ elements: deleteFrameElements(elements, frame.id) });
  }, [frames]);

  const handleDuplicateFrame = useCallback((index: number) => {
    const instance = apiRef.current;
    if (!instance) return;
    const frame = frames[index];
    if (!frame) return;
    const newFrameId = `frame-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let counter = 0;
    const makeId = () => `el-${Date.now()}-${counter++}-${Math.random().toString(36).slice(2, 7)}`;
    const elements = instance.getSceneElements() as any[];
    // Copy the frame and its children, then append the copy to the slide order.
    const copied = duplicateFrameElements(elements, frame.id, newFrameId, makeId);
    const ordered = applyFrameOrder(copied, [
      ...frames.map((entry) => entry.id),
      newFrameId,
    ]);
    instance.updateScene({ elements: ordered });
  }, [frames]);

  const handleRenameFrame = useCallback((index: number, name: string) => {
    const instance = apiRef.current;
    if (!instance) return;
    const frameId = frames[index]?.id;
    if (!frameId) return;
    const elements = updateFrame(instance.getSceneElements() as any[], frameId, { name });
    instance.updateScene({ elements });
  }, [frames]);

  const currentFrameNotes = currentFrame ? frameSpeakerNotes(currentFrame) : "";

  const handleSpeakerNotesChange = useCallback((notes: string) => {
    const instance = apiRef.current;
    const frameId = currentFrame?.id;
    if (!instance || !frameId) return;
    // Persist notes on the frame so exports and saved files include them.
    const elements = updateFrame(instance.getSceneElements() as any[], frameId, {
      speakerNotes: notes,
    });
    instance.updateScene({ elements });
  }, [currentFrame?.id]);

  // Timer widget handlers
  const handleTimer = useCallback(() => {
    // Timer and voting share the same floating corner; keep only one open.
    setVotingOpen(false);
    setTimerOpen(true);
  }, []);

  const handleTimerClose = useCallback(() => {
    setTimerOpen(false);
  }, []);

  // Voting widget handlers
  const handleVoting = useCallback(() => {
    setTimerOpen(false);
    setVotingOpen(true);
  }, []);

  const handleVotingClose = useCallback(() => {
    setVotingOpen(false);
  }, []);

  // Code Block widget handlers
  const handleCodeBlock = useCallback(() => {
    setCodeBlockOpen(true);
  }, []);

  const handleCodeBlockClose = useCallback(() => {
    setCodeBlockOpen(false);
  }, []);

  // Template Gallery handler
  const handleTemplateGallery = useCallback(() => {
    setTemplateGalleryOpen(true);
  }, []);

  const handleTemplateGalleryClose = useCallback(() => {
    setTemplateGalleryOpen(false);
  }, []);

  // Templates are inserted into a fresh tab, never over the current drawing.
  const prepareTemplateTab = useCallback(() => {
    addTab(newDoc());
    return true;
  }, [addTab]);

  const markTemplateApplied = useCallback(() => {
    setDoc(activeIdRef.current, { dirty: liveDirty() });
  }, [liveDirty, setDoc]);

  // PDF import handlers
  const handleInsertPdf = useCallback(() => {
    setPdfInitialFile(null);
    setPdfImportOpen(true);
  }, []);

  const handlePdfImported = useCallback(
    (result: PdfImportResult) => {
      try {
        const count = insertPdfPages(
          api(),
          result.pages,
          { useFrames: result.useFrames, fileName: result.fileName },
        );
        setPdfImportOpen(false);
        setPdfInitialFile(null);
        const pagesLabel = count === 1 ? "1 PDF page" : `${count} PDF pages`;
        setMessage(
          result.clamped
            ? `Imported ${pagesLabel} (page limit reached; pick a smaller range for more)`
            : `Imported ${pagesLabel}`,
        );
      } catch {
        setMessage("The PDF pages could not be added to the canvas.");
      }
    },
    [api],
  );

  // DOCX import handler
  const runDocxImport = useCallback(
    async (bytes: ArrayBuffer, fileName: string) => {
      try {
        setMessage(`Importing ${fileName}…`);
        const result = await importDocxBytes(bytes, api());
        const skipped =
          result.skippedImages > 0
            ? ` (${result.skippedImages} unsupported ${result.skippedImages === 1 ? "image" : "images"} skipped)`
            : "";
        setMessage(
          `Imported ${fileName} as ${result.count} ${result.count === 1 ? "element" : "elements"}${skipped}`,
        );
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : "Could not import that DOCX.",
        );
      }
    },
    [api],
  );

  const handleImportDocx = useCallback(async () => {
    try {
      const picked = await pickDocxFile();
      if (!picked) return;
      await runDocxImport(picked.bytes, picked.name);
    } catch {
      setMessage("The DOCX file could not be read.");
    }
  }, [runDocxImport]);

  const handleCopyImage = useCallback(async () => {
    try {
      const blob = await exportPng();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setMessage("Copied image");
    } catch {
      setMessage("Could not copy the image.");
    }
  }, [exportPng]);

  const handleImportLibrary = useCallback(async () => {
    try {
      const path = await chooseLibraryPath();
      if (!path) return;
      const items = await readLibraryFile(path);
      await api().updateLibrary({
        libraryItems: items,
        merge: true,
        openLibraryMenu: true,
        prompt: false,
      });
      setMessage(`Imported ${items.length} library ${items.length === 1 ? "item" : "items"}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import that library.");
    }
  }, [api]);

  const handleExportLibrary = useCallback(async () => {
    try {
      const items = libraryRef.current;
      if (items.length === 0) {
        setMessage("The library is empty.");
        return;
      }
      const path = await chooseLibrarySavePath();
      if (!path) return;
      await writeLibraryFile(path, items);
      setMessage("Exported library");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export the library.");
    }
  }, []);

  const requestExit = useCallback(async () => {
    if (quitStarted.current) return;
    const dirtyDocs = docsRef.current.filter((doc) =>
      doc.id === activeIdRef.current ? liveDirty() : doc.dirty,
    );
    if (dirtyDocs.length > 0) {
      if (promptOpen.current) return;
      promptOpen.current = true;
      let answer = "cancel";
      try {
        answer = await ask({
          title: "Unsaved changes",
          body:
            dirtyDocs.length === 1
              ? `Save changes to "${dirtyDocs[0].name}" before you exit?`
              : `Save changes to ${dirtyDocs.length} drawings before you exit?`,
          cancelId: "cancel",
          actions: [
            { id: "save", label: "Save", primary: true },
            { id: "discard", label: "Don't save" },
            { id: "cancel", label: "Cancel" },
          ],
        });
      } finally {
        promptOpen.current = false;
      }
      if (answer === "cancel") {
        return;
      }
      if (answer === "save") {
        for (const doc of dirtyDocs) {
          if (doc.id !== activeIdRef.current) switchTo(doc.id);
          const saved = await saveRef.current();
          if (!saved) {
            return;
          }
        }
      }
    }
    quitStarted.current = true;
    try {
      await clearRecovery().catch(() => undefined);
      await releaseSingleInstance().catch(() => undefined);
      await exitApp();
    } catch (e) {
      // ignore
    } finally {
      quitStarted.current = false;
    }
  }, [ask, liveDirty, switchTo]);

  const openFeedback = useCallback(async () => {
    const version = await getAppVersion();
    let os = "Unknown";
    try {
      if (isDesktop()) {
        const info = await nl().computer.getOSInfo();
        os = [info.name, info.version].filter(Boolean).join(" ") || info.description || "Unknown";
      } else {
        os = navigator.userAgent;
      }
    } catch {
      /* keep the fallback */
    }
    const body = [`Version: ${version}`, `OS: ${os}`, "", "What happened?", ""].join("\n");
    const url =
      "https://github.com/ocatechskill/ocawhiteboard/issues/new?title=" +
      encodeURIComponent(`ocawhiteboard ${version}`) +
      "&body=" +
      encodeURIComponent(body);
    await openExternal(url);
  }, []);

  const runAction = useCallback(
    (action: MenuAction, recentPath?: string) => {
      switch (action) {
        case "new":
          handleNew();
          break;
        case "open":
          void handleOpen(recentPath);
          break;
        case "save":
          void handleSave();
          break;
        case "save-as":
          void handleSaveAs();
          break;
        case "export-png":
          void handleExportPng();
          break;
        case "export-svg":
          void handleExportSvg();
          break;
        case "export-pdf":
          void handleExportPdf();
          break;
        case "export-pptx":
          void handleExportPptx();
          break;
        case "export-pdf-frames":
          void handleExportPdfFrames();
          break;
        case "export-pptx-frames":
          void handleExportPptxFrames();
          break;
        case "export-docx":
          void handleExportDocx();
          break;
        case "presentation-mode":
          void handlePresentationMode();
          break;
        case "frame-thumbnails":
          setFrameThumbnailsOpen(true);
          break;
        case "toggle-frame-thumbnails":
          setFrameThumbnailsOpen((open) => !open);
          break;
        case "timer":
          void handleTimer();
          break;
        case "voting":
          void handleVoting();
          break;
        case "code-block":
          void handleCodeBlock();
          break;
        case "template-gallery":
          void handleTemplateGallery();
          break;
        case "insert-pdf":
          void handleInsertPdf();
          break;
        case "import-docx":
          void handleImportDocx();
          break;
        case "copy-image":
          void handleCopyImage();
          break;
        case "library-import":
          void handleImportLibrary();
          break;
        case "library-export":
          void handleExportLibrary();
          break;
        case "shortcuts":
          void showInfo("Keyboard shortcuts", shortcutsText(shortcuts));
          break;
        case "classroom-help":
          void showInfo("Timer & voting help", classroomHelpText(shortcuts));
          break;
        case "about":
          void getAppVersion().then((version) =>
            showInfo(`About ${APP_NAME}`, aboutText(version)),
          );
          break;
        case "check-updates":
          void handleCheckUpdates();
          break;
        case "feedback":
          void openFeedback();
          break;
        case "theme-system":
          setTheme("system");
          break;
        case "theme-light":
          setTheme("light");
          break;
        case "theme-dark":
          setTheme("dark");
          break;
        case "rename-tab":
          startRename(activeIdRef.current);
          break;
        case "close-other":
          void closeOtherTabs(activeIdRef.current);
          break;
        case "close-all":
          void closeAllTabs();
          break;
        case "reopen-tab":
          reopenClosedTab();
          break;
        case "settings":
          setSettingsOpen(true);
          break;
        case "shortcut-editor":
          setShortcutsOpen(true);
          break;
        case "ai-diagram":
          setDiagramInitialTab("ai");
          setDiagramOpen(true);
          break;
        case "mermaid-import":
          setDiagramInitialTab("mermaid");
          setDiagramOpen(true);
          break;
        case "commands":
          setPaletteOpen(true);
          break;
        case "recent-clear":
          void clearRecent().then(() => setRecent([])).catch(() => undefined);
          break;
        case "quit":
          void requestExit();
          break;
      }
    },
    [
      handleCheckUpdates,
      handleCopyImage,
      handleExportLibrary,
      handleImportLibrary,
      handleExportPng,
      handleExportPptx,
      handleExportPptxFrames,
      handleExportPdfFrames,
      handleExportDocx,
      handleExportSvg,
      handleExportPdf,
      handlePresentationMode,
      handleTimer,
      handleVoting,
      handleCodeBlock,
      handleTemplateGallery,
      handleInsertPdf,
      handleImportDocx,
      handleNew,
      handleOpen,
      handleSave,
      handleSaveAs,
      openFeedback,
      requestExit,
      showInfo,
      closeAllTabs,
      closeOtherTabs,
      reopenClosedTab,
      startRename,
      shortcuts,
    ],
  );

  const handleMenuSelect = useCallback(
    (id: string) => {
      if (id.startsWith("recent:")) {
        const entry = recent[Number(id.slice("recent:".length))];
        if (entry) runAction("open", entry.path);
        return;
      }
      runAction(id as MenuAction);
    },
    [recent, runAction],
  );

  /** Palette items - includes Settings entry. Shortcut hints follow live settings. */
  const sc = (id: string, fallback: string): string => shortcuts[id] ?? fallback;
  const paletteItems: PaletteItem[] = [
    { id: "new", label: "New drawing", shortcut: sc("new", "Ctrl+N"), keywords: "create blank" },
    { id: "open", label: "Open drawing...", shortcut: sc("open", "Ctrl+O"), keywords: "load file owb" },
    { id: "show-recent", label: "Show recent drawings", keywords: "history recent panel" },
    { id: "save", label: "Save", shortcut: sc("save", "Ctrl+S"), keywords: "store file" },
    { id: "save-as", label: "Save as...", shortcut: sc("save-as", "Ctrl+Shift+S"), keywords: "save copy" },
    { id: "export-png", label: "Export PNG...", keywords: "image picture download png" },
    { id: "export-svg", label: "Export SVG...", keywords: "vector image download svg" },
    { id: "export-pdf", label: "Export PDF...", keywords: "document print pdf download" },
    { id: "export-pptx", label: "Export PPTX...", keywords: "presentation powerpoint slides download" },
    { id: "export-pdf-frames", label: "Export Frames as PDF...", keywords: "document print pdf frames slides download" },
    { id: "export-pptx-frames", label: "Export Frames as PPTX...", keywords: "presentation powerpoint frames slides download" },
    { id: "export-docx", label: "Export DOCX...", keywords: "word document docx handout lesson pages download" },
    { id: "presentation-mode", label: "Presentation Mode", shortcut: sc("presentation-mode", "F5"), keywords: "present slideshow fullscreen" },
    { id: "frame-thumbnails", label: "Frame Thumbnails", shortcut: sc("frame-thumbnails", "F6"), keywords: "slides sorter sidebar frames" },
    { id: "timer", label: "Timer", shortcut: sc("timer", "F7"), keywords: "countdown stopwatch timebox" },
    { id: "voting", label: "Voting / Polling", shortcut: sc("voting", "F8"), keywords: "poll vote survey dot voting" },
    { id: "code-block", label: "Code Block", shortcut: sc("code-block", "F9"), keywords: "code snippet syntax highlight programming" },
    { id: "template-gallery", label: "Template Gallery", shortcut: sc("template-gallery", "F10"), keywords: "templates starter lecture lesson presentation kanban" },
    { id: "copy-image", label: "Copy as image", shortcut: sc("copy-image", "Ctrl+Shift+C"), keywords: "clipboard png copy" },
    { id: "library-import", label: "Import library...", keywords: "owblib elements assets" },
    { id: "library-export", label: "Export library...", keywords: "owblib save elements" },
    { id: "insert-pdf", label: "Insert PDF...", keywords: "pdf document import annotate worksheet scan pages" },
    { id: "import-docx", label: "Import DOCX...", keywords: "word document docx import lesson plan convert" },
    { id: "mermaid-import", label: "Mermaid to ocawhiteboard", keywords: "mermaid diagram text convert" },
    { id: "check-updates", label: "Check for updates", keywords: "version release newer" },
    { id: "update-install", label: "Download and install update", keywords: "install upgrade download" },
    { id: "theme-system", label: "Theme: System", keywords: "appearance color mode" },
    { id: "theme-light", label: "Theme: Light", keywords: "appearance color mode bright" },
    { id: "theme-dark", label: "Theme: Dark", keywords: "appearance color mode night" },
    { id: "shortcuts", label: "Keyboard shortcuts", keywords: "keys help hotkeys" },
    { id: "classroom-help", label: "Timer & voting help", keywords: "timer voting poll help guide classroom drag insert results export csv markdown new poll hide" },
    { id: "about", label: "About ocawhiteboard", keywords: "version info app" },
    { id: "feedback", label: "Feedback", keywords: "open github issue" },
    { id: "recent-clear", label: "Clear recent files", keywords: "history remove list" },
    { id: "quit", label: "Exit", keywords: "close quit app" },
    { id: "rename-tab", label: "Rename tab...", shortcut: sc("rename-tab", "F2"), keywords: "tab name edit" },
    { id: "close-other", label: "Close other tabs", keywords: "tab close keep" },
    { id: "close-all", label: "Close all tabs", keywords: "tab close all" },
    { id: "reopen-tab", label: "Reopen closed tab", shortcut: sc("reopen-tab", "Ctrl+Shift+T"), keywords: "tab reopen restore closed" },
    { id: "settings", label: "Settings...", keywords: "app preferences theme autosave appearance" },
    { id: "shortcut-editor", label: "Shortcut editor", keywords: "keys hotkeys keybindings customize" },
    { id: "ai-diagram", label: "AI diagram from text", keywords: "ai artificial intelligence generate diagram" },
    ...docs.map((doc) => ({
      id: `tab:${doc.id}`,
      label: `Go to tab: ${doc.name}`,
      hint: doc.path ?? undefined,
      keywords: "switch tab drawing open",
    })),
    ...recent.map((entry) => ({
      id: `open-recent:${entry.path}`,
      label: `Open recent: ${entry.name}`,
      hint: entry.path,
      keywords: "recent history file",
    })),
  ];

  const handlePaletteSelect = (id: string) => {
    if (id.startsWith("tab:")) {
      switchTo(id.slice(4));
      return;
    }
    if (id.startsWith("open-recent:")) {
      void handleOpen(id.slice(12));
      return;
    }
    if (id === "show-recent") {
      setRecentOpen(true);
      return;
    }
    if (id === "update-install") {
      void startDownloadAndInstall();
      return;
    }
    if (id === "settings") {
      setSettingsOpen(true);
      return;
    }
    if (id === "ai-diagram") {
      setDiagramInitialTab("ai");
      setDiagramOpen(true);
      return;
    }
    if (id === "mermaid-import") {
      setDiagramInitialTab("mermaid");
      setDiagramOpen(true);
      return;
    }
    runAction(id as MenuAction);
  };

  useEffect(() => {
    if (!isDesktop()) return;
    setCloseHandler(requestExit);
    return () => setCloseHandler(null);
  }, [requestExit]);

  // Check for a newer release on startup. Stay quiet when offline.
  useEffect(() => {
    if (!isDesktop()) return;
    void checkForUpdate().then((result) => showUpdateResult(result, false));
  }, [showUpdateResult]);

  // Startup restore: offer crash recovery first; if it is absent or declined,
  // continue with the last open-tab session. Runs once after the editor is ready.
  useEffect(() => {
    if (!editorReady || restoreStarted.current) return;
    restoreStarted.current = true;
    if (!isDesktop()) return;
    // A file was passed by the OS, so do not cover it with a prompt or restore.
    if (launchFilePath()) return;

    const restoreSession = async () => {
      const record = await readSession();
      if (!record || record.tabs.length === 0) return;
      const count = record.tabs.length;
      const idx = Math.min(record.activeIndex, count - 1);
      const tabs = record.tabs.map((entry) => {
        const doc = newDoc();
        doc.path = entry.path;
        doc.name = entry.name;
        doc.snapshot = entry.snapshot;
        let savedVersion = -1;
        if (!entry.dirty) {
          try {
            savedVersion = entry.snapshot
              ? getSceneVersion(parseScene(entry.snapshot).elements)
              : 0;
          } catch {
            savedVersion = -1;
          }
        }
        doc.savedVersion = savedVersion;
        doc.dirty = entry.dirty || savedVersion < 0;
        return doc;
      });
      setDocsList(tabs);
      activeIdRef.current = tabs[idx].id;
      setActiveId(tabs[idx].id);
      savedVersionRef.current = tabs[idx].savedVersion;
      loadScene(tabs[idx].snapshot);
      setMessage(
        count === 1 ? "Restored one drawing" : `Restored ${count} drawings`,
      );
    };

    void (async () => {
      try {
        const record = await readRecovery();
        if (record && record.docs.length > 0) {
          const count = record.docs.length;
          const answer = await ask({
            title: "Recover drawings?",
            body:
              count === 1
                ? `ocawhiteboard closed before it saved "${record.docs[0].name}". Recover the unsaved work?`
                : `ocawhiteboard closed before it saved ${count} drawings. Recover the unsaved work?`,
            cancelId: "discard",
            actions: [
              { id: "recover", label: "Recover", primary: true },
              { id: "discard", label: "Discard" },
            ],
          });
          if (answer === "recover") {
            const instance = apiRef.current;
            if (!instance) return;
            const activeIndex = Math.min(record.activeIndex, count - 1);
            const restoredDocs = record.docs.map((entry) => {
              const doc = newDoc();
              doc.path = entry.path;
              doc.name = entry.name;
              doc.snapshot = JSON.stringify(entry.scene);
              doc.savedVersion = -1;
              doc.dirty = true;
              return doc;
            });
            const activeDoc = restoredDocs[activeIndex];
            setDocsList(restoredDocs);
            activeIdRef.current = activeDoc.id;
            setActiveId(activeDoc.id);
            // Recovered work stays dirty until the user saves it.
            savedVersionRef.current = -1;
            loadScene(activeDoc.snapshot);
            setMessage(
              count === 1 ? "Recovered unsaved changes" : `Recovered ${count} drawings`,
            );
            return;
          }
          // Declined recovery: clear it, then restore the normal session below.
          await clearRecovery();
        }
        await restoreSession();
      } catch {
        // A broken recovery/session file must not block startup.
        await restoreSession().catch(() => undefined);
      }
    })();
  }, [ask, editorReady, loadScene, setDocsList]);

  // Drag and drop: open a dropped drawing file (.owb) in a tab, or start the
  // PDF import dialog for a dropped .pdf.
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
      }
    };
    const onDrop = (event: DragEvent) => {
      const files = Array.from(event.dataTransfer?.files ?? []);
      const owb = files.find((entry) => /\.owb$/i.test(entry.name));
      if (owb) {
        event.preventDefault();
        event.stopPropagation();
        void owb
          .text()
          .then((text) => {
            openDoc({ path: null, name: owb.name, scene: parseScene(text) });
            setMessage(`Opened ${owb.name}`);
          })
          .catch((error) => {
            setMessage(error instanceof Error ? error.message : "Could not open that file.");
          });
        return;
      }
      const pdf = files.find((entry) => /\.pdf$/i.test(entry.name));
      if (pdf) {
        event.preventDefault();
        event.stopPropagation();
        void pdf
          .arrayBuffer()
          .then((bytes) => {
            setPdfInitialFile({ name: pdf.name, bytes });
            setPdfImportOpen(true);
          })
          .catch((error) => {
            setMessage(error instanceof Error ? error.message : "Could not read that PDF.");
          });
        return;
      }
      const docx = files.find((entry) => /\.docx$/i.test(entry.name));
      if (docx) {
        event.preventDefault();
        event.stopPropagation();
        void docx
          .arrayBuffer()
          .then((bytes) => void runDocxImport(bytes, docx.name))
          .catch((error) => {
            setMessage(error instanceof Error ? error.message : "Could not read that DOCX.");
          });
      }
    };
    window.addEventListener("dragover", onDragOver, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("dragover", onDragOver, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, [openDoc, runDocxImport]);

  // Autosave: keep a recovery snapshot of all dirty drawings. The live scene
  // is serialized once and shared by the recovery and session writes.
  useEffect(() => {
    if (!isDesktop()) return;
    if (autosaveMs <= 0) return;
    const timer = window.setInterval(() => {
      const live = serializeLiveScene();
      void persistRecovery(live);
      void persistSession(live);
    }, autosaveMs);
    return () => window.clearInterval(timer);
  }, [persistRecovery, persistSession, serializeLiveScene, autosaveMs]);

  /** Open a drawing or library file from a path, e.g. a file association launch. */
  const openFromPath = useCallback(
    async (path: string) => {
      if (/\.owblib$/i.test(path)) {
        const items = await readLibraryFile(path);
        await api().updateLibrary({
          libraryItems: items,
          merge: true,
          openLibraryMenu: true,
          prompt: false,
        });
        setMessage(`Imported ${items.length} library ${items.length === 1 ? "item" : "items"}`);
        return;
      }
      const opened = await openSceneAt(path);
      openDoc(opened);
      if (opened.path) {
        const entries = await addRecent(opened.path, opened.name).catch(() => null);
        if (entries) setRecent(entries);
      }
      setMessage(`Opened ${opened.name}`);
    },
    [api, openDoc],
  );

  // Open the file passed by the OS (double-click or "Open with") once the editor is ready.
  useEffect(() => {
    if (!editorReady || launchChecked.current) return;
    launchChecked.current = true;
    if (!isDesktop()) return;
    const path = launchFilePath();
    if (!path) return;
    void openFromPath(path).catch((error) => {
      setMessage(error instanceof Error ? error.message : "Could not open that file.");
    });
  }, [editorReady, openFromPath]);

  // Files sent by other app instances open in this window.
  useEffect(() => {
    if (!editorReady || !isDesktop()) return;
    return watchHandoff((path) => {
      if (!path) {
        setMessage("ocawhiteboard is already running.");
        return;
      }
      void openFromPath(path).catch((error) => {
        setMessage(error instanceof Error ? error.message : "Could not open that file.");
      });
    });
  }, [editorReady, openFromPath]);

  // Crash recovery and session restore run together in the startup effect above,
  // so declining recovery still restores the last open tabs.

  // True while a modal surface is open; global shortcuts must not fire behind it.
  const modalOpen =
    dialog !== null ||
    paletteOpen ||
    recentOpen ||
    settingsOpen ||
    shortcutsOpen ||
    diagramOpen ||
    templateGalleryOpen ||
    pdfImportOpen ||
    presentationMode;

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el || typeof el.tagName !== "string") return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable ||
        el.closest?.("[contenteditable='true']") !== null
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Never hijack typing or keys while a modal dialog is open.
      if (isEditableTarget(event.target)) return;
      if (
        document.querySelector(
          "[role='dialog'][aria-modal='true'], .dialog-backdrop, .template-gallery-overlay",
        )
      ) {
        return;
      }
      if (modalOpen) return;
      const matched = SHORTCUT_ACTIONS.find((action) => {
        const shortcut = shortcuts[action.id] ?? action.default;
        return shortcutMatches(shortcut, event);
      });
      if (!matched) return;
      event.preventDefault();
      switch (matched.id) {
        case "new":
          handleNew();
          break;
        case "open":
          void handleOpen();
          break;
        case "save":
          void handleSave();
          break;
        case "save-as":
          void handleSaveAs();
          break;
        case "copy-image":
          void handleCopyImage();
          break;
        case "rename-tab":
          startRename(activeIdRef.current);
          break;
        case "reopen-tab":
          reopenClosedTab();
          break;
        case "commands":
          setPaletteOpen((open) => !open);
          break;
        case "presentation-mode":
        case "frame-thumbnails":
        case "timer":
        case "voting":
        case "code-block":
        case "template-gallery":
          // Function-key tools (F5-F10): reuse the menu/palette dispatcher.
          runAction(matched.id as MenuAction);
          break;
      }
    };
    const onRenameKey = (event: KeyboardEvent) => {
      if (event.key === "F2") {
        if (isEditableTarget(event.target)) return;
        if (modalOpen) return;
        event.preventDefault();
        startRename(activeIdRef.current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keydown", onRenameKey);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keydown", onRenameKey);
    };
  }, [shortcuts, runAction, handleCopyImage, handleNew, handleOpen, handleSave, handleSaveAs, reopenClosedTab, startRename, modalOpen]);

  return (
    <div className={`app ${presentationMode ? "presentation-active" : ""}`}>
      <TitleBar
        fileName={fileName}
        filePath={filePath}
        dirty={dirty}
        menu={
          <MenuBar
            menu={buildMenu({ theme, recent, shortcuts })}
            onSelect={handleMenuSelect}
          />
        }
        onClose={() => void requestExit()}
      />

      <Tabs
        tabs={docs.map((doc) => ({ id: doc.id, name: doc.name, dirty: doc.dirty }))}
        activeId={activeId}
        onSelect={switchTo}
        onClose={(id) => void closeTab(id)}
        onNew={handleNew}
        renamingId={renamingId}
        onRename={startRename}
        onRenameCommit={(id, name) => applyRename(id, name)}
        onRenameCancel={cancelRename}
        onMove={moveTab}
        onCloseOther={(id) => void closeOtherTabs(id)}
        onCloseAll={() => void closeAllTabs()}
      />

      <main className="canvas">
        <Excalidraw
          theme={resolvedTheme}
          excalidrawAPI={(instance) => {
            apiRef.current = instance;
            if (instance) setEditorReady(true);
          }}
          onLibraryChange={(items) => {
            libraryRef.current = items as LibraryItem[];
          }}
          onChange={(elements) => {
            if (suppressChangeRef.current) return;
            const isDirty = getSceneVersion(elements) !== savedVersionRef.current;
            const current = docsRef.current.find((doc) => doc.id === activeIdRef.current);
            if (current && current.dirty !== isDirty) {
              setDoc(activeIdRef.current, { dirty: isDirty });
            }
          }}
          UIOptions={{
            canvasActions: {
              loadScene: false,
              saveToActiveFile: false,
              export: false,
              saveAsImage: false,
              clearCanvas: false,
              toggleTheme: false,
              changeViewBackgroundColor: true,
            },
          }}
        >
          <BrandWelcome />
          <BrandMenu />
        </Excalidraw>
      </main>

      {paletteOpen ? (
        <CommandPalette
          items={paletteItems}
          onSelect={handlePaletteSelect}
          onClose={() => setPaletteOpen(false)}
        />
      ) : null}
      {recentOpen ? (
        <RecentPanel
          entries={recent}
          onOpen={(path) => {
            setRecentOpen(false);
            void handleOpen(path);
          }}
          onRemove={(path) => {
            forgetThumbnail(path);
            void removeRecent(path).then(setRecent).catch(() => undefined);
          }}
          onClose={() => setRecentOpen(false)}
        />
      ) : null}
      {dialog ? <Dialog request={dialog} onClose={closeDialog} /> : null}
      {settingsOpen ? (
        <SettingsPanel
          settings={{ theme, autosaveMs, shortcuts, ai, settingsVersion }}
          onChange={applySettings}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
      {shortcutsOpen ? (
        <ShortcutEditorPanel
          shortcuts={shortcuts}
          onChange={(next) => setShortcuts(next)}
          onClose={() => setShortcutsOpen(false)}
        />
      ) : null}
      {diagramOpen ? (
        <AIDiagramChatPanel
          api={api}
          settings={ai}
          onClose={() => setDiagramOpen(false)}
          onConfigure={() => {
            setDiagramOpen(false);
            setSettingsOpen(true);
          }}
          initialTab={diagramInitialTab}
        />
      ) : null}
      {message ? <div className="toast">{message}</div> : null}
      {updateProgress ? (
        <div className="update-progress" role="status">
          <span>
            Downloading update… {updateProgress.total > 0 ? `${Math.round((updateProgress.received / updateProgress.total) * 100)}%` : `${Math.round(updateProgress.received / 1024)} KB`}
          </span>
          <div className="update-bar">
            <div
              className="update-fill"
              style={{ width: updateProgress.total > 0 ? `${(updateProgress.received / updateProgress.total) * 100}%` : "0%" }}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              updateAbortRef.current?.abort();
              setUpdateProgress(null);
              setMessage("Download cancelled");
            }}
          >
            Cancel
          </button>
        </div>
      ) : null}
      {presentationMode ? (
        <PresentationMode
          onClose={handleExitPresentationMode}
          onNextFrame={handleNextFrame}
          onPrevFrame={handlePrevFrame}
          onToggleLaser={handleToggleLaser}
          onSelectFrame={handleSelectFrame}
          frames={frames}
          activeFrameIndex={activeFrameIndex >= 0 ? activeFrameIndex : 0}
          speakerNotes={currentFrameNotes}
          onSpeakerNotesChange={handleSpeakerNotesChange}
          isFullscreen={document.fullscreenElement !== null}
          onToggleFullscreen={handleToggleFullscreen}
        />
      ) : null}
      {frameThumbnailsOpen && frames.length > 0 ? (
        <FrameThumbnailsSidebar
          api={api}
          frames={frames}
          activeFrameIndex={activeFrameIndex >= 0 ? activeFrameIndex : 0}
          onSelectFrame={handleSelectFrame}
          onReorderFrames={handleReorderFrames}
          onAddFrame={handleAddFrame}
          onDeleteFrame={handleDeleteFrame}
          onDuplicateFrame={handleDuplicateFrame}
          onRenameFrame={handleRenameFrame}
          isCollapsed={false}
          onToggleCollapse={() => setFrameThumbnailsOpen(false)}
          thumbnailCache={thumbnailCache}
          onGenerateThumbnail={handleGenerateThumbnail}
        />
      ) : null}
      {timerOpen ? (
        <TimerWidget
          onClose={handleTimerClose}
        />
      ) : null}
      {votingOpen ? (
        <VotingWidget
          api={api}
          onClose={handleVotingClose}
        />
      ) : null}
      {codeBlockOpen ? (
        <CodeBlock
          api={api}
          onClose={handleCodeBlockClose}
        />
      ) : null}
      {templateGalleryOpen ? (
        <TemplateGallery
          api={api}
          onClose={handleTemplateGalleryClose}
          onNewBlank={handleNew}
          onBeforeApply={prepareTemplateTab}
          onApplied={markTemplateApplied}
        />
      ) : null}
      {pdfImportOpen ? (
        <PdfImportDialog
          initialFile={pdfInitialFile}
          onImport={handlePdfImported}
          onClose={() => {
            setPdfImportOpen(false);
            setPdfInitialFile(null);
          }}
        />
      ) : null}
      <ResizeHandles />
    </div>
  );
}