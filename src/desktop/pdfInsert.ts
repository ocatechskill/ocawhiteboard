/**
 * Places rendered PDF pages onto the Excalidraw scene as image elements,
 * optionally wrapped one-per-frame so Presentation Mode and the frame-based
 * exports treat each page as a slide.
 */

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { PdfPageImage } from "./pdf";

export type PdfInsertOptions = {
  /** Wrap every page in its own named frame. */
  useFrames: boolean;
  /** Source file name, used for frame naming. */
  fileName: string;
};

/** Widest a page is allowed to become on the canvas, in px. */
const MAX_PAGE_WIDTH = 900;
/** Vertical gap between consecutive pages, in px. */
const PAGE_GAP = 80;
/** Padding between a frame edge and its page image, in px. */
const FRAME_PADDING = 24;
/** Gap kept below existing content when choosing the insert position. */
const START_MARGIN = 120;

function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Base name of the source file without its extension, for frame titles. */
export function pdfBaseName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim();
  return base || "PDF";
}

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
 * Append the rendered PDF pages to the current scene and scroll to them.
 * Returns the number of pages inserted. Existing elements are preserved:
 * updateScene replaces the whole set, so the new elements are appended to a
 * copy of the current ones.
 */
export function insertPdfPages(
  api: ExcalidrawImperativeAPI,
  pages: PdfPageImage[],
  options: PdfInsertOptions,
): number {
  const existing = api.getSceneElements() as unknown as Record<string, unknown>[];
  const bounds = contentBounds(existing);

  // Stack pages vertically below the existing content, aligned to its left edge.
  let x = bounds ? bounds.minX : 100;
  let y = bounds ? bounds.maxY + START_MARGIN : 100;

  const base = pdfBaseName(options.fileName);
  const now = Date.now();

  const newElements: Record<string, unknown>[] = [];
  const files: { id: string; mimeType: string; dataURL: string; created: number }[] = [];

  pages.forEach((page: PdfPageImage, index: number) => {
    // Scale large pages down so a wide scan does not dwarf the canvas.
    const scale = Math.min(1, MAX_PAGE_WIDTH / Math.max(1, page.width));
    const width = Math.max(1, Math.round(page.width * scale));
    const height = Math.max(1, Math.round(page.height * scale));

    const fileId = genId();
    files.push({
      id: fileId,
      mimeType: "image/png",
      dataURL: page.dataUrl,
      created: now,
    });

    const frameId = options.useFrames ? genId() : null;

    if (frameId) {
      newElements.push({
        id: frameId,
        type: "frame",
        name: `${base} p.${page.pageNumber}`,
        x: x - FRAME_PADDING,
        y: y - FRAME_PADDING,
        width: width + FRAME_PADDING * 2,
        height: height + FRAME_PADDING * 2,
        angle: 0,
        strokeColor: "#2563eb",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 2,
        strokeStyle: "solid",
        roughness: 1,
        opacity: 100,
        roundness: null,
        seed: now + index,
        version: 1,
        versionNonce: genId(),
        groupIds: [],
        frameId: null,
        boundElements: [],
        updated: now,
        link: null,
        locked: false,
        isDeleted: false,
      });
    }

    newElements.push({
      id: genId(),
      type: "image",
      x,
      y,
      width,
      height,
      angle: 0,
      strokeColor: "#000000",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      roundness: null,
      seed: now + index + 1,
      version: 1,
      versionNonce: genId(),
      groupIds: [],
      frameId,
      boundElements: [],
      updated: now,
      link: null,
      locked: false,
      isDeleted: false,
      fileId,
      status: "saved",
      scale: [1, 1],
      crop: null,
    });

    y += height + PAGE_GAP;
  });

  if (files.length > 0) {
    api.addFiles(files as never);
  }
  api.updateScene({ elements: [...existing, ...newElements] as never });
  api.scrollToContent(newElements as never, { animate: true });

  return pages.length;
}