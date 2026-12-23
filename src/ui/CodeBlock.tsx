import { useEffect, useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { highlightCode } from "../desktop/codeHighlight";

type Props = {
  api?: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  initialCode?: string;
  initialLanguage?: string;
};

const LANGUAGES = [
  { value: "typescript", label: "TypeScript" },
  { value: "javascript", label: "JavaScript" },
  { value: "python", label: "Python" },
  { value: "java", label: "Java" },
  { value: "cpp", label: "C++" },
  { value: "csharp", label: "C#" },
  { value: "go", label: "Go" },
  { value: "rust", label: "Rust" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "json", label: "JSON" },
  { value: "sql", label: "SQL" },
  { value: "bash", label: "Bash/Shell" },
  { value: "markdown", label: "Markdown" },
  { value: "plaintext", label: "Plain Text" },
];

function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function CodeBlock({ api, onClose, initialCode = "", initialLanguage = "typescript" }: Props) {
  const [code, setCode] = useState(initialCode);
  const [language, setLanguage] = useState(initialLanguage);
  const [showLanguageMenu, setShowLanguageMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const langSelectRef = useRef<HTMLDivElement>(null);
  const [cursorPosition, setCursorPosition] = useState({ line: 1, col: 1 });

  // Focus the editor as soon as the widget opens.
  useEffect(() => {
    editorRef.current?.focus();
  }, []);

  // Close the language menu when clicking anywhere outside it.
  useEffect(() => {
    if (!showLanguageMenu) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (!langSelectRef.current?.contains(e.target as Node)) {
        setShowLanguageMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [showLanguageMenu]);

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (e.g. no focus) — ignore.
    }
  };

  const insertToCanvas = () => {
    const instance = api?.();
    if (!instance) return;

    // Place the snippet below existing content instead of stacking at a
    // fixed origin, so inserts never overlap the current drawing.
    const elements = instance.getSceneElements();
    const hasContent = elements.some((el) => !el.isDeleted);
    const maxY = elements.reduce((max, el) => Math.max(max, el.y + (el.height ?? 0)), 0);
    const minX = elements.length
      ? Math.min(...elements.filter((el) => !el.isDeleted).map((el) => el.x))
      : 0;
    const x = hasContent ? minX : 100;
    const y = hasContent ? maxY + 80 : 100;

    const fontSize = 16;
    const textElement = {
      id: genId(),
      type: "text",
      x,
      y,
      width: 640,
      height: fontSize * 1.25,
      text: code,
      fontSize,
      fontFamily: 3, // Code (monospace)
      textAlign: "left",
      verticalAlign: "top",
      baseline: fontSize * 1.125,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      roundness: null,
      seed: Date.now(),
      version: 1,
      versionNonce: genId(),
      groupIds: [],
      boundElements: [],
      updated: Date.now(),
      link: null,
      locked: false,
      isDeleted: false,
      containerId: null,
      originalText: code,
      autoResize: true,
      lineHeight: 1.25,
    };

    instance.updateScene({ elements: [...elements, textElement as any] });
    instance.scrollToContent([textElement as any], { fitToContent: true, animate: true });
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Stop handled keys from bubbling to the app-global shortcut handler
    // (e.g. Ctrl+S would otherwise also trigger "Save drawing").
    const textarea = editorRef.current;
    if (e.key === "Tab" && textarea) {
      e.preventDefault();
      e.stopPropagation();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const newCode = code.substring(0, start) + "  " + code.substring(end);
      setCode(newCode);
      const caret = start + 2;
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.selectionStart = editorRef.current.selectionEnd = caret;
        }
      });
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      e.stopPropagation();
      void copyToClipboard();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      insertToCanvas();
    }
  };

  const updateCursorPosition = () => {
    const textarea = editorRef.current;
    if (!textarea) return;
    const textBeforeCursor = code.substring(0, textarea.selectionStart);
    const lines = textBeforeCursor.split("\n");
    setCursorPosition({ line: lines.length, col: lines[lines.length - 1].length + 1 });
  };

  const handleLanguageChange = (lang: string) => {
    setLanguage(lang);
    setShowLanguageMenu(false);
  };

  return (
    <div className="code-block-widget" role="dialog" aria-modal="true" aria-label="Code Block Editor">
      <div className="code-block-header">
        <div className="code-block-title">
          <span className="code-block-icon">💻</span>
          <span>Code Block</span>
        </div>
        <div className="code-block-header-actions">
          <div className="code-block-language-select" ref={langSelectRef}>
            <button
              className="code-block-lang-btn"
              onClick={() => setShowLanguageMenu(!showLanguageMenu)}
              aria-expanded={showLanguageMenu}
              aria-haspopup="listbox"
            >
              {LANGUAGES.find((l) => l.value === language)?.label || language}
              <span className="code-block-lang-arrow">{showLanguageMenu ? "▲" : "▼"}</span>
            </button>
            {showLanguageMenu && (
              <ul className="code-block-lang-menu" role="listbox">
                {LANGUAGES.map((lang) => (
                  <li
                    key={lang.value}
                    role="option"
                    aria-selected={language === lang.value}
                    className={`code-block-lang-item ${language === lang.value ? "active" : ""}`}
                    onClick={() => handleLanguageChange(lang.value)}
                  >
                    {lang.label}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            className="code-block-btn"
            onClick={() => void copyToClipboard()}
            title="Copy code (Ctrl+S)"
            disabled={copied}
          >
            {copied ? "✓" : "📋"}
          </button>
          <button
            className="code-block-btn code-block-btn-primary"
            onClick={insertToCanvas}
            title="Insert to Canvas (Ctrl+Enter)"
          >
            → Canvas
          </button>
          <button
            className="code-block-btn code-block-btn-close"
            onClick={onClose}
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="code-block-editor">
        <textarea
          ref={editorRef}
          className="code-block-textarea"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={handleKeyDown}
          onSelect={updateCursorPosition}
          onClick={updateCursorPosition}
          spellCheck={false}
          placeholder="// Start typing your code..."
          aria-label="Code editor"
        />
      </div>

      <div className="code-block-preview">
        <div className="code-block-preview-header">
          <span>Preview</span>
          <span className="code-block-language-badge">{language}</span>
        </div>
        <pre className="code-block-preview-content">
          <code dangerouslySetInnerHTML={{ __html: highlightCode(code, language) }} />
        </pre>
      </div>

      <div className="code-block-status">
        <span>Ln {cursorPosition.line}, Col {cursorPosition.col}</span>
        <span>{code.split("\n").length} lines</span>
        <span>{code.length} chars</span>
        <span className="code-block-shortcuts">
          <kbd>Tab</kbd> Indent
          <kbd>Ctrl+S</kbd> Copy
          <kbd>Ctrl+Enter</kbd> Insert
          <kbd>Esc</kbd> Close
        </span>
      </div>
    </div>
  );
}