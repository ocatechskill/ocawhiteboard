import { describe, expect, it } from "vitest";
import {
  WIDGET_KEYBOARD_LARGE_STEP,
  WIDGET_KEYBOARD_STEP,
  WIDGET_TOP_INSET,
  WIDGET_VIEWPORT_MARGIN,
  clampWidgetPosition,
  dragWidgetPosition,
  keyboardNudgeDelta,
  nudgeWidgetPosition,
  parseWidgetPosition,
  serializeWidgetPosition,
  widgetPositionKey,
} from "../src/desktop/widgetPosition";

describe("widget position helpers", () => {
  const size = { width: 300, height: 200 };
  const viewport = { width: 1000, height: 700 };

  it("keeps widgets inside the viewport margins and below the title bar", () => {
    expect(clampWidgetPosition({ x: 100, y: 200 }, size, viewport)).toEqual({ x: 100, y: 200 });
    expect(clampWidgetPosition({ x: -50, y: -50 }, size, viewport)).toEqual({
      x: WIDGET_VIEWPORT_MARGIN,
      y: WIDGET_TOP_INSET,
    });
    expect(clampWidgetPosition({ x: 5000, y: 5000 }, size, viewport)).toEqual({
      x: 1000 - 300 - WIDGET_VIEWPORT_MARGIN,
      y: 700 - 200 - WIDGET_VIEWPORT_MARGIN,
    });
  });

  it("clamps oversized widgets to the minimum visible position", () => {
    expect(
      clampWidgetPosition({ x: 500, y: 500 }, { width: 1200, height: 900 }, viewport),
    ).toEqual({ x: WIDGET_VIEWPORT_MARGIN, y: WIDGET_TOP_INSET });
  });

  it("rounds positions and tolerates non-finite values", () => {
    expect(clampWidgetPosition({ x: 10.6, y: 50.4 }, size, viewport)).toEqual({ x: 11, y: 50 });
    expect(
      clampWidgetPosition({ x: Number.NaN, y: Number.POSITIVE_INFINITY }, size, viewport),
    ).toEqual({ x: WIDGET_VIEWPORT_MARGIN, y: WIDGET_TOP_INSET });
  });

  it("moves from the drag origin and clamps to the viewport", () => {
    expect(
      dragWidgetPosition({ left: 100, top: 100 }, { dx: 40, dy: -20 }, size, viewport),
    ).toEqual({ x: 140, y: 80 });
    expect(
      dragWidgetPosition({ left: 100, top: 100 }, { dx: -1000, dy: -1000 }, size, viewport),
    ).toEqual({ x: WIDGET_VIEWPORT_MARGIN, y: WIDGET_TOP_INSET });
    expect(
      dragWidgetPosition({ left: 100, top: 100 }, { dx: 2000, dy: 2000 }, size, viewport),
    ).toEqual({
      x: viewport.width - size.width - WIDGET_VIEWPORT_MARGIN,
      y: viewport.height - size.height - WIDGET_VIEWPORT_MARGIN,
    });
  });

  it("maps arrow keys to keyboard nudges with a larger Shift step", () => {
    expect(keyboardNudgeDelta("ArrowLeft")).toEqual({ dx: -WIDGET_KEYBOARD_STEP, dy: 0 });
    expect(keyboardNudgeDelta("ArrowRight")).toEqual({ dx: WIDGET_KEYBOARD_STEP, dy: 0 });
    expect(keyboardNudgeDelta("ArrowUp")).toEqual({ dx: 0, dy: -WIDGET_KEYBOARD_STEP });
    expect(keyboardNudgeDelta("ArrowDown")).toEqual({ dx: 0, dy: WIDGET_KEYBOARD_STEP });
    expect(keyboardNudgeDelta("ArrowRight", true)).toEqual({
      dx: WIDGET_KEYBOARD_LARGE_STEP,
      dy: 0,
    });
    expect(keyboardNudgeDelta("Enter")).toBeNull();
    expect(keyboardNudgeDelta("Tab", true)).toBeNull();
  });

  it("nudges positions and clamps them at the viewport edges", () => {
    expect(
      nudgeWidgetPosition({ x: 100, y: 100 }, { dx: 10, dy: -50 }, size, viewport),
    ).toEqual({ x: 110, y: 50 });
    expect(
      nudgeWidgetPosition({ x: 100, y: 100 }, { dx: -5000, dy: -5000 }, size, viewport),
    ).toEqual({ x: WIDGET_VIEWPORT_MARGIN, y: WIDGET_TOP_INSET });
    expect(
      nudgeWidgetPosition({ x: 100, y: 100 }, { dx: 5000, dy: 5000 }, size, viewport),
    ).toEqual({
      x: viewport.width - size.width - WIDGET_VIEWPORT_MARGIN,
      y: viewport.height - size.height - WIDGET_VIEWPORT_MARGIN,
    });
  });

  it("builds a namespaced storage key per widget", () => {
    expect(widgetPositionKey("timer")).toBe("ocawhiteboard.widgetPosition.timer.v1");
    expect(widgetPositionKey("voting")).not.toBe(widgetPositionKey("timer"));
  });

  it("round-trips positions and rejects invalid stored values", () => {
    expect(parseWidgetPosition(serializeWidgetPosition({ x: 120.4, y: 80.6 }))).toEqual({
      x: 120,
      y: 81,
    });
    expect(parseWidgetPosition(null)).toBeNull();
    expect(parseWidgetPosition("nope")).toBeNull();
    expect(parseWidgetPosition(JSON.stringify({ x: 10, y: "20" }))).toBeNull();
    expect(parseWidgetPosition(JSON.stringify({ x: 10 }))).toBeNull();
    expect(parseWidgetPosition(JSON.stringify({ x: Number.NaN, y: 2 }))).toBeNull();
  });
});
