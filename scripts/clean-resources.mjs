import { rmSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Copy Neutralino client library that neu expects.
const src = resolve(root, "public/js/neutralino.js");
const dst = resolve(root, "resources/js/neutralino.js");
mkdirSync(resolve(root, "resources/js"), { recursive: true });
copyFileSync(src, dst);
console.log("Restored neutralino.js into resources/js");

// Remove old build output.
for (const entry of ["resources/assets", "resources/icons", "resources/index.html"]) {
  rmSync(resolve(root, entry), { recursive: true, force: true });
}
console.log("Cleaned old resources build output");