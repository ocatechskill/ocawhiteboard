import { describe, expect, it } from "vitest";
import {
  PDF_MAX_PAGES,
  clampPageList,
  estimatedPageSize,
  parsePageSelection,
} from "../src/desktop/pdf";
import { pdfBaseName } from "../src/desktop/pdfInsert";

describe("pdf page selection", () => {
  it("returns every page for empty input", () => {
    const result = parsePageSelection("", 4);
    expect(result).toEqual({ pages: [1, 2, 3, 4] });
  });

  it("treats whitespace-only input as all pages", () => {
    expect(parsePageSelection("   ", 2)).toEqual({ pages: [1, 2] });
  });

  it("accepts a single page", () => {
    expect(parsePageSelection("3", 10)).toEqual({ pages: [3] });
  });

  it("accepts a range", () => {
    expect(parsePageSelection("2-5", 10)).toEqual({ pages: [2, 3, 4, 5] });
  });

  it("accepts spaces around the dash", () => {
    expect(parsePageSelection("2 - 4", 10)).toEqual({ pages: [2, 3, 4] });
  });

  it("accepts a mixed list and sorts it", () => {
    expect(parsePageSelection("7,1,3-5", 10)).toEqual({ pages: [1, 3, 4, 5, 7] });
  });

  it("deduplicates overlapping selections", () => {
    expect(parsePageSelection("1-3,2-4", 10)).toEqual({ pages: [1, 2, 3, 4] });
  });

  it("rejects non-numeric tokens", () => {
    const result = parsePageSelection("abc", 10);
    expect(result).toHaveProperty("error");
  });

  it("rejects page zero", () => {
    const result = parsePageSelection("0", 10);
    expect(result).toHaveProperty("error");
  });

  it("rejects pages beyond the document", () => {
    const result = parsePageSelection("11", 10);
    expect(result).toHaveProperty("error");
  });

  it("rejects backwards ranges", () => {
    const result = parsePageSelection("5-2", 10);
    expect(result).toHaveProperty("error");
  });

  it("rejects empty list items like a trailing comma", () => {
    const result = parsePageSelection("1,", 10);
    expect(result).toHaveProperty("error");
  });
});

describe("pdf page clamping", () => {
  it("leaves short lists untouched", () => {
    const pages = [1, 2, 3];
    expect(clampPageList(pages, 50)).toEqual({ pages, clamped: false });
  });

  it("clamps to the soft cap", () => {
    const pages = Array.from({ length: 80 }, (_, i) => i + 1);
    const result = clampPageList(pages, 50);
    expect(result.clamped).toBe(true);
    expect(result.pages).toHaveLength(50);
    expect(result.pages[0]).toBe(1);
    expect(result.pages[49]).toBe(50);
  });

  it("never exceeds the hard cap", () => {
    const pages = Array.from({ length: 500 }, (_, i) => i + 1);
    const result = clampPageList(pages, 1000);
    expect(result.pages).toHaveLength(PDF_MAX_PAGES);
  });

  it("keeps at least one page", () => {
    const result = clampPageList([1, 2, 3], 0);
    expect(result.pages).toHaveLength(1);
  });
});

describe("pdf page size estimate", () => {
  it("scales a point-sized page by dpi over 72", () => {
    // US Letter is 612x792 points.
    expect(estimatedPageSize(612, 792, 72)).toEqual({ width: 612, height: 792 });
    expect(estimatedPageSize(612, 792, 150)).toEqual({ width: 1275, height: 1650 });
    expect(estimatedPageSize(612, 792, 300)).toEqual({ width: 2550, height: 3300 });
  });

  it("never returns zero or negative sizes", () => {
    expect(estimatedPageSize(0, 0, 150)).toEqual({ width: 1, height: 1 });
  });
});

describe("pdf base name", () => {
  it("strips the .pdf extension", () => {
    expect(pdfBaseName("worksheet.pdf")).toBe("worksheet");
  });

  it("is case-insensitive about the extension", () => {
    expect(pdfBaseName("Homework.PDF")).toBe("Homework");
  });

  it("falls back to PDF for empty names", () => {
    expect(pdfBaseName(".pdf")).toBe("PDF");
    expect(pdfBaseName("  ")).toBe("PDF");
  });

  it("keeps names with multiple dots", () => {
    expect(pdfBaseName("my.unit.test.pdf")).toBe("my.unit.test");
  });
});