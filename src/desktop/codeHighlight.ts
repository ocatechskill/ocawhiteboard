/**
 * Minimal, dependency-free syntax highlighter for the Code Block widget.
 *
 * Pure module (no DOM/Excalidraw imports) so it can be unit-tested.
 *
 * Unlike a chain of .replace() passes, this is a single-pass tokenizer:
 * one master regex per language with named groups decides which token
 * (comment / string / number / keyword / function) each span of text is,
 * so highlighting can never corrupt previously inserted markup and
 * keywords inside comments/strings stay inside their outer token.
 */

export type HighlightTokenType = "comment" | "string" | "number" | "keyword" | "function";

type LangSpec = {
  /** Word-like keywords, matched on word boundaries. */
  keywords?: string[];
  /** Match keywords case-insensitively (SQL). */
  caseInsensitive?: boolean;
  /** Line comment starters, e.g. ["//"], ["#"], ["--"]. */
  lineComments?: string[];
  /** Block comment open/close pairs, e.g. C-style slashes-star or HTML bang comments. */
  blockComments?: Array<[string, string]>;
  /** Quote characters for strings, e.g. ['"'], ["'", "`"]. */
  quotes?: string[];
  /** Match python-style triple-quoted strings ("""...""" and '''...'''). */
  tripleQuotes?: boolean;
  /** Highlight HTML/XML tags (<div, </span>). */
  tags?: boolean;
  /** Highlight CSS at-rules (@media, @keyframes). */
  atRules?: boolean;
  /** Highlight C/C++ preprocessor directives (#include). */
  preprocessor?: boolean;
};

const LANG_SPECS: Record<string, LangSpec> = {
  typescript: {
    keywords: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "interface", "type", "class", "extends", "implements", "import", "export", "from", "as", "async", "await", "try", "catch", "finally", "throw", "new", "this", "super", "public", "private", "protected", "readonly", "static", "abstract", "enum", "namespace", "module", "declare", "typeof", "instanceof", "in", "of", "keyof", "is", "never", "unknown", "void", "null", "undefined", "true", "false"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'", "`"],
  },
  javascript: {
    keywords: ["const", "let", "var", "function", "return", "if", "else", "for", "while", "class", "extends", "import", "export", "from", "as", "async", "await", "try", "catch", "finally", "throw", "new", "this", "super", "static", "typeof", "instanceof", "in", "of", "null", "undefined", "true", "false"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'", "`"],
  },
  python: {
    keywords: ["def", "class", "import", "from", "as", "return", "if", "elif", "else", "for", "while", "try", "except", "finally", "raise", "with", "lambda", "yield", "async", "await", "pass", "break", "continue", "global", "nonlocal", "assert", "del", "is", "in", "not", "or", "and", "True", "False", "None", "self"],
    lineComments: ["#"],
    quotes: ['"', "'"],
    tripleQuotes: true,
  },
  java: {
    keywords: ["public", "private", "protected", "class", "interface", "extends", "implements", "import", "package", "return", "if", "else", "for", "while", "try", "catch", "finally", "throw", "throws", "new", "this", "super", "static", "final", "abstract", "enum", "instanceof", "switch", "case", "default", "break", "continue", "void", "null", "true", "false"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'"],
  },
  cpp: {
    keywords: ["using", "namespace", "class", "public", "private", "protected", "virtual", "override", "final", "template", "typename", "return", "if", "else", "for", "while", "try", "catch", "throw", "new", "delete", "this", "static", "const", "constexpr", "inline", "friend", "operator", "switch", "case", "default", "break", "continue", "nullptr", "true", "false", "auto", "struct", "enum"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'"],
    preprocessor: true,
  },
  csharp: {
    keywords: ["public", "private", "protected", "internal", "class", "interface", "struct", "enum", "using", "namespace", "return", "if", "else", "for", "foreach", "while", "try", "catch", "finally", "throw", "new", "this", "base", "static", "readonly", "const", "virtual", "override", "abstract", "sealed", "async", "await", "switch", "case", "default", "break", "continue", "null", "true", "false", "var"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'"],
  },
  go: {
    keywords: ["package", "import", "func", "return", "if", "else", "for", "range", "switch", "case", "default", "break", "continue", "go", "defer", "select", "chan", "struct", "interface", "type", "const", "var", "map", "make", "new", "len", "cap", "nil", "true", "false"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'", "`"],
  },
  rust: {
    keywords: ["fn", "let", "mut", "const", "static", "struct", "enum", "impl", "trait", "mod", "use", "pub", "crate", "super", "self", "Self", "return", "if", "else", "match", "loop", "while", "for", "break", "continue", "async", "await", "move", "ref", "where", "type", "as", "true", "false", "Some", "None", "Ok", "Err"],
    lineComments: ["//"],
    blockComments: [["/*", "*/"]],
    quotes: ['"'],
  },
  html: {
    blockComments: [["<!--", "-->"]],
    quotes: ['"', "'"],
    tags: true,
  },
  css: {
    keywords: ["color", "background", "font", "margin", "padding", "border", "width", "height", "display", "position", "top", "left", "right", "bottom", "flex", "grid", "justify", "align", "overflow", "opacity", "transform", "transition", "animation", "important", "solid", "hidden", "visible", "absolute", "relative", "fixed", "sticky", "block", "inline", "none", "auto"],
    lineComments: [],
    blockComments: [["/*", "*/"]],
    quotes: ['"', "'"],
    atRules: true,
  },
  json: {
    keywords: ["true", "false", "null"],
    quotes: ['"'],
  },
  sql: {
    keywords: ["SELECT", "DISTINCT", "FROM", "WHERE", "JOIN", "INNER", "LEFT", "RIGHT", "OUTER", "FULL", "ON", "GROUP BY", "ORDER BY", "HAVING", "LIMIT", "OFFSET", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "INDEX", "VIEW", "DROP", "ALTER", "ADD", "COLUMN", "PRIMARY KEY", "FOREIGN KEY", "REFERENCES", "NOT NULL", "UNIQUE", "DEFAULT", "AUTO_INCREMENT", "AS", "AND", "OR", "IN", "IS", "NULL", "LIKE", "BETWEEN", "COUNT", "SUM", "AVG", "MIN", "MAX", "CASE", "WHEN", "THEN", "ELSE", "END"],
    caseInsensitive: true,
    lineComments: ["--"],
    blockComments: [["/*", "*/"]],
    quotes: ["'"],
  },
  bash: {
    keywords: ["echo", "cd", "ls", "cp", "mv", "rm", "mkdir", "touch", "cat", "grep", "sed", "awk", "find", "chmod", "chown", "sudo", "apt", "yum", "npm", "git", "docker", "kubectl", "if", "then", "else", "elif", "fi", "for", "while", "do", "done", "case", "esac", "function", "return", "exit", "export", "alias", "source", "set", "unset", "local", "readonly"],
    lineComments: ["#"],
    quotes: ['"', "'"],
  },
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** Build the per-language master regex with named groups, in token priority order. */
function buildMatcher(language: string): RegExp | null {
  const spec = LANG_SPECS[language];
  if (!spec) return null;

  const parts: string[] = [];

  // 1. Comments (highest priority so keywords inside them stay plain).
  const commentAlts: string[] = [];
  for (const [open, close] of spec.blockComments ?? []) {
    // Unterminated block comments run to end of input instead of failing.
    commentAlts.push(`${escapeRegExp(open)}[\\s\\S]*?(?:${escapeRegExp(close)}|$)`);
  }
  for (const start of spec.lineComments ?? []) {
    commentAlts.push(`${escapeRegExp(start)}[^\\n]*`);
  }
  if (commentAlts.length > 0) parts.push(`(?<comment>${commentAlts.join("|")})`);

  // 2. Strings (single line unless triple-quoted; unterminated runs to EOL).
  const stringAlts: string[] = [];
  if (spec.tripleQuotes) {
    stringAlts.push('"""[\\s\\S]*?(?:"""|$)', "'''[\\s\\S]*?(?:'''|$)");
  }
  for (const quote of spec.quotes ?? []) {
    const q = escapeRegExp(quote);
    stringAlts.push(`${q}(?:[^\\\\\\n${q}\\\\]|\\\\.)*${q}?`);
  }
  if (stringAlts.length > 0) parts.push(`(?<string>${stringAlts.join("|")})`);

  // 3. Numbers (hex + decimal).
  parts.push("(?<number>\\b0[xX][0-9a-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?\\b)");

  // 4. Keywords: word list plus optional tag / at-rule / preprocessor forms.
  const keywordAlts: string[] = [];
  if (spec.tags) {
    keywordAlts.push("<\\/?[A-Za-z][\\w-]*");
  }
  if (spec.atRules) {
    keywordAlts.push("@[\\w-]+");
  }
  if (spec.preprocessor) {
    keywordAlts.push("#\\s*[a-zA-Z]+");
  }
  if (spec.keywords && spec.keywords.length > 0) {
    const unique = [...new Set(spec.keywords)];
    // Longest first so multi-word keywords (GROUP BY) win over their parts.
    unique.sort((a, b) => b.length - a.length);
    const words = unique
      .map((kw) => escapeRegExp(kw).replace(/ /g, "\\s+"))
      .join("|");
    keywordAlts.push(`\\b(?:${words})\\b`);
  }
  if (keywordAlts.length > 0) parts.push(`(?<keyword>${keywordAlts.join("|")})`);

  // 5. Function calls: identifier immediately followed by "(".
  if (!spec.tags) {
    parts.push("(?<function>[A-Za-z_$][\\w$]*(?=\\s*\\())");
  }

  const flags = `g${spec.caseInsensitive ? "i" : ""}`;
  return new RegExp(parts.join("|"), flags);
}

const matcherCache = new Map<string, RegExp | null>();

function getMatcher(language: string): RegExp | null {
  if (!matcherCache.has(language)) matcherCache.set(language, buildMatcher(language));
  // Clone so lastIndex never leaks between calls.
  const cached = matcherCache.get(language);
  return cached ? new RegExp(cached.source, cached.flags) : null;
}

const TOKEN_ORDER: HighlightTokenType[] = ["comment", "string", "number", "keyword", "function"];

/**
 * Highlight `code` for `language` and return safe HTML with
 * `<span class="token ...">` wrappers. Plain text / unknown languages are
 * escaped only. Output is always well-formed and never double-wrapped.
 */
export function highlightCode(code: string, language: string): string {
  if (!code) return "";
  if (language === "plaintext") return escapeHtml(code);

  const matcher = getMatcher(language);
  if (!matcher) return escapeHtml(code);

  let out = "";
  let last = 0;
  for (const match of code.matchAll(matcher)) {
    const index = match.index ?? 0;
    if (match[0].length === 0) continue; // safety: never loop on empty matches
    out += escapeHtml(code.slice(last, index));
    const groups = match.groups ?? {};
    const type = TOKEN_ORDER.find((t) => groups[t] !== undefined) ?? "function";
    out += `<span class="token ${type}">${escapeHtml(match[0])}</span>`;
    last = index + match[0].length;
  }
  out += escapeHtml(code.slice(last));
  return out;
}

export { escapeHtml };