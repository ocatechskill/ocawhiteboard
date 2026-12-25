import { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";
import { generateDiagram } from "../desktop/ai";
import { MermaidImportPanel } from "./MermaidImportPanel";
import { sanitizeSvg } from "./safeSvg";
import { copyText } from "./clipboard";
import { useFocusTrap } from "./useFocusTrap";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { AISettings } from "../desktop/ai";

type Tab = "ai" | "mermaid";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Creation timestamp so the transcript keeps real send times. */
  at: number;
  mermaidCode?: string;
  diagramElements?: Array<Record<string, unknown>>;
};

type PreviewState = {
  svg: string | null;
  error: string | null;
};

type Props = {
  settings: AISettings;
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  onConfigure: () => void;
  /** Which tab to show when the panel opens. Defaults to "ai". */
  initialTab?: Tab;
  /** When true, renders only the inner section (no backdrop) for use inside a tabbed dialog. */
  inline?: boolean;
};

/** Unified diagram window: Text To Diagram (AI chat) and Mermaid to ocawhiteboard
 * share the same window. Users toggle between the two tabs without closing.
 * Both tabs show a live Mermaid preview that updates as you type. */
export function AIDiagramChatPanel({
  settings,
  api,
  onClose,
  onConfigure,
  initialTab = "ai",
  inline,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);

  // ---- Shared live Mermaid code preview state (used by Mermaid tab) ----
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<PreviewState>({ svg: null, error: null });
  const previewTimeoutRef = useRef<number | null>(null);

  // Debounced preview render for the Mermaid tab
  useEffect(() => {
    if (previewTimeoutRef.current != null) {
      clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }
    if (!code.trim()) {
      setPreview({ svg: null, error: null });
      return;
    }
    previewTimeoutRef.current = window.setTimeout(() => {
      mermaid.initialize({
        startOnLoad: false,
        theme: "default",
        securityLevel: "strict",
      });
      const renderId = `ocawbMermaid${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}`;
      mermaid
        .render(renderId, code)
        .then(({ svg }) => {
          setPreview({ svg, error: null });
        })
        .catch((err) => {
          console.error("Mermaid render error:", err);
          setPreview({ svg: null, error: "Unable to render diagram." });
        });
    }, 300);

    return () => {
      if (previewTimeoutRef.current != null) {
        clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }
    };
  }, [code]);

  // ---- AI chat state (only used when tab === "ai") ----
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"idle" | "generating" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [inserted, setInserted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useFocusTrap(sectionRef, !inline);

  // Render Mermaid preview as SVG from AI assistant messages (AI tab only)
  useEffect(() => {
    if (tab !== "ai") {
      if (previewRef.current) previewRef.current.innerHTML = "";
      return;
    }
    const lastAssistantMsg = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.mermaidCode);
    if (!lastAssistantMsg?.mermaidCode) {
      if (previewRef.current) previewRef.current.innerHTML = "";
      return;
    }
    let cancelled = false;
    const renderId = `ocawbMermaid${Date.now()}`;
    mermaid.initialize({
      startOnLoad: false,
      theme: "default",
      securityLevel: "strict",
    });
    mermaid
      .render(renderId, lastAssistantMsg.mermaidCode)
      .then(({ svg }) => {
        if (cancelled || !previewRef.current) return;
        previewRef.current.innerHTML = sanitizeSvg(svg);
        const svgEl = previewRef.current.querySelector("svg");
        if (svgEl) {
          svgEl.style.width = "100%";
          svgEl.style.height = "100%";
          svgEl.style.maxWidth = "none";
        }
      })
      .catch(() => {
        if (!cancelled && previewRef.current) {
          const note = document.createElement("div");
          note.style.padding = "20px";
          note.style.color = "#dc2626";
          note.textContent = "Unable to render diagram preview.";
          previewRef.current.replaceChildren(note);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [messages, tab]);

  const scrollToBottom = () => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  };

  useEffect(() => {
    if (tab === "ai") scrollToBottom();
  }, [messages, tab]);

  const isConfigured =
    settings.enabled &&
    Boolean(settings.apiKey?.trim() || !getProviderPreset(settings.provider).requiresKey);

  const handleGenerate = async (prompt: string) => {
    if (!prompt.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: prompt,
      at: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setStatus("generating");
    setError(null);

    try {
      const result = await generateDiagram(settings, prompt, controller.signal);

      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "Here's your diagram:",
        at: Date.now(),
        mermaidCode: result.mermaidCode,
        diagramElements: result.elements,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setStatus("idle");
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
    const lastAssistantMsg = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.diagramElements);
    if (!lastAssistantMsg?.diagramElements) return;

    try {
      const instance = api();
      const current = instance.getSceneElements();
      instance.updateScene({
        elements: [...current, ...lastAssistantMsg.diagramElements] as any,
        appState: instance.getAppState(),
      });
      try {
        instance.scrollToContent?.(lastAssistantMsg.diagramElements as any, {
          fitToContent: true,
          animate: true,
        });
      } catch {
        try {
          instance.scrollToContent?.();
        } catch {
          /* ignore */
        }
      }
      setInserted(true);
      setTimeout(() => onClose(), 300);
    } catch {
      /* editor not ready */
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setMessages([]);
    setInput("");
    setStatus("idle");
    setError(null);
    setInserted(false);
    setCopiedId(null);
    if (previewRef.current) previewRef.current.innerHTML = "";
  };

  const canGenerate = isConfigured && status !== "generating";

  const handleCopyCode = async (message: ChatMessage) => {
    if (!message.mermaidCode) return;
    const ok = await copyText(message.mermaidCode);
    if (!ok) return;
    setCopiedId(message.id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === message.id ? null : current));
    }, 1800);
  };

  const handleViewAsMermaid = () => {
    const lastAssistantMsg = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.mermaidCode);
    if (!lastAssistantMsg?.mermaidCode) return;
    setCode(lastAssistantMsg.mermaidCode);
    setTab("mermaid");
  };

  const lastAssistantHasDiagram = messages.some(
    (m) => m.role === "assistant" && m.diagramElements,
  );

  const headerTitle = tab === "ai" ? "Text To Diagram" : "Mermaid to ocawhiteboard";

  const content = (
    <section
      ref={sectionRef}
      className={`dialog ai-chat-panel ${inline ? "inline" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="ai-chat-header">
        <div className="ai-chat-tabs">
          <button
            type="button"
            className={`ai-chat-tab ${tab === "ai" ? "active" : ""}`}
            onClick={() => setTab("ai")}
          >
            Text to diagram <span className="ai-chat-tab-badge">AI Beta</span>
          </button>
          <button
            type="button"
            className={`ai-chat-tab ${tab === "mermaid" ? "active" : ""}`}
            onClick={() => setTab("mermaid")}
          >
            Mermaid
          </button>
        </div>
        <div className="ai-chat-header-actions">
          {tab === "ai" && (
            <>
              <button type="button" className="ai-chat-new-chat" onClick={handleNewChat}>
                New Chat
              </button>
              <button
                type="button"
                className="ai-chat-refresh"
                title="Configure AI"
                onClick={onConfigure}
              >
                ⚙
              </button>
            </>
          )}
          {tab === "mermaid" && (
            <button
              type="button"
              className="ai-chat-refresh"
              title="Configure AI"
              onClick={onConfigure}
            >
              ⚙
            </button>
          )}
        </div>
      </div>

      {tab === "ai" ? (
        <div className="ai-chat-body">
          <div className="ai-chat-left">
            <div className="ai-chat-messages" ref={scrollRef}>
              {messages.map((msg) => (
                <div key={msg.id} className={`ai-chat-message ai-chat-${msg.role}`}>
                  <div className="ai-chat-message-header">
                    <span className="ai-chat-message-role">
                      {msg.role === "user" ? "You" : "AI Assistant"}
                    </span>
                    <span className="ai-chat-message-time">
                      {new Date(msg.at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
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
                            <button
                              type="button"
                              className="ai-chat-code-actions"
                              title={copiedId === msg.id ? "Copied" : "Copy Mermaid code"}
                              aria-label={copiedId === msg.id ? "Copied" : "Copy Mermaid code"}
                              onClick={() => void handleCopyCode(msg)}
                            >
                              <span>{copiedId === msg.id ? "✓" : "⧉"}</span>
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
                    <span className="ai-chat-message-time">
                      {new Date().toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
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
                    title={!canGenerate ? "Configure AI to generate diagrams" : "Generate"}
                  >
                    →
                  </button>
                </div>
                <div className="ai-chat-input-footer">
                  <span className="ai-chat-requests-left">
                    AI output can be inaccurate — check the diagram before use.
                  </span>
                  <button
                    type="button"
                    className="ai-chat-view-mermaid"
                    onClick={handleViewAsMermaid}
                  >
                    View as Mermaid →
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="ai-chat-right">
            <div className="ai-chat-preview">
              <div ref={previewRef} className="ai-chat-preview-svg" />
              {!messages.some((m) => m.role === "assistant" && m.mermaidCode) && (
                <div className="ai-chat-preview-empty">
                  <p>Your diagram will appear here.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="ai-chat-body">
          <MermaidImportPanel
            api={api}
            onClose={onClose}
            inline
            code={code}
            onCodeChange={setCode}
            preview={preview}
          />
        </div>
      )}

      <div className="ai-chat-footer">
        {tab === "ai" && (
          <>
            {inserted ? (
              <span className="ai-chat-inserted">Inserted into canvas</span>
            ) : lastAssistantHasDiagram ? (
              <button type="button" className="ai-chat-insert-btn" onClick={handleInsert}>
                Insert →
              </button>
            ) : null}
          </>
        )}
      </div>
    </section>
  );

  if (inline) return content;

  return (
    <div
      className="dialog-backdrop ai-chat-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      {content}
    </div>
  );
}

function getProviderPreset(provider: string): { requiresKey: boolean } {
  const localProviders = new Set(["ollama", "lmstudio"]);
  return { requiresKey: !localProviders.has(provider) };
}
