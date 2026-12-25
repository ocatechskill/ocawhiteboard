/**
 * Builds release notes for the tag workflow from git history and the staged
 * `release/` assets. Commits are listed since the previous tag; the release
 * assets table is generated from the files that will be uploaded.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_REPO = "ocatechskill/ocawhiteboard";
const MAX_COMMITS_WITHOUT_PREVIOUS_TAG = 50;

/** Human-readable platform label for a release asset file name. */
export function platformLabel(fileName) {
  if (/\.exe$/i.test(fileName)) return "Windows installer";
  if (/\.deb$/i.test(fileName)) return "Debian / Ubuntu package";
  if (/\.AppImage$/i.test(fileName)) return "Linux AppImage";
  return "Asset";
}

/** Format the markdown body for a GitHub release. */
export function formatReleaseNotes({ tag, commits, files, repo = DEFAULT_REPO }) {
  const assets = files.filter((file) => file !== "SHA256SUMS.txt").sort();
  const lines = ["## What's changed", ""];

  if (commits.length === 0) {
    lines.push("- No commit summary available.");
  } else {
    for (const commit of commits) {
      lines.push(`- ${commit.subject} (\`${commit.hash}\`)`);
    }
  }

  lines.push("", "## Downloads", "");
  if (assets.length === 0) {
    lines.push("No build assets were attached.");
  } else {
    lines.push("| Platform | File |", "| --- | --- |");
    for (const file of assets) {
      lines.push(`| ${platformLabel(file)} | \`${file}\` |`);
    }
  }

  lines.push(
    "",
    `SHA-256 checksums are attached as \`SHA256SUMS.txt\` on the [release page](https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}).`,
    "",
  );
  return lines.join("\n");
}

function git(cwd, args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

function resolveTarget(cwd, tag) {
  try {
    git(cwd, ["rev-parse", "--verify", `${tag}^{commit}`]);
    return tag;
  } catch {
    return "HEAD";
  }
}

function previousTag(cwd, target) {
  try {
    return git(cwd, ["describe", "--tags", "--abbrev=0", `${target}^`]) || null;
  } catch {
    return null;
  }
}

/** Collect commit subjects from the previous tag up to `tag`. */
export function collectCommits(cwd, tag) {
  const target = resolveTarget(cwd, tag);
  const previous = previousTag(cwd, target);
  const args = ["log", "--no-merges", "--pretty=format:%h%x00%s"];
  if (previous) {
    args.push(`${previous}..${target}`);
  } else {
    args.push("-n", String(MAX_COMMITS_WITHOUT_PREVIOUS_TAG), target);
  }

  let output = "";
  try {
    output = git(cwd, args);
  } catch {
    return [];
  }
  if (!output) return [];
  return output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash, ...rest] = line.split("\0");
      return { hash, subject: rest.join("\0") };
    });
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const tag = process.argv[2] || process.env.GITHUB_REF_NAME;
  if (!tag) {
    console.error("Usage: node scripts/release-notes.mjs <tag> [output-file]");
    process.exit(1);
  }
  const output = process.argv[3] || "release-notes.md";
  const cwd = process.cwd();
  const releaseDir = path.join(cwd, "release");
  const files = fs.existsSync(releaseDir) ? fs.readdirSync(releaseDir) : [];
  const commits = collectCommits(cwd, tag);
  const notes = formatReleaseNotes({
    tag,
    commits,
    files,
    repo: process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
  });
  fs.writeFileSync(output, notes);
  console.log(
    `Wrote ${output}: ${commits.length} commits, ${files.filter((file) => file !== "SHA256SUMS.txt").length} assets`,
  );
}
