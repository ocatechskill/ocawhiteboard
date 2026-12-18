import { useState } from "react";
import { mermaidToExcalidraw } from "../desktop/mermaid";
import { normalizeAIElements } from "../desktop/ai";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

type Props = {
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  /** When true, renders only the inner section (no backdrop) for use inside a tabbed dialog. */
  inline?: boolean;
};

/** Paste Mermaid diagram code, convert to Excalidraw shapes, insert into canvas. */
export function MermaidImportPanel({ api, onClose, inline }: Props) {
  const [mermaidText, setMermaidText] = useState("");
  const [status, setStatus] = useState<"idle" | "converting" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [elements, setElements] = useState<Array<Record<string, unknown>>>([]);

  const handleConvert = async () => {
    if (!mermaidText.trim()) return;
    setStatus("converting");
    setError(null);

    try {
      const result = await mermaidToExcalidraw(mermaidText);
      setElements(result.elements);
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
      className={`dialog mermaid-panel ${inline ? "inline" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Mermaid to ocawhiteboard"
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
          onChange={(event) => setMermaidText(event.target.value)}
          placeholder="flowchart TD\n    A[Start] --> B{Decision}\n    B -->|Yes| C[Done]\n    B -->|No| D[Retry]"
          rows={10}
        />
      </div>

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
