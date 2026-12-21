import { describe, expect, it } from "vitest";
import { fitImageToBox } from "../src/desktop/docxLayout";

describe("docx image fitting", () => {
  it("fits a wide image to the box width", () => {
    // 1600x800 into 960x720: width-limited, scale 0.6.
    expect(fitImageToBox(1600, 800, 960, 720)).toEqual({ width: 960, height: 480 });
  });

  it("fits a tall image to the box height", () => {
    // 400x1200 into 960x720: height-limited, scale 0.6.
    expect(fitImageToBox(400, 1200, 960, 720)).toEqual({ width: 240, height: 720 });
  });

  it("preserves aspect ratio exactly", () => {
    const fit = fitImageToBox(1000, 500, 960, 720);
    expect(fit.width / fit.height).toBeCloseTo(2, 1);
  });

  it("downscales images larger than the box", () => {
    const fit = fitImageToBox(4000, 3000, 960, 720);
    expect(fit.width).toBeLessThanOrEqual(960);
    expect(fit.height).toBeLessThanOrEqual(720);
  });

  it("upscales small images to fill the box (contain behaviour)", () => {
    // 100x50 into 960x720: width-limited, scale 9.6.
    expect(fitImageToBox(100, 50, 960, 720)).toEqual({ width: 960, height: 480 });
  });

  it("handles exact box fits", () => {
    expect(fitImageToBox(960, 720, 960, 720)).toEqual({ width: 960, height: 720 });
  });

  it("guards zero and negative dimensions", () => {
    const fit = fitImageToBox(0, 0, 960, 720);
    expect(fit.width).toBeGreaterThanOrEqual(1);
    expect(fit.height).toBeGreaterThanOrEqual(1);
    expect(fitImageToBox(-100, -50, 960, 720).width).toBeGreaterThanOrEqual(1);
  });

  it("guards a zero-size box", () => {
    const fit = fitImageToBox(800, 600, 0, 0);
    expect(fit.width).toBeGreaterThanOrEqual(1);
    expect(fit.height).toBeGreaterThanOrEqual(1);
  });

  it("respects a reduced heading box", () => {
    // With a heading the box height drops to 664; a 1600x800 image is
    // width-limited there too, but a squarer image becomes height-limited.
    expect(fitImageToBox(1600, 800, 960, 664)).toEqual({ width: 960, height: 480 });
    expect(fitImageToBox(1000, 900, 960, 664)).toEqual({ width: 738, height: 664 });
  });
});