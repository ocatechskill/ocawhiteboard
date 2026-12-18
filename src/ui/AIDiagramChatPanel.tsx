import { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";
import { generateDiagram } from "../desktop/ai";
import { MermaidImportPanel } from "./MermaidImportPanel";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { AISettings } from "../desktop/ai";

type Tab = "ai" | "mermaid";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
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
  const [tab, setTab]  = useState<Tab>(initialTab); 

  // ---- Shared live Mermaid code preview state (used by both tabs) ----
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<PreviewState>({ svg: null, error: null });
  const previewTimeoutRef = useRef<number | null>(null);

  // Debounced preview render
  useEffect(() => {
    if (previewTimeoutRef.current != null) {
      clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }
    previewTimeoutRef.current = window.setTimeout(() => {
      let cancelled = false;
      if (!code.trim()) {
        if (previewTimeoutRef.current == null) return;
        if (previewRef.current) previewRef.current.innerHTML = "";
        setPreview({ svg: null, error: null });
        previewTimeoutRef.current = null;
        return;
      }
      mermaid.initialize({
        startOnLoad: false,
        theme: "default",
        securityLevel: "loose",
      });
      const renderId = `ocawbMermaid${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}`;
      mermaid
        .render(renderId, code)
        .then(({ svg }) => {
          if (cancelled) return;
          if (previewRef.current) {
            previewRef.current.innerHTML = svg;
            const svgEl = previewRef.current.querySelector("svg");
            if (svgEl) {
              svgEl.style.width = "100%";
              svgEl.style.height = "100%";
              svgEl.style.maxWidth = "none";
            }
          }
          setPreview({ svg, error: null });
        })
        .catch((err) => {
          if (cancelled) return;
          console.error("Mermaid render error:", err);
          setPreview({ svg: null, error: "Unable to render diagram." });
          if (previewRef.current) {
            previewRef.current.innerHTML = `<div style="padding:20px;color:#dc2626;">Unable to render diagram.</div>`;
          }
        });
      // cleanup
      return () => {
        cancelled = true;
      };
    }, 300);

    return () => {
      if (previewTimeoutRef.current != null) {
        clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }
    };
  }, [code]);

  // ---- AI chat state (only used when tab === "ai") ----
  const [messages, setMessages]  = useState<ChatMessage[]>([]);
  const [input, setInput]  = useState("");
  const [status, setStatus]  = useState<"idle" | "generating" | "error">("idle");
  const [error, setError]  = useState<string | null>(null);
  const [inserted, setInserted]  = useState(false);
  const [requestsLeft, setRequestsLeft]  = useState(6);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Render Mermaid preview as SVG from AI assistant messages (AI tab only)
  useEffect(() => {
    if (tab !== "ai") {
      setCode("");
      if (previewTimeoutRef.current != null) {
        clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }
      return;
    }
    const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant" && m.mermaidCode);
    if (!lastAssistantMsg?.mermaidCode) {
      if (previewRef.current) previewRef.current.innerHTML = "";
      return;
    }
    const renderId = `ocawbMermaid${Date.now()}`;
    mermaid.initialize({
      startOnLoad: false,
      theme: "default",
      securityLevel: "loose",
    });
    mermaid
      .render(renderId, lastAssistantMsg.mermaidCode)
      .then(({ svg }) => {
        if (previewRef.current) {
          previewRef.current.innerHTML = svg;
          const svgEl = previewRef.current.querySelector("svg");
          if (svgEl) {
            svgEl.style.width = "100%";
            svgEl.style.height = "100%";
            svgEl.style.maxWidth = "none";
          }
        }
      })
      .catch(() => {
        if (previewRef.current) {
          previewRef.current.innerHTML = `<div style="padding:20px;color:#dc2626;">Unable to render diagram.</div>`;
        }
      });
    return () => {
      // cleanup
    };
  }, [messages, tab, previewRef]);

  const scrollToBottom = () => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  };

  useEffect(() => {
    if (tab === "ai") scrollToBottom();
  }, [messages, tab]);

  const isConfigured = settings.enabled && Boolean(settings.apiKey?.trim() || !getProviderPreset(settings.provider).requiresKey);

  const handleGenerate = async (prompt: string) => {
    if (!prompt.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: "user", content: prompt };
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
        mermaidCode: result.mermaidCode,
        diagramElements: result.elements,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setStatus("idle");
      setRequestsLeft((prev: number) => Math.max(0, prev - 1));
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

  const handleInsert = async () => {
    if (tab === "mermaid") {
      if (!code.trim()) return;
      try {
        const { mermaidToExcalidraw } = await import("../desktop/mermaid");
        const r = await mermaidToExcalidraw(code);
        const instance = api();
        const current = instance.getSceneElements();
        instance.updateScene({
          elements: [...current, ...r.elements] as any,
          appState: instance.getAppState(),
        });
        try {
          instance.scrollToContent?.(r.elements as any, { fitToContent: true, animate: true });
        } catch {
          try {
            instance.scrollToContent?.();
          } catch {
            /* ignore */
          }
        }
        setInserted(true);
        setTimeout(() => onClose(), 300);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Conversion failed.");
      }
    } else {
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
    }
  };

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
    setStatus("idle");
    setError(null);
    setInserted(false);
    setRequestsLeft(6);
    setCode("");
    if (previewTimeoutRef.current != null) {
      clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }
    if (previewRef.current) previewRef.current.innerHTML = "";
  };

  const canGenerate = isConfigured && status !== "generating" && requestsLeft > 0;

  const lastAssistantHasDiagram = messages.some(
    (m: ChatMessage) => m.role === "assistant" && m.diagramElements,
  );

  const headerTitle = tab === "ai" ? "Text To Diagram" : "Mermaid to ocawhiteboard";

  // ---- Render inline (for tabbed dialog without backdrop) ----
  const renderInline = () => {
    if (tab === "ai") {
      return (
        <div>
          <p>Chat area (inline mode). Start a new chat or toggle to Mermaid tab.</p>
        </div>
      );
    }
    // Mermaid tab inline: code editor + live preview
    return (
      <div>
        <p>Paste Mermaid code to convert:</p>
        <textarea
          placeholder="flowchart TD\n    A[Start] --> B{Decision}"
          rows={5}
          onChange={(e) => setCode(e.target.value)}
        />
        <button onClick={handleInsert}>Convert & Insert</button>
        <div>{preview.svg ? <div dangerouslySetInnerHTML={{ __html: preview.svg }} /> : null}</div>
      </div>
    );
  };

  // ---- Render the full dialog (with backdrop) ----
  const renderFull = () => {
    if (tab === "ai") {
      return (
        <div className="ai-chat-body">
          <div className="ai-chat-left">
            <div className="ai-chat-messages" ref={scrollRef}>
              {messages.map((msg: ChatMessage) => (
                <div key={msg.id} className="ai-chat-message ai-chat-{msg.role}">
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
      );
    }

    // Mermaid tab: code editor + live preview area
    return (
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
    );
  };

  // ---- Unified content based on inline flag ----
  if (inline) {
    return renderInline();
  }

  const fullContent = renderFull();

  // ---- JSX return ----
  if (inline) {
    // When inline, just return the inner section; the caller handles backdrop.
    // We render a minimal mermaid-panel style section.
    return (
      <section
        className="dialog mermaid-panel"
        role="dialog"
        aria-modal="true"
        aria-label={headerTitle}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {fullContent}
      </section>
    );
  }

  // Full dialog with backdrop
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
        aria-label={headerTitle}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {fullContent}
      </section>
    </div>
  );
}

function getProviderPreset(provider: string): { requiresKey: boolean } {
  const localProviders = new Set(["ollama", "lmstudio"]);
  return { requiresKey: !localProviders.has(provider) };
}
