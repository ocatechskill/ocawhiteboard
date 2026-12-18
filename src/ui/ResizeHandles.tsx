import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { isDesktop, nl } from "../desktop/env";
import {
  MIN_HEIGHT,
  MIN_WIDTH,
  readWindowBounds,
  saveWindowBounds,
  type WindowBounds,
} from "../desktop/window";

type Direction = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

type Drag = {
  dir: Direction;
  startX: number;
  startY: number;
  bounds: WindowBounds;
  target: WindowBounds;
  running: boolean;
  last: string;
};

const EDGES: { dir: Direction; className: string }[] = [
  { dir: "n", className: "rh-n" },
  { dir: "s", className: "rh-s" },
  { dir: "e", className: "rh-e" },
  { dir: "w", className: "rh-w" },
  { dir: "ne", className: "rh-ne" },
  { dir: "nw", className: "rh-nw" },
  { dir: "se", className: "rh-se" },
  { dir: "sw", className: "rh-sw" },
];

/**
 * Invisible grips around the borderless window. Dragging them resizes the
 * window; left/top edges also move the window so the opposite edge stays put.
 */
export function ResizeHandles() {
  const [hidden, setHidden] = useState(false);
  const dragRef = useRef<Drag | null>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    const sync = () => {
      void nl()
        .window.isMaximized()
        .then((max) => setHidden(max))
        .catch(() => undefined);
    };
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  const apply = async (drag: Drag) => {
    if (drag.running) return;
    drag.running = true;
    try {
      while (dragRef.current === drag) {
        const next = drag.target;
        const key = `${next.x},${next.y},${next.width},${next.height}`;
        if (key === drag.last) break;
        drag.last = key;
        if (next.x !== drag.bounds.x || next.y !== drag.bounds.y) {
          await nl().window.move(next.x, next.y);
        }
        await nl().window.setSize({ width: next.width, height: next.height });
      }
    } catch {
      // The OS may reject a size while maximized or minimized.
    } finally {
      drag.running = false;
    }
  };

  const onPointerDown = async (dir: Direction, event: ReactPointerEvent) => {
    if (!isDesktop() || event.button !== 0) return;
    event.preventDefault();
    const bounds = await readWindowBounds();
    if (!bounds) return;
    const drag: Drag = {
      dir,
      startX: event.screenX,
      startY: event.screenY,
      bounds,
      target: { ...bounds },
      running: false,
      last: "",
    };
    dragRef.current = drag;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.screenX - drag.startX;
    const dy = event.screenY - drag.startY;
    let { x, y, width, height } = drag.bounds;
    if (drag.dir.includes("e")) {
      width = Math.max(MIN_WIDTH, drag.bounds.width + dx);
    }
    if (drag.dir.includes("s")) {
      height = Math.max(MIN_HEIGHT, drag.bounds.height + dy);
    }
    if (drag.dir.includes("w")) {
      width = Math.max(MIN_WIDTH, drag.bounds.width - dx);
      x = drag.bounds.x + (drag.bounds.width - width);
    }
    if (drag.dir.includes("n")) {
      height = Math.max(MIN_HEIGHT, drag.bounds.height - dy);
      y = drag.bounds.y + (drag.bounds.height - height);
    }
    drag.target = { x, y, width, height };
    void apply(drag);
  };

  const onPointerUp = async (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      // Capture may already be gone.
    }
    await apply(drag);
    if (dragRef.current === drag) dragRef.current = null;
    const bounds = await readWindowBounds();
    if (bounds) await saveWindowBounds(bounds);
  };

  if (hidden) return null;

  return (
    <>
      {EDGES.map(({ dir, className }) => (
        <div
          key={dir}
          className={`resize-handle ${className}`}
          onPointerDown={(event) => void onPointerDown(dir, event)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      ))}
    </>
  );
}
