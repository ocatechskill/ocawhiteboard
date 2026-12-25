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

export type ReleasePlatform = "windows" | "linux" | "other";

/** Map a browser/desktop user agent to the release platform we can update. */
export function detectPlatform(userAgent: string): ReleasePlatform {
  if (/windows/i.test(userAgent)) return "windows";
  if (/linux/i.test(userAgent) && !/android/i.test(userAgent)) return "linux";
  if (/mac\s?os|macintosh|darwin/i.test(userAgent)) return "other";
  return "other";
}

/** Explain the available update paths for the current platform. */
export function updatePromptMessage(
  version: string,
  current: string,
  platform: ReleasePlatform,
  canInstall: boolean,
): string {
  const lead = `ocawhiteboard ${version} is available. You have ${current}.`;
  if (canInstall) {
    return `${lead}

Download and install it now, or open the release page?`;
  }
  if (platform === "windows") {
    return `${lead}

This release doesn't include a Windows installer with a published SHA-256 checksum, so it can't be installed automatically. Open the release page to download it yourself?`;
  }
  if (platform === "linux") {
    return `${lead}

Automatic install is only available for Windows builds. Open the release page to download the Linux package?`;
  }
  return `${lead}

Automatic install isn't available on this platform. Open the release page to download the right package?`;
}

/** Whether an asset name is an auto-installable installer for this platform. */
function isInstallerAsset(name: string, platform: ReleasePlatform): boolean {
  // The auto-updater only runs verified Windows installers. Linux builds get
  // the release page instead of executing a mismatched binary.
  return platform === "windows" && /\.exe$/i.test(name);
}

/** Parse the latest GitHub release JSON into a check result. */
export function parseRelease(
  release: ReleaseInfo,
  current: string,
  platform: ReleasePlatform = "windows",
): UpdateCheck {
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
        const assetDigest = normalizeDigest(asset.digest);
        // Only offer auto-install when a valid checksum is published. Asset
        // digests are what make the auto-updater verify before running an
        // elevated installer, so never fall back to an unverified download.
        if (url && isInstallerAsset(name, platform) && assetDigest) {
          downloadUrl = url;
          digest = assetDigest;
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
  platform: ReleasePlatform,
  reason?: "rate-limit",
): UpdateCheck {
  if (cache && Date.now() - cache.checkedAt < STALE_CACHE_TTL_MS) {
    return parseRelease(cache.release, current, platform);
  }
  return reason ? { status: "error", reason } : { status: "error" };
}

/** Ask GitHub for the latest release. Network errors return status "error". */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const current = await getAppVersion();
  const platform = detectPlatform(
    typeof navigator !== "undefined" ? navigator.userAgent : "",
  );
  const cache = readReleaseCache();
  const now = Date.now();

  // Serve a recent result without touching the API. This keeps repeated
  // "Check for updates" clicks from burning the unauthenticated hourly quota.
  if (cache && now - cache.checkedAt < CACHE_TTL_MS) {
    return parseRelease(cache.release, current, platform);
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
        return parseRelease(cache.release, current, platform);
      }

      if (!response.ok) {
        const rateLimited =
          response.status === 429 ||
          (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
        return cachedOrError(
          cache,
          current,
          platform,
          rateLimited ? "rate-limit" : undefined,
        );
      }

      const data = (await response.json()) as ReleaseInfo;
      writeReleaseCache({ etag: response.headers.get("etag"), release: data, checkedAt: now });
      return parseRelease(data, current, platform);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return cachedOrError(cache, current, platform);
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
async function killBackgroundPid(pid: number): Promise<void> {
  if (!Number.isFinite(pid) || pid <= 0) return;
  try {
    // Windows is the only platform with auto-install today; best-effort kill
    // the background curl without blocking the abort path.
    await nl().os.execCommand(`taskkill /PID ${Math.trunc(pid)} /T /F`);
  } catch {
    /* best-effort */
  }
}

/**
 * Download with the system curl into a unique temporary path. The caller
 * moves and verifies that path; if the download is aborted, the background
 * curl is killed and its unique partial file can never be mistaken for a
 * completed download by a later attempt.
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
  let pid = 0;
  try {
    const result = await nl().os.execCommand(command, { background: true });
    pid = typeof result?.pid === "number" ? result.pid : 0;
  } catch {
    return false;
  }

  let killed = false;
  const killOnce = () => {
    if (killed || !pid) return;
    killed = true;
    void killBackgroundPid(pid);
  };
  const onAbort = () => killOnce();
  signal?.addEventListener("abort", onAbort, { once: true });

  const startedAt = Date.now();
  const timeoutMs = 5 * 60 * 1000;
  let lastSize = -1;
  let stableTicks = 0;
  let sawFile = false;

  try {
    for (;;) {
      await sleep(500);
      if (signal?.aborted) {
        killOnce();
        return false;
      }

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
      if (elapsed > timeoutMs) {
        killOnce();
        return false;
      }
      if (!sawFile && elapsed > 30000) {
        killOnce();
        return false;
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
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
    // Fall back to a quoted direct execution (paths may contain spaces).
    const quoted = shellQuote(installerPath);
    if (!quoted) return false;
    try {
      await nl().os.execCommand(quoted, { background: true });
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
  // Fail closed: never run an installer we cannot verify.
  if (!update.digest) return { status: "failed", reason: "checksum" };

  let destDir: string;
  try {
    destDir = await dataDir();
  } catch {
    return { status: "failed", reason: "download" };
  }

  const baseDir = destDir.replace(/[\\/]+$/, "");
  const fileName = `ocawhiteboard-${update.version}-setup.exe`;
  const finalPath = `${baseDir}/${fileName}`;
  // Each attempt writes to its own temp path, so an aborted background curl
  // that lingers can never overwrite or be confused with a verified download.
  const attemptId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const curlPath = `${baseDir}/ocawhiteboard-${update.version}-${attemptId}.part`;

  const removeQuietly = async (path: string) => {
    try {
      await nl().filesystem.remove(path);
    } catch {
      /* nothing to clean up */
    }
  };

  let downloaded: DownloadedFile | null = null;
  if (isDesktop()) {
    const ok = await downloadWithCurl(downloadUrl, curlPath, onProgress, update.size ?? 0, signal);
    if (ok) {
      let sha256: string | null = null;
      try {
        const bytes = await nl().filesystem.readBinaryFile(curlPath);
        sha256 = await sha256Hex(bytes);
      } catch {
        sha256 = null;
      }
      downloaded = { path: curlPath, sha256 };
    }
  }
  if (!downloaded && !signal?.aborted) {
    downloaded = await downloadFileWithProgress(downloadUrl, destDir, fileName, onProgress, signal);
  }
  if (!downloaded || signal?.aborted) {
    await removeQuietly(curlPath);
    await removeQuietly(finalPath);
    return { status: "failed", reason: "download" };
  }

  // Verify before running anything elevated. Always require a matching digest.
  if (!update.digest || downloaded.sha256 !== update.digest) {
    await removeQuietly(downloaded.path);
    await removeQuietly(curlPath);
    return { status: "failed", reason: "checksum" };
  }

  // For the curl path, move the verified temp file to the final installer path.
  let launchPath = downloaded.path;
  if (downloaded.path === curlPath) {
    try {
      await removeQuietly(finalPath);
      await nl().filesystem.move(curlPath, finalPath);
      launchPath = finalPath;
    } catch {
      await removeQuietly(curlPath);
      return { status: "failed", reason: "download" };
    }
  }

  const started = await startInstaller(launchPath);
  return started ? { status: "started" } : { status: "failed", reason: "launch" };
}
