import { nl, getAppVersion, isDesktop } from "./env";
import { dataDir } from "./session";

export type UpdateCheck =
  | {
      status: "update";
      version: string;
      url: string;
      downloadUrl?: string;
      /** Expected SHA-256 of the installer (lowercase hex), when GitHub reports it. */
      digest?: string;
      /** Installer size in bytes, when GitHub reports it. */
      size?: number;
    }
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
  digest?: unknown;
  size?: unknown;
};

type ReleaseInfo = {
  tag_name?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
};

/** Accept GitHub's `sha256:...` digest and return bare lowercase hex, or undefined. */
export function normalizeDigest(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const hex = value.replace(/^sha256:/i, "").trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(hex) ? hex : undefined;
}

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
    let digest: string | undefined;
    let size: number | undefined;
    if (Array.isArray(release.assets)) {
      for (const asset of release.assets as ReleaseAsset[]) {
        const name = typeof asset.name === "string" ? asset.name : "";
        const url = typeof asset.browser_download_url === "string" ? asset.browser_download_url : "";
        if (url && /\.exe$/i.test(name)) {
          downloadUrl = url;
          digest = normalizeDigest(asset.digest);
          if (typeof asset.size === "number" && Number.isFinite(asset.size) && asset.size > 0) {
            size = asset.size;
          }
          break;
        }
      }
    }
    return {
      status: "update",
      version: rawVersion,
      url: release.html_url,
      downloadUrl,
      ...(digest ? { digest } : {}),
      ...(size ? { size } : {}),
    };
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

/** SHA-256 of raw bytes as lowercase hex, or null when Web Crypto is unavailable. */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

export type DownloadedFile = { path: string; sha256: string | null };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Quote a value for the shell, or return null when it cannot be made safe. */
function shellQuote(value: string): string | null {
  if (/["\r\n]/.test(value)) return null;
  return `"${value}"`;
}

/** Only download installers from this repository's GitHub release path. */
function isTrustedReleaseUrl(url: string): boolean {
  return /^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/releases\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(
    url,
  );
}

async function hasCurl(): Promise<boolean> {
  try {
    const result = await nl().os.execCommand("curl --version");
    return result.exitCode === 0;
  } catch {
    return false;
  }
}

/**
 * Download with the system curl. The webview applies CORS to fetch(), and
 * GitHub's release redirects do not send CORS headers, so fetch cannot read
 * release assets. A native command bypasses that restriction.
 */
async function downloadWithCurl(
  url: string,
  destPath: string,
  onProgress: (received: number, total: number) => void,
  size: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const quotedPath = shellQuote(destPath);
  const quotedUrl = shellQuote(url);
  if (!quotedPath || !quotedUrl || !isTrustedReleaseUrl(url)) return false;
  if (!(await hasCurl())) return false;

  const command = `curl -fL --retry 3 --connect-timeout 20 --silent --show-error -o ${quotedPath} ${quotedUrl}`;
  try {
    await nl().os.execCommand(command, { background: true });
  } catch {
    return false;
  }

  const startedAt = Date.now();
  const timeoutMs = 5 * 60 * 1000;
  let lastSize = -1;
  let stableTicks = 0;
  let sawFile = false;

  for (;;) {
    await sleep(500);
    if (signal?.aborted) return false;

    let current = 0;
    let isFile = false;
    try {
      const stats = await nl().filesystem.getStats(destPath);
      current = stats.size;
      isFile = stats.isFile;
    } catch {
      /* the file may not exist yet */
    }

    if (isFile) sawFile = true;
    if (current > 0) onProgress(current, size || current);

    if (size > 0) {
      // Confirm one extra tick so curl has finished flushing.
      if (current >= size && current === lastSize) return true;
    } else if (current > 0 && current === lastSize) {
      stableTicks += 1;
      if (stableTicks >= 4) return true;
    } else {
      stableTicks = 0;
    }
    lastSize = current;

    const elapsed = Date.now() - startedAt;
    if (elapsed > timeoutMs) return false;
    if (!sawFile && elapsed > 30000) return false;
  }
}

/** Browser/dev fallback: fetch the file into memory. Subject to CORS. */
export async function downloadFileWithProgress(
  url: string,
  destDir: string,
  fileName: string,
  onProgress: (received: number, total: number) => void,
  signal?: AbortSignal,
): Promise<DownloadedFile | null> {
  try {
    const response = await fetch(url, {
      signal,
      headers: { Accept: "application/octet-stream" },
    });
    if (!response.ok) return null;
    const total = Number(response.headers.get("content-length") ?? 0);
    const reader = response.body?.getReader();
    const fullPath = `${destDir.replace(/[\\/]+$/, "")}/${fileName}`;
    if (!reader) {
      const buffer = await response.arrayBuffer();
      await nl().filesystem.writeBinaryFile(fullPath, buffer);
      onProgress(buffer.byteLength, total || buffer.byteLength);
      return { path: fullPath, sha256: await sha256Hex(buffer) };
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
    // writeBinaryFile expects ArrayBuffer
    const buffer = combined.buffer as ArrayBuffer;
    await nl().filesystem.writeBinaryFile(fullPath, buffer);
    return { path: fullPath, sha256: await sha256Hex(buffer) };
  } catch {
    return null;
  }
}

/** Start the NSIS installer that was saved to a data-dir path. Assumes admin elevation prompt will fire. */
export async function startInstaller(installerPath: string): Promise<boolean> {
  try {
    await nl().os.open(installerPath);
    return true;
  } catch {
    try {
      await nl().os.execCommand(installerPath, { background: true });
      return true;
    } catch {
      return false;
    }
  }
}

export type UpdateInstallResult =
  | { status: "started" }
  | { status: "failed"; reason: "no-download" | "download" | "checksum" | "launch" };

/** Download the new release, verify its checksum, and start the installer. */
export async function downloadAndStartUpdate(
  update: Extract<UpdateCheck, { status: "update" }>,
  onProgress: (received: number, total: number) => void,
  signal?: AbortSignal,
): Promise<UpdateInstallResult> {
  const downloadUrl = update.downloadUrl;
  if (!downloadUrl) return { status: "failed", reason: "no-download" };

  let destDir: string;
  try {
    destDir = await dataDir();
  } catch {
    return { status: "failed", reason: "download" };
  }

  const fileName = `ocawhiteboard-${update.version}-setup.exe`;
  const destPath = `${destDir.replace(/[\\/]+$/, "")}/${fileName}`;

  let downloaded: DownloadedFile | null = null;
  if (isDesktop()) {
    const ok = await downloadWithCurl(downloadUrl, destPath, onProgress, update.size ?? 0, signal);
    if (ok) {
      let sha256: string | null = null;
      try {
        const bytes = await nl().filesystem.readBinaryFile(destPath);
        sha256 = await sha256Hex(bytes);
      } catch {
        sha256 = null;
      }
      downloaded = { path: destPath, sha256 };
    }
  }
  if (!downloaded && !signal?.aborted) {
    downloaded = await downloadFileWithProgress(downloadUrl, destDir, fileName, onProgress, signal);
  }
  if (!downloaded) return { status: "failed", reason: "download" };

  // Verify before running anything elevated. Fail closed when a digest is
  // published but the download cannot be hashed.
  if (update.digest && downloaded.sha256 !== update.digest) {
    try {
      await nl().filesystem.remove(downloaded.path);
    } catch {
      /* best effort cleanup */
    }
    return { status: "failed", reason: "checksum" };
  }

  const started = await startInstaller(downloaded.path);
  return started ? { status: "started" } : { status: "failed", reason: "launch" };
}
