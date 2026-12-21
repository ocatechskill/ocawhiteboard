import { exportToBlob, exportToSvg } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ExcalidrawFrameElement } from "@excalidraw/excalidraw/element/types";

// Use a simpler element type to avoid complex Ordered/NonDeleted type issues
type ExcalidrawElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  isDeleted?: boolean;
  name?: string | null;
  [key: string]: unknown;
};

export type FrameRangeOptions = {
  frameIds?: string[]; // If provided, only export these frames
  includeSpeakerNotes?: boolean;
  pageNumbers?: boolean;
};

export async function createPng(api: ExcalidrawImperativeAPI): Promise<Blob> {
  return exportToBlob({
    elements: api.getSceneElements(),
    appState: { ...api.getAppState(), exportBackground: true },
    files: api.getFiles(),
    mimeType: "image/png",
    quality: 1,
  });
}

export async function createSvg(api: ExcalidrawImperativeAPI): Promise<string> {
  const svg = await exportToSvg({
    elements: api.getSceneElements(),
    appState: { ...api.getAppState(), exportBackground: true },
    files: api.getFiles(),
  });
  return new XMLSerializer().serializeToString(svg);
}

import { pdfPageSize } from "./pdfPage";

export { pdfPageSize };
export type { PdfPage } from "./pdfPage";

import {
  DOCX_CONTENT_HEIGHT_PX,
  DOCX_CONTENT_WIDTH_PX,
  DOCX_HEADING_HEIGHT_PX,
  DOCX_MARGIN_TWIP,
  DOCX_PAGE_HEIGHT_TWIP,
  DOCX_PAGE_WIDTH_TWIP,
  fitImageToBox,
} from "./docxLayout";

export { fitImageToBox };

export async function createPdf(api: ExcalidrawImperativeAPI): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const png = await createPng(api);
  const bitmap = await createImageBitmap(png);
  const page = pdfPageSize(bitmap.width, bitmap.height);
  const doc = new jsPDF({ unit: "mm", format: [page.width, page.height], orientation: page.orientation });
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(png);
  });
  doc.addImage(dataUrl, "PNG", 0, 0, page.width, page.height);
  return doc.output("blob");
}

/** Get all frames from the scene, sorted by their position (top-left to bottom-right). */
function getFrames(api: ExcalidrawImperativeAPI): ExcalidrawFrameElement[] {
  const elements = api.getSceneElements() as unknown as ExcalidrawElement[];
  const frames = elements.filter((el): el is ExcalidrawFrameElement => el.type === "frame");
  // Sort frames by Y then X for top-to-bottom, left-to-right order
  return frames.sort((a, b) => {
    const dy = a.y - b.y;
    if (Math.abs(dy) > 10) return dy; // rows separated by ~10px
    return a.x - b.x;
  });
}

/** Translate elements so that the given bounds' top-left becomes (0,0). */
function translateElements(
  elements: readonly ExcalidrawElement[],
  bounds: { x: number; y: number }
): ExcalidrawElement[] {
  return elements.map((el) => ({
    ...el,
    x: el.x - bounds.x,
    y: el.y - bounds.y,
  }));
}

/** Export as PPTX - one slide per frame, or single slide if no frames. */
export async function createPptx(api: ExcalidrawImperativeAPI): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pres = new PptxGenJS();

  const frames = getFrames(api);
  const elements = api.getSceneElements() as unknown as ExcalidrawElement[];
  const appState = api.getAppState();
  const files = api.getFiles();

  // If no frames, export entire canvas as one slide
  const framesToExport = frames.length > 0 ? frames : [null];

  for (const frame of framesToExport) {
    const slide = pres.addSlide();

    // Calculate export bounds and elements
    let exportElements: ExcalidrawElement[];

    if (frame) {
      // Export frame contents - get elements inside the frame
      const frameElements = elements.filter((el) => {
        if (el.type === "frame" || el.isDeleted) return false;
        return (
          el.x >= frame.x &&
          el.y >= frame.y &&
          el.x + (el.width ?? 0) <= frame.x + frame.width &&
          el.y + (el.height ?? 0) <= frame.y + frame.height
        );
      });
      exportElements = translateElements(frameElements, { x: frame.x, y: frame.y });
    } else {
      const nonFrameElements = elements.filter((el) => el.type !== "frame" && !el.isDeleted);
      exportElements = nonFrameElements;
      if (nonFrameElements.length > 0) {
        const minX = Math.min(...nonFrameElements.map((el) => el.x));
        const minY = Math.min(...nonFrameElements.map((el) => el.y));
        exportElements = translateElements(nonFrameElements, { x: minX, y: minY });
      } else {
        exportElements = [];
      }
    }

    // Export frame/content as PNG
    const pngBlob = await exportToBlob({
      elements: exportElements as any,
      appState: {
        ...appState,
        viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
        exportBackground: true,
        exportScale: 2, // Higher resolution for PPTX
        exportWithDarkMode: false, // Force light background for presentation
      },
      files,
      mimeType: "image/png",
      quality: 1,
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(pngBlob);
    });

    // Calculate slide dimensions (16:9 default)
    const slideWidth = 13.333; // inches
    const slideHeight = 7.5; // inches

    // Add image to slide, centered
    slide.addImage({
      data: dataUrl,
      x: 0,
      y: 0,
      w: slideWidth,
      h: slideHeight,
      sizing: { type: "contain", w: slideWidth, h: slideHeight },
    });

    // Add frame name as slide title if available
    if (frame?.name) {
      slide.addText(frame.name, {
        x: 0.5,
        y: 0.2,
        w: slideWidth - 1,
        h: 0.5,
        fontSize: 24,
        bold: true,
        color: "333333",
        align: "center",
      });
    }
  }

  return pres.write({ outputType: "blob" }) as Promise<Blob>;
}

/** Generate a thumbnail for a frame (small PNG data URL). */
export async function generateFrameThumbnail(
  api: ExcalidrawImperativeAPI,
  frame: ExcalidrawFrameElement,
  size = 200
): Promise<string> {
  const elements = api.getSceneElements() as unknown as ExcalidrawElement[];
  const appState = api.getAppState();
  const files = api.getFiles();

  // Get elements inside the frame
  const frameElements = elements.filter((el) => {
    if (el.type === "frame" || el.isDeleted) return false;
    return (
      el.x >= frame.x &&
      el.y >= frame.y &&
      el.x + (el.width ?? 0) <= frame.x + frame.width &&
      el.y + (el.height ?? 0) <= frame.y + frame.height
    );
  });

  const translated = translateElements(frameElements, { x: frame.x, y: frame.y });

  // Calculate scale to fit thumbnail size
  const frameAspect = frame.width / frame.height;
  const exportWidth = frameAspect >= 1 ? size : Math.round(size * frameAspect);
  const exportHeight = frameAspect >= 1 ? Math.round(size / frameAspect) : size;

  const pngBlob = await exportToBlob({
    elements: translated as any,
    appState: {
      ...appState,
      viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
      exportBackground: true,
      exportScale: Math.max(exportWidth, exportHeight) / Math.max(frame.width, frame.height),
      exportWithDarkMode: false,
    },
    files,
    mimeType: "image/png",
    quality: 0.8,
  });

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(pngBlob);
  });
}

/** Export selected frames as PDF with page numbers and optional speaker notes. */
export async function createPdfFromFrames(
  api: ExcalidrawImperativeAPI,
  options: FrameRangeOptions = {}
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const frames = getFrames(api);
  const targetFrames = options.frameIds
    ? frames.filter((f) => options.frameIds!.includes(f.id))
    : frames;

  if (targetFrames.length === 0) {
    // Fallback to full canvas export
    return createPdf(api);
  }

  const firstFrame = targetFrames[0];
  const elements = api.getSceneElements() as unknown as ExcalidrawElement[];
  const appState = api.getAppState();
  const files = api.getFiles();

  // Get dimensions from first frame
  const frameElements = elements.filter((el) => {
    if (el.type === "frame" || el.isDeleted) return false;
    return (
      el.x >= firstFrame.x &&
      el.y >= firstFrame.y &&
      el.x + (el.width ?? 0) <= firstFrame.x + firstFrame.width &&
      el.y + (el.height ?? 0) <= firstFrame.y + firstFrame.height
    );
  });
  const translated = translateElements(frameElements, { x: firstFrame.x, y: firstFrame.y });
  const testPng = await exportToBlob({
    elements: translated as any,
    appState: { ...appState, exportBackground: true, exportWithDarkMode: false },
    files,
    mimeType: "image/png",
    quality: 1,
  });
  const bitmap = await createImageBitmap(testPng);
  const page = pdfPageSize(bitmap.width, bitmap.height);

  const doc = new jsPDF({ unit: "mm", format: [page.width, page.height], orientation: page.orientation });

  for (let i = 0; i < targetFrames.length; i++) {
    if (i > 0) doc.addPage();

    const frame = targetFrames[i];
    const frameEls = elements.filter((el) => {
      if (el.type === "frame" || el.isDeleted) return false;
      return (
        el.x >= frame.x &&
        el.y >= frame.y &&
        el.x + (el.width ?? 0) <= frame.x + frame.width &&
        el.y + (el.height ?? 0) <= frame.y + frame.height
      );
    });
    const frameTranslated = translateElements(frameEls, { x: frame.x, y: frame.y });

    const pngBlob = await exportToBlob({
      elements: frameTranslated as any,
      appState: {
        ...appState,
        viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
        exportBackground: true,
        exportScale: 2,
        exportWithDarkMode: false,
      },
      files,
      mimeType: "image/png",
      quality: 1,
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(pngBlob);
    });

    doc.addImage(dataUrl, "PNG", 0, 0, page.width, page.height);

    // Page number
    if (options.pageNumbers) {
      doc.setFontSize(8);
      doc.setTextColor(128);
      doc.text(`${i + 1} / ${targetFrames.length}`, page.width - 15, page.height - 5, { align: "right" });
    }

    // Speaker notes (on a separate page or as text)
    if (options.includeSpeakerNotes && frame.customData?.speakerNotes) {
      doc.addPage();
      doc.setFontSize(12);
      doc.setTextColor(0);
      doc.text("Speaker Notes", 10, 15);
      doc.setFontSize(10);
      const lines = doc.splitTextToSize(frame.customData.speakerNotes, page.width - 20);
      doc.text(lines, 10, 25);
    }
  }

  return doc.output("blob");
}

/** Export selected frames as PPTX with page numbers and optional speaker notes. */
export async function createPptxFromFrames(
  api: ExcalidrawImperativeAPI,
  options: FrameRangeOptions = {}
): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pres = new PptxGenJS();

  const frames = getFrames(api);
  const targetFrames = options.frameIds
    ? frames.filter((f) => options.frameIds!.includes(f.id))
    : frames;

  if (targetFrames.length === 0) {
    return createPptx(api);
  }

  const elements = api.getSceneElements() as unknown as ExcalidrawElement[];
  const appState = api.getAppState();
  const files = api.getFiles();

  const slideWidth = 13.333; // inches
  const slideHeight = 7.5; // inches

  for (let i = 0; i < targetFrames.length; i++) {
    const frame = targetFrames[i];
    const slide = pres.addSlide();

    const frameEls = elements.filter((el) => {
      if (el.type === "frame" || el.isDeleted) return false;
      return (
        el.x >= frame.x &&
        el.y >= frame.y &&
        el.x + (el.width ?? 0) <= frame.x + frame.width &&
        el.y + (el.height ?? 0) <= frame.y + frame.height
      );
    });
    const frameTranslated = translateElements(frameEls, { x: frame.x, y: frame.y });

    const pngBlob = await exportToBlob({
      elements: frameTranslated as any,
      appState: {
        ...appState,
        viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
        exportBackground: true,
        exportScale: 2,
        exportWithDarkMode: false,
      },
      files,
      mimeType: "image/png",
      quality: 1,
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(pngBlob);
    });

    slide.addImage({
      data: dataUrl,
      x: 0,
      y: 0,
      w: slideWidth,
      h: slideHeight,
      sizing: { type: "contain", w: slideWidth, h: slideHeight },
    });

    // Frame name as title
    if (frame.name) {
      slide.addText(frame.name, {
        x: 0.5,
        y: 0.2,
        w: slideWidth - 1,
        h: 0.5,
        fontSize: 24,
        bold: true,
        color: "333333",
        align: "center",
      });
    }

    // Page number
    if (options.pageNumbers) {
      slide.addText(`${i + 1} / ${targetFrames.length}`, {
        x: slideWidth - 1.5,
        y: slideHeight - 0.5,
        w: 1,
        h: 0.3,
        fontSize: 10,
        color: "888888",
        align: "right",
      });
    }

    // Speaker notes
    if (options.includeSpeakerNotes && frame.customData?.speakerNotes) {
      slide.addNotes(frame.customData.speakerNotes);
    }
  }

  return pres.write({ outputType: "blob" }) as Promise<Blob>;
}

// ---------------------------------------------------------------------------
// DOCX export
// ---------------------------------------------------------------------------

/**
 * Export the whiteboard as a Word document: one landscape page per frame with
 * the frame name as a Heading 1, the page image fitted below it, and optional
 * speaker-note pages. Without frames the whole canvas becomes one page.
 */
export async function createDocxFromFrames(
  api: ExcalidrawImperativeAPI,
  options: FrameRangeOptions = {},
): Promise<Blob> {
  const {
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
  } = await import("docx");

  const frames = getFrames(api);
  const targetFrames = options.frameIds
    ? frames.filter((f) => options.frameIds!.includes(f.id))
    : frames;

  const elements = api.getSceneElements() as unknown as ExcalidrawElement[];
  const appState = api.getAppState();
  const files = api.getFiles();

  /** Render one frame, or the whole canvas when frame is null, to a PNG. */
  const renderToPng = async (frame: ExcalidrawFrameElement | null): Promise<Blob> => {
    let exportElements: ExcalidrawElement[];
    if (frame) {
      const frameElements = elements.filter((el) => {
        if (el.type === "frame" || el.isDeleted) return false;
        return (
          el.x >= frame.x &&
          el.y >= frame.y &&
          el.x + (el.width ?? 0) <= frame.x + frame.width &&
          el.y + (el.height ?? 0) <= frame.y + frame.height
        );
      });
      exportElements = translateElements(frameElements, { x: frame.x, y: frame.y });
    } else {
      const nonFrameElements = elements.filter(
        (el) => el.type !== "frame" && !el.isDeleted,
      );
      if (nonFrameElements.length > 0) {
        const minX = Math.min(...nonFrameElements.map((el) => el.x));
        const minY = Math.min(...nonFrameElements.map((el) => el.y));
        exportElements = translateElements(nonFrameElements, { x: minX, y: minY });
      } else {
        exportElements = [];
      }
    }
    return exportToBlob({
      elements: exportElements as any,
      appState: {
        ...appState,
        viewBackgroundColor: appState.viewBackgroundColor ?? "#ffffff",
        exportBackground: true,
        exportScale: 2,
        exportWithDarkMode: false,
      },
      files,
      mimeType: "image/png",
      quality: 1,
    });
  };

  // Without frames, export the whole canvas as a single page.
  const pagesToExport: (ExcalidrawFrameElement | null)[] =
    targetFrames.length > 0 ? targetFrames : [null];

  const children: InstanceType<typeof Paragraph>[] = [];

  for (let i = 0; i < pagesToExport.length; i += 1) {
    const frame = pagesToExport[i];
    const png = await renderToPng(frame);
    const bitmap = await createImageBitmap(png);
    const bytes = await png.arrayBuffer();

    const name = frame?.name?.trim() || "";
    const notes = options.includeSpeakerNotes
      ? (frame?.customData?.speakerNotes as string | undefined)
      : undefined;

    // Reserve heading space so the image stays on the same page.
    const boxHeight = name
      ? DOCX_CONTENT_HEIGHT_PX - DOCX_HEADING_HEIGHT_PX
      : DOCX_CONTENT_HEIGHT_PX;
    const fit = fitImageToBox(bitmap.width, bitmap.height, DOCX_CONTENT_WIDTH_PX, boxHeight);

    // First paragraph of the page carries the page break (and keepNext on the
    // heading keeps it glued to the image if Word's styles push them).
    const pageBreakBefore = i > 0;

    if (name) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          keepNext: true,
          pageBreakBefore,
          children: [new TextRun(name)],
        }),
      );
    }

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        pageBreakBefore: !name && pageBreakBefore,
        children: [
          new ImageRun({
            type: "png",
            data: bytes,
            transformation: { width: fit.width, height: fit.height },
            altText: {
              name: name || "Drawing",
              description: name
                ? `Exported page "${name}" from ocawhiteboard`
                : "Exported drawing from ocawhiteboard",
            },
          }),
        ],
      }),
    );

    if (notes && notes.trim()) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          pageBreakBefore: true,
          children: [new TextRun("Speaker notes")],
        }),
      );
      for (const line of notes.split(/\r?\n/)) {
        children.push(new Paragraph({ children: [new TextRun(line)] }));
      }
    }
  }

  const sectionProperties = {
    page: {
      size: {
        orientation: PageOrientation.LANDSCAPE,
        width: DOCX_PAGE_WIDTH_TWIP,
        height: DOCX_PAGE_HEIGHT_TWIP,
      },
      margin: {
        top: DOCX_MARGIN_TWIP,
        right: DOCX_MARGIN_TWIP,
        bottom: DOCX_MARGIN_TWIP,
        left: DOCX_MARGIN_TWIP,
      },
    },
  };

  const footers = options.pageNumbers
    ? {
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
      }
    : undefined;

  const doc = new Document({
    creator: "ocawhiteboard",
    description: "Exported from ocawhiteboard",
    sections: [{ properties: sectionProperties, footers, children }],
  });

  return Packer.pack(doc, "blob");
}

