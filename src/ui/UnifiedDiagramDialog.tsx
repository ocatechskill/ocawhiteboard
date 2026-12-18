import { useState } from "react";
import { MermaidImportPanel } from "./MermaidImportPanel";
import { AIDiagramChatPanel } from "./AIDiagramChatPanel";
import type { AISettings } from "../desktop/ai";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

type Tab = "mermaid" | "ai";

type Props = {
  api: () => ExcalidrawImperativeAPI;
  settings: AISettings;
  onClose: () => void;
  onConfigure: () => void;
  /** Which tab to show when the dialog opens. Defaults to Mermaid. */
  initialTab?: Tab;
};

/**
 * Unified diagram dialog with two togglable tabs:
 * - "Mermaid to ocawhiteboard": paste Mermaid code, convert to editable shapes
 * - "Text To Diagram": AI chat to generate a diagram from text
 *
 * Both Help menu entries ("Mermaid to ocawhiteboard" and "Text To Diagram")
 * open this same dialog on their respective tab.
 */
export function UnifiedDiagramDialog({
  api,
  settings,
  onClose,
  onConfigure,
  initialTab = "mermaid",
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);

  return (
    <div
      className="dialog-backdrop diagram-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="dialog diagram-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Diagram"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="diagram-header">
          <h2>
            {tab === "mermaid" ? "Mermaid to ocawhiteboard" : "Text To Diagram"}
          </h2>
          <div className="diagram-tabs">
            <button
              type="button"
              className={`diagram-tab ${tab === "mermaid" ? "active" : ""}`}
              onClick={() => setTab("mermaid")}
            >
              Mermaid to ocawhiteboard
            </button>
            <button
              type="button"
              className={`diagram-tab ${tab === "ai" ? "active" : ""}`}
              onClick={() => setTab("ai")}
            >
              Text To Diagram
            </button>
          </div>
          {tab === "ai" && (
            <div className="diagram-actions">
              <button
                type="button"
                className="diagram-btn"
                onClick={onConfigure}
              >
                Configure AI
              </button>
            </div>
          )}
        </header>

        <div className="diagram-body">
          {tab === "mermaid" ? (
            <MermaidImportPanel api={api} onClose={onClose} inline />
          ) : (
            <AIDiagramChatPanel
              settings={settings}
              api={api}
              onClose={onClose}
              onConfigure={onConfigure}
              inline
            />
          )}
        </div>
      </section>
    </div>
  );
}
