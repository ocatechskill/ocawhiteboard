/**
 * Pure layout math for the DOCX export, kept free of Excalidraw and docx
 * imports so it can be unit-tested and reused (same pattern as pdfPage.ts).
 */

/** Letter landscape in twips (1/1440 of an inch): 11 x 8.5. */
export const DOCX_PAGE_WIDTH_TWIP = 15840;
export const DOCX_PAGE_HEIGHT_TWIP = 12240;
/** Half-inch margins leave more room for the page images. */
export const DOCX_MARGIN_TWIP = 720;
/** Usable content area in 96-dpi pixels, the unit ImageRun expects. */
export const DOCX_CONTENT_WIDTH_PX = 960;
export const DOCX_CONTENT_HEIGHT_PX = 720;
/** Vertical space reserved for a frame-name heading, in pixels. */
export const DOCX_HEADING_HEIGHT_PX = 56;

/**
 * Fit an image of (imgWidth x imgHeight) into a (boxWidth x boxHeight) box,
 * preserving the aspect ratio. Pure so it can be unit-tested.
 */
export function fitImageToBox(
  imgWidth: number,
  imgHeight: number,
  boxWidth: number,
  boxHeight: number,
): { width: number; height: number } {
  const w = Math.max(1, imgWidth);
  const h = Math.max(1, imgHeight);
  const bw = Math.max(1, boxWidth);
  const bh = Math.max(1, boxHeight);
  const scale = Math.min(bw / w, bh / h);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}