// Smoke test for the DOCX import seam: build a real .docx with the docx
// package, convert it with mammoth (as the app does), and assert the HTML
// contains the tags htmlToBlocks walks (h1, p, img with data: URLs).
// Run: node scripts/smoke-docx-import.mjs
import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import mammoth from "mammoth";

// A tiny 1x1 red PNG, enough to exercise embedded-image conversion.
const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function main() {
  const pngBytes = Uint8Array.from(atob(TINY_PNG), (c) => c.charCodeAt(0));

  const doc = new Document({
    creator: "ocawhiteboard-smoke",
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun("Lesson Title")],
          }),
          new Paragraph({
            children: [new TextRun("Body paragraph with "), new TextRun({ text: "bold", bold: true }), new TextRun(" text.")],
          }),
          new Paragraph({
            alignment: "center",
            children: [
              new ImageRun({
                type: "png",
                data: pngBytes.buffer,
                transformation: { width: 48, height: 48 },
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.pack(doc, "blob");
  const bytes = await blob.arrayBuffer();

  // The app's browser build of mammoth takes { arrayBuffer }; the Node build
  // used by this smoke test takes { buffer }. Both paths unzip + parse the
  // same OOXML, so the HTML shape assertion is equivalent.
  const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
  const html = result.value;

  const checks = {
    hasH1: /<h1[^>]*>.*Lesson Title.*<\/h1>/is.test(html),
    hasParagraph: /<p[^>]*>.*Body paragraph.*<\/p>/is.test(html),
    hasBoldUnwrapped: /<strong[^>]*>bold<\/strong>/is.test(html),
    hasDataImage: /<img[^>]+src="data:image\/png;base64,/i.test(html),
    noExternalImage: !/<img[^>]+src="http/i.test(html),
  };

  const ok = Object.values(checks).every(Boolean);
  console.log(
    JSON.stringify({
      ok,
      checks,
      htmlLength: html.length,
      warnings: result.messages.filter((m) => m.type === "warning").length,
    }),
  );

  if (!ok) {
    console.error("--- HTML output ---");
    console.error(html);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
  process.exit(1);
});