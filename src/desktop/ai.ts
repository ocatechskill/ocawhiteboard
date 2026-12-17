/** AI diagram generation service. Provider-agnostic: works with any
 * OpenAI-compatible or native REST chat-completion API. Nothing is sent to
 * the network until the user explicitly configures a provider and clicks
 * "Generate". */

export type AIProviderId =
  | "openai"
  | "anthropic"
  | "google"
  | "groq"
  | "deepseek"
  | "ollama"
  | "lmstudio"
  | "together"
  | "custom";

export type AIProviderPreset = {
  id: AIProviderId;
  label: string;
  /** Default base URL for the provider's chat-completion endpoint. */
  defaultEndpoint: string;
  /** Auth header name: "Authorization" (Bearer) or "x-api-key". */
  authHeader: "Authorization" | "x-api-key";
  /** Whether an API key is required. Local providers (ollama/lmstudio) don't need one. */
  requiresKey: boolean;
  /** Default model name. */
  defaultModel: string;
  /** Placeholder hint for the API key field. */
  keyPlaceholder: string;
};

export const AI_PROVIDERS: AIProviderPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    defaultEndpoint: "https://api.openai.com/v1",
    authHeader: "Authorization",
    requiresKey: true,
    defaultModel: "gpt-4o-mini",
    keyPlaceholder: "sk-...",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    defaultEndpoint: "https://api.anthropic.com/v1",
    authHeader: "x-api-key",
    requiresKey: true,
    defaultModel: "claude-3-5-sonnet-20241022",
    keyPlaceholder: "sk-ant-...",
  },
  {
    id: "google",
    label: "Google (Gemini)",
    defaultEndpoint: "https://generativelanguage.googleapis.com/v1beta",
    authHeader: "x-api-key",
    requiresKey: true,
    defaultModel: "gemini-1.5-flash",
    keyPlaceholder: "AIza...",
  },
  {
    id: "groq",
    label: "Groq",
    defaultEndpoint: "https://api.groq.com/openai/v1",
    authHeader: "Authorization",
    requiresKey: true,
    defaultModel: "llama-3.3-70b-versatile",
    keyPlaceholder: "gsk_...",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    defaultEndpoint: "https://api.deepseek.com/v1",
    authHeader: "Authorization",
    requiresKey: true,
    defaultModel: "deepseek-chat",
    keyPlaceholder: "sk-...",
  },
  {
    id: "ollama",
    label: "Ollama (local)",
    defaultEndpoint: "http://localhost:11434",
    authHeader: "Authorization",
    requiresKey: false,
    defaultModel: "llama3.2",
    keyPlaceholder: "not required",
  },
  {
    id: "lmstudio",
    label: "LM Studio (local)",
    defaultEndpoint: "http://localhost:1234",
    authHeader: "Authorization",
    requiresKey: false,
    defaultModel: "local-model",
    keyPlaceholder: "not required",
  },
  {
    id: "together",
    label: "Together AI",
    defaultEndpoint: "https://api.together.xyz/v1",
    authHeader: "Authorization",
    requiresKey: true,
    defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    keyPlaceholder: "tgp_v1_...",
  },
  {
    id: "custom",
    label: "Custom (OpenAI-compatible)",
    defaultEndpoint: "",
    authHeader: "Authorization",
    requiresKey: true,
    defaultModel: "",
    keyPlaceholder: "sk-...",
  },
];

/** Known working models per provider, shown in the model dropdown. */
export const MODEL_PRESETS: Record<AIProviderId, string[]> = {
  openai: ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo"],
  anthropic: ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"],
  google: ["gemini-1.5-flash", "gemini-1.5-pro"],
  groq: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  deepseek: ["deepseek-chat", "deepseek-coder"],
  ollama: ["llama3.2", "llama3.1"],
  lmstudio: ["local-model"],
  together: ["meta-llama/Llama-3.3-70B-Instruct-Turbo", "meta-llama/Llama-3.1-70B-Instruct-Turbo"],
  custom: [],
};

export function getModelsForProvider(provider: AIProviderId): string[] {
  return MODEL_PRESETS[provider] ?? [];
}

export function getProviderPreset(id: string): AIProviderPreset {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[AI_PROVIDERS.length - 1];
}

/** AI settings persisted in localStorage. */
export type AISettings = {
  enabled: boolean;
  provider: AIProviderId;
  endpoint: string;
  apiKey: string;
  model: string;
};

export const DEFAULT_AI_SETTINGS: AISettings = {
  enabled: false,
  provider: "openai",
  endpoint: "",
  apiKey: "",
  model: "",
};

/** Errors raised by the AI service. */
export type AIError =
  | { type: "not-configured" }
  | { type: "no-key" }
  | { type: "network"; message: string }
  | { type: "auth"; message: string }
  | { type: "invalid-response"; message: string }
  | { type: "unknown"; message: string };

export class AIErrorClass extends Error {
  constructor(public readonly error: AIError) {
    super(error.type === "network" || error.type === "unknown" ? error.message : error.type);
    this.name = "AIError";
  }
}

/** Build a fetch request for the selected provider. */
export function buildAIRequest(
  settings: AISettings,
  prompt: string,
): { url: string; headers: Record<string, string>; body: unknown; signal?: AbortSignal } {
  if (!settings.enabled) {
    throw new AIErrorClass({ type: "not-configured" });
  }
  const preset = getProviderPreset(settings.provider);
  if (preset.requiresKey && !settings.apiKey.trim()) {
    throw new AIErrorClass({ type: "no-key" });
  }
  if (!settings.endpoint.trim()) {
    throw new AIErrorClass({ type: "not-configured" });
  }
  if (!settings.model.trim()) {
    throw new AIErrorClass({ type: "not-configured" });
  }

  const base = settings.endpoint.replace(/\/+$/, "");

  let url: string;
  let headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: unknown;

  switch (settings.provider) {
    case "openai":
    case "groq":
    case "deepseek":
    case "ollama":
    case "lmstudio":
    case "together":
    case "custom": {
      url = `${base}/chat/completions`;
      if (preset.authHeader === "Authorization" && settings.apiKey) {
        headers["Authorization"] = `Bearer ${settings.apiKey}`;
      }
      body = {
        model: settings.model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        temperature: 0.3,
        stream: false,
      };
      break;
    }
    case "anthropic": {
      url = `${base}/messages`;
      if (settings.apiKey) {
        headers["x-api-key"] = settings.apiKey;
      }
      headers["anthropic-version"] = "2023-06-01";
      body = {
        model: settings.model,
        max_tokens: 4000,
        system: systemPrompt,
        messages: [{ role: "user", content: prompt }],
      };
      break;
    }
    case "google": {
      url = `${base}/models/${settings.model}:generateContent?key=${encodeURIComponent(settings.apiKey)}`;
      body = {
        contents: [{ parts: [{ text: `${systemPrompt}\n\n${prompt}` }] }],
        generationConfig: { temperature: 0.3 },
      };
      break;
    }
  }

  return { url, headers, body };
}

/** System prompt asking the model to return Excalidraw element JSON. */
const systemPrompt = `
You are a diagram generator. The user will describe a diagram in plain text.
Reply with ONLY a valid JSON array of Excalidraw 2.x element objects, no
markdown fences, no explanation, no extra text.

CRITICAL: You must generate MULTIPLE elements for multi-step diagrams.
- For a flowchart with N steps, generate N rectangle elements PLUS N-1 arrow elements connecting them.
- Each element needs a UNIQUE id (v4 UUID format).
- Rectangles: type "rectangle", include text, x, y, width, height.
- Arrows: type "arrow", include startingPoint, endingPoint, points, startBinding, endBinding.

Example flowchart with 2 steps:
[
  {"id": "550e8400-e29b-41d4-a716-446655440000", "type": "rectangle", "x": 200, "y": 200, "width": 200, "height": 80, "text": "Step 1", ...},
  {"id": "550e8400-e29b-41d4-a716-446655440001", "type": "rectangle", "x": 500, "y": 200, "width": 200, "height": 80, "text": "Step 2", ...},
  {"id": "550e8400-e29b-41d4-a716-446655440002", "type": "arrow", "x": 0, "y": 0, "width": 0, "height": 0, "startingPoint": {"x": 400, "y": 240}, "endingPoint": {"x": 500, "y": 240}, "points": [{"x": 0, "y": 0}, {"x": 100, "y": 0}], "startBinding": {"elementId": "550e8400-e29b-41d4-a716-446655440000", "focus": 0.5, "gap": 0}, "endBinding": {"elementId": "550e8400-e29b-41d4-a716-446655440001", "focus": 0.5, "gap": 0}, ...}
]

Each element must include: id, type, x, y, width, height, angle, strokeColor,
backgroundColor, fillStyle, strokeWidth, strokeStyle, roughness, opacity,
groupIds, strokeSharpness, seed, version, versionNonce, isDeleted,
boundElementIds, updated, link, locked, elementIdType.

Supported types: rectangle, diamond, ellipse, arrow, line, text.

For text elements, include "text", "fontSize", "fontFamily", "textAlign",
"verticalAlign", "baseline", "containerId", "originalText".

For arrow/line elements, include "startingPoint", "endingPoint", "points",
"lastCommittedPoint", "startBinding", "endBinding".

Generate realistic coordinates on a 2000x1200 canvas. Space elements at least
200 pixels apart horizontally or vertically. Keep the diagram clean and
readable. Return only the JSON array.
`.trim();

export type AIResult = { elements: Array<Record<string, unknown>> };

const NOW = Date.now();

function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Normalize AI-generated elements to ensure they render on canvas.
 * Fills in missing required Excalidraw properties with defaults and
 * clamps coordinates to visible canvas area. */
export function normalizeAIElements(elements: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return elements.map((el) => {
    const type = String(el.type ?? "rectangle");
    const x = typeof el.x === "number" ? el.x : 200;
    const y = typeof el.y === "number" ? el.y : 100;
    const width = typeof el.width === "number" && el.width > 0 ? el.width : 120;
    const height = typeof el.height === "number" && el.height > 0 ? el.height : 80;

    const normalized: Record<string, unknown> = {
      id: typeof el.id === "string" && el.id.length > 0 ? el.id : genId(),
      type,
      x: Math.max(0, Math.min(x, 1800)),
      y: Math.max(0, Math.min(y, 1000)),
      width: Math.min(width, 400),
      height: Math.min(height, 300),
      angle: typeof el.angle === "number" ? el.angle : 0,
      strokeColor: typeof el.strokeColor === "string" ? el.strokeColor : "#000000",
      backgroundColor: typeof el.backgroundColor === "string" ? el.backgroundColor : "#e0e0e0",
      fillStyle: typeof el.fillStyle === "string" ? el.fillStyle : "hachure",
      strokeWidth: typeof el.strokeWidth === "number" ? el.strokeWidth : 1,
      strokeStyle: typeof el.strokeStyle === "string" ? el.strokeStyle : "solid",
      roughness: typeof el.roughness === "number" ? el.roughness : 1,
      opacity: typeof el.opacity === "number" ? el.opacity : 100,
      groupIds: [],
      strokeSharpness: typeof el.strokeSharpness === "string" ? el.strokeSharpness : "round",
      seed: typeof el.seed === "number" ? el.seed : Math.floor(Math.random() * 1000000),
      version: 1,
      versionNonce: genId(),
      isDeleted: false,
      boundElementIds: null,
      updated: NOW,
      link: null,
      locked: false,
      elementIdType: "id",
    };

    // Text-specific fields.
    if (type === "text") {
      normalized.text = typeof el.text === "string" ? el.text : "Text";
      normalized.fontSize = typeof el.fontSize === "number" ? el.fontSize : 16;
      normalized.fontFamily = typeof el.fontFamily === "string" ? el.fontFamily : "1";
      normalized.textAlign = typeof el.textAlign === "string" ? el.textAlign : "center";
      normalized.verticalAlign = typeof el.verticalAlign === "string" ? el.verticalAlign : "middle";
      normalized.baseline = el.baseline ?? 18;
      normalized.containerId = el.containerId ?? null;
      normalized.originalText = typeof el.originalText === "string" ? el.originalText : "Text";
    }

    // Arrow/line-specific fields.
    if (type === "arrow" || type === "line") {
      normalized.startingPoint = typeof el.startingPoint === "object" && el.startingPoint !== null
        ? { x: typeof (el.startingPoint as Record<string, unknown>).x === "number" ? (el.startingPoint as Record<string, unknown>).x : 0, y: typeof (el.startingPoint as Record<string, unknown>).y === "number" ? (el.startingPoint as Record<string, unknown>).y : 0 }
        : { x: 0, y: 0 };
      normalized.endingPoint = typeof el.endingPoint === "object" && el.endingPoint !== null
        ? { x: typeof (el.endingPoint as Record<string, unknown>).x === "number" ? (el.endingPoint as Record<string, unknown>).x : width, y: typeof (el.endingPoint as Record<string, unknown>).y === "number" ? (el.endingPoint as Record<string, unknown>).y : height }
        : { x: width, y: height };
      normalized.points = Array.isArray(el.points) ? el.points : [{ x: 0, y: 0 }, { x: width, y: height }];
      normalized.lastCommittedPoint = null;
      normalized.startBinding = typeof el.startBinding === "object" && el.startBinding !== null
        ? { elementId: (el.startBinding as Record<string, unknown>).elementId ?? null, focus: 0.5, gap: 0 }
        : { elementId: null, focus: 0.5, gap: 0 };
      normalized.endBinding = typeof el.endBinding === "object" && el.endBinding !== null
        ? { elementId: (el.endBinding as Record<string, unknown>).elementId ?? null, focus: 0.5, gap: 0 }
        : { elementId: null, focus: 0.5, gap: 0 };
      if (type === "arrow") {
        normalized.text = typeof el.text === "string" ? el.text : "";
      }
    }

    return normalized;
  });
}

/** Call the AI provider and parse the response into Excalidraw elements. */
export async function generateDiagram(
  settings: AISettings,
  prompt: string,
  signal?: AbortSignal,
): Promise<AIResult> {
  const request = buildAIRequest(settings, prompt);

  let response: Response;
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AIErrorClass({ type: "network", message });
  }

  if (response.status === 401 || response.status === 403) {
    throw new AIErrorClass({ type: "auth", message: "Invalid API key or authentication failed." });
  }
  if (!response.ok) {
    const message = await response.text().catch(() => response.statusText);
    throw new AIErrorClass({
      type: "network",
      message: `HTTP ${response.status}: ${message.slice(0, 200)}`,
    });
  }

  const json = (await response.json()) as unknown;
  const elements = extractElements(json, settings.provider);

  if (elements.length === 0) {
    const preview = JSON.stringify(json).slice(0, 300);
    throw new AIErrorClass({
      type: "invalid-response",
      message: `The AI did not return a valid diagram. Response: ${preview}${JSON.stringify(json).length > 300 ? "..." : ""}`,
    });
  }

  return { elements: normalizeAIElements(elements) };
}

/** Try to extract a JSON array of Excalidraw elements from provider response. */
function extractElements(json: unknown, provider: AIProviderId): Array<Record<string, unknown>> {
  /** Check if a value looks like an Excalidraw element (has a type field). */
  const looksLikeElement = (value: unknown): value is Record<string, unknown> => {
    return value !== null && typeof value === "object" && "type" in (value as Record<string, unknown>);
  };

  /** Check if an array contains at least one element-like object. */
  const asElementArray = (value: unknown): Array<Record<string, unknown>> | null => {
    if (!Array.isArray(value) || value.length === 0) return null;
    const valid = value.filter(looksLikeElement);
    return valid.length > 0 ? (valid as Array<Record<string, unknown>>) : null;
  };

  /** Helper: extract elements from a parsed value (array or object with elements key). */
  const extractFromParsed = (parsed: unknown): Array<Record<string, unknown>> | null => {
    if (Array.isArray(parsed)) {
      return asElementArray(parsed);
    }
    if (parsed !== null && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.elements)) {
        return asElementArray(obj.elements);
      }
      if (looksLikeElement(parsed)) {
        return [parsed];
      }
    }
    return null;
  };

  /** Try to parse a string as JSON, handling markdown fences and embedded JSON within text. */
  const tryParseJSON = (text: string): unknown => {
    let cleaned = text.trim();

    // Strip ```json ... ``` fences.
    cleaned = cleaned.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
    // Strip plain ``` ... ``` fences.
    cleaned = cleaned.replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();

    // Direct parse attempt.
    try {
      const parsed = JSON.parse(cleaned);
      return parsed;
    } catch {
      /* fall through to embedded extraction */
    }

    // Bracket-matching: find a complete JSON array or object within the text.
    // This handles cases where the model returns explanatory text before/after JSON.
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (ch !== "[" && ch !== "{") continue;

      const opening = ch;
      const closing = opening === "[" ? "]" : "}";
      let depth = 0;
      let inString = false;
      let escape = false;

      for (let j = i; j < cleaned.length; j++) {
        const c = cleaned[j];
        if (escape) {
          escape = false;
          continue;
        }
        if (c === "\\") {
          escape = true;
          continue;
        }
        if (inString) {
          if (c === '"') inString = false;
          continue;
        }
        if (c === '"') { inString = true; continue; }
        if (c === opening) depth++;
        if (c === closing) {
          depth--;
          if (depth === 0) {
            try {
              return JSON.parse(cleaned.slice(i, j + 1));
            } catch {
              break;
            }
          }
        }
      }
    }
    return null;
  };

  // Anthropic: content[0].text contains JSON.
  if (provider === "anthropic") {
    const anthropicJson = json as { content?: Array<{ text?: string }> };
    const content = anthropicJson.content?.[0]?.text;
    if (typeof content === "string") {
      const parsed = tryParseJSON(content);
      if (parsed) {
        const arr = extractFromParsed(parsed);
        if (arr) return arr;
      }
    }
    return [];
  }

  // Google: candidates[0].content.parts[0].text contains JSON.
  if (provider === "google") {
    const googleJson = json as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = googleJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text === "string") {
      const parsed = tryParseJSON(text);
      if (parsed) {
        const arr = extractFromParsed(parsed);
        if (arr) return arr;
      }
    }
    return [];
  }

  // OpenAI-compatible: choices[0].message.content contains JSON.
  const choices =
    (json as { choices?: Array<{ message?: { content?: string } }> })?.choices;
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      const content = choice?.message?.content;
      if (typeof content === "string") {
        const parsed = tryParseJSON(content);
        if (parsed) {
          const arr = extractFromParsed(parsed);
          if (arr) return arr;
        }
      }
    }
  }

  // Direct JSON array at top level.
  const direct = extractFromParsed(json);
  if (direct) return direct;

  return [];
}
