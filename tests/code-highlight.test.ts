import { describe, expect, it } from "vitest";
import { escapeHtml, highlightCode } from "../src/desktop/codeHighlight";

/** Count opening/closing spans — output must always be balanced. */
function assertWellFormed(html: string) {
  const opens = html.split("<span").length - 1;
  const closes = html.split("</span>").length - 1;
  expect(opens).toBe(closes);
  // No span may be nested inside another span's markup or attributes.
  expect(html).not.toMatch(/<span[^>]*>[^<]*<span/);
}

function spansOf(html: string, type: string): string[] {
  const re = new RegExp(`<span class="token ${type}">([\\s\\S]*?)</span>`, "g");
  return [...html.matchAll(re)].map((m) => m[1]);
}

describe("highlightCode: safety", () => {
  it("returns empty string for empty input", () => {
    expect(highlightCode("", "typescript")).toBe("");
  });

  it("escapes plaintext without any spans", () => {
    const out = highlightCode('if (a < b && c > "d")', "plaintext");
    expect(out).not.toContain("<span");
    expect(out).toContain("&lt;");
    expect(out).toContain("&gt;");
    expect(out).toContain("&amp;&amp;");
    expect(out).toContain("&quot;d&quot;");
  });

  it("escapes unknown languages like plaintext", () => {
    const out = highlightCode("<script>alert(1)</script>", "klingon");
    expect(out).not.toContain("<span");
    expect(out).toContain("&lt;script&gt;");
  });

  it("produces balanced, non-nested spans for tricky TypeScript", () => {
    const code = [
      "// const not a keyword here",
      "function greet(name: string) {",
      '  const msg = `hello ${name}`; // TODO: translate',
      "  return msg.toUpperCase();",
      "}",
    ].join("\n");
    const out = highlightCode(code, "typescript");
    assertWellFormed(out);
    // `function` is a keyword in TS lists; it must not corrupt markup.
    expect(spansOf(out, "keyword")).toContain("function");
    expect(spansOf(out, "function")).toContain("greet");
    // Keyword inside a comment must not become its own token.
    expect(spansOf(out, "keyword")).not.toContain("not");
  });

  it("keeps keywords inside strings as plain string content", () => {
    const out = highlightCode('const s = "const x = 1";', "typescript");
    expect(spansOf(out, "keyword")).toEqual(["const"]);
    // Token content is HTML-escaped, so quotes render as &quot;.
    expect(spansOf(out, "string")).toEqual(["&quot;const x = 1&quot;"]);
  });

  it("does not highlight keywords inside line comments", () => {
    const out = highlightCode("// const x = 1\nlet y = 2;", "typescript");
    expect(spansOf(out, "keyword")).toEqual(["let"]);
    expect(spansOf(out, "comment")).toEqual(["// const x = 1"]);
  });
});

describe("highlightCode: tokens", () => {
  it("highlights double-quoted strings (regression: escaping used to kill this)", () => {
    const out = highlightCode('const s = "hello";', "typescript");
    expect(spansOf(out, "string")).toEqual(["&quot;hello&quot;"]);
  });

  it("highlights template literals including the closing backtick", () => {
    const out = highlightCode("const t = `a${b}c`;", "typescript");
    expect(spansOf(out, "string")).toEqual(["`a${b}c`"]);
  });

  it("highlights decimal and hex numbers", () => {
    const out = highlightCode("const n = 42;\nconst m = 0xFF;", "typescript");
    expect(spansOf(out, "number")).toEqual(["42", "0xFF"]);
  });

  it("treats unterminated strings as running to end of line", () => {
    const out = highlightCode('const s = "abc', "typescript");
    expect(spansOf(out, "string")).toEqual(["&quot;abc"]);
  });

  it("treats unterminated block comments as running to end", () => {
    const out = highlightCode("let a = 1; /* forever", "typescript");
    expect(spansOf(out, "comment")).toEqual(["/* forever"]);
    expect(spansOf(out, "keyword")).toEqual(["let"]);
  });

  it("highlights python hash comments and triple-quoted strings", () => {
    const code = 'x = """\nhello\n"""\n# comment\n';
    const out = highlightCode(code, "python");
    expect(spansOf(out, "comment")).toEqual(["# comment"]);
    expect(spansOf(out, "string")).toContain("&quot;&quot;&quot;\nhello\n&quot;&quot;&quot;");
  });

  it("matches SQL keywords case-insensitively and multi-word phrases", () => {
    const out = highlightCode("select name from users group by id;", "sql");
    const kws = spansOf(out, "keyword");
    expect(kws).toContain("select");
    expect(kws).toContain("from");
    expect(kws).toContain("group by");
  });

  it("highlights html tags and attribute strings but not functions", () => {
    const out = highlightCode('<div class="a">text</div>', "html");
    const kws = spansOf(out, "keyword");
    expect(kws).toContain("&lt;div");
    expect(kws).toContain("&lt;/div");
    expect(spansOf(out, "string")).toEqual(["&quot;a&quot;"]);
    expect(spansOf(out, "function")).toEqual([]);
  });

  it("highlights html comments", () => {
    const out = highlightCode("<!-- note -->", "html");
    expect(spansOf(out, "comment")).toEqual(["&lt;!-- note --&gt;"]);
  });

  it("highlights css at-rules and block comments", () => {
    const out = highlightCode("/* a */ @media screen { color: red; }", "css");
    expect(spansOf(out, "comment")).toEqual(["/* a */"]);
    expect(spansOf(out, "keyword")).toContain("@media");
    expect(spansOf(out, "keyword")).toContain("color");
  });

  it("treats bash shebang as a comment", () => {
    const out = highlightCode('#!/bin/bash\necho "hi"', "bash");
    expect(spansOf(out, "comment")).toEqual(["#!/bin/bash"]);
    expect(spansOf(out, "keyword")).toContain("echo");
    expect(spansOf(out, "string")).toEqual(["&quot;hi&quot;"]);
  });

  it("highlights json strings and literals", () => {
    const out = highlightCode('{"a": true, "b": null}', "json");
    expect(spansOf(out, "string")).toEqual(["&quot;a&quot;", "&quot;b&quot;"]);
    expect(spansOf(out, "keyword")).toEqual(["true", "null"]);
  });

  it("highlights c++ preprocessor directives", () => {
    const out = highlightCode("#include <vector>", "cpp");
    expect(spansOf(out, "keyword")).toContain("#include");
  });

  it("highlights function calls followed by parentheses", () => {
    // Only identifiers immediately followed by "(" count as calls:
    // in "foo(bar)" the argument "bar" is followed by ")", not "(".
    const out = highlightCode("foo(bar(), baz);", "javascript");
    expect(spansOf(out, "function")).toEqual(["foo", "bar"]);
  });

  it("does not split keywords that are prefixes of identifiers", () => {
    const out = highlightCode("constant = 1;", "typescript");
    // `const` must not match inside `constant`.
    expect(spansOf(out, "keyword")).toEqual([]);
  });
});

describe("escapeHtml", () => {
  it("escapes the five dangerous characters", () => {
    expect(escapeHtml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&#039;");
  });
});