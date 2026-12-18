/** Minimal Mermaid → Excalidraw element conversion.
 *
 * Supports a subset of Mermaid flowchart syntax:
 * - flowchart TD / TB / LR / BT / RL
 * - Nodes with IDs and labels: A[label], B((label)), C{label}
 * - Edges: A --> B, A -->|label| B, A[label] --> B[label]
 *
 * Returns Excalidraw-compatible element JSON.
 */

export type MermaidElement = { id: string; label: string; shape: "rect" | "ellipse" | "diamond" };

export type MermaidEdge = { from: string; to: string; label?: string };

export type MermaidParseResult = {
  elements: MermaidElement[];
  edges: MermaidEdge[];
};

const NODE_RECT = /([A-Za-z_][A-Za-z0-9_-]*)\s*\[([^\]]*)\]/g;
const NODE_ELLIPSE = /([A-Za-z_][A-Za-z0-9_-]*)\s*\(\(([^)]*)\)\)/g;
const NODE_DIAMOND = /([A-Za-z_][A-Za-z0-9_-]*)\s*\{([^}]*)\}/g;
const EDGE = /([A-Za-z_][A-Za-z0-9_-]*)\s*(?:\[[^\]]*\]|\(\([^)]*\)|\{[^}]*\})?\s*(?:-->|---|-\.->|==>)\s*(?:\|([^|]*)\|)?\s*([A-Za-z_][A-Za-z0-9_-]*)/g;
const DIAGRAM_START = /^\s*(flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*$/i;

function cleanMermaidInput(text: string): string {
  let cleaned = text.trim();
  // Strip fenced code blocks like ```mermaid ... ``` or ``` ... ```
  cleaned = cleaned.replace(/^```(?:mermaid)?\s*/i, "").replace(/```\s*$/i, "").trim();
  return cleaned;
}

/** Parse Mermaid text into elements and edges. */
export function parseMermaid(text: string): MermaidParseResult {
  const cleaned = cleanMermaidInput(text);
  const elements: MermaidElement[] = [];
  const edges: MermaidEdge[] = [];
  const seenIds = new Set<string>();

  const ensureNode = (id: string, label?: string, shape: MermaidElement["shape"] = "rect") => {
    if (seenIds.has(id)) {
      // Upgrade label/shape if we previously created a placeholder.
      if (label) {
        const existing = elements.find((e) => e.id === id);
        if (existing && (!existing.label || existing.label === id)) {
          existing.label = label;
          existing.shape = shape;
        }
      }
      return;
    }
    seenIds.add(id);
    elements.push({ id, label: label ?? id, shape });
  };

  const lines = cleaned.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || DIAGRAM_START.test(line) || line.startsWith("%%")) continue;

    // Collect node definitions from the line (may appear inline with edges).
    for (const m of line.matchAll(NODE_RECT)) {
      ensureNode(m[1], m[2], "rect");
    }
    for (const m of line.matchAll(NODE_ELLIPSE)) {
      ensureNode(m[1], m[2], "ellipse");
    }
    for (const m of line.matchAll(NODE_DIAMOND)) {
      ensureNode(m[1], m[2], "diamond");
    }

    // Collect edges (supports multiple edges on one line via chaining segments).
    for (const m of line.matchAll(EDGE)) {
      const from = m[1];
      const label = m[2]?.trim() || undefined;
      const to = m[3];
      // Ensure nodes referenced by edges exist even if not defined with brackets.
      ensureNode(from);
      ensureNode(to);
      // Avoid duplicate identical edges.
      if (!edges.some((e) => e.from === from && e.to === to && e.label === label)) {
        edges.push({ from, to, label });
      }
    }
  }

  return { elements, edges };
}

function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const NOW = Date.now();

type Box = { id: string; x: number; y: number; width: number; height: number; label: string };

/** Convert parsed Mermaid to Excalidraw element JSON. */
export function mermaidToExcalidraw(text: string): { elements: Array<Record<string, unknown>> } {
  const cleaned = cleanMermaidInput(text);
  const { elements, edges } = parseMermaid(cleaned);
  const excalidrawElements: Array<Record<string, unknown>> = [];
  const boxes = new Map<string, Box>();

  // Detect direction (default TD)
  const dirMatch = cleaned.match(/^\s*(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*$/im);
  const dir = (dirMatch?.[1] ?? "TD").toUpperCase();
  const horizontal = dir === "LR" || dir === "RL";

  // Layout nodes.
  const gapX = horizontal ? 260 : 120;
  const gapY = horizontal ? 120 : 150;
  let cursorX = 120;
  let cursorY = 120;

  elements.forEach((el, index) => {
    const label = (el.label || el.id).trim() || el.id;
    const width = Math.max(170, Math.min(340, label.length * 10 + 50));
    const height = el.shape === "diamond" ? 110 : 72;
    const x = horizontal ? cursorX : 180;
    const y = horizontal ? 180 : cursorY;

    const shapeId = `m_${el.id}`;
    const textId = `m_${el.id}_label`;
    const shapeType = el.shape === "diamond" ? "diamond" : el.shape === "ellipse" ? "ellipse" : "rectangle";

    // Shape
    excalidrawElements.push({
      id: shapeId,
      type: shapeType,
      x,
      y,
      width,
      height,
      angle: 0,
      strokeColor: "#1e1e1e",
      backgroundColor: "#a5d8ff",
      fillStyle: "hachure",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: { type: 3 },
      seed: Math.floor(Math.random() * 1000000),
      version: 1,
      versionNonce: Math.floor(Math.random() * 1000000),
      isDeleted: false,
      boundElements: [{ id: textId, type: "text" }],
      updated: NOW,
      link: null,
      locked: false,
    });

    // Label text bound to shape
    const fontSize = 20;
    const textWidth = Math.max(40, Math.min(width - 24, Math.max(60, label.length * 10)));
    const textHeight = 26;
    excalidrawElements.push({
      id: textId,
      type: "text",
      x: x + (width - textWidth) / 2,
      y: y + (height - textHeight) / 2,
      width: textWidth,
      height: textHeight,
      angle: 0,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "hachure",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: null,
      seed: Math.floor(Math.random() * 1000000),
      version: 1,
      versionNonce: Math.floor(Math.random() * 1000000),
      isDeleted: false,
      boundElements: null,
      updated: NOW,
      link: null,
      locked: false,
      text: label,
      fontSize,
      fontFamily: 1,
      textAlign: "center",
      verticalAlign: "middle",
      baseline: 18,
      containerId: shapeId,
      originalText: label,
      autoResize: true,
      lineHeight: 1.25,
    });

    boxes.set(el.id, { id: shapeId, x, y, width, height, label });

    if (horizontal) {
      cursorX += width + gapX;
    } else {
      cursorY += height + gapY;
      if (index % 2 === 1) {
        // keep vertical flow
      }
    }
  });

  // Add edges as arrows.
  for (const edge of edges) {
    const from = boxes.get(edge.from);
    const to = boxes.get(edge.to);
    if (!from || !to) continue;

    let startX: number, startY: number, endX: number, endY: number;
    if (horizontal) {
      const leftToRight = to.x >= from.x;
      startX = leftToRight ? from.x + from.width : from.x;
      startY = from.y + from.height / 2;
      endX = leftToRight ? to.x : to.x + to.width;
      endY = to.y + to.height / 2;
    } else {
      const topToBottom = to.y >= from.y;
      startX = from.x + from.width / 2;
      startY = topToBottom ? from.y + from.height : from.y;
      endX = to.x + to.width / 2;
      endY = topToBottom ? to.y : to.y + to.height;
    }

    const dx = endX - startX;
    const dy = endY - startY;
    const arrowId = genId();

    excalidrawElements.push({
      id: arrowId,
      type: "arrow",
      x: startX,
      y: startY,
      width: Math.abs(dx),
      height: Math.abs(dy),
      angle: 0,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "hachure",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: { type: 2 },
      seed: Math.floor(Math.random() * 1000000),
      version: 1,
      versionNonce: Math.floor(Math.random() * 1000000),
      isDeleted: false,
      boundElements: null,
      updated: NOW,
      link: null,
      locked: false,
      points: [
        [0, 0],
        [dx, dy],
      ],
      lastCommittedPoint: null,
      startBinding: { elementId: from.id, focus: 0, gap: 8, fixedPoint: null },
      endBinding: { elementId: to.id, focus: 0, gap: 8, fixedPoint: null },
      startArrowhead: null,
      endArrowhead: "arrow",
      elbows: [],
    });

    // Bind arrow to shapes
    const fromShape = excalidrawElements.find((e) => e.id === from.id);
    const toShape = excalidrawElements.find((e) => e.id === to.id);
    for (const shape of [fromShape, toShape]) {
      if (!shape) continue;
      const bound = Array.isArray(shape.boundElements) ? (shape.boundElements as any[]) : [];
      bound.push({ id: arrowId, type: "arrow" });
      shape.boundElements = bound;
    }

    // Optional edge label
    if (edge.label) {
      const lx = startX + dx / 2 - 20;
      const ly = startY + dy / 2 - 16;
      excalidrawElements.push({
        id: genId(),
        type: "text",
        x: lx,
        y: ly,
        width: Math.max(40, edge.label.length * 8),
        height: 20,
        angle: 0,
        strokeColor: "#1e1e1e",
        backgroundColor: "transparent",
        fillStyle: "hachure",
        strokeWidth: 1,
        strokeStyle: "solid",
        roughness: 1,
        opacity: 100,
        groupIds: [],
        frameId: null,
        roundness: null,
        seed: Math.floor(Math.random() * 1000000),
        version: 1,
        versionNonce: Math.floor(Math.random() * 1000000),
        isDeleted: false,
        boundElements: null,
        updated: NOW,
        link: null,
        locked: false,
        text: edge.label,
        fontSize: 14,
        fontFamily: 1,
        textAlign: "center",
        verticalAlign: "middle",
        baseline: 14,
        containerId: null,
        originalText: edge.label,
        autoResize: true,
        lineHeight: 1.25,
      });
    }
  }

  return { elements: excalidrawElements };
}
