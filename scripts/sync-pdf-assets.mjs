// Copies the PDF.js worker, character maps and standard fonts into
// public/assets/pdf so PDF import renders fully offline from disk.
// Runs after sync-excalidraw-assets.mjs, which recreates public/assets.
import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const source = resolve(root, "node_modules/pdfjs-dist");
const target = resolve(root, "public/assets/pdf");

if (!existsSync(source)) {
  console.log("pdfjs-dist not installed; skipping PDF asset sync.");
  process.exit(0);
}

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

// Workers are ES modules; the app points GlobalWorkerOptions at them.
// v6 splits parsing (worker) and rendering (renderer) into separate files.
await cp(resolve(source, "build/pdf.worker.min.mjs"), resolve(target, "pdf.worker.min.mjs"));
await cp(resolve(source, "build/pdf.renderer.min.mjs"), resolve(target, "pdf.renderer.min.mjs"));

// Character maps let PDF.js render CJK and other multi-byte encoded documents.
await cp(resolve(source, "cmaps"), resolve(target, "cmaps"), { recursive: true });

// Standard fonts cover documents that reference base-14 fonts without embedding.
await cp(resolve(source, "standard_fonts"), resolve(target, "standard_fonts"), { recursive: true });

console.log(`Synced PDF.js assets into ${target}`);