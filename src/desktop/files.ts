import type { ImportedDataState } from "@excalidraw/excalidraw/data/types";
import { isDesktop, nl } from "./env";

export type SceneFile = ImportedDataState & {
  type: "owb";
  elements: NonNullable<ImportedDataState["elements"]>;
};

const FILTERS = [{ name: "ocawhiteboard drawing", extensions: ["owb"] }];

export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function withExtension(path: string, extension: string): string {
  return path.toLowerCase().endsWith(`.${extension}`) ? path : `${path}.${extension}`;
}

export function parseScene(text: string): SceneFile {
  const parsed: unknown = JSON.parse(text);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as SceneFile).type !== "owb" ||
    !Array.isArray((parsed as SceneFile).elements)
  ) {
    throw new Error("This file is not a valid ocawhiteboard drawing.");
  }
  return parsed as SceneFile;
}

/** Mark a serialized scene as an ocawhiteboard drawing before it goes to disk. */
export function sceneFileText(json: string): string {
  const scene = JSON.parse(json) as Record<string, unknown>;
  scene.type = "owb";
  return JSON.stringify(scene);
}

export type OpenedScene = { path: string | null; name: string; scene: SceneFile };

export async function openScene(): Promise<OpenedScene | null> {
  if (!isDesktop()) {
    return openSceneInBrowser();
  }

  const paths = await nl().os.showOpenDialog("Open drawing", { filters: FILTERS });
  const path = paths?.[0];
  if (!path) {
    return null;
  }

  const scene = parseScene(await nl().filesystem.readFile(path));
  return { path, name: fileNameOf(path), scene };
}

export async function openSceneAt(path: string): Promise<OpenedScene> {
  const scene = parseScene(await nl().filesystem.readFile(path));
  return { path, name: fileNameOf(path), scene };
}

/** File path passed by the OS when the app starts from a file association. */
export function launchFilePath(): string | null {
  if (!isDesktop()) return null;
  const args = window.NL_ARGS ?? [];
  return args.find((arg) => /\.(owb|owblib)$/i.test(arg)) ?? null;
}

export async function saveScene(path: string, json: string): Promise<void> {
  await nl().filesystem.writeFile(path, json);
}

export async function chooseSavePath(suggestedName: string): Promise<string | null> {
  const path = await nl().os.showSaveDialog("Save drawing", {
    defaultPath: suggestedName,
    filters: FILTERS,
  });
  return path || null;
}

export async function writeBinaryFile(path: string, data: ArrayBuffer): Promise<void> {
  await nl().filesystem.writeBinaryFile(path, data);
}

export async function writeTextFile(path: string, data: string): Promise<void> {
  await nl().filesystem.writeFile(path, data);
}

export async function chooseExportPath(suggestedName: string, extension: "png" | "svg" | "pdf" | "pptx" | "docx"): Promise<string | null> {
  const path = await nl().os.showSaveDialog("Export drawing", {
    defaultPath: suggestedName,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  return path ? withExtension(path, extension) : null;
}

// ---- Browser fallback (dev preview only) ----

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadBlob(blob: Blob, name: string): void {
  download(blob, name);
}

function openSceneInBrowser(): Promise<OpenedScene | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".owb";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        resolve({ path: null, name: file.name, scene: parseScene(await file.text()) });
      } catch (error) {
        reject(error);
      }
    };
    input.click();
  });
}
