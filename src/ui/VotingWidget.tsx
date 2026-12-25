import { useEffect, useReducer, useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  createPoll,
  formatPollCsv,
  formatPollMarkdown,
  formatPollResults,
  nextOptionId,
  parseStoredPoll,
  pollLeaders,
  pollOptionLabel,
  pollPercent,
  pollReducer,
  pollTotalVotes,
  serializePoll,
} from "../desktop/poll";
import { copyText } from "./clipboard";
import { useWidgetDrag } from "./useWidgetDrag";

const STORAGE_KEY = "ocawhiteboard.voting.v1";

type Props = {
  api?: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  initialQuestion?: string;
  initialOptions?: string[];
};

function loadStoredPoll() {
  try {
    if (typeof localStorage === "undefined") return null;
    return parseStoredPoll(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function saveStoredPoll(state: ReturnType<typeof createPoll>): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, serializePoll(state));
    }
  } catch {
    /* storage unavailable */
  }
}

export function VotingWidget({
  api,
  onClose,
  initialQuestion = "",
  initialOptions = ["Yes", "No"],
}: Props) {
  const [state, dispatch] = useReducer(pollReducer, null, () => {
    return loadStoredPoll() ?? createPoll(initialQuestion, initialOptions);
  });
  const [isEditing, setIsEditing] = useState(false);
  const [focusTarget, setFocusTarget] = useState<"question" | string | null>(null);
  const [inserted, setInserted] = useState(false);
  const [confirmingNew, setConfirmingNew] = useState(false);
  const [copyStatus, setCopyStatus] = useState<{
    format: "markdown" | "csv";
    ok: boolean;
  } | null>(null);
  const questionInputRef = useRef<HTMLInputElement>(null);
  const optionInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const newPollBtnRef = useRef<HTMLButtonElement>(null);
  const cancelNewRef = useRef<HTMLButtonElement>(null);
  const wasConfirmingNew = useRef(false);
  const insertedTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const { widgetRef, dragging, style, dragHandleProps } = useWidgetDrag<HTMLDivElement>("voting");

  // Persist the poll so closing/reopening the widget (or the app) keeps votes.
  useEffect(() => {
    saveStoredPoll(state);
  }, [state]);

  // Any change to the poll invalidates the "Inserted" / "Copied" confirmations.
  useEffect(() => {
    setInserted(false);
    setCopyStatus(null);
  }, [state]);

  useEffect(() => {
    return () => {
      if (insertedTimerRef.current !== null) window.clearTimeout(insertedTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // Keep keyboard focus stable when the new-poll confirmation opens/closes.
  useEffect(() => {
    if (confirmingNew) {
      cancelNewRef.current?.focus();
    } else if (wasConfirmingNew.current) {
      newPollBtnRef.current?.focus();
    }
    wasConfirmingNew.current = confirmingNew;
  }, [confirmingNew]);

  // Focus the edit target after it renders.
  useEffect(() => {
    if (!isEditing || !focusTarget) return;
    if (focusTarget === "question") {
      questionInputRef.current?.focus();
      questionInputRef.current?.select();
    } else {
      const input = optionInputRefs.current[focusTarget];
      input?.focus();
      input?.select();
    }
    setFocusTarget(null);
  }, [isEditing, focusTarget, state.options.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      if (confirmingNew) {
        setConfirmingNew(false);
      } else if (isEditing) {
        setIsEditing(false);
        setFocusTarget(null);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmingNew, isEditing, onClose]);

  const startEditing = (target: "question" | string = "question") => {
    setConfirmingNew(false);
    setIsEditing(true);
    setFocusTarget(target);
  };

  const doneEditing = () => {
    setIsEditing(false);
    setFocusTarget(null);
  };

  const addOption = () => {
    if (state.options.length >= MAX_POLL_OPTIONS) return;
    const id = nextOptionId(state.options);
    dispatch({ type: "addOption", id });
    startEditing(id);
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doneEditing();
    }
  };

  const insertToBoard = async () => {
    const instance = api?.();
    if (!instance || totalVotes === 0) return;

    // Place the results below existing content so they never cover the board.
    const elements = instance.getSceneElements();
    const live = elements.filter((el) => !el.isDeleted);
    const x = live.length > 0 ? Math.min(...live.map((el) => el.x)) : 100;
    const y = live.length > 0 ? Math.max(...live.map((el) => el.y + (el.height ?? 0))) + 80 : 100;
    const text = formatPollResults(state);

    try {
      const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
      const dark = instance.getAppState().theme === "dark";
      const added = convertToExcalidrawElements([
        {
          type: "text",
          x,
          y,
          text,
          fontSize: 20,
          fontFamily: 2,
          strokeColor: dark ? "#f4f4f5" : "#1e1e1e",
          textAlign: "left",
          verticalAlign: "top",
          lineHeight: 1.35,
          roughness: 0,
        },
      ] as never[]);
      if (added.length === 0) return;
      instance.updateScene({ elements: [...elements, ...added] });
      instance.scrollToContent(added, { animate: true });
      setInserted(true);
      if (insertedTimerRef.current !== null) window.clearTimeout(insertedTimerRef.current);
      insertedTimerRef.current = window.setTimeout(() => {
        setInserted(false);
        insertedTimerRef.current = null;
      }, 2200);
    } catch {
      /* Keep the widget usable if the canvas is unavailable. */
    }
  };

  const startNewPoll = () => {
    setConfirmingNew(false);
    dispatch({ type: "newPoll", now: Date.now() });
    startEditing("question");
  };

  const copyResults = async (format: "markdown" | "csv") => {
    const text = format === "markdown" ? formatPollMarkdown(state) : formatPollCsv(state);
    const ok = await copyText(text);
    setCopyStatus({ format, ok });
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopyStatus(null);
      copiedTimerRef.current = null;
    }, 2200);
  };

  const copyLabel = (format: "markdown" | "csv") => {
    if (!copyStatus || copyStatus.format !== format) {
      return format === "markdown" ? "Copy Markdown" : "Copy CSV";
    }
    if (!copyStatus.ok) return "Copy failed";
    return format === "markdown" ? "✓ Markdown copied" : "✓ CSV copied";
  };

  const copyClass = (format: "markdown" | "csv") => {
    if (!copyStatus || copyStatus.format !== format) return "";
    return copyStatus.ok ? "copied" : "failed";
  };

  const totalVotes = pollTotalVotes(state.options);
  const leaders = state.showResults ? pollLeaders(state.options) : [];

  return (
    <div
      ref={widgetRef}
      className={`voting-widget ${dragging ? "dragging" : ""}`}
      style={style}
      role="region"
      aria-label="Voting / polling"
    >
      <div
        className="voting-header"
        {...dragHandleProps}
        role="group"
        aria-label="Voting header: drag or arrow keys to move"
        title="Drag to move (arrow keys nudge when focused)"
      >
        <div className="voting-question-area">
          {isEditing ? (
            <input
              ref={questionInputRef}
              type="text"
              className="voting-question-input"
              value={state.question}
              onChange={(e) => dispatch({ type: "setQuestion", question: e.target.value })}
              onKeyDown={handleEditKeyDown}
              placeholder="Enter your question..."
              aria-label="Poll question"
            />
          ) : (
            <h3
              className={`voting-question ${state.question ? "" : "placeholder"}`}
              onClick={() => startEditing("question")}
              title="Click to edit question"
            >
              {state.question || "Click to set question"}
            </h3>
          )}
          <button
            type="button"
            className={`voting-edit-btn ${isEditing ? "active" : ""}`}
            onClick={() => (isEditing ? doneEditing() : startEditing("question"))}
            title={isEditing ? "Done editing (Enter)" : "Edit question & options"}
            aria-label={isEditing ? "Done editing" : "Edit question and options"}
            aria-pressed={isEditing}
          >
            {isEditing ? "✓" : "✎"}
          </button>
        </div>
        <div className="voting-header-actions">
          {!isEditing && (
            <>
              <button
                type="button"
                className={`voting-btn ${state.showResults ? "active" : ""}`}
                onClick={() => dispatch({ type: "toggleResults" })}
                title={state.showResults ? "Hide results" : "Show results"}
                aria-label={state.showResults ? "Hide results" : "Show results"}
                aria-pressed={state.showResults}
              >
                {state.showResults ? "👁" : "🙈"}
              </button>
              <button
                type="button"
                className="voting-btn"
                onClick={() => dispatch({ type: "resetVotes" })}
                title="Reset all votes"
                aria-label="Reset all votes"
                disabled={totalVotes === 0}
              >
                ↻
              </button>
            </>
          )}
          <button
            type="button"
            className="voting-btn voting-btn-close"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close voting"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="voting-options">
        {state.options.map((option, index) => {
          const label = pollOptionLabel(option, index);
          const percent = pollPercent(option.votes, totalVotes);
          const leading = !isEditing && leaders.includes(option.id);
          return (
            <div
              key={option.id}
              className={`voting-option ${leading ? "leading" : ""} ${isEditing ? "editing" : ""}`}
            >
              <div className="voting-option-main">
                {isEditing ? (
                  <input
                    ref={(el) => {
                      optionInputRefs.current[option.id] = el;
                    }}
                    type="text"
                    className="voting-option-input"
                    value={option.text}
                    onChange={(e) =>
                      dispatch({ type: "updateOption", id: option.id, text: e.target.value })
                    }
                    onKeyDown={handleEditKeyDown}
                    placeholder={`Option ${index + 1}`}
                    aria-label={`Option ${index + 1} text`}
                  />
                ) : (
                  <span
                    className="voting-option-text"
                    onDoubleClick={() => startEditing(option.id)}
                    title="Double-click to edit"
                  >
                    {label}
                  </span>
                )}
                {!isEditing && leading && (
                  <span className="voting-leader-badge">
                    {leaders.length > 1 ? "Tied" : "Leading"}
                  </span>
                )}
                {isEditing && (
                  <button
                    type="button"
                    className="voting-remove-btn"
                    onClick={() => dispatch({ type: "removeOption", id: option.id })}
                    disabled={state.options.length <= MIN_POLL_OPTIONS}
                    title="Remove option"
                    aria-label={`Remove ${label}`}
                  >
                    ✕
                  </button>
                )}
              </div>

              {!isEditing && (
                <>
                  {state.showResults && (
                    <div className="voting-results">
                      <div className="voting-bar-container">
                        <div
                          className={`voting-bar ${leading ? "leading" : ""}`}
                          style={{ width: `${percent}%` }}
                          role="progressbar"
                          aria-label={`${label} votes`}
                          aria-valuenow={Math.round(percent)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        />
                      </div>
                      <span className="voting-count">
                        {option.votes} {option.votes === 1 ? "vote" : "votes"} ·{" "}
                        {Math.round(percent)}%
                      </span>
                    </div>
                  )}
                  <div className="voting-vote-row">
                    <button
                      type="button"
                      className="voting-vote-btn"
                      onClick={() => dispatch({ type: "vote", id: option.id, delta: 1 })}
                      aria-label={`Add vote for ${label}`}
                    >
                      Vote
                    </button>
                    <button
                      type="button"
                      className="voting-unvote-btn"
                      onClick={() => dispatch({ type: "vote", id: option.id, delta: -1 })}
                      disabled={option.votes === 0}
                      title="Remove one vote"
                      aria-label={`Remove one vote for ${label}`}
                    >
                      −
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {confirmingNew ? (
        <div className="voting-new-confirm" role="group" aria-label="Start a new poll">
          <span>Start a new poll? This clears the question, options and votes.</span>
          <div className="voting-new-confirm-actions">
            <button
              ref={cancelNewRef}
              type="button"
              className="voting-new-cancel"
              onClick={() => setConfirmingNew(false)}
            >
              Cancel
            </button>
            <button type="button" className="voting-new-go" onClick={startNewPoll}>
              Start new
            </button>
          </div>
        </div>
      ) : (
        <div className="voting-edit-actions">
          {state.options.length < MAX_POLL_OPTIONS && (
            <button type="button" className="voting-add-option" onClick={addOption}>
              + Add Option
            </button>
          )}
          {isEditing ? (
            <button type="button" className="voting-done-btn" onClick={doneEditing}>
              ✓ Done
            </button>
          ) : (
            <button
              ref={newPollBtnRef}
              type="button"
              className="voting-new-btn"
              onClick={() => setConfirmingNew(true)}
              title="Start a new poll (clears current question, options and votes)"
            >
              New poll
            </button>
          )}
        </div>
      )}

      {!isEditing && (
        <div className="voting-insert-row">
          <button
            type="button"
            className={`voting-insert-btn ${inserted ? "inserted" : ""}`}
            onClick={() => void insertToBoard()}
            disabled={!api || totalVotes === 0}
            title={
              !api
                ? "The board is not ready yet"
                : totalVotes === 0
                  ? "Cast at least one vote first"
                  : "Add the poll results to the whiteboard"
            }
            aria-label="Insert poll results onto the whiteboard"
          >
            {inserted ? "✓ Inserted to board" : "Insert results to board"}
          </button>
          <div className="voting-export-row">
            <button
              type="button"
              className={`voting-export-btn ${copyClass("markdown")}`}
              onClick={() => void copyResults("markdown")}
              disabled={totalVotes === 0}
              title={
                totalVotes === 0
                  ? "Cast at least one vote first"
                  : "Copy results as Markdown for notes or documents"
              }
            >
              {copyLabel("markdown")}
            </button>
            <button
              type="button"
              className={`voting-export-btn ${copyClass("csv")}`}
              onClick={() => void copyResults("csv")}
              disabled={totalVotes === 0}
              title={
                totalVotes === 0
                  ? "Cast at least one vote first"
                  : "Copy results as CSV for a spreadsheet"
              }
            >
              {copyLabel("csv")}
            </button>
          </div>
        </div>
      )}

      <div className="voting-footer">
        <div className="voting-stats" aria-live="polite">
          {totalVotes > 0 ? (
            <span>
              {totalVotes} {totalVotes === 1 ? "vote" : "votes"} cast
            </span>
          ) : (
            <span>No votes yet</span>
          )}
        </div>
        <div className="voting-shortcuts">
          <span>
            <kbd>Esc</kbd> {isEditing ? "Done" : "Close"}
          </span>
          {isEditing && (
            <span>
              <kbd>Enter</kbd> Done
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
