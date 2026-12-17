import { useEffect, useRef, useState } from "react";
import { generateDiagram, normalizeAIElements, genId } from "../desktop/ai";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { AISettings } from "../desktop/ai";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mermaidCode?: string;
  diagramElements?: Array<Record<string, unknown>>;
};

type Props = {
  settings: AISettings;
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  onConfigure: () => void;
};

/** AI diagram chat interface: chat on left, diagram preview on right.
 * Users refine diagrams through conversation, then insert into canvas. */
export function AIDiagramChatPanel({ settings, api, onClose, onConfigure }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"idle" | "generating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [inserted, setInserted] = useState(false);
  const [requestsLeft, setRequestsLeft] = useState(6);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Render Mermaid preview as SVG
  useEffect(() => {
    const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant" && m.mermaidCode);
    if (!lastAssistantMsg?.mermaidCode) {
      if (previewRef.current) previewRef.current.innerHTML = "";
      return;
    }
    if (!previewRef.current) return;

    // Mermaid is available as a global from the bundler; render SVG into preview
    (window as unknown as { mermaid?: { render: (id: string, text: string) => Promise<{ svg: string }> } })
      .mermaid?.render(
        `mermaid-${Date.now()}`,
        lastAssistantMsg.mermaidCode,
      )
      .then(({ svg }) => {
        if (previewRef.current) previewRef.current.innerHTML = svg;
        // Make SVG responsive
        const svgEl = previewRef.current?.querySelector("svg");
        if (svgEl) {
          svgEl.style.width = "100%";
          svgEl.style.height = "100%";
          svgEl.style.maxWidth = "none";
        }
      })
      .catch(() => {
        if (previewRef.current) previewRef.current.innerHTML = `<div style="padding:20px;color:#dc2626;">Unable to render diagram preview.</div>`;
      });
  }, [messages]);

  const scrollToBottom = () => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const isConfigured = settings.enabled && Boolean(settings.apiKey?.trim() || !getProviderPreset(settings.provider).requiresKey);

  const handleGenerate = async (prompt: string) => {
    if (!prompt.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    // Add user message
    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: "user", content: prompt };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setStatus("generating");
    setError(null);

    try {
      const result = await generateDiagram(settings, prompt, controller.signal);

      const mermaidCode = extractMermaidFromAI(result.elements);

      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "Here's your diagram:",
        mermaidCode,
        diagramElements: normalizeAIElements(result.elements),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setStatus("idle");
      setRequestsLeft((prev) => Math.max(0, prev - 1));
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setStatus("error");
      setError(err instanceof Error ? err.message : "Generation failed.");
    }
  };

  const handleInputSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!input.trim() || status === "generating") return;
    void handleGenerate(input);
  };

  const handleInsert = () => {
    const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant" && m.diagramElements);
    if (!lastAssistantMsg?.diagramElements) return;

    try {
      const instance = api();
      const current = instance.getSceneElements();
      instance.updateScene({
        elements: [...current, ...lastAssistantMsg.diagramElements] as any,
        appState: instance.getAppState(),
      });
      try {
        instance.scrollToContent?.();
      } catch {
        /* ignore */
      }
      setInserted(true);
      setTimeout(() => onClose(), 300);
    } catch {
      /* editor not ready */
    }
  };

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
    setStatus("idle");
    setError(null);
    setInserted(false);
    setRequestsLeft(6);
    previewRef.current!.innerHTML = "";
  };

  const canGenerate = isConfigured && status !== "generating" && requestsLeft > 0;

  return (
    <div
      className="dialog-backdrop ai-chat-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="dialog ai-chat-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Text to diagram"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="ai-chat-header">
          <div className="ai-chat-tabs">
            <button type="button" className="ai-chat-tab active">
              Text to diagram <span className="ai-chat-tab-badge">AI Beta</span>
            </button>
            <button type="button" className="ai-chat-tab">
              Mermaid
            </button>
          </div>
          <div className="ai-chat-header-actions">
            <button type="button" className="ai-chat-new-chat" onClick={handleNewChat}>
              New Chat
            </button>
            <button type="button" className="ai-chat-refresh" title="Refresh">
              ↻
            </button>
          </div>
        </div>

        <div className="ai-chat-body">
          {/* Left column: Chat */}
          <div className="ai-chat-left">
            <div className="ai-chat-messages" ref={scrollRef}>
              {messages.map((msg) => (
                <div key={msg.id} className={`ai-chat-message ai-chat-${msg.role}`}>
                  <div className="ai-chat-message-header">
                    <span className="ai-chat-message-role">
                      {msg.role === "user" ? "You" : "AI Assistant"}
                    </span>
                    <span className="ai-chat-message-time">{new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <div className="ai-chat-message-content">
                    {msg.role === "user" ? (
                      <p>{msg.content}</p>
                    ) : (
                      <>
                        <p>{msg.content}</p>
                        {msg.mermaidCode && (
                          <div className="ai-chat-mermaid-block">
                            <pre>{msg.mermaidCode}</pre>
                            <button type="button" className="ai-chat-code-actions" title="Copy">
                              <span>⋮</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
              {status === "generating" && (
                <div className="ai-chat-message ai-chat-assistant ai-chat-generating">
                  <div className="ai-chat-message-header">
                    <span className="ai-chat-message-role">AI Assistant</span>
                    <span className="ai-chat-message-time">{new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <div className="ai-chat-message-content">
                    <div className="ai-chat-generating">
                      <span>Generating diagram</span>
                      <span className="ai-chat-dots">...</span>
                    </div>
                  </div>
                </div>
              )}
              {error && (
                <div className="ai-chat-message ai-chat-error">
                  <div className="ai-chat-message-content">{error}</div>
                </div>
              )}
            </div>

            {!isConfigured ? (
              <div className="ai-chat-unconfigured">
                <p>AI is not configured yet.</p>
                <button type="button" className="ai-chat-btn-primary" onClick={onConfigure}>
                  Open AI settings
                </button>
              </div>
            ) : (
              <form className="ai-chat-input-form" onSubmit={handleInputSubmit}>
                <div className="ai-chat-input-wrapper">
                  <textarea
                    id="ai-chat-input"
                    className="ai-chat-input"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Continue refining your diagram..."
                    rows={1}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        handleInputSubmit(event);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="ai-chat-submit"
                    disabled={!input.trim() || status === "generating" || !canGenerate}
                    title={requestsLeft <= 0 ? "No requests left today" : undefined}
                  >
                    →
                  </button>
                </div>
                <div className="ai-chat-input-footer">
                  <span className="ai-chat-requests-left">{requestsLeft} requests left today</span>
                  <span className="ai-chat-view-mermaid">
                    View as Mermaid →
                  </span>
                </div>
              </form>
            )}
          </div>

          {/* Right column: Diagram preview */}
          <div className="ai-chat-right">
            <div className="ai-chat-preview">
              {previewRef.current ? (
                <div ref={previewRef} className="ai-chat-preview-svg" />
              ) : null}
              {!messages.some((m) => m.role === "assistant" && m.mermaidCode) && (
                <div className="ai-chat-preview-empty">
                  <p>Your diagram will appear here.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="ai-chat-footer">
          {inserted ? (
            <span className="ai-chat-inserted">Inserted into canvas</span>
          ) : lastAssistantHasDiagram() ? (
            <button type="button" className="ai-chat-insert-btn" onClick={handleInsert}>
              Insert →
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );

  function lastAssistantHasDiagram(): boolean {
    return messages.some((m) => m.role === "assistant" && m.diagramElements);
  }

  function getProviderPreset(provider: string): { requiresKey: boolean } {
    const localProviders = new Set(["ollama", "lmstudio"]);
    return { requiresKey: !localProviders.has(provider) };
  }

  /** Extract Mermaid code from AI response elements or generate from prompt context. */
  function extractMermaidFromAI(elements: Array<Record<string, unknown>>): string {
    // If the AI returned Mermaid code directly in any element's text, use it
    for (const el of elements) {
      if (typeof el.text === "string" && el.text.includes("-->")) {
        return el.text;
      }
    }
    // Otherwise generate a simple Mermaid from the elements
    const lines: string[] = ["flowchart TD"];
    for (const el of elements) {
      const id = String(el.id ?? genId());
      const label = String(el.text ?? el.label ?? "Node");
      const safeLabel = label.replace(/"/g, '\\"');
      lines.push(`  ${id}["${safeLabel}"]`);
    }
    // Connect sequential nodes
    for (let i = 1; i < elements.length; i++) {
      lines.push(`  ${String(elements[i - 1].id ?? genId())} --> ${String(elements[i].id ?? genId())}`);
    }
    return lines.join("\n");
  }
}
