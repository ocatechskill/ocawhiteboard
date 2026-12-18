import { graphlib } from "dagre-d3-es";
import { layout } from "dagre-d3-es/src/dagre/index.js";

/** Minimal Mermaid → Excalidraw element conversion.
 *
 * Supports a subset of Mermaid flowchart syntax:
 * - flowchart/graph TD / TB / BT / LR / RL
 * - Nodes with IDs and labels: A[label], A["label"], B((label)), C{label}
 * - Edges: A --> B, A -->|label| B, A[label] --> B[label]
 *
 * Layout uses Dagre so complex trees branch horizontally instead of stacking
 * every node in one vertical column.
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
  cleaned = cleaned.replace(/^```(?:mermaid)?\s*/i, "").replace(/```\s*$/i, "").trim();
  return cleaned;
}

/** Strip Mermaid's optional surrounding quotes and escape sequences from a label. */
function cleanLabel(raw: string): string {
  let label = raw.trim();
  if (
    label.length >= 2 &&
    ((label.startsWith('"') && label.endsWith('"')) ||
      (label.startsWith("'") && label.endsWith("'")))
  ) {
    label = label.slice(1, -1);
  }
  return label.replace(/\\"/g, '"').replace(/\\n/g, " ").trim();
}

/** Parse Mermaid text into elements and edges. */
export function parseMermaid(text: string): MermaidParseResult {
  const cleaned = cleanMermaidInput(text);
  const elements: MermaidElement[] = [];
  const edges: MermaidEdge[] = [];
  const seenIds = new Set<string>();

  const ensureNode = (id: string, label?: string, shape: MermaidElement["shape"] = "rect") => {
    const clean = label ? cleanLabel(label) : id;
    if (seenIds.has(id)) {
      if (label) {
        const existing = elements.find((e) => e.id === id);
        if (existing && (!existing.label || existing.label === id)) {
          existing.label = clean;
          existing.shape = shape;
        }
      }
      return;
    }
    seenIds.add(id);
    elements.push({ id, label: clean || id, shape });
  };

  const lines = cleaned.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || DIAGRAM_START.test(line) || line.startsWith("%%")) continue;

    for (const m of line.matchAll(NODE_RECT)) ensureNode(m[1], m[2], "rect");
    for (const m of line.matchAll(NODE_ELLIPSE)) ensureNode(m[1], m[2], "ellipse");
    for (const m of line.matchAll(NODE_DIAMOND)) ensureNode(m[1], m[2], "diamond");

    for (const m of line.matchAll(EDGE)) {
      const from = m[1];
      const label = m[2]?.trim() || undefined;
      const to = m[3];
      ensureNode(from);
      ensureNode(to);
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
type Point = { x: number; y: number };

function widthForLabel(label: string): number {
  return Math.min(520, Math.max(200, label.length * 11 + 60));
}

function shapeHeight(shape: MermaidElement["shape"]): number {
  return shape === "diamond" ? 110 : 74;
}

/** Compute hierarchical node positions with Dagre, with a simple layered fallback. */
function computeLayout(
  elements: MermaidElement[],
  edges: MermaidEdge[],
  rankdir: "TB" | "BT" | "LR" | "RL",
): { boxes: Map<string, Box>; edgePoints: Map<string, Point[]> } {
  const sizes = new Map<string, { width: number; height: number }>();
  for (const el of elements) {
    sizes.set(el.id, { width: widthForLabel(el.label), height: shapeHeight(el.shape) });
  }

  const boxes = new Map<string, Box>();
  const edgePoints = new Map<string, Point[]>();

  try {
    const g = new (graphlib as any).Graph({ directed: true, multigraph: false });
    g.setGraph({
      rankdir,
      nodesep: 80,
      ranksep: 130,
      edgesep: 30,
      marginx: 60,
      marginy: 60,
      ranker: "network-simplex",
    });
    g.setDefaultEdgeLabel(() => ({}));

    for (const el of elements) g.setNode(el.id, sizes.get(el.id));
    for (const edge of edges) g.setEdge(edge.from, edge.to, {});

    layout(g, {});

    for (const el of elements) {
      const node = g.node(el.id);
      if (!node || typeof node.x !== "number" || typeof node.y !== "number") continue;
      const { width, height } = sizes.get(el.id)!;
      boxes.set(el.id, {
        id: el.id,
        label: el.label,
        x: node.x - width / 2,
        y: node.y - height / 2,
        width,
        height,
      });
    }

    for (const edge of edges) {
      const key = `${edge.from}-->${edge.to}`;
      const graphEdge = g.edge(edge.from, edge.to);
      if (graphEdge?.points?.length >= 2) {
        edgePoints.set(
          key,
          graphEdge.points.map((p: any) => ({ x: Number(p.x), y: Number(p.y) })),
        );
      }
    }

    if (boxes.size === elements.length) return { boxes, edgePoints };
  } catch {
    /* fall through to layered fallback */
  }

  // Fallback: layered tree layout from declared order / edges.
  boxes.clear();
  edgePoints.clear();
  const depth = new Map<string, number>();
  const indegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const el of elements) {
    depth.set(el.id, 0);
    indegree.set(el.id, 0);
    outgoing.set(el.id, []);
  }
  for (const edge of edges) {
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
    outgoing.get(edge.from)?.push(edge.to);
  }

  const roots = elements.filter((el) => (indegree.get(el.id) ?? 0) === 0).map((el) => el.id);
  const queue = roots.length > 0 ? [...roots] : [elements[0]?.id].filter(Boolean) as string[];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const d = depth.get(id) ?? 0;
    for (const next of outgoing.get(id) ?? []) {
      depth.set(next, Math.max(depth.get(next) ?? 0, d + 1));
      queue.push(next);
    }
  }
  for (const el of elements) if (!visited.has(el.id)) depth.set(el.id, 0);

  const byDepth = new Map<number, string[]>();
  for (const el of elements) {
    const d = depth.get(el.id) ?? 0;
    byDepth.set(d, [...(byDepth.get(d) ?? []), el.id]);
  }

  const rowGap = rankdir === "LR" || rankdir === "RL" ? 120 : 170;
  const columnGap = rankdir === "LR" || rankdir === "RL" ? 170 : 120;

  for (const [d, ids] of [...byDepth.entries()].sort((a, b) => a[0] - b[0])) {
    const rowWidth = ids.reduce((sum, id) => sum + (sizes.get(id)?.width ?? 200) + columnGap, -columnGap);
    let cursor = 80;
    for (const id of ids) {
      const el = elements.find((e) => e.id === id)!;
      const size = sizes.get(id)!;
      const x = rankdir === "LR" || rankdir === "RL" ? 80 + d * rowGap : cursor;
      const y = rankdir === "LR" || rankdir === "RL" ? cursor : 80 + d * rowGap;
      boxes.set(id, { id, label: el.label, x, y, width: size.width, height: size.height });
      cursor += size.width + columnGap;
    }
    // center the row (for top-down layouts)
    if (rankdir === "TB" || rankdir === "BT") {
      const maxWidth = Math.max(...[...byDepth.values()].map((row) =>
        row.reduce((sum, id) => sum + (sizes.get(id)?.width ?? 200) + columnGap, -columnGap),
      ));
      const offset = Math.max(0, (maxWidth - rowWidth) / 2);
      for (const id of ids) {
        const box = boxes.get(id)!;
        box.x += offset;
      }
    }
  }

  return { boxes, edgePoints };
}

function edgeEndpoints(from: Box, to: Box, points?: Point[]): Point[] {
  if (points && points.length >= 2) return points;
  const horizontal = Math.abs(to.x - from.x) > Math.abs(to.y - from.y);
  if (horizontal) {
    const leftToRight = to.x >= from.x;
    return [
      { x: leftToRight ? from.x + from.width : from.x, y: from.y + from.height / 2 },
      { x: leftToRight ? to.x : to.x + to.width, y: to.y + to.height / 2 },
    ];
  }
  const topToBottom = to.y >= from.y;
  return [
    { x: from.x + from.width / 2, y: topToBottom ? from.y + from.height : from.y },
    { x: to.x + to.width / 2, y: topToBottom ? to.y : to.y + to.height },
  ];
}

function pointAlong(points: Point[], fraction: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const lengths: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lengths.push(len);
    total += len;
  }
  if (total === 0) return points[0];
  let target = total * Math.max(0, Math.min(1, fraction));
  for (let i = 0; i < lengths.length; i++) {
    if (target <= lengths[i]) {
      const t = lengths[i] === 0 ? 0 : target / lengths[i];
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * t,
        y: points[i].y + (points[i + 1].y - points[i].y) * t,
      };
    }
    target -= lengths[i];
  }
  return points[points.length - 1];
}

/** Convert parsed Mermaid to Excalidraw element JSON. */
export function mermaidToExcalidraw(text: string): { elements: Array<Record<string, unknown>> } {
  const cleaned = cleanMermaidInput(text);
  const { elements, edges } = parseMermaid(cleaned);
  const excalidrawElements: Array<Record<string, unknown>> = [];

  const dirMatch = cleaned.match(/^\s*(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*$/im);
  const dir = (dirMatch?.[1] ?? "TD").toUpperCase();
  const rankdir: "TB" | "BT" | "LR" | "RL" =
    dir === "LR" ? "LR" : dir === "RL" ? "RL" : dir === "BT" ? "BT" : "TB";

  const { boxes, edgePoints } = computeLayout(elements, edges, rankdir);

  for (const el of elements) {
    const box = boxes.get(el.id);
    if (!box) continue;
    const shapeId = `m_${el.id}`;
    const textId = `m_${el.id}_label`;
    const shapeType = el.shape === "diamond" ? "diamond" : el.shape === "ellipse" ? "ellipse" : "rectangle";
    const fontSize = 18;
    const textWidth = Math.max(40, box.width - 24);
    const textHeight = 26;

    excalidrawElements.push({
      id: shapeId,
      type: shapeType,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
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

    excalidrawElements.push({
      id: textId,
      type: "text",
      x: box.x + (box.width - textWidth) / 2,
      y: box.y + (box.height - textHeight) / 2,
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
      text: box.label,
      fontSize,
      fontFamily: 1,
      textAlign: "center",
      verticalAlign: "middle",
      baseline: 18,
      containerId: shapeId,
      originalText: box.label,
      autoResize: true,
      lineHeight: 1.25,
    });
  }

  for (const edge of edges) {
    const from = boxes.get(edge.from);
    const to = boxes.get(edge.to);
    if (!from || !to) continue;

    const key = `${edge.from}-->${edge.to}`;
    const points = edgeEndpoints(from, to, edgePoints.get(key));
    const origin = points[0];
    const arrowId = genId();

    excalidrawElements.push({
      id: arrowId,
      type: "arrow",
      x: origin.x,
      y: origin.y,
      width: Math.max(1, Math.abs(points[points.length - 1].x - origin.x)),
      height: Math.max(1, Math.abs(points[points.length - 1].y - origin.y)),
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
      points: points.map((p) => [p.x - origin.x, p.y - origin.y]),
      lastCommittedPoint: null,
      startBinding: { elementId: from.id, focus: 0, gap: 8, fixedPoint: null },
      endBinding: { elementId: to.id, focus: 0, gap: 8, fixedPoint: null },
      startArrowhead: null,
      endArrowhead: "arrow",
      elbows: [],
    });

    const fromShape = excalidrawElements.find((e) => e.id === from.id);
    const toShape = excalidrawElements.find((e) => e.id === to.id);
    for (const shape of [fromShape, toShape]) {
      if (!shape) continue;
      const bound = Array.isArray(shape.boundElements) ? (shape.boundElements as any[]) : [];
      bound.push({ id: arrowId, type: "arrow" });
      shape.boundElements = bound;
    }

    if (edge.label) {
      const mid = pointAlong(points, 0.5);
      excalidrawElements.push({
        id: genId(),
        type: "text",
        x: mid.x - 24,
        y: mid.y - 14,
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
