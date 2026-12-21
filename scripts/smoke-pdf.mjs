// Smoke test: verify pdfjs-dist can parse a minimal PDF with the same
// document parameters the app uses. Parsing needs no DOM; rendering does.
// Run: node scripts/smoke-pdf.mjs
// Use the same entry the app bundles ("pdfjs-dist" -> build/pdf.mjs).
import { getDocument } from "pdfjs-dist";

// Build a tiny valid one-page PDF (US Letter, empty content).
function buildMinimalPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  offsets.forEach((off) => {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf).buffer;
}

async function main() {
  const bytes = buildMinimalPdf();
  const doc = await getDocument({
    data: bytes.slice(0),
    cMapUrl: "public/assets/pdf/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "public/assets/pdf/standard_fonts/",
    // Node has no worker by default; pdfjs falls back to a fake worker.
    verbosity: 0,
  }).promise;

  const numPages = doc.numPages;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 150 / 72 });
  const text = await page.getTextContent();

  console.log(JSON.stringify({
    ok: true,
    numPages,
    viewportWidth: Math.round(viewport.width),
    viewportHeight: Math.round(viewport.height),
    textItems: text.items.length,
  }));

  await doc.loadingTask.destroy();
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
  process.exit(1);
});