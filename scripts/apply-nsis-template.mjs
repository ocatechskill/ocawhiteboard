import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Ensure the NSIS builder plugin is installed. (This is an ES module, so
// check the package on disk instead of using CommonJS require.resolve.)
const builderPackage = resolve(root, "node_modules/@neutralinojs-contrib/builder/package.json");
if (!existsSync(builderPackage)) {
  console.log("Installing @neutralinojs-contrib/builder...");
  execSync("npm install @neutralinojs-contrib/builder --save-dev", { stdio: "inherit" });
}

// Locate the bundled template and replace our version over it.
const candidates = [
  "node_modules/@neutralinojs/neu/node_modules/@neutralinojs-contrib/builder/templates/nsis/installer.nsi",
  "node_modules/@neutralinojs-contrib/builder/templates/nsis/installer.nsi",
].map((p) => resolve(root, p));

const source = resolve(root, "templates/installer.nsi");
if (!existsSync(source)) {
  console.error("templates/installer.nsi not found.");
  process.exit(1);
}

// If template not found in node_modules, try to install and retry.
let target = candidates.find((p) => existsSync(p));
if (!target) {
  // Try installing the contrib package and look again.
  console.log("Template not found; installing package and retrying...");
  execSync("npm install @neutralinojs-contrib/builder --save-dev", { stdio: "inherit" });
  const newCandidates = [
    "node_modules/@neutralinojs/neu/node_modules/@neutralinojs-contrib/builder/templates/nsis/installer.nsi",
    "node_modules/@neutralinojs-contrib/builder/templates/nsis/installer.nsi",
  ].map((p) => resolve(root, p));
  target = newCandidates.find((p) => existsSync(p));
}
if (!target) {
  console.error("NSIS builder template not found. Run npm install first.");
  process.exit(1);
}

// Read the Neutralino version and format it for NSIS.
const config = JSON.parse(readFileSync(resolve(root, "neutralino.config.json"), "utf8"));
const version = String(config.version || "0.0.0").trim();
const parts = version.replace(/^v/i, "").split(/[.-]/).slice(0, 4);
while (parts.length < 4) parts.push("0");
const versionNum = parts.map((part) => Number.parseInt(part, 10) || 0).join(".");

// Apply version strings to the template.
const template = readFileSync(source, "utf8")
  .replaceAll("{{APP_VERSION}}", version)
  .replaceAll("{{APP_VERSION_NUM}}", versionNum);
writeFileSync(target, template);
console.log(`Applied NSIS installer template: ${target} (version ${version})`);