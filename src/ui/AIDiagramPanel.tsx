import { useEffect, useRef, useState } from "react";
import {
  generateDiagram,
  type AIError,
  type AISettings,
} from "../desktop/ai";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

type Props = {
  settings: AISettings;
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  onConfigure: () => void;
};

/** Prompt the user for a diagram description, generate it via the configured
 * AI provider, and insert the resulting elements into the active canvas. */
export function AIDiagramPanel({
  settings,
  api,
  onClose,
  onConfigure,
}: Props) {
  const [prompt, setPrompt] = useState("");
  const [status, setStatus] = useState<"idle" | "generating" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [elementCount, setElementCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const errorMessage = (err: unknown): string => {
    const aiErr = err as { error?: AIError } | null;
    if (aiErr && aiErr.error) {
      switch (aiErr.error.type) {
        case "not-configured":
          return "AI is not configured. Open Settings and set up a provider.";
        case "no-key":
          return "No API key configured. Open Settings and enter your key.";
        case "auth":
          return "Authentication failed. Check your API key in Settings.";
        case "network":
          return `Network error: ${aiErr.error.message}`;
        case "invalid-response":
          return `The AI returned an invalid response: ${aiErr.error.message}`;
        default:
          return aiErr.error.message;
      }
    }
    return err instanceof Error ? err.message : "An unknown error occurred.";
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("generating");
    setError(null);

    try {
      const result = await generateDiagram(settings, prompt, controller.signal);

      if (result.elements.length === 0) {
        setStatus("error");
        setError("The AI returned no diagram elements. Try rephrasing your prompt.");
        return;
      }

      // Insert generated elements into the active canvas.
      const instance = api();
      const current = instance.getSceneElements();
      instance.updateScene({
        elements: [...current, ...result.elements] as any,
        appState: instance.getAppState(),
      });

      // Center the view on the inserted elements so they are visible.
      try {
        instance.scrollToContent?.();
      } catch {
        /* scrollToContent may not be available */
      }

      setElementCount(result.elements.length);
      setStatus("done");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setStatus("error");
      setError(errorMessage(err));
    }
  };

  const isConfigured = settings.enabled && Boolean(settings.apiKey?.trim() || !getProviderPreset(settings.provider).requiresKey);

  return (
    <div
      className="dialog-backdrop ai-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="dialog ai-diagram-panel"
        role="dialog"
        aria-modal="true"
        aria-label="AI diagram from text"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2>AI diagram from text</h2>
        <p className="ai-hint">
          Describe a diagram and the AI will draw it as editable shapes on the
          canvas.
        </p>

        {!isConfigured ? (
          <div className="ai-unconfigured">
            <p>AI is not configured yet.</p>
            <button type="button" className="primary" onClick={onConfigure}>
              Open AI settings
            </button>
          </div>
        ) : (
          <>
            <div className="ai-field">
              <label htmlFor="ai-prompt">Describe the diagram</label>
              <textarea
                id="ai-prompt"
                className="ai-textarea"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="e.g. A flowchart with three steps: collect data, analyze, report"
                rows={4}
              />
            </div>
            <div className="dialog-actions">
              {status === "done" ? (
                <>
                  <button type="button" onClick={onClose}>
                    Close
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={onClose}
                  >
                    Done ({elementCount} element(s) inserted)
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={handleGenerate}
                    disabled={status === "generating" || !prompt.trim()}
                  >
                    {status === "generating" ? "Generating…" : "Generate diagram"}
                  </button>
                </>
              )}
            </div>
            {error && <p className="ai-error">{error}</p>}

            {status === "done" && (
              <div className="ai-result">
                <p>
                  {elementCount} element(s) generated and inserted into the canvas.
                </p>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function getProviderPreset(provider: string): { requiresKey: boolean } {
  // Minimal inline check to avoid circular import; the real preset list is in ai.ts.
  const localProviders = new Set(["ollama", "lmstudio"]);
  return { requiresKey: !localProviders.has(provider) };
}
