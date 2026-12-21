/**
 * PDF import: render PDF pages to PNG data URLs with PDF.js so the user can
 * annotate them on the Excalidraw canvas. The worker, character maps and
 * standard fonts are self-hosted under /assets/pdf/ (see
 * scripts/sync-pdf-assets.mjs), so nothing touches the network.
 */

import { isDesktop, nl } from "./env";

export type PdfPageImage = {
  /** 1-based page number in the source document. */
  pageNumber: number;
  /** PNG data URL of the rendered page. */
  dataUrl: string;
  /** Rendered size in pixels at the requested DPI. */
  width: number;
  height: number;
};

export type PdfPagesResult = {
  pages: PdfPageImage[];
  /** Total pages in the document. */
  numPages: number;
  /** Pages requested before clamping. */
  requested: number;
  /** True when the request was clamped to the page cap. */
  clamped: boolean;
};

export type PdfRenderOptions = {
  /** Rendering resolution; PDF base is 72 dpi. Default 150. */
  dpi?: number;
  /** 1-based page numbers to render. Default: every page. */
  pages?: number[];
  /** Soft cap on rendered pages. Default PDF_DEFAULT_MAX_PAGES. */
  maxPages?: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

export const PDF_DEFAULT_DPI = 150;
export const PDF_DEFAULT_MAX_PAGES = 50;
/** Hard cap so a huge document cannot exhaust the webview heap. */
export const PDF_MAX_PAGES = 100;
export const PDF_DPI_CHOICES = [72, 150, 300] as const;

export class PdfImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfImportError";
  }
}

/**
 * Parse a user page selection like "", "3", "2-5" or "1,3,7-9" into a sorted,
 * deduplicated list of 1-based page numbers. Empty input means all pages.
 */
export function parsePageSelection(
  input: string,
  numPages: number,
): { pages: number[] } | { error: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { pages: Array.from({ length: numPages }, (_, i) => i + 1) };
  }

  const selected = new Set<number>();
  for (const rawToken of trimmed.split(",")) {
    const token = rawToken.trim();
    if (!token) {
      return { error: "Empty page range. Use forms like 3, 2-5 or 1,3,7-9." };
    }
    const range = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!range) {
      return { error: `"${token}" is not a valid page or range.` };
    }
    const start = Number.parseInt(range[1], 10);
    const end = range[2] ? Number.parseInt(range[2], 10) : start;
    if (start < 1 || end < 1) {
      return { error: "Page numbers start at 1." };
    }
    if (start > numPages || end > numPages) {
      return { error: `This document has ${numPages} ${numPages === 1 ? "page" : "pages"}.` };
    }
    if (start > end) {
      return { error: `"${token}" runs backwards; write the smaller number first.` };
    }
    for (let page = start; page <= end; page += 1) {
      selected.add(page);
    }
  }

  return { pages: [...selected].sort((a, b) => a - b) };
}

/** Clamp a requested page list to the soft/hard caps. */
export function clampPageList(
  pages: number[],
  maxPages: number,
): { pages: number[]; clamped: boolean } {
  const cap = Math.min(Math.max(1, maxPages), PDF_MAX_PAGES);
  if (pages.length <= cap) {
    return { pages, clamped: false };
  }
  return { pages: pages.slice(0, cap), clamped: true };
}

/** Approximate rendered size in pixels for a page aspect at a given DPI. */
export function estimatedPageSize(
  pdfWidth: number,
  pdfHeight: number,
  dpi: number,
): { width: number; height: number } {
  const scale = dpi / 72;
  return {
    width: Math.max(1, Math.round(pdfWidth * scale)),
    height: Math.max(1, Math.round(pdfHeight * scale)),
  };
}

type PdfjsModule = typeof import("pdfjs-dist");

let pdfjsPromise: Promise<PdfjsModule> | null = null;

/** Lazily load PDF.js and point it at the self-hosted workers. */
async function loadPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/assets/pdf/pdf.worker.min.mjs";
      // v6 renders in a separate worker; without it rendering falls back to
      // the main thread, which still works but is slower.
      pdfjs.GlobalWorkerOptions.rendererSrc = "/assets/pdf/pdf.renderer.min.mjs";
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

/**
 * Document parameters shared by every getDocument call. In PDF.js v6 the cMap
 * and standard-font locations are per-document options, not worker globals.
 */
function documentParams(bytes: ArrayBuffer) {
  return {
    data: bytes.slice(0),
    cMapUrl: "/assets/pdf/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/assets/pdf/standard_fonts/",
  };
}

/**
 * Render the selected pages of a PDF to PNG data URLs.
 * Pages are rendered one at a time and each canvas is released afterwards to
 * keep memory bounded. Throws PdfImportError with a user-facing message.
 */
export async function loadPdfPages(
  bytes: ArrayBuffer,
  options: PdfRenderOptions = {},
): Promise<PdfPagesResult> {
  const dpi = options.dpi && options.dpi > 0 ? options.dpi : PDF_DEFAULT_DPI;
  const maxPages = options.maxPages ?? PDF_DEFAULT_MAX_PAGES;

  const pdfjs = await loadPdfjs();

  let doc: import("pdfjs-dist").PDFDocumentProxy;
  try {
    // PDF.js may detach the buffer it receives, so hand it a copy.
    doc = await pdfjs.getDocument(documentParams(bytes)).promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "PasswordException") {
      throw new PdfImportError("This PDF is password-protected. Remove the password and try again.");
    }
    if (name === "InvalidPDFException") {
      throw new PdfImportError("This file is not a valid PDF.");
    }
    throw new PdfImportError(
      error instanceof Error ? error.message : "The PDF could not be opened.",
    );
  }

  try {
    const numPages = doc.numPages;
    const requestedPages = options.pages ?? Array.from({ length: numPages }, (_, i) => i + 1);
    const validPages = requestedPages.filter((page) => page >= 1 && page <= numPages);
    if (validPages.length === 0) {
      throw new PdfImportError("No pages to import from the selected range.");
    }
    const { pages: pageList, clamped } = clampPageList(validPages, maxPages);

    const pages: PdfPageImage[] = [];
    for (let i = 0; i < pageList.length; i += 1) {
      if (options.signal?.aborted) {
        throw new DOMException("Import cancelled", "AbortError");
      }
      const pageNumber = pageList[i];
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: dpi / 72 });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) {
        throw new PdfImportError("The browser could not create a drawing surface.");
      }
      // White base so transparent PDFs export on white, not black.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);

      try {
        await page.render({ canvas, viewport }).promise;
      } finally {
        page.cleanup();
      }

      pages.push({
        pageNumber,
        dataUrl: canvas.toDataURL("image/png"),
        width: canvas.width,
        height: canvas.height,
      });

      // Release the canvas memory before the next page.
      canvas.width = 0;
      canvas.height = 0;

      options.onProgress?.(i + 1, pageList.length);
    }

    return { pages, numPages, requested: validPages.length, clamped };
  } finally {
    await doc.loadingTask.destroy().catch(() => undefined);
  }
}

export type PickedPdf = { name: string; bytes: ArrayBuffer };

/** Ask the user for a PDF: native dialog on desktop, file input in the browser. */
export async function pickPdfFile(): Promise<PickedPdf | null> {
  if (!isDesktop()) {
    return pickPdfInBrowser();
  }
  const paths = await nl().os.showOpenDialog("Open PDF", {
    filters: [{ name: "PDF document", extensions: ["pdf"] }],
  });
  const path = paths?.[0];
  if (!path) {
    return null;
  }
  const bytes = await nl().filesystem.readBinaryFile(path);
  const name = path.split(/[\\/]/).pop() ?? path;
  return { name, bytes };
}

function pickPdfInBrowser(): Promise<PickedPdf | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".pdf,application/pdf";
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

/** Quick page count for the import dialog, without rendering anything. */
export async function countPdfPages(bytes: ArrayBuffer): Promise<number> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument(documentParams(bytes)).promise;
  try {
    return doc.numPages;
  } finally {
    await doc.loadingTask.destroy().catch(() => undefined);
  }
}