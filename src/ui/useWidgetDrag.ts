import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  clampWidgetPosition,
  dragWidgetPosition,
  keyboardNudgeDelta,
  nudgeWidgetPosition,
  parseWidgetPosition,
  serializeWidgetPosition,
  widgetPositionKey,
  type WidgetPosition,
} from "../desktop/widgetPosition";

const DRAG_THRESHOLD = 3;

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  size: { width: number; height: number };
  moved: boolean;
};

function loadPosition(id: string): WidgetPosition | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return parseWidgetPosition(localStorage.getItem(widgetPositionKey(id)));
  } catch {
    return null;
  }
}

function savePosition(id: string, position: WidgetPosition): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(widgetPositionKey(id), serializeWidgetPosition(position));
    }
  } catch {
    /* storage unavailable */
  }
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      "button, input, textarea, select, a, label, [contenteditable='true'], [data-widget-nodrag]",
    ),
  );
}

function viewportSize() {
  return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * Draggable floating widget state: remembers its position in localStorage and
 * keeps it inside the viewport when the window or widget is resized.
 *
 * Spread `dragHandleProps` on the widget header element. Pointerdown on
 * buttons/inputs is left alone. Movement is tracked on window listeners so a
 * plain click on a header control still reaches its target, while a real drag
 * suppresses the click that follows it. The header is also focusable and can
 * be moved with the arrow keys (Shift for larger steps); `aria-grabbed`
 * reflects an active drag.
 */
export function useWidgetDrag<T extends HTMLElement>(id: string) {
  const widgetRef = useRef<T | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const [position, setPosition] = useState<WidgetPosition | null>(() => loadPosition(id));
  const positionRef = useRef<WidgetPosition | null>(position);
  const [dragging, setDragging] = useState(false);

  const commitPosition = useCallback((next: WidgetPosition) => {
    positionRef.current = next;
    setPosition(next);
  }, []);

  // Keep a stored position on screen when the window or widget is resized.
  useEffect(() => {
    const element = widgetRef.current;
    if (!element) return;
    const reclamp = () => {
      if (dragRef.current) return; // don't fight an active drag
      const current = positionRef.current;
      if (!current) return;
      const rect = element.getBoundingClientRect();
      const next = clampWidgetPosition(
        current,
        { width: rect.width, height: rect.height },
        viewportSize(),
      );
      if (next.x === current.x && next.y === current.y) return;
      commitPosition(next);
      savePosition(id, next);
    };

    reclamp();
    window.addEventListener("resize", reclamp);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(reclamp);
      observer.observe(element);
    }
    return () => {
      window.removeEventListener("resize", reclamp);
      observer?.disconnect();
    };
  }, [commitPosition, id]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.isPrimary === false) return;
    if (isInteractiveTarget(event.target)) return;
    if (dragRef.current) return;
    const element = widgetRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const origin = positionRef.current ?? { x: rect.left, y: rect.top };
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: origin.x,
      originY: origin.y,
      size: { width: rect.width, height: rect.height },
      moved: false,
    };
  }, []);

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const delta = keyboardNudgeDelta(event.key, event.shiftKey);
      if (!delta) return;
      const element = widgetRef.current;
      if (!element) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = element.getBoundingClientRect();
      const current = positionRef.current ?? { x: rect.left, y: rect.top };
      const next = nudgeWidgetPosition(
        current,
        delta,
        { width: rect.width, height: rect.height },
        viewportSize(),
      );
      if (next.x === current.x && next.y === current.y) return;
      commitPosition(next);
      savePosition(id, next);
    },
    [commitPosition, id],
  );

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!drag.moved) {
        drag.moved = true;
        setDragging(true);
      }
      // Stop text selection and touch scrolling while the pointer is held.
      if (event.cancelable) event.preventDefault();
      const next = dragWidgetPosition(
        { left: drag.originX, top: drag.originY },
        { dx, dy },
        drag.size,
        viewportSize(),
      );
      const current = positionRef.current;
      if (current && current.x === next.x && current.y === next.y) return;
      commitPosition(next);
    };

    const handleUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      if (!drag.moved) return;

      // Swallow the click that follows a drag (e.g. question click-to-edit).
      suppressClickRef.current = true;
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false;
        suppressTimerRef.current = null;
      }, 0);

      const current = positionRef.current;
      if (!current) return;
      const rect = widgetRef.current?.getBoundingClientRect();
      const next = rect
        ? clampWidgetPosition(current, { width: rect.width, height: rect.height }, viewportSize())
        : current;
      commitPosition(next);
      savePosition(id, next);
    };

    const handleClickCapture = (event: MouseEvent) => {
      if (!suppressClickRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
    };

    const handleBlur = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDragging(false);
      const current = positionRef.current;
      if (current) savePosition(id, current);
    };

    window.addEventListener("pointermove", handleMove, { passive: false });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    window.addEventListener("click", handleClickCapture, true);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      window.removeEventListener("click", handleClickCapture, true);
      window.removeEventListener("blur", handleBlur);
    };
  }, [commitPosition, id]);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const style: CSSProperties | undefined = position
    ? { left: `${position.x}px`, top: `${position.y}px`, right: "auto", bottom: "auto" }
    : undefined;

  return {
    widgetRef,
    dragging,
    style,
    dragHandleProps: {
      onPointerDown,
      onKeyDown,
      tabIndex: 0,
      "aria-grabbed": dragging,
    },
  };
}
