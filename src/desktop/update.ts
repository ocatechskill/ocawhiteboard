import { nl, getAppVersion } from "./env";
import { dataDir } from "./session";

export type UpdateCheck =
  | { status: "update"; version: string; url: string; downloadUrl?: string }
  | { status: "current"; version: string }
  | { status: "error"; reason?: "rate-limit" };

const RELEASES_API = "https://api.github.com/repos/ocatechskill/ocawhiteboard/releases/latest";
const RELEASE_CACHE_KEY = "ocawhiteboard.latestRelease.v1";
/** Reuse a recent result instead of calling the API on every check. */
const CACHE_TTL_MS = 60 * 60 * 1000;
/** Keep serving a cached result while GitHub is rate-limiting or offline. */
const STALE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

type ReleaseCache = {
  etag: string | null;
  release: ReleaseInfo;
  checkedAt: number;
};

function readReleaseCache(): ReleaseCache | null {
  try {
    const raw = window.localStorage.getItem(RELEASE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReleaseCache;
    if (!parsed?.release || typeof parsed.checkedAt !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeReleaseCache(cache: ReleaseCache): void {
  try {
    window.localStorage.setItem(RELEASE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* storage can be unavailable; caching is best-effort */
  }
}

/** Use a recent cached result when GitHub is unavailable or rate-limiting. */
function cachedOrError(
  cache: ReleaseCache | null,
  current: string,
  reason?: "rate-limit",
): UpdateCheck {
  if (cache && Date.now() - cache.checkedAt < STALE_CACHE_TTL_MS) {
    return parseRelease(cache.release, current);
  }
  return reason ? { status: "error", reason } : { status: "error" };
}

/** Ask GitHub for the latest release. Network errors return status "error". */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const current = await getAppVersion();
  const cache = readReleaseCache();
  const now = Date.now();

  // Serve a recent result without touching the API. This keeps repeated
  // "Check for updates" clicks from burning the unauthenticated hourly quota.
  if (cache && now - cache.checkedAt < CACHE_TTL_MS) {
    return parseRelease(cache.release, current);
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
      // A 304 revalidation does not count against the GitHub rate limit.
      if (cache?.etag) headers["If-None-Match"] = cache.etag;

      const response = await fetch(RELEASES_API, { headers, signal: controller.signal });

      if (response.status === 304) {
        if (!cache) return { status: "error" };
        writeReleaseCache({ ...cache, checkedAt: now });
        return parseRelease(cache.release, current);
      }

      if (!response.ok) {
        const rateLimited =
          response.status === 429 ||
          (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
        return cachedOrError(cache, current, rateLimited ? "rate-limit" : undefined);
      }

      const data = (await response.json()) as ReleaseInfo;
      writeReleaseCache({ etag: response.headers.get("etag"), release: data, checkedAt: now });
      return parseRelease(data, current);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return cachedOrError(cache, current);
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
