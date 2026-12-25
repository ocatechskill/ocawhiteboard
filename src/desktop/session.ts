import type { SceneFile } from "./files";
import { nl } from "./env";

/** Per-user files live in <data home>/ocawhiteboard, never in the install folder. */
const APP_DIR = "ocawhiteboard";
const RECOVERY_FILE = "recovery.json";
const RECENT_FILE = "recent.json";
const SESSION_FILE = "session.json";
const MAX_RECENT = 8;

export type RecoveryDoc = {
  path: string | null;
  name: string;
  scene: SceneFile;
};

export type RecoveryRecord = {
  savedAt: number;
  activeIndex: number;
  docs: RecoveryDoc[];
};

export type RecentEntry = {
  path: string;
  name: string;
  openedAt: number;
};

export type SessionTab = {
  path: string | null;
  name: string;
  /** Serialized .owb scene, or null for a blank tab. */
  snapshot: string | null;
  /** Whether the tab had unsaved edits when the session was written. */
  dirty: boolean;
};

export type SessionRecord = {
  savedAt: number;
  activeIndex: number;
  tabs: SessionTab[];
};

let dataDirPromise: Promise<string> | null = null;

function joinPath(dir: string, name: string): string {
  return `${dir.replace(/[\\/]+$/, "")}/${name}`;
}

async function ensureDir(dir: string): Promise<void> {
  try {
    await nl().filesystem.createDirectory(dir);
  } catch {
    // Already exists. Writing will fail later if it is not a directory.
  }
}

export function dataDir(): Promise<string> {
  if (!dataDirPromise) {
    dataDirPromise = (async () => {
      const base = await nl().os.getPath("data");
      const dir = joinPath(base, APP_DIR);
      await ensureDir(dir);
      return dir;
    })();
  }
  return dataDirPromise;
}

async function readJson<T>(name: string): Promise<T | null> {
  try {
    const text = await nl().filesystem.readFile(joinPath(await dataDir(), name));
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function writeJson(name: string, value: unknown): Promise<void> {
  await nl().filesystem.writeFile(joinPath(await dataDir(), name), JSON.stringify(value));
}

// ---- Crash recovery ----

export async function writeRecovery(record: RecoveryRecord): Promise<void> {
  await writeJson(RECOVERY_FILE, record);
}

function validScene(scene: unknown): scene is SceneFile {
  return (
    typeof scene === "object" &&
    scene !== null &&
    Array.isArray((scene as SceneFile).elements)
  );
}

/** Accept both the old single-drawing snapshot and the newer multi-tab record. */
export function normalizeRecovery(value: unknown): RecoveryRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const savedAt = typeof raw.savedAt === "number" ? raw.savedAt : Date.now();

  if (Array.isArray(raw.docs)) {
    const docs: RecoveryDoc[] = [];
    for (const item of raw.docs) {
      if (typeof item !== "object" || item === null) continue;
      const entry = item as Record<string, unknown>;
      if (!validScene(entry.scene)) continue;
      docs.push({
        path: typeof entry.path === "string" ? entry.path : null,
        name: typeof entry.name === "string" ? entry.name : "Untitled",
        scene: entry.scene,
      });
    }
    if (docs.length === 0) return null;
    const index = typeof raw.activeIndex === "number" ? raw.activeIndex : 0;
    return {
      savedAt,
      activeIndex: Math.min(Math.max(0, Math.floor(index)), docs.length - 1),
      docs,
    };
  }

  // Old format: one drawing saved at the top level.
  if (typeof raw.name === "string" && validScene(raw.scene)) {
    return {
      savedAt,
      activeIndex: 0,
      docs: [
        {
          path: typeof raw.path === "string" ? raw.path : null,
          name: raw.name,
          scene: raw.scene,
        },
      ],
    };
  }
  return null;
}

export async function readRecovery(): Promise<RecoveryRecord | null> {
  return normalizeRecovery(await readJson<unknown>(RECOVERY_FILE));
}

export async function clearRecovery(): Promise<void> {
  try {
    await nl().filesystem.remove(joinPath(await dataDir(), RECOVERY_FILE));
  } catch {
    // Nothing to remove.
  }
}

// ---- Recent files ----

export async function readRecent(): Promise<RecentEntry[]> {
  const entries = await readJson<RecentEntry[]>(RECENT_FILE);
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries
    .filter((entry) => entry && typeof entry.path === "string" && typeof entry.name === "string")
    .slice(0, MAX_RECENT);
}

export async function addRecent(path: string, name: string): Promise<RecentEntry[]> {
  const entries = await readRecent();
  const next = [
    { path, name, openedAt: Date.now() },
    ...entries.filter((entry) => entry.path !== path),
  ].slice(0, MAX_RECENT);
  await writeJson(RECENT_FILE, next);
  return next;
}

export async function removeRecent(path: string): Promise<RecentEntry[]> {
  const next = (await readRecent()).filter((entry) => entry.path !== path);
  await writeJson(RECENT_FILE, next);
  return next;
}

export async function clearRecent(): Promise<void> {
  await writeJson(RECENT_FILE, []);
}

export async function pathExists(path: string): Promise<boolean> {
  try {
    const stats = await nl().filesystem.getStats(path);
    return stats.isFile;
  } catch {
    return false;
  }
}

// ---- Session (open tabs) ----

export function normalizeSession(value: unknown): SessionRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.tabs)) return null;
  const tabs: SessionRecord["tabs"] = [];
  for (const item of raw.tabs) {
    if (typeof item !== "object" || item === null) continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.name !== "string") continue;
    tabs.push({
      path: typeof entry.path === "string" ? entry.path : null,
      name: entry.name,
      snapshot: typeof entry.snapshot === "string" ? entry.snapshot : null,
      // Older session files did not record dirty state; assume dirty so
      // potentially unsaved work is never silently treated as saved.
      dirty: typeof entry.dirty === "boolean" ? entry.dirty : true,
    });
  }
  if (tabs.length === 0) return null;
  const index = typeof raw.activeIndex === "number" ? Math.floor(raw.activeIndex) : 0;
  const clamped = Math.min(Math.max(0, index), tabs.length - 1);
  const savedAt = typeof raw.savedAt === "number" ? raw.savedAt : Date.now();
  return { savedAt, activeIndex: clamped, tabs };
}

export async function readSession(): Promise<SessionRecord | null> {
  return normalizeSession(await readJson<unknown>(SESSION_FILE));
}

export async function writeSession(record: SessionRecord): Promise<void> {
  await writeJson(SESSION_FILE, record);
}

export async function clearSession(): Promise<void> {
  try {
    await nl().filesystem.remove(joinPath(await dataDir(), SESSION_FILE));
  } catch {
    // Nothing to remove.
  }
}
