/** Pure poll state and helpers for the voting widget. */

export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 10;
export const DEFAULT_POLL_OPTIONS = ["Yes", "No"];

export type PollOption = {
  id: string;
  text: string;
  votes: number;
};

export type PollState = {
  question: string;
  options: PollOption[];
  showResults: boolean;
};

export type PollAction =
  | { type: "setQuestion"; question: string }
  | { type: "updateOption"; id: string; text: string }
  | { type: "addOption"; id: string }
  | { type: "removeOption"; id: string }
  | { type: "vote"; id: string; delta: 1 | -1 }
  | { type: "resetVotes" }
  | { type: "newPoll"; now: number }
  | { type: "toggleResults" };

function cleanText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function cleanVotes(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.max(0, n);
}

/** Unique option id for the given timestamp and existing options. */
export function nextOptionId(existing: Array<{ id: string }>, now = Date.now()): string {
  const used = new Set(existing.map((option) => option.id));
  let id = `opt-${now}`;
  let suffix = 1;
  while (used.has(id)) {
    id = `opt-${now}-${suffix}`;
    suffix += 1;
  }
  return id;
}

/** Create a fresh poll with 2..10 options (falls back to Yes/No). */
export function createPoll(
  question = "",
  optionTexts: string[] = DEFAULT_POLL_OPTIONS,
  now = Date.now(),
): PollState {
  const texts = (optionTexts.length >= MIN_POLL_OPTIONS ? optionTexts : DEFAULT_POLL_OPTIONS).slice(
    0,
    MAX_POLL_OPTIONS,
  );
  const options: PollOption[] = [];
  for (const text of texts) {
    options.push({ id: nextOptionId(options, now), text: cleanText(text), votes: 0 });
  }
  return { question: cleanText(question), options, showResults: true };
}

/** Normalize unknown persisted data; returns null when unusable. */
export function normalizePollState(raw: unknown): PollState | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { question?: unknown; options?: unknown; showResults?: unknown };
  if (!Array.isArray(record.options)) return null;

  const seen = new Set<string>();
  const options: PollOption[] = [];
  for (const entry of record.options) {
    if (!entry || typeof entry !== "object") continue;
    const option = entry as { id?: unknown; text?: unknown; votes?: unknown };
    const id = typeof option.id === "string" && option.id ? option.id : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    options.push({ id, text: cleanText(option.text), votes: cleanVotes(option.votes) });
    if (options.length >= MAX_POLL_OPTIONS) break;
  }
  if (options.length < MIN_POLL_OPTIONS) return null;

  return {
    question: cleanText(record.question),
    options,
    showResults: record.showResults !== false,
  };
}

export function serializePoll(state: PollState): string {
  return JSON.stringify({
    version: 1,
    question: state.question,
    options: state.options.map((option) => ({
      id: option.id,
      text: option.text,
      votes: cleanVotes(option.votes),
    })),
    showResults: state.showResults,
  });
}

export function parseStoredPoll(raw: string | null): PollState | null {
  if (!raw) return null;
  try {
    return normalizePollState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function pollReducer(state: PollState, action: PollAction): PollState {
  switch (action.type) {
    case "setQuestion":
      return state.question === action.question ? state : { ...state, question: action.question };
    case "updateOption": {
      let changed = false;
      const options = state.options.map((option) => {
        if (option.id !== action.id || option.text === action.text) return option;
        changed = true;
        return { ...option, text: action.text };
      });
      return changed ? { ...state, options } : state;
    }
    case "addOption": {
      if (state.options.length >= MAX_POLL_OPTIONS) return state;
      if (state.options.some((option) => option.id === action.id)) return state;
      return {
        ...state,
        options: [...state.options, { id: action.id, text: "", votes: 0 }],
      };
    }
    case "removeOption": {
      if (state.options.length <= MIN_POLL_OPTIONS) return state;
      const options = state.options.filter((option) => option.id !== action.id);
      return options.length === state.options.length ? state : { ...state, options };
    }
    case "vote": {
      let changed = false;
      const options = state.options.map((option) => {
        if (option.id !== action.id) return option;
        const votes = Math.max(0, option.votes + action.delta);
        if (votes === option.votes) return option;
        changed = true;
        return { ...option, votes };
      });
      return changed ? { ...state, options } : state;
    }
    case "resetVotes": {
      if (state.options.every((option) => option.votes === 0)) return state;
      return { ...state, options: state.options.map((option) => ({ ...option, votes: 0 })) };
    }
    case "newPoll":
      return createPoll("", DEFAULT_POLL_OPTIONS, action.now);
    case "toggleResults":
      return { ...state, showResults: !state.showResults };
    default:
      return state;
  }
}

export function pollTotalVotes(options: PollOption[]): number {
  return options.reduce((sum, option) => sum + cleanVotes(option.votes), 0);
}

/** Percentage of total votes (0..100), unrounded. */
export function pollPercent(votes: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, Math.max(0, (Math.max(0, votes) / total) * 100));
}

/** Option ids tied for the highest non-zero vote count. */
export function pollLeaders(options: PollOption[]): string[] {
  const max = options.reduce((best, option) => Math.max(best, cleanVotes(option.votes)), 0);
  if (max <= 0) return [];
  return options.filter((option) => cleanVotes(option.votes) === max).map((option) => option.id);
}

/** Display label for an option, falling back to its number when blank. */
export function pollOptionLabel(option: PollOption, index: number): string {
  const text = cleanText(option.text).trim();
  return text || `Option ${index + 1}`;
}

function pollLeaderNames(state: PollState): string[] {
  return pollLeaders(state.options).map((id) => {
    const index = state.options.findIndex((option) => option.id === id);
    const option = state.options[index];
    return option ? pollOptionLabel(option, index) : id;
  });
}

function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Escape a value for a Markdown table cell. */
function markdownCell(value: string): string {
  return singleLine(value).replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
}

/** Escape a value for a CSV field. */
function csvCell(value: string): string {
  const text = value.replace(/\r\n?/g, "\n");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Multi-line poll summary suitable for inserting as a text element on the board. */
export function formatPollResults(state: PollState): string {
  const question = state.question.trim();
  const total = pollTotalVotes(state.options);
  const lines = [question ? `Poll: ${question}` : "Poll results"];

  state.options.forEach((option, index) => {
    const votes = cleanVotes(option.votes);
    const percent = Math.round(pollPercent(votes, total));
    lines.push(
      `• ${pollOptionLabel(option, index)} — ${votes} ${votes === 1 ? "vote" : "votes"} (${percent}%)`,
    );
  });

  lines.push(`Total: ${total} ${total === 1 ? "vote" : "votes"}`);

  const leaders = pollLeaderNames(state);
  if (leaders.length > 0) {
    lines.push(leaders.length === 1 ? `Winner: ${leaders[0]}` : `Tie: ${leaders.join(", ")}`);
  }

  return lines.join("\n");
}

/** Markdown report of the poll results for copying into notes or documents. */
export function formatPollMarkdown(state: PollState): string {
  const question = singleLine(state.question);
  const total = pollTotalVotes(state.options);
  const lines = [
    question ? `## Poll: ${question}` : "## Poll results",
    "",
    "| Option | Votes | Share |",
    "| --- | ---: | ---: |",
  ];

  state.options.forEach((option, index) => {
    const votes = cleanVotes(option.votes);
    const percent = Math.round(pollPercent(votes, total));
    lines.push(`| ${markdownCell(pollOptionLabel(option, index))} | ${votes} | ${percent}% |`);
  });

  lines.push("", `**Total:** ${total} ${total === 1 ? "vote" : "votes"}`);
  const leaders = pollLeaderNames(state);
  if (leaders.length > 0) {
    lines.push(leaders.length === 1 ? `**Winner:** ${leaders[0]}` : `**Tie:** ${leaders.join(", ")}`);
  }

  return lines.join("\n");
}

/** CSV export of the poll results (one row per option) for spreadsheets. */
export function formatPollCsv(state: PollState): string {
  const question = state.question.trim();
  const total = pollTotalVotes(state.options);
  const rows: string[][] = [["Question", "Option", "Votes", "Percent"]];

  state.options.forEach((option, index) => {
    const votes = cleanVotes(option.votes);
    const percent = Math.round(pollPercent(votes, total));
    rows.push([question, pollOptionLabel(option, index), String(votes), String(percent)]);
  });

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}
