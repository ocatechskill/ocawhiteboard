/** AI diagram generation service. Provider-agnostic: works with any
 * OpenAI-compatible or native REST chat-completion API. Nothing is sent to
 * the network until the user explicitly configures a provider and clicks
 * "Generate". */

import { mermaidToExcalidraw } from "./mermaid";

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

/** System prompt asking the model to return Mermaid flowchart code. */
const systemPrompt = `You are a precise diagram generator. The user describes a diagram in plain text.
Reply with ONLY valid Mermaid flowchart syntax, no markdown fences, no explanation, no extra text.

CRITICAL RULES:
- Be COMPLETE and EXHAUSTIVE. Do not summarize, collapse, or omit items.
- For a tree or hierarchy (such as an HTML DOM tree), include EVERY node, child, text node, and attribute that is described or implied.
- Give every item its own node. Never merge multiple items into one node.
- Use unique, descriptive IDs: Document, Root, Head, Body, Header, Li1, AttrHref1, etc.
- Use quoted labels for anything containing spaces, punctuation, colons, quotes, or special characters: Document["Document"], TitleText["Text: 'Page Title'"].
- Connect every parent-child relationship with an arrow: Parent --> Child.
- Use flowchart TD (top-down) direction by default.
- Declare nodes first (one per line), then list edges grouped by parent. This keeps complex diagrams readable.

Example for "diagram of html DOM tree":
flowchart TD
    Document["Document"]
    Doctype["DOCTYPE html"]
    Root["Element: html"]
    Head["Element: head"]
    Body["Element: body"]
    Title["Element: title"]
    TitleText["Text: 'Page Title'"]
    H1["Element: h1"]
    H1Text["Text: 'Main Heading'"]

    Document --> Doctype
    Document --> Root
    Root --> Head
    Root --> Body
    Head --> Title
    Title --> TitleText
    Body --> H1
    H1 --> H1Text

Supported node shapes:
- A[label] - rectangle
- A["label with spaces"] - rectangle with quoted label
- A((label)) - ellipse
- A{label} - diamond

Return only the Mermaid code.`.trim();

export type AIResult = { elements: Array<Record<string, unknown>>; mermaidCode: string };

const NOW = Date.now();

export function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Normalize AI-generated elements to ensure they render on canvas.
 * Fills in missing required Excalidraw properties with defaults. */
export function normalizeAIElements(elements: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return elements.map((el) => {
    const type = String(el.type ?? "rectangle");
    const x = typeof el.x === "number" ? el.x : 200;
    const y = typeof el.y === "number" ? el.y : 100;
    const width = typeof el.width === "number" && el.width > 0 ? el.width : 120;
    const height = typeof el.height === "number" && el.height > 0 ? el.height : 80;

    const normalized: Record<string, unknown> = {
      ...el,
      id: typeof el.id === "string" && el.id.length > 0 ? el.id : genId(),
      type,
      x,
      y,
      width,
      height,
      angle: typeof el.angle === "number" ? el.angle : 0,
      strokeColor: typeof el.strokeColor === "string" ? el.strokeColor : "#000000",
      backgroundColor: typeof el.backgroundColor === "string" ? el.backgroundColor : (type === "text" || type === "arrow" || type === "line" ? "transparent" : "#e0e0e0"),
      fillStyle: typeof el.fillStyle === "string" ? el.fillStyle : "hachure",
      strokeWidth: typeof el.strokeWidth === "number" ? el.strokeWidth : 1,
      strokeStyle: typeof el.strokeStyle === "string" ? el.strokeStyle : "solid",
      roughness: typeof el.roughness === "number" ? el.roughness : 1,
      opacity: typeof el.opacity === "number" ? el.opacity : 100,
      groupIds: Array.isArray(el.groupIds) ? el.groupIds : [],
      strokeSharpness: typeof el.strokeSharpness === "string" ? el.strokeSharpness : "round",
      seed: typeof el.seed === "number" ? el.seed : Math.floor(Math.random() * 1000000),
      version: typeof el.version === "number" ? el.version : 1,
      versionNonce: typeof el.versionNonce === "string" || typeof el.versionNonce === "number" ? el.versionNonce : genId(),
      isDeleted: false,
      boundElementIds: el.boundElementIds ?? null,
      boundElements: el.boundElements ?? (el.boundElementIds ? null : []),
      updated: typeof el.updated === "number" ? el.updated : NOW,
      link: el.link ?? null,
      locked: typeof el.locked === "boolean" ? el.locked : false,
      elementIdType: el.elementIdType ?? "id",
    };

    // Text-specific fields.
    if (type === "text") {
      normalized.text = typeof el.text === "string" ? el.text : "Text";
      normalized.fontSize = typeof el.fontSize === "number" ? el.fontSize : 16;
      normalized.fontFamily = typeof el.fontFamily === "number" || typeof el.fontFamily === "string" ? el.fontFamily : 1;
      normalized.textAlign = typeof el.textAlign === "string" ? el.textAlign : "center";
      normalized.verticalAlign = typeof el.verticalAlign === "string" ? el.verticalAlign : "middle";
      normalized.baseline = typeof el.baseline === "number" ? el.baseline : 18;
      normalized.containerId = el.containerId ?? null;
      normalized.originalText = typeof el.originalText === "string" ? el.originalText : String(normalized.text);
      normalized.autoResize = el.autoResize ?? true;
      normalized.lineHeight = typeof el.lineHeight === "number" ? el.lineHeight : 1.25;
    }

    // Arrow/line-specific fields.
    if (type === "arrow" || type === "line") {
      normalized.startingPoint = typeof el.startingPoint === "object" && el.startingPoint !== null
        ? { x: typeof (el.startingPoint as Record<string, unknown>).x === "number" ? (el.startingPoint as Record<string, unknown>).x : 0, y: typeof (el.startingPoint as Record<string, unknown>).y === "number" ? (el.startingPoint as Record<string, unknown>).y : 0 }
        : { x: 0, y: 0 };
      normalized.endingPoint = typeof el.endingPoint === "object" && el.endingPoint !== null
        ? { x: typeof (el.endingPoint as Record<string, unknown>).x === "number" ? (el.endingPoint as Record<string, unknown>).x : width, y: typeof (el.endingPoint as Record<string, unknown>).y === "number" ? (el.endingPoint as Record<string, unknown>).y : height }
        : { x: width, y: height };
      normalized.points = Array.isArray(el.points) && el.points.length >= 2 ? el.points : [[0, 0], [width, 0]];
      normalized.lastCommittedPoint = el.lastCommittedPoint ?? null;
      normalized.startBinding = typeof el.startBinding === "object" && el.startBinding !== null
        ? { ...(el.startBinding as Record<string, unknown>), elementId: (el.startBinding as Record<string, unknown>).elementId ?? null }
        : { elementId: null, focus: 0.5, gap: 0 };
      normalized.endBinding = typeof el.endBinding === "object" && el.endBinding !== null
        ? { ...(el.endBinding as Record<string, unknown>), elementId: (el.endBinding as Record<string, unknown>).elementId ?? null }
        : { elementId: null, focus: 0.5, gap: 0 };
      normalized.startArrowhead = el.startArrowhead ?? null;
      normalized.endArrowhead = el.endArrowhead ?? (type === "arrow" ? "arrow" : null);
      normalized.elbows = el.elbows ?? [];
      if (type === "arrow") {
        normalized.text = typeof el.text === "string" ? el.text : "";
      }
    }

    return normalized;
  });
}

/** Extract text content from provider response for passing Mermaid code through. */
const extractText = (json: unknown, provider: AIProviderId): string | null => {
  if (provider === "anthropic") {
    const anthropicJson = json as { content?: Array<{ text?: string }> };
    const content = anthropicJson.content?.[0]?.text;
    if (typeof content === "string") return content;
  }
  if (provider === "google") {
    const googleJson = json as any;
    const text = googleJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text === "string") return text;
  }
  const choices = (json as any)?.choices;
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      const content = choice?.message?.content;
      if (typeof content === "string") return content;
    }
  }
  return null;
};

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
  const rawText = extractText(json, settings.provider);
  const elements = await extractElements(json, settings.provider);

  if (elements.length === 0) {
    const preview = JSON.stringify(json).slice(0, 300);
    throw new AIErrorClass({
      type: "invalid-response",
      message: `The AI did not return a valid diagram. Response: ${preview}${JSON.stringify(json).length > 300 ? "..." : ""}`,
    });
  }

  return { elements: normalizeAIElements(elements), mermaidCode: rawText ?? "" };
}

/** Try to extract Excalidraw elements from provider response.
 * The AI now returns Mermaid flowchart code, so we parse it into Excaladraw elements.
 * Falls back to JSON parsing if the response contains JSON instead. */
async function extractElements(json: unknown, provider: AIProviderId): Promise<Array<Record<string, unknown>>> {
  /** Try Mermaid parsing first using the text already extracted at the caller level. */
  const text = extractText(json, provider);
  if (text && text.trim()) {
    try {
      const result = await mermaidToExcalidraw(text);
      if (result.elements.length > 0) return result.elements;
    } catch {
      /* fall through to JSON parsing */
    }
  }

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

  // Try JSON parsing on the extracted text
  if (text) {
    const parsed = tryParseJSON(text);
    if (parsed) {
      const arr = extractFromParsed(parsed);
      if (arr) return arr;
    }
  }

  // Direct JSON at top level.
  const direct = extractFromParsed(json);
  if (direct) return direct;

  return [];
}
