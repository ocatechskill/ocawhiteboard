export const APP_VERSION = __APP_VERSION__;

export function shortcutsText(shortcuts: Record<string, string> = {}): string {
  const s = (id: string, fallback: string) => shortcuts[id] ?? fallback;
  return [
    `New drawing: ${s("new", "Ctrl+N")}`,
    `Open drawing: ${s("open", "Ctrl+O")}`,
    `Save: ${s("save", "Ctrl+S")}`,
    `Save as: ${s("save-as", "Ctrl+Shift+S")}`,
    `Copy as image: ${s("copy-image", "Ctrl+Shift+C")}`,
    `Command palette: ${s("commands", "Ctrl+Shift+P")}`,
    `Rename tab: ${s("rename-tab", "F2")}`,
    `Reopen closed tab: ${s("reopen-tab", "Ctrl+Shift+T")}`,
    "",
    `Presentation mode: ${s("presentation-mode", "F5")}`,
    `Frame thumbnails: ${s("frame-thumbnails", "F6")}`,
    `Timer: ${s("timer", "F7")}`,
    `Voting / polling: ${s("voting", "F8")}`,
    `Code Block: ${s("code-block", "F9")}`,
    `Template gallery: ${s("template-gallery", "F10")}`,
    "",
    "Open the Shortcut editor from the command palette to change these.",
    "The editor also supports its own shortcuts.",
  ].join("\n");
}

export function classroomHelpText(shortcuts: Record<string, string> = {}): string {
  const s = (id: string, fallback: string) => shortcuts[id] ?? fallback;
  return [
    "Timer",
    `${s("timer", "F7")} opens the timer. Space starts or pauses, R resets, Esc closes.`,
    "Pick a preset or enter custom minutes and seconds. +1 min extends the timer (and restarts it with one minute after time runs out).",
    "The timer remembers its last duration, plays a short chime when time is up, and can be moved by dragging its header.",
    "",
    "Voting / polling",
    `${s("voting", "F8")} opens the poll. Click the question or the pencil to edit the question and options; + Add Option adds a choice and Enter saves.`,
    "Vote adds one vote to an option and − removes one, so a whole class can vote on the same poll. The eye button hides or shows results, and ↻ clears all votes.",
    "Insert results to board writes the question, counts, percentages and winner (or tie) onto the whiteboard as editable text.",
    "Questions, options, votes and the widget position are saved locally.",
  ].join("\n");
}

export function aboutText(version: string = APP_VERSION): string {
  return [
    `ocawhiteboard ${version}`,
    "An offline whiteboard for the desktop.",
    "",
    "Built with Neutralinojs and open-source parts.",
    "See LICENSE for the third-party notices.",
  ].join("\n");
}
