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

// ---------------------------------------------------------------------------
// Frame ordering
// ---------------------------------------------------------------------------

type FrameOrderCandidate = {
  x: number;
  y: number;
  customData?: Record<string, unknown> | null;
};

/** Explicit slide order stored on frame.customData by the frame sidebar. */
export const FRAME_ORDER_KEY = "ocawFrameOrder";

export function frameOrderOf(frame: FrameOrderCandidate): number | null {
  const value = frame.customData?.[FRAME_ORDER_KEY];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Sort frames for slides/export. Frames with an explicit sidebar order sort by
 * that order; legacy frames without one keep the old top-to-bottom,
 * left-to-right geometry order. The fallback keeps exports backwards
 * compatible for scenes created before explicit ordering existed.
 */
export function compareFrames(a: FrameOrderCandidate, b: FrameOrderCandidate): number {
  const ao = frameOrderOf(a);
  const bo = frameOrderOf(b);
  if (ao !== null && bo !== null) {
    if (ao !== bo) return ao - bo;
  } else if (ao !== null) {
    return -1;
  } else if (bo !== null) {
    return 1;
  }
  const dy = a.y - b.y;
  if (Math.abs(dy) > 10) return dy;
  return a.x - b.x;
}

export function sortFrames<T extends FrameOrderCandidate>(frames: readonly T[]): T[] {
  return [...frames].sort(compareFrames);
}

// ---------------------------------------------------------------------------
// Frame element operations
// ---------------------------------------------------------------------------

type FrameSceneElement = FrameOrderCandidate & {
  id: string;
  type: string;
  frameId?: string | null;
  isDeleted?: boolean;
  version?: number;
  versionNonce?: number;
  updated?: number;
  groupIds?: string[];
  containerId?: string | null;
  boundElements?: Array<{ id: string; type: string }> | null;
  startBinding?: { elementId?: string } | null;
  endBinding?: { elementId?: string } | null;
  [key: string]: unknown;
};

function freshNonce(): number {
  return Math.floor(Math.random() * 0x7fffffff);
}

/** Remove a frame together with every element that belongs to it. */
export function deleteFrameElements<T extends FrameSceneElement>(
  elements: readonly T[],
  frameId: string,
): T[] {
  return elements.filter((el) => el.id !== frameId && el.frameId !== frameId);
}

/**
 * Duplicate a frame and its children. The copies get fresh IDs, shifted
 * positions, remapped frame/container/binding references, and independent
 * group IDs so editing a copy never edits the original.
 */
export function duplicateFrameElements<T extends FrameSceneElement>(
  elements: readonly T[],
  frameId: string,
  newFrameId: string,
  makeId: () => string,
  offset = 50,
): T[] {
  const source = elements.find((el) => el.id === frameId && el.type === "frame");
  if (!source) return [...elements];

  const children = elements.filter(
    (el) => el.frameId === frameId && el.id !== frameId && !el.isDeleted,
  );
  const idMap = new Map<string, string>([[frameId, newFrameId]]);
  for (const child of children) idMap.set(child.id, makeId());

  const groupMap = new Map<string, string>();
  const mapGroup = (groupId: string): string => {
    let mapped = groupMap.get(groupId);
    if (!mapped) {
      mapped = makeId();
      groupMap.set(groupId, mapped);
    }
    return mapped;
  };

  const clone = (el: T, isFrame: boolean): T => {
    const next: FrameSceneElement = {
      ...el,
      id: isFrame ? newFrameId : idMap.get(el.id) ?? makeId(),
      x: el.x + offset,
      y: el.y + offset,
      version: (el.version ?? 0) + 1,
      versionNonce: freshNonce(),
      updated: Date.now(),
    };
    if (el.groupIds?.length) {
      next.groupIds = el.groupIds.map(mapGroup);
    }
    if (typeof el.containerId === "string" && idMap.has(el.containerId)) {
      next.containerId = idMap.get(el.containerId);
    }
    if (Array.isArray(el.boundElements)) {
      next.boundElements = el.boundElements.map((bound) => ({
        ...bound,
        id: idMap.get(bound.id) ?? bound.id,
      }));
    }
    if (el.startBinding && typeof el.startBinding.elementId === "string" && idMap.has(el.startBinding.elementId)) {
      next.startBinding = { ...el.startBinding, elementId: idMap.get(el.startBinding.elementId) };
    }
    if (el.endBinding && typeof el.endBinding.elementId === "string" && idMap.has(el.endBinding.elementId)) {
      next.endBinding = { ...el.endBinding, elementId: idMap.get(el.endBinding.elementId) };
    }
    if (isFrame) {
      next.type = "frame";
      if (typeof source.name === "string" && source.name.trim()) {
        next.name = `${source.name.trim()} (copy)`;
      }
    } else {
      if (el.frameId === frameId) next.frameId = newFrameId;
    }
    return next as T;
  };

  const frameCopy = clone(source, true);
  const childCopies = children.map((child) => clone(child, false));
  return [...elements, frameCopy, ...childCopies];
}

/** Apply explicit slide order (by frame ID) to frame elements. */
export function applyFrameOrder<T extends FrameSceneElement>(
  elements: readonly T[],
  orderedFrameIds: readonly string[],
): T[] {
  const order = new Map(orderedFrameIds.map((id, index) => [id, index]));
  return elements.map((el) => {
    if (el.type !== "frame") return el;
    const nextOrder = order.get(el.id);
    if (nextOrder === undefined) return el;
    return {
      ...el,
      customData: { ...(el.customData ?? {}), [FRAME_ORDER_KEY]: nextOrder },
      version: (el.version ?? 0) + 1,
      versionNonce: freshNonce(),
      updated: Date.now(),
    };
  });
}

/** Rename a frame and/or update its speaker notes, bumping its version so
 *  Excalidraw dirty tracking and persistence notice the change. */
export function updateFrame<T extends FrameSceneElement>(
  elements: readonly T[],
  frameId: string,
  patch: { name?: string; speakerNotes?: string },
): T[] {
  return elements.map((el) => {
    if (el.id !== frameId) return el;
    const next: FrameSceneElement = {
      ...el,
      version: (el.version ?? 0) + 1,
      versionNonce: freshNonce(),
      updated: Date.now(),
    };
    if (patch.name !== undefined) next.name = patch.name;
    if (patch.speakerNotes !== undefined) {
      next.customData = { ...(el.customData ?? {}), speakerNotes: patch.speakerNotes };
    }
    return next as T;
  });
}

/** Read a frame's saved speaker notes. */
export function frameSpeakerNotes(frame: { customData?: Record<string, unknown> | null }): string {
  const notes = frame.customData?.speakerNotes;
  return typeof notes === "string" ? notes : "";
}