// Smoke test: verify the docx v9 Document/ImageRun/Packer pipeline used by
// createDocxFromFrames produces a valid Word file in this environment.
// Run: node scripts/smoke-docx.mjs
import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  TextRun,
} from "docx";

// A tiny 1x1 red PNG (base64), enough to exercise ImageRun.
const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function main() {
  const pngBytes = Uint8Array.from(atob(TINY_PNG), (c) => c.charCodeAt(0));

  const doc = new Document({
    creator: "ocawhiteboard",
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.LANDSCAPE,
              width: 15840,
              height: 12240,
            },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES],
                    size: 18,
                    color: "888888",
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            keepNext: true,
            children: [new TextRun("Smoke page")],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                type: "png",
                data: pngBytes.buffer,
                transformation: { width: 96, height: 96 },
                altText: { name: "Smoke", description: "Smoke test image" },
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            pageBreakBefore: true,
            children: [new TextRun("Speaker notes")],
          }),
          new Paragraph({ children: [new TextRun("Notes line one.")] }),
        ],
      },
    ],
  });

  const blob = await Packer.pack(doc, "blob");
  const bytes = new Uint8Array(await blob.arrayBuffer());

  // A .docx is a ZIP: it must start with the PK zip signature.
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;

  console.log(
    JSON.stringify({
      ok: isZip && bytes.length > 1000,
      blobType: blob.constructor.name,
      sizeBytes: bytes.length,
      zipSignature: isZip,
    }),
  );

  if (!isZip || bytes.length < 1000) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
  process.exit(1);
});