import { useCallback, useEffect, useRef, useState } from "react";
import {
  PDF_DEFAULT_DPI,
  PDF_DPI_CHOICES,
  PdfImportError,
  countPdfPages,
  loadPdfPages,
  parsePageSelection,
  pickPdfFile,
  type PdfPageImage,
} from "../desktop/pdf";
import { useFocusTrap } from "./useFocusTrap";

export type PdfImportResult = {
  pages: PdfPageImage[];
  fileName: string;
  useFrames: boolean;
  clamped: boolean;
};

type Props = {
  /** Called with the rendered pages when the import finishes. */
  onImport: (result: PdfImportResult) => void;
  onClose: () => void;
  /** Pre-picked file, e.g. from a drag-drop or a file-association launch. */
  initialFile?: { name: string; bytes: ArrayBuffer } | null;
};

type Phase = "pick" | "ready" | "loading" | "done";

export function PdfImportDialog({ onImport, onClose, initialFile }: Props) {
  const [phase, setPhase] = useState<Phase>(initialFile ? "ready" : "pick");
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer } | null>(initialFile ?? null);
  const [numPages, setNumPages] = useState<number | null>(null);
  const [dpi, setDpi] = useState<number>(PDF_DEFAULT_DPI);
  const [pageRange, setPageRange] = useState("");
  const [useFrames, setUseFrames] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  useFocusTrap(dialogRef);

  // Inspect a newly picked (or dropped) file.
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setPhase("loading");
    setError(null);
    setNumPages(null);
    (async () => {
      try {
        const count = await countPdfPages(file.bytes);
        if (cancelled) return;
        setNumPages(count);
        setPhase("ready");
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof PdfImportError
            ? err.message
            : "The PDF could not be opened. It may be corrupt or password-protected.",
        );
        setPhase("pick");
        setFile(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const chooseFile = useCallback(async () => {
    setError(null);
    try {
      const picked = await pickPdfFile();
      if (picked) {
        setFile(picked);
        setPageRange("");
        setDpi(PDF_DEFAULT_DPI);
      }
    } catch {
      setError("The file could not be read.");
    }
  }, []);

  const startImport = useCallback(async () => {
    if (!file || numPages === null) return;
    const parsed = parsePageSelection(pageRange, numPages);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }

    setError(null);
    setPhase("loading");
    setProgress({ done: 0, total: parsed.pages.length });
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await loadPdfPages(file.bytes, {
        dpi,
        pages: parsed.pages,
        signal: controller.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setPhase("done");
      onImport({
        pages: result.pages,
        fileName: file.name,
        useFrames,
        clamped: result.clamped,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setPhase("ready");
        setProgress(null);
        return;
      }
      setError(
        err instanceof PdfImportError
          ? err.message
          : err instanceof Error
            ? err.message
            : "The PDF pages could not be rendered.",
      );
      setPhase("ready");
      setProgress(null);
    }
  }, [file, numPages, pageRange, dpi, useFrames, onImport]);

  const cancelImport = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
    } else {
      // Still counting pages: nothing to abort, so just close.
      onClose();
    }
  }, [onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && phase !== "loading") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, phase]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const busy = phase === "loading" && !numPages;

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        ref={dialogRef}
        className="dialog pdf-import-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Insert PDF"
        tabIndex={-1}
      >
        <h2>Insert PDF</h2>

        {phase === "pick" && (
          <>
            <p>
              Choose a PDF to place on the whiteboard. Pages are inserted as images you can
              draw and annotate over.
            </p>
            {error && <p className="pdf-import-error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="primary" onClick={() => void chooseFile()}>
                Choose PDF…
              </button>
            </div>
          </>
        )}

        {(phase === "ready" || phase === "loading" || phase === "done") && file && (
          <>
            <p className="pdf-import-file" title={file.name}>
              {file.name}
              {numPages !== null && ` · ${numPages} ${numPages === 1 ? "page" : "pages"}`}
            </p>

            {error && <p className="pdf-import-error">{error}</p>}

            <div className="settings-field">
              <label htmlFor="pdf-dpi">Quality</label>
              <select
                id="pdf-dpi"
                className="settings-select"
                value={dpi}
                disabled={phase === "loading"}
                onChange={(event) => setDpi(Number(event.target.value))}
              >
                {PDF_DPI_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {choice === 72 ? "Draft (72 dpi, fastest)" : choice === 150 ? "Standard (150 dpi)" : "High (300 dpi, large files)"}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="pdf-range">Pages</label>
              <input
                id="pdf-range"
                className="settings-input"
                type="text"
                value={pageRange}
                disabled={phase === "loading"}
                placeholder={numPages !== null ? `All pages (1-${numPages}), or e.g. 1-3, 7` : ""}
                onChange={(event) => setPageRange(event.target.value)}
              />
              <p className="settings-hint">
                Leave empty for every page. Ranges like 2-5 and lists like 1,3,7-9 work.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="pdf-frames">Frame per page</label>
              <input
                id="pdf-frames"
                type="checkbox"
                checked={useFrames}
                disabled={phase === "loading"}
                onChange={(event) => setUseFrames(event.target.checked)}
              />
              <span className="settings-hint">
                Wrap each page in a named frame so Presentation Mode and frame exports treat
                pages as slides.
              </span>
            </div>

            {progress && (
              <div className="pdf-import-progress" role="status">
                <div className="pdf-import-progress-bar">
                  <div
                    className="pdf-import-progress-fill"
                    style={{
                      width: progress.total > 0 ? `${(progress.done / progress.total) * 100}%` : "0%",
                    }}
                  />
                </div>
                <span>
                  Rendering page {progress.done} of {progress.total}…
                </span>
              </div>
            )}

            <div className="dialog-actions">
              {phase === "loading" ? (
                <button type="button" onClick={cancelImport}>
                  Cancel
                </button>
              ) : (
                <>
                  <button type="button" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => void startImport()}
                  >
                    Import
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}