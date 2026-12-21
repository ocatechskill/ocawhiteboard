import { describe, expect, it } from "vitest";
import {
  blocksToElements,
  estimateTextHeight,
  headingFontSize,
  htmlToBlocks,
  mimeFromDataUrl,
  normalizeHtmlText,
  type HtmlNode,
} from "../src/desktop/docxImport";

// --- stub builders ---------------------------------------------------------

function el(
  tagName: string,
  children: HtmlNode[] = [],
  attributes: Record<string, string> = {},
): HtmlNode {
  return { tagName, text: "", children, attributes };
}

function txt(value: string): HtmlNode {
  return { tagName: "", text: value, children: [], attributes: {} };
}

const PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=";

// --- normalizeHtmlText -----------------------------------------------------

describe("normalizeHtmlText", () => {
  it("collapses runs of spaces and tabs", () => {
    expect(normalizeHtmlText("hello    world")).toBe("hello world");
    expect(normalizeHtmlText("a\t\tb")).toBe("a b");
  });

  it("keeps line breaks as single newlines", () => {
    expect(normalizeHtmlText("one\n   two\n\nthree")).toBe("one\ntwo\nthree");
  });

  it("trims the ends", () => {
    expect(normalizeHtmlText("  padded  ")).toBe("padded");
  });
});

// --- headingFontSize -------------------------------------------------------

describe("headingFontSize", () => {
  it("maps heading tags to sizes", () => {
    expect(headingFontSize("H1")).toBe(36);
    expect(headingFontSize("h2")).toBe(28);
    expect(headingFontSize("H3")).toBe(24);
    expect(headingFontSize("H6")).toBe(18);
  });

  it("returns null for non-headings", () => {
    expect(headingFontSize("P")).toBeNull();
    expect(headingFontSize("DIV")).toBeNull();
  });
});

// --- estimateTextHeight ----------------------------------------------------

describe("estimateTextHeight", () => {
  it("grows with text length", () => {
    const short = estimateTextHeight("Hi", 18, 800);
    const long = estimateTextHeight("x".repeat(600), 18, 800);
    expect(long).toBeGreaterThan(short);
  });

  it("counts explicit newlines as separate lines", () => {
    const one = estimateTextHeight("hello world", 18, 800);
    const three = estimateTextHeight("hello\nworld\nagain", 18, 800);
    expect(three).toBeGreaterThan(one);
  });

  it("accounts for wrapping at the given width", () => {
    const narrow = estimateTextHeight("x".repeat(200), 18, 200);
    const wide = estimateTextHeight("x".repeat(200), 18, 800);
    expect(narrow).toBeGreaterThan(wide);
  });

  it("never returns less than one line", () => {
    expect(estimateTextHeight("", 18, 800)).toBeGreaterThanOrEqual(18);
  });
});

// --- mimeFromDataUrl -------------------------------------------------------

describe("mimeFromDataUrl", () => {
  it("accepts supported image types", () => {
    expect(mimeFromDataUrl("data:image/png;base64,AAA")).toBe("image/png");
    expect(mimeFromDataUrl("data:image/jpeg;base64,AAA")).toBe("image/jpeg");
    expect(mimeFromDataUrl("data:IMAGE/PNG;base64,AAA")).toBe("image/png");
  });

  it("rejects unsupported types", () => {
    expect(mimeFromDataUrl("data:image/x-msmetafile;base64,AAA")).toBeNull();
    expect(mimeFromDataUrl("data:application/pdf;base64,AAA")).toBeNull();
  });

  it("rejects non-data URLs", () => {
    expect(mimeFromDataUrl("https://example.com/img.png")).toBeNull();
    expect(mimeFromDataUrl("")).toBeNull();
  });
});

// --- htmlToBlocks ----------------------------------------------------------

describe("htmlToBlocks", () => {
  it("converts headings with their sizes", () => {
    const root = el("BODY", [
      el("H1", [txt("Title")]),
      el("H2", [txt("Section")]),
    ]);
    const { blocks, skippedImages } = htmlToBlocks(root);
    expect(skippedImages).toBe(0);
    expect(blocks).toEqual([
      { kind: "text", text: "Title", fontSize: 36, indent: 0, heading: true },
      { kind: "text", text: "Section", fontSize: 28, indent: 0, heading: true },
    ]);
  });

  it("converts paragraphs and skips empty ones", () => {
    const root = el("BODY", [
      el("P", [txt("First paragraph")]),
      el("P", [txt("   ")]),
      el("P", [txt("Second")]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ kind: "text", text: "First paragraph", fontSize: 18 });
    expect(blocks[1]).toMatchObject({ text: "Second" });
  });

  it("prefixes bullet items and indents them", () => {
    const root = el("BODY", [
      el("UL", [
        el("LI", [txt("Milk")]),
        el("LI", [txt("Eggs")]),
      ]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks).toEqual([
      { kind: "text", text: "\u2022 Milk", fontSize: 18, indent: 1, heading: false },
      { kind: "text", text: "\u2022 Eggs", fontSize: 18, indent: 1, heading: false },
    ]);
  });

  it("numbers ordered list items", () => {
    const root = el("BODY", [
      el("OL", [
        el("LI", [txt("First")]),
        el("LI", [txt("Second")]),
        el("LI", [txt("Third")]),
      ]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks.map((b) => (b.kind === "text" ? b.text : ""))).toEqual([
      "1. First",
      "2. Second",
      "3. Third",
    ]);
  });

  it("indents nested lists deeper", () => {
    const root = el("BODY", [
      el("UL", [
        el("LI", [
          txt("Parent"),
          el("UL", [el("LI", [txt("Child")])]),
        ]),
      ]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks[0]).toMatchObject({ text: "\u2022 Parent", indent: 1 });
    expect(blocks[1]).toMatchObject({ text: "\u2022 Child", indent: 2 });
  });

  it("joins table cells with separators", () => {
    const root = el("BODY", [
      el("TABLE", [
        el("TR", [el("TH", [txt("Name")]), el("TH", [txt("Grade")])]),
        el("TR", [el("TD", [txt("Ada")]), el("TD", [txt("95")])]),
      ]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks.map((b) => (b.kind === "text" ? b.text : ""))).toEqual([
      "Name | Grade",
      "Ada | 95",
    ]);
  });

  it("turns inline images into image blocks", () => {
    const root = el("BODY", [
      el("P", [txt("Before")]),
      el("IMG", [], { src: PNG_DATA_URL }),
    ]);
    const { blocks, skippedImages } = htmlToBlocks(root);
    expect(skippedImages).toBe(0);
    expect(blocks[1]).toMatchObject({ kind: "image", mime: "image/png" });
  });

  it("skips external images and counts them", () => {
    const root = el("BODY", [
      el("IMG", [], { src: "https://example.com/pic.png" }),
      el("IMG", [], { src: "data:image/x-msmetafile;base64,AAA" }),
    ]);
    const { blocks, skippedImages } = htmlToBlocks(root);
    expect(blocks).toHaveLength(0);
    expect(skippedImages).toBe(2);
  });

  it("converts BR to a newline inside a paragraph", () => {
    const root = el("BODY", [
      el("P", [txt("line one"), el("BR"), txt("line two")]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks[0]).toMatchObject({ text: "line one\nline two" });
  });

  it("recurses through wrapper divs", () => {
    const root = el("BODY", [
      el("DIV", [el("SECTION", [el("P", [txt("Nested text")])])]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ text: "Nested text" });
  });

  it("unwraps inline formatting like strong and em", () => {
    const root = el("BODY", [
      el("P", [txt("plain "), el("STRONG", [txt("bold")]), txt(" and "), el("EM", [txt("italic")])]),
    ]);
    const { blocks } = htmlToBlocks(root);
    expect(blocks[0]).toMatchObject({ text: "plain bold and italic" });
  });
});

// --- blocksToElements ------------------------------------------------------

describe("blocksToElements", () => {
  const fakeResolver = async () => ({ width: 2000, height: 1000 });
  const now = 1_700_000_000_000;

  it("creates text elements with fontSize and indent offsets", async () => {
    const { elements, files } = await blocksToElements(
      [
        { kind: "text", text: "Heading", fontSize: 36, indent: 0, heading: true },
        { kind: "text", text: "Item", fontSize: 18, indent: 1, heading: false },
      ],
      { resolveImageSize: fakeResolver, now },
    );
    expect(files).toHaveLength(0);
    expect(elements).toHaveLength(2);
    expect(elements[0]).toMatchObject({ type: "text", text: "Heading", fontSize: 36, x: 0 });
    expect(elements[1]).toMatchObject({ type: "text", text: "Item", fontSize: 18, x: 32 });
  });

  it("stacks elements vertically", async () => {
    const { elements } = await blocksToElements(
      [
        { kind: "text", text: "One", fontSize: 18, indent: 0, heading: false },
        { kind: "text", text: "Two", fontSize: 18, indent: 0, heading: false },
      ],
      { resolveImageSize: fakeResolver, now },
    );
    const y0 = Number(elements[0].y);
    const h0 = Number(elements[0].height);
    expect(Number(elements[1].y)).toBe(y0 + h0 + 16);
  });

  it("caps wide images at the max width and registers files", async () => {
    const { elements, files } = await blocksToElements(
      [{ kind: "image", dataUrl: PNG_DATA_URL, mime: "image/png" }],
      { resolveImageSize: fakeResolver, now },
    );
    expect(elements).toHaveLength(1);
    expect(elements[0]).toMatchObject({ type: "image", width: 640, height: 320, status: "saved" });
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ mimeType: "image/png", dataURL: PNG_DATA_URL, created: now });
    expect(elements[0].fileId).toBe(files[0].id);
  });

  it("does not upscale small images", async () => {
    const { elements } = await blocksToElements(
      [{ kind: "image", dataUrl: PNG_DATA_URL, mime: "image/png" }],
      { resolveImageSize: async () => ({ width: 100, height: 80 }), now },
    );
    expect(elements[0]).toMatchObject({ width: 100, height: 80 });
  });

  it("lays out from a custom origin", async () => {
    const { elements } = await blocksToElements(
      [{ kind: "text", text: "Hi", fontSize: 18, indent: 0, heading: false }],
      { resolveImageSize: fakeResolver, startX: 250, startY: 500, now },
    );
    expect(elements[0]).toMatchObject({ x: 250, y: 500 });
  });
});