import { nl, getAppVersion } from "./env";
import { dataDir } from "./session";

export type UpdateCheck =
  | { status: "update"; version: string; url: string; downloadUrl?: string }
  | { status: "current"; version: string }
  | { status: "error" };

const RELEASES_API = "https://api.github.com/repos/ocatechskill/ocawhiteboard/releases/latest";

/** Compare dotted version strings. Returns 1 if a is newer, -1 if older, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const clean = (value: string) => value.trim().replace(/^v/i, "").split(/[.-]/);
  const left = clean(a);
  const right = clean(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const x = Number.parseInt(left[i] ?? "0", 10) || 0;
    const y = Number.parseInt(right[i] ?? "0", 10) || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

type ReleaseAsset = {
  name?: unknown;
  browser_download_url?: unknown;
};

type ReleaseInfo = {
  tag_name?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
};

/** Parse the latest GitHub release JSON into a check result. */
export function parseRelease(release: ReleaseInfo, current: string): UpdateCheck {
  const rawVersion =
    typeof release.tag_name === "string" ? release.tag_name.replace(/^v/i, "") : "";
  if (!rawVersion || typeof release.html_url !== "string") {
    return { status: "error" };
  }
  if (release.prerelease === true || release.draft === true) {
    return { status: "current", version: current };
  }
  if (compareVersions(rawVersion, current) > 0) {
    let downloadUrl: string | undefined;
    if (Array.isArray(release.assets)) {
      for (const asset of release.assets as ReleaseAsset[]) {
        const name = typeof asset.name === "string" ? asset.name : "";
        const url = typeof asset.browser_download_url === "string" ? asset.browser_download_url : "";
        if (url && /\.exe$/i.test(name)) {
          downloadUrl = url;
          break;
        }
      }
    }
    return { status: "update", version: rawVersion, url: release.html_url, downloadUrl };
  }
  return { status: "current", version: current };
}

/** Ask GitHub for the latest release. Network errors return status "error". */
export async function checkForUpdate(): Promise<UpdateCheck> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(RELEASES_API, {
        headers: { Accept: "application/vnd.github+json" },
        signal: controller.signal,
      });
      if (!response.ok) return { status: "error" };
      const data = (await response.json()) as ReleaseInfo;
      return parseRelease(data, await getAppVersion());
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return { status: "error" };
  }
}

/** Download a file from a URL and save it to a path. Runs progress callback per chunk. */
export async function downloadFileWithProgress(
  url: string,
  destDir: string,
  fileName: string,
  onProgress: (received: number, total: number) => void,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const response = await fetch(url, {
      signal,
      headers: { Accept: "application/octet-stream" },
    });
    if (!response.ok) return null;
    const total = Number(response.headers.get("content-length") ?? 0);
    const reader = response.body?.getReader();
    if (!reader) {
      const buffer = await response.arrayBuffer();
      const fullPath = `${destDir.replace(/[\\/]+$/, "")}/${fileName}`;
      await nl().filesystem.writeBinaryFile(fullPath, buffer);
      onProgress(buffer.byteLength, total || buffer.byteLength);
      return fullPath;
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        onProgress(received, total);
      }
    }
    const combined = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const fullPath = `${destDir.replace(/[\\/]+$/, "")}/${fileName}`;
    // writeBinaryFile expects ArrayBuffer
    await nl().filesystem.writeBinaryFile(fullPath, combined.buffer as ArrayBuffer);
    return fullPath;
  } catch {
    return null;
  }
}

/** Start the NSIS installer that was saved to a data-dir path. Assumes admin elevation prompt will fire. */
export async function startInstaller(installerPath: string): Promise<void> {
  try {
    await nl().os.open(installerPath);
  } catch {
    try {
      await nl().os.execCommand(installerPath, { background: true });
    } catch {
      /* Ignore; user can run manually */
    }
  }
}

/** Try to download the new release and start the installer. onProgress for UI. */
export async function downloadAndStartUpdate(
  update: Extract<UpdateCheck, { status: "update" }>,
  onProgress: (received: number, total: number) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  const downloadUrl = update.downloadUrl;
  if (!downloadUrl) return false;
  const fileName = `ocawhiteboard-${update.version}-setup.exe`;
  const destDir = await dataDir();
  const path = await downloadFileWithProgress(downloadUrl, destDir, fileName, onProgress, signal);
  if (!path) return false;
  await startInstaller(path);
  return true;
}
