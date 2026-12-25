import { describe, expect, it } from "vitest";
import {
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
  }
});

describe("hexToRgb", () => {
  it("converts template colors and falls back safely", () => {
    expect(hexToRgb("#2563eb")).toBe("37, 99, 235");
    expect(hexToRgb("ef4444")).toBe("239, 68, 68");
    expect(hexToRgb("not-a-color")).toBe("0, 0, 0");
  });
});
