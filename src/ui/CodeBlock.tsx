import { useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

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

// Simple syntax highlighting keywords per language
const KEYWORDS: Record<string, string[]> = {
  typescript: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "interface", "type", "class", "extends", "implements", "import", "export", "from", "as", "async", "await", "try", "catch", "finally", "throw", "new", "this", "super", "public", "private", "protected", "readonly", "static", "abstract", "enum", "namespace", "module", "declare", "typeof", "instanceof", "in", "of", "keyof", "typeof"],
  javascript: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "class", "extends", "import", "export", "from", "as", "async", "await", "try", "catch", "finally", "throw", "new", "this", "super", "static", "typeof", "instanceof", "in", "of"],
  python: ["def", "class", "import", "from", "as", "return", "if", "elif", "else", "for", "while", "try", "except", "finally", "raise", "with", "as", "lambda", "yield", "async", "await", "def", "pass", "break", "continue", "global", "nonlocal", "assert", "del", "is", "in", "not", "or", "and", "True", "False", "None"],
  java: ["public", "private", "protected", "class", "interface", "extends", "implements", "import", "package", "return", "if", "else", "for", "while", "try", "catch", "finally", "throw", "new", "this", "super", "static", "final", "abstract", "interface", "enum", "implements", "instanceof", "switch", "case", "default", "break", "continue"],
  cpp: ["#include", "using", "namespace", "class", "public", "private", "protected", "virtual", "override", "final", "template", "typename", "return", "if", "else", "for", "while", "try", "catch", "throw", "new", "delete", "this", "static", "const", "constexpr", "inline", "friend", "operator", "switch", "case", "default", "break", "continue"],
  csharp: ["public", "private", "protected", "internal", "class", "interface", "struct", "enum", "using", "namespace", "return", "if", "else", "for", "foreach", "while", "try", "catch", "finally", "throw", "new", "this", "base", "static", "readonly", "const", "virtual", "override", "abstract", "sealed", "async", "await", "switch", "case", "default", "break", "continue"],
  go: ["package", "import", "func", "return", "if", "else", "for", "range", "switch", "case", "default", "break", "continue", "go", "defer", "select", "chan", "struct", "interface", "type", "const", "var", "map", "make", "new", "len", "cap"],
  rust: ["fn", "let", "mut", "const", "static", "struct", "enum", "impl", "trait", "mod", "use", "pub", "crate", "super", "self", "return", "if", "else", "match", "loop", "while", "for", "break", "continue", "async", "await", "move", "ref", "mut", "where", "type", "as"],
  html: ["<!DOCTYPE", "<html", "<head", "<body", "<div", "<span", "<p", "<a", "<img", "<ul", "<ol", "<li", "<h1", "<h2", "<h3", "<script", "<style", "<meta", "<link", "<input", "<form", "<button", "<table", "<tr", "<td", "<th", "<header", "<footer", "<nav", "<main", "<section", "<article", "<aside"],
  css: ["color", "background", "font", "margin", "padding", "border", "width", "height", "display", "position", "top", "left", "right", "bottom", "flex", "grid", "justify", "align", "flex-direction", "align-items", "justify-content", "gap", "overflow", "hidden", "visible", "absolute", "relative", "fixed", "sticky", "z-index", "opacity", "transform", "transition", "animation", "@media", "@keyframes"],
  json: ["{", "}", "[", "]", ":", ",", "\"", "true", "false", "null"],
  sql: ["SELECT", "FROM", "WHERE", "JOIN", "INNER", "LEFT", "RIGHT", "OUTER", "ON", "GROUP BY", "ORDER BY", "HAVING", "LIMIT", "OFFSET", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "INDEX", "VIEW", "DROP", "ALTER", "ADD", "COLUMN", "PRIMARY KEY", "FOREIGN KEY", "REFERENCES", "NOT NULL", "UNIQUE", "DEFAULT", "AUTO_INCREMENT"],
  bash: ["#!/bin/bash", "echo", "cd", "ls", "cp", "mv", "rm", "mkdir", "touch", "cat", "grep", "sed", "awk", "find", "chmod", "chown", "sudo", "apt", "yum", "npm", "git", "docker", "kubectl", "if", "then", "else", "fi", "for", "while", "do", "done", "case", "esac", "function", "return", "exit", "export", "alias"],
};

function highlightCode(code: string, language: string): string {
  if (!code) return "";
  if (language === "plaintext") return escapeHtml(code);

  const keywords = KEYWORDS[language] || [];
  const escaped = escapeHtml(code);

  // Simple regex-based highlighting
  let highlighted = escaped
    // Comments
    .replace(/(\/\/.*$)/gm, '<span class="token comment">$1</span>')
    .replace(/(\/\*[\s\S]*?\*\/)/gm, '<span class="token comment">$1</span>')
    // Strings
    .replace(/("(?:[^"\\]|\\.)*")/gm, '<span class="token string">$1</span>')
    .replace(/('(?:[^'\\]|\\.)*')/gm, '<span class="token string">$1</span>')
    // Numbers
    .replace(/\b(\d+\.?\d*)\b/gm, '<span class="token number">$1</span>')
    // Keywords
    .replace(new RegExp(`\\b(${keywords.join("|")})\\b`, "gm"), '<span class="token keyword">$1</span>')
    // Functions
    .replace(/\b([a-zA-Z_$][\w$]*)\s*(?=\()/gm, '<span class="token function">$1</span>');

  return highlighted;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function CodeBlock({ api, onClose, initialCode = "", initialLanguage = "typescript" }: Props) {
  // Use a no-op api if not provided (for standalone usage)
  const getApi = api || (() => { throw new Error("API not available"); });
  const [code, setCode] = useState(initialCode);
  const [language, setLanguage] = useState(initialLanguage);
  const [showLanguageMenu, setShowLanguageMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [cursorPosition, setCursorPosition] = useState({ line: 1, col: 1 });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = editorRef.current!.selectionStart;
      const end = editorRef.current!.selectionEnd;
      const newCode = code.substring(0, start) + "  " + code.substring(end);
      setCode(newCode);
      setTimeout(() => {
        editorRef.current!.selectionStart = editorRef.current!.selectionEnd = start + 2;
      }, 0);
    }
    if (e.key === "Escape") onClose();
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      copyToClipboard();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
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

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const insertToCanvas = () => {
    const instance = getApi();
    if (!instance) return;

    // Create a text element with the code
    const textElement = {
      id: `code-${Date.now()}`,
      type: "text",
      x: 100,
      y: 100,
      width: 600,
      height: 400,
      text: code,
      fontSize: 14,
      fontFamily: 3, // Monospace
      textAlign: "left",
      verticalAlign: "top",
      baseline: 18,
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
      versionNonce: Date.now().toString(),
      groupIds: [],
      boundElements: [],
      updated: Date.now(),
      link: null,
      locked: false,
      isDeleted: false,
      containerId: null,
      originalText: code,
      autoResize: true,
      lineHeight: 1.5,
    } as any;

    instance.updateScene({
      elements: [...instance.getSceneElements(), textElement],
    });
    instance.scrollToContent([textElement], { fitToContent: true, animate: true });
    onClose();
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
          <div className="code-block-language-select">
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
            onClick={copyToClipboard}
            title="Copy (Ctrl+S)"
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
            title="Close"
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
        <div
          ref={previewRef}
          className="code-block-preview-content"
          dangerouslySetInnerHTML={{ __html: highlightCode(code, language) }}
        />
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