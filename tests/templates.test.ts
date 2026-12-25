import { describe, expect, it } from "vitest";
import {
  TEMPLATE_CANVAS_OFFSETS,
  createFlowchartTemplate,
  createKanbanTemplate,
  createLectureTemplate,
  createLessonPlanTemplate,
  createMindMapTemplate,
  createPresentationTemplate,
  createRetrospectiveTemplate,
  hexToRgb,
} from "../src/desktop/templates";

type TemplateElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  name?: string | null;
  isDeleted?: boolean;
};

const BUILDERS: Record<string, () => TemplateElement[]> = {
  lecture: createLectureTemplate,
  lessonPlan: createLessonPlanTemplate,
  presentation: createPresentationTemplate,
  kanban: createKanbanTemplate,
  retrospective: createRetrospectiveTemplate,
  flowchart: createFlowchartTemplate,
  mindMap: createMindMapTemplate,
};

describe("template element builders", () => {
  for (const [name, build] of Object.entries(BUILDERS)) {
    it(`${name} produces finite, uniquely identified elements`, () => {
      const elements = build();
      expect(elements.length).toBeGreaterThan(0);

      const ids = new Set<string>();
      for (const el of elements) {
        expect(typeof el.id).toBe("string");
        expect(ids.has(el.id)).toBe(false);
        ids.add(el.id);

        // Regression: raw literals omitted angle, so Excalidraw's bounds math
        // produced NaN and fit-to-content set a NaN% zoom after applying a
        // template.
        expect(el.angle).toBe(0);
        for (const key of ["x", "y", "width", "height"] as const) {
          expect(Number.isFinite(el[key]), `${name} ${el.type}.${key}`).toBe(true);
        }
      }

      const minX = Math.min(...elements.map((e) => e.x));
      const maxX = Math.max(...elements.map((e) => e.x + e.width));
      const minY = Math.min(...elements.map((e) => e.y));
      const maxY = Math.max(...elements.map((e) => e.y + e.height));
      expect(Number.isFinite(maxX - minX)).toBe(true);
      expect(Number.isFinite(maxY - minY)).toBe(true);
      expect(maxX - minX).toBeGreaterThan(0);
      expect(maxY - minY).toBeGreaterThan(0);
    });

    it(`${name} leaves room above named frames for Excalidraw's frame labels`, () => {
      const elements = build();
      const namedFrames = elements.filter(
        (el) => el.type === "frame" && typeof el.name === "string" && el.name.trim() !== "",
      );
      if (name === "lecture" || name === "lessonPlan" || name === "presentation") {
        expect(namedFrames.length).toBeGreaterThan(0);
      }
      // Excalidraw draws the frame name just above the frame's top edge.
      // Nothing else should sit in that strip, so labels stay readable at fit
      // zoom instead of covering titles, notes or the previous frame.
      const LABEL_HEIGHT = 32;
      for (const frame of namedFrames) {
        const label = {
          x: frame.x,
          y: frame.y - LABEL_HEIGHT,
          width: frame.width,
          height: LABEL_HEIGHT,
        };
        for (const other of elements) {
          if (other.id === frame.id || other.isDeleted) continue;
          const overlaps =
            label.x < other.x + other.width &&
            label.x + label.width > other.x &&
            label.y < other.y + other.height &&
            label.y + label.height > other.y;
          expect(overlaps, `${name}: label of "${frame.name}" overlaps ${other.type} ${other.id}`).toBe(false);
        }
      }
    });
  }
});

describe("template fit-to-view offsets", () => {
  it("reserves viewport space around all sides, most at the top for frame labels", () => {
    expect(TEMPLATE_CANVAS_OFFSETS.top).toBeGreaterThanOrEqual(40);
    expect(TEMPLATE_CANVAS_OFFSETS.right).toBeGreaterThanOrEqual(24);
    expect(TEMPLATE_CANVAS_OFFSETS.bottom).toBeGreaterThanOrEqual(24);
    expect(TEMPLATE_CANVAS_OFFSETS.left).toBeGreaterThanOrEqual(24);
  });
});

describe("hexToRgb", () => {
  it("converts template colors and falls back safely", () => {
    expect(hexToRgb("#2563eb")).toBe("37, 99, 235");
    expect(hexToRgb("ef4444")).toBe("239, 68, 68");
    expect(hexToRgb("not-a-color")).toBe("0, 0, 0");
  });
});
