/** Minimal Mermaid → Excalidraw element conversion.
 *
 * Supports a subset of Mermaid flowchart syntax:
 * - flowchart TD / TB / LR / BT / RL
 * - Nodes with IDs and labels: A[label], B((label)), C{label}
 * - Edges: A --> B, A -->|label| B
 *
 * Returns Excalidraw-compatible element JSON.
 */

export type MermaidElement = { id: string; label: string; shape: "rect" | "ellipse" | "diamond" };

export type MermaidEdge = { from: string; to: string; label?: string };

export type MermaidParseResult = {
  elements: MermaidElement[];
  edges: MermaidEdge[];
};

const NODE_ID = /([A-Za-z_][A-Za-z0-9_-]*)\s*\[([^\]]*)\]/;
const NODE_ELLIPSE = /([A-Za-z_][A-Za-z0-9_-]*)\s*\(\(([^)]*)\)\)/;
const NODE_DIAMOND = /([A-Za-z_][A-Za-z0-9_-]*)\s*\{([^}]*)\}/;
const EDGE = /([A-Za-z_][A-Za-z0-9_-]*)\s*-->\s*(\|([^|]*)\|)?\s*([A-Za-z_][A-Za-z0-9_-]*)/;

const DIAGRAM_START = /^\s*(flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*$/i;

/** Parse Mermaid text into elements and edges. */
export function parseMermaid(text: string): MermaidParseResult {
  const elements: MermaidElement[] = [];
  const edges: MermaidEdge[] = [];
  const seenIds = new Set<string>();

  const lines = text.split("\n");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || DIAGRAM_START.test(line) || line.startsWith("%%")) continue;

    // Node: A[label]
    const m1 = line.match(NODE_ID);
    if (m1) {
      const id = m1[1];
      const label = m1[2];
      if (!seenIds.has(id)) {
        seenIds.add(id);
        elements.push({ id, label, shape: "rect" });
      }
      continue;
    }

    // Node: A((label))
    const m2 = line.match(NODE_ELLIPSE);
    if (m2) {
      const id = m2[1];
      const label = m2[2];
      if (!seenIds.has(id)) {
        seenIds.add(id);
        elements.push({ id, label, shape: "ellipse" });
      }
      continue;
    }

    // Node: A{label}
    const m3 = line.match(NODE_DIAMOND);
    if (m3) {
      const id = m3[1];
      const label = m3[2];
      if (!seenIds.has(id)) {
        seenIds.add(id);
        elements.push({ id, label, shape: "diamond" });
      }
      continue;
    }

    // Edge: A --> B or A -->|label| B
    const m4 = line.match(EDGE);
    if (m4) {
      edges.push({ from: m4[1], to: m4[4], label: m4[3] });
      continue;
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

/** Convert parsed Mermaid to Excalidraw element JSON. */
export function mermaidToExcalidraw(text: string): { elements: Array<Record<string, unknown>> } {
  const { elements, edges } = parseMermaid(text);
  const excalidrawElements: Array<Record<string, unknown>> = [];
  const idMap = new Map<string, string>();

  const colW = 300;
  const rowH = 120;

  // Layout nodes in a grid.
  let col = 0;
  let row = 0;
  for (const el of elements) {
    const exId = genId();
    idMap.set(el.id, exId);
    const x = 200 + col * colW;
    const y = 200 + row * rowH;
    col += 1;
    if (col > 3) {
      col = 0;
      row += 1;
    }

    const width = Math.max(120, el.label.length * 10 + 40);
    const height = el.shape === "diamond" ? 80 : 60;

    excalidrawElements.push({
      id: exId,
      type: el.shape === "diamond" ? "diamond" : el.shape === "ellipse" ? "ellipse" : "rectangle",
      x: el.shape === "diamond" ? x - width / 2 : x,
      y: el.shape === "diamond" ? y - height / 2 : y,
      width,
      height,
      angle: 0,
      strokeColor: "#000000",
      backgroundColor: "#ffffff",
      fillStyle: "hachure",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      strokeSharpness: "round",
      seed: Math.floor(Math.random() * 1000000),
      version: 1,
      versionNonce: genId(),
      isDeleted: false,
      boundElementIds: null,
      updated: NOW,
      link: null,
      locked: false,
      text: el.label,
      fontSize: 16,
      fontFamily: "1",
      textAlign: "center",
      verticalAlign: "middle",
      baseline: null,
      containerId: null,
      originalText: el.label,
    });
  }

  // Add edges as arrows/lines.
  for (const edge of edges) {
    const fromId = idMap.get(edge.from);
    const toId = idMap.get(edge.to);
    if (!fromId || !toId) continue;

    excalidrawElements.push({
      id: genId(),
      type: "arrow",
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      angle: 0,
      strokeColor: "#000000",
      backgroundColor: "#ffffff",
      fillStyle: "hachure",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      strokeSharpness: "round",
      seed: Math.floor(Math.random() * 1000000),
      version: 1,
      versionNonce: genId(),
      isDeleted: false,
      boundElementIds: null,
      updated: NOW,
      link: null,
      locked: false,
      startingPoint: { x: 100, y: 100 },
      endingPoint: { x: 200, y: 100 },
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
      lastCommittedPoint: null,
      startBinding: { elementId: fromId, focus: 0.5, gap: 0 },
      endBinding: { elementId: toId, focus: 0.5, gap: 0 },
      text: edge.label ?? "",
      fontSize: 12,
      fontFamily: "1",
      textAlign: "center",
      verticalAlign: "middle",
      baseline: null,
      containerId: null,
      originalText: edge.label ?? null,
    });
  }

  return { elements: excalidrawElements };
}
