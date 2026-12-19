import { useEffect, useRef, useState } from "react";

type VoteOption = {
  id: string;
  text: string;
  votes: number;
  voters: string[]; // user initials/ids
};

type Props = {
  onClose: () => void;
  initialQuestion?: string;
  initialOptions?: string[];
};

export function VotingWidget({ onClose, initialQuestion = "", initialOptions = ["Yes", "No"] }: Props) {
  const [question, setQuestion] = useState(initialQuestion);
  const [options, setOptions] = useState<VoteOption[]>(
    initialOptions.map((text, i) => ({
      id: `opt-${i}-${Date.now()}`,
      text,
      votes: 0,
      voters: [],
    }))
  );
  const [isEditing, setIsEditing] = useState(false);
  const [showResults, setShowResults] = useState(true);
  const [userId] = useState(() => `user-${Math.random().toString(36).slice(2, 6)}`);
  const [hasVoted, setHasVoted] = useState(false);
  const [votedOptionId, setVotedOptionId] = useState<string | null>(null);
  const questionInputRef = useRef<HTMLInputElement>(null);
  const optionInputRefs = useRef<HTMLInputElement[]>([]);

  const totalVotes = options.reduce((sum, opt) => sum + opt.votes, 0);
  const maxVotes = Math.max(...options.map((opt) => opt.votes), 1);

  const addOption = () => {
    if (options.length >= 10) return;
    const newOption: VoteOption = {
      id: `opt-${Date.now()}`,
      text: "",
      votes: 0,
      voters: [],
    };
    setOptions([...options, newOption]);
    setTimeout(() => {
      optionInputRefs.current[options.length]?.focus();
    }, 0);
  };

  const removeOption = (id: string) => {
    if (options.length <= 2) return;
    setOptions(options.filter((opt) => opt.id !== id));
  };

  const updateOption = (id: string, text: string) => {
    setOptions(options.map((opt) => (opt.id === id ? { ...opt, text } : opt)));
  };

  const handleVote = (optionId: string) => {
    if (hasVoted) return;
    setOptions(
      options.map((opt) =>
        opt.id === optionId
          ? { ...opt, votes: opt.votes + 1, voters: [...opt.voters, userId] }
          : opt
      )
    );
    setHasVoted(true);
    setVotedOptionId(optionId);
  };

  const resetVotes = () => {
    setOptions(options.map((opt) => ({ ...opt, votes: 0, voters: [] })));
    setHasVoted(false);
    setVotedOptionId(null);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "Escape") onClose();
  };

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const getBarWidth = (votes: number) => (votes / maxVotes) * 100;

  return (
    <div className="voting-widget" role="region" aria-label="Voting widget">
      <div className="voting-header">
        <div className="voting-question-area">
          {isEditing ? (
            <input
              ref={questionInputRef}
              type="text"
              className="voting-question-input"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onBlur={() => setIsEditing(false)}
              onKeyDown={(e) => e.key === "Enter" && setIsEditing(false)}
              placeholder="Enter your question..."
              autoFocus
            />
          ) : (
            <h3 className="voting-question" onDoubleClick={() => setIsEditing(true)}>
              {question || "Click to set question"}
            </h3>
          )}
          <button
            className="voting-edit-btn"
            onClick={() => setIsEditing(!isEditing)}
            title={isEditing ? "Done editing" : "Edit question"}
            aria-label={isEditing ? "Done editing" : "Edit question"}
          >
            {isEditing ? "✓" : "✎"}
          </button>
        </div>
        <div className="voting-header-actions">
          <button
            className="voting-btn"
            onClick={() => setShowResults(!showResults)}
            title={showResults ? "Hide results" : "Show results"}
          >
            {showResults ? "📊" : "🙈"}
          </button>
          <button
            className="voting-btn"
            onClick={resetVotes}
            title="Reset all votes"
            disabled={totalVotes === 0}
          >
            ↻
          </button>
          <button
            className="voting-btn voting-btn-close"
            onClick={onClose}
            title="Close"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="voting-options">
        {options.map((option, index) => (
          <div key={option.id} className={`voting-option ${hasVoted && votedOptionId === option.id ? "voted" : ""} ${hasVoted && votedOptionId !== option.id ? "disabled" : ""}`}>
            <div className="voting-option-main">
              {isEditing ? (
                <input
                  ref={(el) => { if (el) optionInputRefs.current[index] = el; }}
                  type="text"
                  className="voting-option-input"
                  value={option.text}
                  onChange={(e) => updateOption(option.id, e.target.value)}
                  onBlur={() => {}}
                  placeholder={`Option ${index + 1}`}
                  disabled={hasVoted}
                />
              ) : (
                <span className="voting-option-text" onDoubleClick={() => setIsEditing(true)}>
                  {option.text || `Option ${index + 1}`}
                </span>
              )}
              {!isEditing && (
                <button
                  className="voting-remove-btn"
                  onClick={() => removeOption(option.id)}
                  disabled={options.length <= 2 || hasVoted}
                  aria-label="Remove option"
                >
                  ✕
                </button>
              )}
            </div>

            {showResults && totalVotes > 0 && (
              <div className="voting-results">
                <div className="voting-bar-container">
                  <div
                    className="voting-bar"
                    style={{ width: `${getBarWidth(option.votes)}%` }}
                    role="progressbar"
                    aria-valuenow={option.votes}
                    aria-valuemin={0}
                    aria-valuemax={totalVotes}
                  />
                </div>
                <span className="voting-count">
                  {option.votes} {option.votes === 1 ? "vote" : "votes"}
                  {totalVotes > 0 && (
                    <>
                      {" "}
                      ({(option.votes / totalVotes * 100).toFixed(0)}%)
                    </>
                  )}
                </span>
              </div>
            )}

            {!showResults && totalVotes > 0 && (
              <div className="voting-hidden">
                <span>🙈 Hidden</span>
              </div>
            )}

            {!hasVoted && (
              <button
                className="voting-vote-btn"
                onClick={() => handleVote(option.id)}
                disabled={hasVoted}
                aria-label={`Vote for ${option.text || `Option ${index + 1}`}`}
              >
                Vote
              </button>
            )}

            {hasVoted && votedOptionId === option.id && (
              <span className="voting-voted-badge">✓ You voted</span>
            )}
          </div>
        ))}
      </div>

      {!isEditing && options.length < 10 && (
        <button className="voting-add-option" onClick={addOption} disabled={hasVoted}>
          + Add Option
        </button>
      )}

      <div className="voting-footer">
        <div className="voting-stats">
          {totalVotes > 0 ? (
            <>
              <span>{totalVotes} {totalVotes === 1 ? "vote" : "votes"} cast</span>
              {hasVoted && <span className="voting-your-vote">• Your vote counted</span>}
            </>
          ) : (
            <span>No votes yet</span>
          )}
        </div>
        <div className="voting-shortcuts">
          <kbd>Esc</kbd> Close
          {isEditing && <><kbd>Enter</kbd> Save</>}
        </div>
      </div>
    </div>
  );
}