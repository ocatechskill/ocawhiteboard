import { useEffect, useMemo, useRef, useState } from "react";
import { mermaidToExcalidraw } from "../desktop/mermaid";
import { normalizeAIElements } from "../desktop/ai";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { sanitizeSvg } from "./safeSvg";
import { useFocusTrap } from "./useFocusTrap";

type TabState = "idle" | "converting" | "done" | "error";

type Props = {
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  /** When true, renders only the inner section (no backdrop) for use inside a tabbed dialog. */
  inline?: boolean;
  /** Pre-loaded Mermaid code (for preview when tab is active). */
  code?: string;
  /** Callback when code changes (for live preview debounce). */
  onCodeChange?: (code: string) => void;
  /** Preview state from the parent (live SVG or error). */
  preview?: { svg: string | null; error: string | null };
};

/** Paste Mermaid diagram code, convert to Excalidraw shapes, insert into canvas. */
export function MermaidImportPanel({
  api,
  onClose,
  inline,
  code,
  onCodeChange,
  preview,
}: Props) {
  const [mermaidText, setMermaidText] = useState(code ?? "");
  const [status, setStatus] = useState<TabState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [elements, setElements] = useState<Array<Record<string, unknown>>>([]);
  const panelRef = useRef<HTMLElement>(null);
  // When embedded in the unified diagram window the parent owns the focus
  // trap and Escape handling; standalone usage manages both here.
  useFocusTrap(panelRef, !inline);

  useEffect(() => {
    if (inline) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [inline, onClose]);

  // Live preview: when parent passes preview state, just show it and wait for Convert
  const showLivePreview = !!preview && !!code && status === "idle";
  const safePreviewSvg = useMemo(
    () => (preview?.svg ? sanitizeSvg(preview.svg) : ""),
    [preview?.svg],
  );

  const handleCodeChange = (val: string) => {
    setMermaidText(val);
    onCodeChange?.(val);
  };

  const handleConvert = async () => {
    if (!mermaidText.trim()) return;
    setStatus("converting");
    setError(null);
    try {
      const result = await mermaidToExcalidraw(mermaidText);
      setElements(normalizeAIElements(result.elements));
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Conversion failed.");
    }
  };

  const handleInsert = () => {
    try {
      const instance = api();
      const current = instance.getSceneElements();
      const normalized = normalizeAIElements(elements);
      instance.updateScene({
        elements: [...current, ...normalized] as any,
        appState: instance.getAppState(),
      });

      // Center the view on the inserted elements so they are visible.
      try {
        instance.scrollToContent?.(normalized as any, { fitToContent: true, animate: true });
      } catch {
        try {
          instance.scrollToContent?.();
        } catch {
          /* scrollToContent may not be available */
        }
      }

      onClose();
    } catch {
      /* editor not ready */
    }
  };

  const content = (
    <section
      ref={panelRef}
      className={`dialog mermaid-panel ${inline ? "inline" : ""}`}
      {...(inline
        ? { role: "region" as const, "aria-label": "Mermaid to ocawhiteboard" }
        : { role: "dialog" as const, "aria-modal": true, "aria-label": "Mermaid to ocawhiteboard" })}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {!inline && <h2>Mermaid to ocawhiteboard</h2>}
      <p className="mermaid-hint">
        Paste Mermaid diagram code (flowchart, sequence diagram, etc.) to
        convert it into editable shapes.
      </p>

      <div className="mermaid-field">
        <label htmlFor="mermaid-text">Mermaid code</label>
        <textarea
          id="mermaid-text"
          className="mermaid-textarea"
          value={mermaidText}
          onChange={(event) => handleCodeChange(event.target.value)}
          placeholder="flowchart TD\n    A[Start] --> B{Decision}\n    B -->|Yes| C[Done]\n    B -->|No| D[Retry]"
          rows={10}
        />
      </div>

      {showLivePreview && (
        <div className="mermaid-live-preview">
          <p>Live preview:</p>
          <div
            dangerouslySetInnerHTML={{
              __html: safePreviewSvg,
            }}
          />
          {preview?.error && (
            <p style={{ marginTop: "8px", color: "#dc2626" }}>
              {preview.error}
            </p>
          )}
        </div>
      )}

      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          onClick={handleConvert}
          disabled={status === "converting" || !mermaidText.trim()}
        >
          {status === "converting" ? "Converting…" : "Convert"}
        </button>
      </div>

      {error && <p className="mermaid-error">{error}</p>}

      {status === "done" && elements.length > 0 && (
        <div className="mermaid-result">
          <p>{elements.length} element(s) converted.</p>
          <button type="button" className="primary" onClick={handleInsert}>
            Insert into canvas
          </button>
        </div>
      )}
    </section>
  );

  if (inline) return content;

  return (
    <div
      className="dialog-backdrop mermaid-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      {content}
    </div>
  );
}
