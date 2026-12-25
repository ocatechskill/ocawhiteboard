import DOMPurify from "dompurify";

/**
 * Sanitize Mermaid-rendered SVG before showing it in the app.
 *
 * Mermaid runs with `securityLevel: "strict"`, but AI-generated or pasted
 * diagrams are still untrusted input, and this UI runs inside a desktop
 * webview with native APIs available. Strip scripts, event handlers, foreign
 * objects and any other active content; keep only SVG markup.
 */
export function sanitizeSvg(svg: string): string {
  if (!svg) return "";
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["foreignObject", "script"],
    FORBID_ATTR: ["onload", "onerror", "onclick"],
  });
}
