/**
 * Pure frame-geometry helpers shared by the export pipelines. Kept free of
 * Excalidraw imports so the logic can be unit-tested under Node (same
 * pattern as pdfPage.ts and docxLayout.ts).
 */

export type FrameBounds = { x: number; y: number; width: number; height: number };

type FrameCandidate = {
  type: string;
  isDeleted?: boolean;
  x: number;
  y: number;
  width?: number;
  height?: number;
};

/**
 * Elements whose bounding box overlaps the frame. Elements straddling the
 * frame edge are included rather than dropped, so nothing is silently lost;
 * the exported image grows slightly instead of clipping content away.
 */
export function elementsInFrame<T extends FrameCandidate>(
  elements: readonly T[],
  frame: FrameBounds,
): T[] {
  return elements.filter((el) => {
    if (el.type === "frame" || el.isDeleted) return false;
    const w = el.width ?? 0;
    const h = el.height ?? 0;
    return (
      el.x < frame.x + frame.width &&
      el.x + w > frame.x &&
      el.y < frame.y + frame.height &&
      el.y + h > frame.y
    );
  });
}