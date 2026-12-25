/**
 * DOCX import: convert a Word document to Excalidraw elements.
 *
 * Pipeline: mammoth converts the .docx to HTML (images embedded as data
 * URLs), a thin DOMParser adapter turns the HTML into a plain node tree, and
 * pure walkers turn that tree into layout blocks and finally into Excalidraw
 * elements. The pure parts (htmlToBlocks, estimateTextHeight,
 * mimeFromDataUrl, blocksToElements) are unit-testable without a DOM; only
 * the adapters touch mammoth, DOMParser and createImageBitmap.
 */

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { isDesktop, nl } from "./env";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Minimal HTML node produced by the DOMParser adapter (or test stubs). */
export type HtmlNode = {
  /** Uppercase tag name; empty string for text nodes. */
  tagName: string;
  /** Raw text for text nodes; empty for element nodes. */
  text: string;
  children: HtmlNode[];
  attributes: Record<string, string>;
};

export type DocxBlock =
  | { kind: "text"; text: string; fontSize: number; indent: number; heading: boolean }
  | { kind: "image"; dataUrl: string; mime: string };

export type DocxImportResult = {
  /** Elements inserted into the scene. */
  count: number;
  /** Images skipped because their format is not supported on the canvas. */
  skippedImages: number;
};

export class DocxImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocxImportError";
  }
}

export type PickedDocx = { name: string; bytes: ArrayBuffer };

export type DocxImageSize = { width: number; height: number };

type DocxFile = { id: string; mimeType: string; dataURL: string; created: number };

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------

const TEXT_WIDTH = 800;
const MAX_IMAGE_WIDTH = 640;
const INDENT_STEP = 32;
const GAP_TEXT = 16;
const GAP_AFTER_HEADING = 24;
const GAP_AFTER_IMAGE = 24;
const START_MARGIN = 120;

const HEADING_SIZES: Record<string, number> = {
  H1: 36,
  H2: 28,
  H3: 24,
  H4: 20,
  H5: 18,
  H6: 18,
};

/** MIME types Excalidraw stores as image files. */
const SUPPORTED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jfif",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/svg+xml",
  "image/x-icon",
  "image/avif",
]);

/** Tags whose content flows inline inside a paragraph or list item. */
const INLINE_TAGS = new Set([
  "", "A", "STRONG", "EM", "B", "I", "U", "S", "STRIKE", "SPAN",
  "SUB", "SUP", "CODE", "SMALL", "MARK", "FONT", "ABBR", "Q",
]);

function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-testable)
// ---------------------------------------------------------------------------

/** Collapse HTML whitespace the way a renderer would: runs of spaces become
 *  one space, line breaks survive as single newlines, ends are trimmed. */
export function normalizeHtmlText(value: string): string {
  return value
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** Font size for a heading tag, or null when the tag is not a heading. */
export function headingFontSize(tagName: string): number | null {
  return HEADING_SIZES[tagName.toUpperCase()] ?? null;
}

/**
 * Estimate the rendered height of wrapped text. Excalidraw stores text
 * element height with the element, and the Virile face averages about
 * 0.52 x fontSize per character; the estimate is deliberately generous so
 * selection boxes never clip the text.
 */
export function estimateTextHeight(
  text: string,
  fontSize: number,
  width: number,
  lineHeight = 1.25,
): number {
  const charsPerLine = Math.max(8, Math.floor(width / (fontSize * 0.52)));
  let lines = 0;
  for (const paragraph of text.split("\n")) {
    lines += Math.max(1, Math.ceil(paragraph.length / charsPerLine));
  }
  return Math.max(
    Math.round(fontSize * lineHeight),
    Math.round(lines * fontSize * lineHeight) + 2,
  );
}

/** MIME type of a data URL when Excalidraw supports it, else null. */
export function mimeFromDataUrl(dataUrl: string): string | null {
  const match = dataUrl.match(/^data:([^;,]+)/i);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  return SUPPORTED_IMAGE_MIMES.has(mime) ? mime : null;
}

// ---------------------------------------------------------------------------
// HTML tree -> blocks (pure)
// ---------------------------------------------------------------------------

/** Text flowing inside inline tags; BR becomes a newline; nested block
 *  containers (UL/OL/TABLE/P/...) are skipped so callers can walk them
 *  separately with their own indentation. The `root` flag collects the
 *  inline content of a block element itself (H1, P, LI) rather than
 *  treating it as a nested container. */
function collectInlineText(node: HtmlNode, root = false): string {
  if (node.tagName === "") return node.text;
  const tag = node.tagName.toUpperCase();
  if (tag === "BR") return "\n";
  if (!root && !INLINE_TAGS.has(tag)) return "";
  return node.children.map((child) => collectInlineText(child)).join("");
}

function childElements(node: HtmlNode, tag: string): HtmlNode[] {
  return node.children.filter((c) => c.tagName.toUpperCase() === tag);
}

/**
 * Walk an HTML tree into layout blocks: headings, paragraphs, list items
 * (with numbering and nesting), table rows and embedded images. External
 * (non data-URL) images and unsupported formats are counted as skipped.
 */
export function htmlToBlocks(root: HtmlNode): {
  blocks: DocxBlock[];
  skippedImages: number;
} {
  const blocks: DocxBlock[] = [];
  let skippedImages = 0;

  type InlinePart =
    | { kind: "text"; text: string }
    | { kind: "image"; dataUrl: string; mime: string };

  /** Inline content of a block element in document order: text runs and
   *  embedded images, including images nested inside links/formatting. */
  function inlineParts(node: HtmlNode, root = false): InlinePart[] {
    if (node.tagName === "") return [{ kind: "text", text: node.text }];
    const tag = node.tagName.toUpperCase();
    if (tag === "BR") return [{ kind: "text", text: "\n" }];
    if (tag === "IMG") {
      const src = node.attributes["src"] ?? "";
      if (!src.startsWith("data:")) {
        // External (http...) images cannot be fetched offline.
        skippedImages += 1;
        return [];
      }
      const mime = mimeFromDataUrl(src);
      if (!mime) {
        skippedImages += 1;
        return [];
      }
      return [{ kind: "image", dataUrl: src, mime }];
    }
    if (!root && !INLINE_TAGS.has(tag)) return [];
    return node.children.flatMap((child) => inlineParts(child));
  }

  /** Emit inline parts as text blocks interleaved with image blocks. */
  function emitInline(
    parts: InlinePart[],
    fontSize: number,
    indent: number,
    heading: boolean,
    prefix = "",
  ): void {
    let buffer = "";
    let wroteText = false;
    const flush = () => {
      if (!buffer) return;
      const text = normalizeHtmlText(buffer);
      buffer = "";
      if (!text) return;
      blocks.push({
        kind: "text",
        text: (wroteText ? "" : prefix) + text,
        fontSize,
        indent,
        heading,
      });
      wroteText = true;
    };
    for (const part of parts) {
      if (part.kind === "text") {
        buffer += part.text;
        continue;
      }
      flush();
      blocks.push({ kind: "image", dataUrl: part.dataUrl, mime: part.mime });
    }
    flush();
  }

  /** Handle one UL/OL: bullet or numbered items, then nested lists deeper. */
  function handleList(listNode: HtmlNode, depth: number): void {
    const tag = listNode.tagName.toUpperCase();
    let index = 1;
    for (const li of childElements(listNode, "LI")) {
      const prefix = tag === "UL" ? "\u2022 " : `${index}. `;
      emitInline(inlineParts(li, true), 18, depth + 1, false, prefix);
      index += 1;
      // Nested lists inside this item get their own deeper blocks.
      for (const nested of li.children) {
        const nestedTag = nested.tagName.toUpperCase();
        if (nestedTag === "UL" || nestedTag === "OL") {
          handleList(nested, depth + 1);
        }
      }
    }
  }

  function walk(node: HtmlNode, depth: number): void {
    for (const child of node.children) {
      const tag = child.tagName.toUpperCase();
      if (tag === "") continue;

      const headingSize = headingFontSize(tag);
      if (headingSize !== null) {
        emitInline(inlineParts(child, true), headingSize, 0, true);
        continue;
      }

      switch (tag) {
        case "P": {
          emitInline(inlineParts(child, true), 18, depth, false);
          break;
        }
        case "UL":
        case "OL": {
          handleList(child, depth);
          break;
        }
        case "TABLE": {
          for (const tr of childElements(child, "TR")) {
            const cells = tr.children
              .filter((c) => {
                const t = c.tagName.toUpperCase();
                return t === "TD" || t === "TH";
              })
              .map((td) => normalizeHtmlText(collectInlineText(td, true)));
            const row = cells.join(" | ");
            if (row.replace(/\|/g, "").trim()) {
              blocks.push({ kind: "text", text: row, fontSize: 16, indent: depth, heading: false });
            }
          }
          break;
        }
        case "IMG": {
          const src = child.attributes["src"] ?? "";
          if (!src.startsWith("data:")) {
            // External (http...) images cannot be fetched offline.
            skippedImages += 1;
            break;
          }
          const mime = mimeFromDataUrl(src);
          if (mime) {
            blocks.push({ kind: "image", dataUrl: src, mime });
          } else {
            skippedImages += 1;
          }
          break;
        }
        case "HR":
          break;
        default:
          // DIV, SECTION, BODY, BLOCKQUOTE, ... recurse at the same depth.
          walk(child, depth);
      }
    }
  }

  walk(root, 0);
  return { blocks, skippedImages };
}

// ---------------------------------------------------------------------------
// Blocks -> Excalidraw elements (async only for image sizing)
// ---------------------------------------------------------------------------

export type BlocksToElementsOptions = {
  /** Injectable so tests never need createImageBitmap. */
  resolveImageSize?: (dataUrl: string) => Promise<DocxImageSize>;
  /** Layout origin; blocks are positioned relative to this point. */
  startX?: number;
  startY?: number;
  now?: number;
};

/** Decode a data URL to pixel dimensions in the browser. */
async function resolveImageSizeBrowser(dataUrl: string): Promise<DocxImageSize> {
  try {
    const mime = mimeFromDataUrl(dataUrl) ?? "image/png";
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
    return { width: bitmap.width, height: bitmap.height };
  } catch {
    // Undecodable image: show something rather than losing the block.
    return { width: 480, height: 360 };
  }
}

function makeTextElement(opts: {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  seed: number;
  updated: number;
}): Record<string, unknown> {
  return {
    id: opts.id,
    type: "text",
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    text: opts.text,
    fontSize: opts.fontSize,
    fontFamily: 1,
    textAlign: "left",
    verticalAlign: "top",
    baseline: opts.fontSize * 1.125,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    angle: 0,
    seed: opts.seed,
    version: 1,
    versionNonce: genId(),
    groupIds: [],
    frameId: null,
    boundElements: [],
    boundElementIds: null,
    updated: opts.updated,
    link: null,
    locked: false,
    isDeleted: false,
    containerId: null,
    originalText: opts.text,
    autoResize: true,
    lineHeight: 1.25,
  };
}

function makeImageElement(opts: {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fileId: string;
  seed: number;
  updated: number;
}): Record<string, unknown> {
  return {
    id: opts.id,
    type: "image",
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    angle: 0,
    strokeColor: "#000000",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: opts.seed,
    version: 1,
    versionNonce: genId(),
    groupIds: [],
    frameId: null,
    boundElements: [],
    boundElementIds: null,
    updated: opts.updated,
    link: null,
    locked: false,
    isDeleted: false,
    fileId: opts.fileId,
    status: "saved",
    scale: [1, 1],
    crop: null,
  };
}

/**
 * Turn layout blocks into Excalidraw elements stacked vertically from the
 * given origin. Text blocks become text elements; image blocks are sized via
 * the (injectable) resolver and registered as files for addFiles.
 */
export async function blocksToElements(
  blocks: DocxBlock[],
  options: BlocksToElementsOptions = {},
): Promise<{ elements: Record<string, unknown>[]; files: DocxFile[] }> {
  const resolveImageSize = options.resolveImageSize ?? resolveImageSizeBrowser;
  const startX = options.startX ?? 0;
  const startY = options.startY ?? 0;
  const now = options.now ?? Date.now();

  const elements: Record<string, unknown>[] = [];
  const files: DocxFile[] = [];
  let y = startY;

  for (const block of blocks) {
    if (block.kind === "text") {
      const height = estimateTextHeight(block.text, block.fontSize, TEXT_WIDTH);
      elements.push(
        makeTextElement({
          id: genId(),
          x: startX + block.indent * INDENT_STEP,
          y,
          width: TEXT_WIDTH,
          height,
          text: block.text,
          fontSize: block.fontSize,
          seed: now + elements.length,
          updated: now,
        }),
      );
      y += height + (block.heading ? GAP_AFTER_HEADING : GAP_TEXT);
    } else {
      const size = await resolveImageSize(block.dataUrl);
      const scale = Math.min(1, MAX_IMAGE_WIDTH / Math.max(1, size.width));
      const width = Math.max(1, Math.round(size.width * scale));
      const height = Math.max(1, Math.round(size.height * scale));
      const fileId = genId();
      files.push({ id: fileId, mimeType: block.mime, dataURL: block.dataUrl, created: now });
      elements.push(
        makeImageElement({
          id: genId(),
          x: startX,
          y,
          width,
          height,
          fileId,
          seed: now + elements.length,
          updated: now,
        }),
      );
      y += height + GAP_AFTER_IMAGE;
    }
  }

  return { elements, files };
}

// ---------------------------------------------------------------------------
// Scene insertion (app path)
// ---------------------------------------------------------------------------

type Bounds = { minX: number; maxX: number; minY: number; maxY: number } | null;

function contentBounds(elements: readonly Record<string, unknown>[]): Bounds {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let found = false;
  for (const el of elements) {
    if (el.isDeleted) continue;
    const x = Number(el.x);
    const y = Number(el.y);
    const w = Number(el.width) || 0;
    const h = Number(el.height) || 0;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    found = true;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + w);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y + h);
  }
  return found ? { minX, maxX, minY, maxY } : null;
}

/**
 * Append converted elements to the current scene below existing content.
 * updateScene replaces the whole set, so the new elements are appended to a
 * copy of the current ones. Returns the number of elements inserted.
 */
export function insertDocxElements(
  api: ExcalidrawImperativeAPI,
  elements: Record<string, unknown>[],
  files: DocxFile[],
): number {
  const existing = api.getSceneElements() as unknown as Record<string, unknown>[];
  const bounds = contentBounds(existing);
  const startX = bounds ? bounds.minX : 100;
  const startY = bounds ? bounds.maxY + START_MARGIN : 100;

  // blocksToElements laid out from (0,0); shift to the insertion point.
  const shifted = elements.map((el) => ({
    ...el,
    x: Number(el.x) + startX,
    y: Number(el.y) + startY,
  }));

  if (files.length > 0) {
    api.addFiles(files as never);
  }
  api.updateScene({ elements: [...existing, ...shifted] as never });
  api.scrollToContent(shifted as never, { animate: true });

  return shifted.length;
}

// ---------------------------------------------------------------------------
// Adapters (browser only)
// ---------------------------------------------------------------------------

/** Convert a .docx ArrayBuffer to HTML with mammoth (lazy-loaded). */
export async function convertDocxToHtml(bytes: ArrayBuffer): Promise<string> {
  // mammoth ships as CommonJS with an ESM type surface; depending on the
  // bundler interop the converter may live on the namespace or on .default.
  const mod = (await import("mammoth")) as unknown as {
    convertToHtml?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
    default?: {
      convertToHtml?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
    };
  };
  const convert = mod.convertToHtml ?? mod.default?.convertToHtml;
  if (!convert) {
    throw new DocxImportError("The Word import component failed to load.");
  }
  try {
    // mammoth may detach the buffer, so hand it a copy.
    const result = await convert({ arrayBuffer: bytes.slice(0) });
    return result.value;
  } catch {
    throw new DocxImportError(
      "This file is not a valid Word document (.docx). It may be corrupt or password-protected.",
    );
  }
}

/** Parse HTML into the plain node tree the walkers expect. */
export function parseHtmlWithDomParser(html: string): HtmlNode {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return toNode(doc.body);

  function toNode(el: Element): HtmlNode {
    const attributes: Record<string, string> = {};
    for (const attr of Array.from(el.attributes)) {
      attributes[attr.name] = attr.value;
    }
    const children: HtmlNode[] = [];
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) {
        children.push(toNode(child as Element));
      } else if (child.nodeType === 3) {
        children.push({ tagName: "", text: (child as Text).data, children: [], attributes: {} });
      }
    }
    return { tagName: el.tagName.toUpperCase(), text: "", children, attributes };
  }
}

/** Ask the user for a .docx: native dialog on desktop, file input in browser. */
export async function pickDocxFile(): Promise<PickedDocx | null> {
  if (!isDesktop()) {
    return pickDocxInBrowser();
  }
  const paths = await nl().os.showOpenDialog("Open DOCX", {
    filters: [{ name: "Word document", extensions: ["docx"] }],
  });
  const path = paths?.[0];
  if (!path) {
    return null;
  }
  const bytes = await nl().filesystem.readBinaryFile(path);
  const name = path.split(/[\\/]/).pop() ?? path;
  return { name, bytes };
}

function pickDocxInBrowser(): Promise<PickedDocx | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        resolve({ name: file.name, bytes: await file.arrayBuffer() });
      } catch (error) {
        reject(error);
      }
    };
    input.click();
  });
}

// ---------------------------------------------------------------------------
// Full pipeline
// ---------------------------------------------------------------------------

/**
 * Convert a .docx and insert it below the current scene content.
 * Returns the number of elements inserted and images skipped.
 */
export async function importDocxBytes(
  bytes: ArrayBuffer,
  api: ExcalidrawImperativeAPI,
): Promise<DocxImportResult> {
  const html = await convertDocxToHtml(bytes);
  const root = parseHtmlWithDomParser(html);
  const { blocks, skippedImages } = htmlToBlocks(root);

  if (blocks.length === 0) {
    throw new DocxImportError("That document has no content to import.");
  }

  const { elements, files } = await blocksToElements(blocks);
  const count = insertDocxElements(api, elements, files);
  return { count, skippedImages };
}