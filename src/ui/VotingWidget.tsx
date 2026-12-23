import { useEffect, useReducer, useRef, useState } from "react";
import {
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  createPoll,
  nextOptionId,
  parseStoredPoll,
  pollLeaders,
  pollPercent,
  pollReducer,
  pollTotalVotes,
  serializePoll,
} from "../desktop/poll";

const STORAGE_KEY = "ocawhiteboard.voting.v1";

type Props = {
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
  onClose,
  initialQuestion = "",
  initialOptions = ["Yes", "No"],
}: Props) {
  const [state, dispatch] = useReducer(pollReducer, null, () => {
    return loadStoredPoll() ?? createPoll(initialQuestion, initialOptions);
  });
  const [isEditing, setIsEditing] = useState(false);
  const [focusTarget, setFocusTarget] = useState<"question" | string | null>(null);
  const questionInputRef = useRef<HTMLInputElement>(null);
  const optionInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Persist the poll so closing/reopening the widget (or the app) keeps votes.
  useEffect(() => {
    saveStoredPoll(state);
  }, [state]);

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
      if (isEditing) {
        setIsEditing(false);
        setFocusTarget(null);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditing, onClose]);

  const startEditing = (target: "question" | string = "question") => {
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

  const totalVotes = pollTotalVotes(state.options);
  const leaders = state.showResults ? pollLeaders(state.options) : [];

  return (
    <div className="voting-widget" role="region" aria-label="Voting / polling">
      <div className="voting-header">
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
                aria-pressed={!state.showResults}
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
          const label = option.text || `Option ${index + 1}`;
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

      {(isEditing || state.options.length < MAX_POLL_OPTIONS) && (
        <div className="voting-edit-actions">
          {state.options.length < MAX_POLL_OPTIONS && (
            <button type="button" className="voting-add-option" onClick={addOption}>
              + Add Option
            </button>
          )}
          {isEditing && (
            <button type="button" className="voting-done-btn" onClick={doneEditing}>
              ✓ Done
            </button>
          )}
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
