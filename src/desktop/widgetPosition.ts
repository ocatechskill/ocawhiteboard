/** Pure geometry and persistence helpers for draggable overlay widgets. */

export type WidgetPosition = { x: number; y: number };
export type WidgetSize = { width: number; height: number };
export type ViewportSize = { width: number; height: number };

/** Gap kept between a widget and the viewport edges. */
export const WIDGET_VIEWPORT_MARGIN = 8;
/** Keep the header below the 34px custom titlebar. */
export const WIDGET_TOP_INSET = 42;

/** Clamp a widget position so the whole widget stays inside the viewport. */
export function clampWidgetPosition(
  position: WidgetPosition,
  size: WidgetSize,
  viewport: ViewportSize,
): WidgetPosition {
  const width = Number.isFinite(size.width) ? Math.max(0, size.width) : 0;
  const height = Number.isFinite(size.height) ? Math.max(0, size.height) : 0;
  const viewWidth = Number.isFinite(viewport.width) ? Math.max(0, viewport.width) : 0;
  const viewHeight = Number.isFinite(viewport.height) ? Math.max(0, viewport.height) : 0;

  const minX = WIDGET_VIEWPORT_MARGIN;
  const maxX = Math.max(minX, viewWidth - width - WIDGET_VIEWPORT_MARGIN);
  const minY = WIDGET_TOP_INSET;
  const maxY = Math.max(minY, viewHeight - height - WIDGET_VIEWPORT_MARGIN);

  const rawX = Number.isFinite(position.x) ? position.x : minX;
  const rawY = Number.isFinite(position.y) ? position.y : minY;

  return {
    x: Math.round(Math.min(maxX, Math.max(minX, rawX))),
    y: Math.round(Math.min(maxY, Math.max(minY, rawY))),
  };
}

/** Position of a widget dragged from `origin` by a pointer delta. */
export function dragWidgetPosition(
  origin: { left: number; top: number },
  pointerDelta: { dx: number; dy: number },
  size: WidgetSize,
  viewport: ViewportSize,
): WidgetPosition {
  return clampWidgetPosition(
    { x: origin.left + pointerDelta.dx, y: origin.top + pointerDelta.dy },
    size,
    viewport,
  );
}

/** Step in CSS pixels for one arrow-key nudge of a focused widget header. */
export const WIDGET_KEYBOARD_STEP = 10;
/** Step when Shift is held during an arrow-key nudge. */
export const WIDGET_KEYBOARD_LARGE_STEP = 50;

/** Keyboard nudge offset for an arrow key, or null for other keys. */
export function keyboardNudgeDelta(
  key: string,
  shiftKey = false,
): { dx: number; dy: number } | null {
  const step = shiftKey ? WIDGET_KEYBOARD_LARGE_STEP : WIDGET_KEYBOARD_STEP;
  switch (key) {
    case "ArrowLeft":
      return { dx: -step, dy: 0 };
    case "ArrowRight":
      return { dx: step, dy: 0 };
    case "ArrowUp":
      return { dx: 0, dy: -step };
    case "ArrowDown":
      return { dx: 0, dy: step };
    default:
      return null;
  }
}

/** Clamp a widget position after a keyboard nudge. */
export function nudgeWidgetPosition(
  position: WidgetPosition,
  delta: { dx: number; dy: number },
  size: WidgetSize,
  viewport: ViewportSize,
): WidgetPosition {
  return clampWidgetPosition(
    { x: position.x + delta.dx, y: position.y + delta.dy },
    size,
    viewport,
  );
}

export function widgetPositionKey(id: string): string {
  return `ocawhiteboard.widgetPosition.${id}.v1`;
}

export function serializeWidgetPosition(position: WidgetPosition): string {
  return JSON.stringify({ version: 1, x: Math.round(position.x), y: Math.round(position.y) });
}

export function parseWidgetPosition(raw: string | null): WidgetPosition | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (typeof parsed?.x !== "number" || !Number.isFinite(parsed.x)) return null;
    if (typeof parsed?.y !== "number" || !Number.isFinite(parsed.y)) return null;
    return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
  } catch {
    return null;
  }
}
