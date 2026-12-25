import { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "./useFocusTrap";

// Use a simpler frame type to avoid complex type issues
type FrameElement = {
  id: string;
  type: "frame";
  x: number;
  y: number;
  width: number;
  height: number;
  name?: string | null;
  [key: string]: unknown;
};

type Props = {
  onClose: () => void;
  onNextFrame: () => void;
  onPrevFrame: () => void;
  onToggleLaser: () => void;
  onSelectFrame: (index: number) => void;
  frames: FrameElement[];
  activeFrameIndex: number;
  speakerNotes: string;
  onSpeakerNotesChange: (notes: string) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
};

const HELP_SHORTCUTS: Array<[string, string]> = [
  ["→ / Space / PageDown", "Next slide"],
  ["← / PageUp", "Previous slide"],
  ["L", "Toggle laser pointer"],
  ["N", "Toggle speaker notes"],
  ["F", "Toggle fullscreen"],
  ["? / H", "Toggle this help"],
  ["Esc", "Close help / exit presentation"],
];

export function PresentationMode({
  onClose,
  onNextFrame,
  onPrevFrame,
  onToggleLaser,
  onSelectFrame,
  frames,
  activeFrameIndex,
  speakerNotes,
  onSpeakerNotesChange,
  isFullscreen,
  onToggleFullscreen,
}: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [showControls, setShowControls] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const controlsTimeoutRef = useRef<number | null>(null);
  useFocusTrap(overlayRef);

  // Auto-hide controls after 3s of inactivity
  const resetControlsTimer = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = window.setTimeout(() => setShowControls(false), 3000);
  };

  const toggleNotes = () => {
    setShowNotes((visible) => {
      const next = !visible;
      // If focus was inside the notes panel, return it to the slide so
      // keyboard navigation works again after closing the panel.
      if (!next) {
        window.requestAnimationFrame(() => overlayRef.current?.focus());
      }
      return next;
    });
  };

  useEffect(() => {
    const onMouseMove = () => resetControlsTimer();
    // Capture-phase listener so handled keys never reach Excalidraw's own
    // window-level (bubble-phase) shortcut handlers.
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement ||
        Boolean(target?.isContentEditable);
      if (typing) {
        // Escape leaves the notes editor instead of closing the presentation.
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setShowNotes(false);
          window.requestAnimationFrame(() => overlayRef.current?.focus());
        }
        return;
      }
      // Let focused buttons/links activate with Space/Enter instead of
      // advancing the slide.
      if (
        target?.closest?.("button, a, select, [role='button']") &&
        (e.key === " " || e.key === "Enter")
      ) {
        return;
      }
      switch (e.key) {
        case "Escape":
          e.preventDefault();
          e.stopPropagation();
          if (showHelp) {
            setShowHelp(false);
          } else {
            onClose();
          }
          break;
        case "ArrowRight":
        case " ":
        case "PageDown":
          e.preventDefault();
          e.stopPropagation();
          onNextFrame();
          break;
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          e.stopPropagation();
          onPrevFrame();
          break;
        case "l":
        case "L":
          e.preventDefault();
          e.stopPropagation();
          onToggleLaser();
          break;
        case "n":
        case "N":
          e.preventDefault();
          e.stopPropagation();
          toggleNotes();
          break;
        case "f":
        case "F":
          e.preventDefault();
          e.stopPropagation();
          onToggleFullscreen();
          break;
        case "?":
        case "h":
        case "H":
          e.preventDefault();
          e.stopPropagation();
          setShowHelp((v) => !v);
          break;
      }
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("keydown", onKeyDown, true);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [onClose, onNextFrame, onPrevFrame, onToggleLaser, onToggleFullscreen, showHelp]);

  useEffect(() => {
    resetControlsTimer();
  }, []);

  const currentFrame = frames[activeFrameIndex];
  const frameName = currentFrame?.name || `Slide ${activeFrameIndex + 1}`;

  return (
    <div
      ref={overlayRef}
      className={`presentation-overlay ${isFullscreen ? "fullscreen" : ""} ${showControls ? "show-controls" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Presentation mode"
      tabIndex={-1}
      data-autofocus
      onMouseMove={resetControlsTimer}
      onClick={resetControlsTimer}
    >
      {/* Top Bar */}
      <header className="presentation-top-bar">
        <div className="presentation-title">
          <span className="presentation-icon">🎬</span>
          <span>{frameName}</span>
          <span className="presentation-counter">
            {activeFrameIndex + 1} / {frames.length}
          </span>
        </div>
        <div className="presentation-top-actions">
          <button
            type="button"
            className={`presentation-btn ${showNotes ? "active" : ""}`}
            title="Speaker Notes (N)"
            aria-label="Toggle speaker notes"
            aria-expanded={showNotes}
            onClick={toggleNotes}
          >
            📝
          </button>
          <button
            type="button"
            className={`presentation-btn ${showHelp ? "active" : ""}`}
            title="Keyboard Shortcuts (?)"
            onClick={() => setShowHelp((v) => !v)}
          >
            ？
          </button>
          <button
            type="button"
            className="presentation-btn"
            title="Toggle Fullscreen (F)"
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? "⛶" : "⛶"}
          </button>
          <button
            type="button"
            className="presentation-btn danger"
            title="Exit Presentation (Esc)"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
      </header>

      {/* Bottom Controls */}
      <footer className="presentation-bottom-bar">
        <div className="presentation-nav">
          <button
            type="button"
            className="presentation-nav-btn"
            title="Previous (←)"
            onClick={onPrevFrame}
            disabled={activeFrameIndex === 0}
          >
            ←
          </button>
          <div className="presentation-frame-scrubber">
            {frames.map((frame, index) => (
              <button
                key={frame.id}
                type="button"
                className={`presentation-frame-dot ${index === activeFrameIndex ? "active" : ""}`}
                onClick={() => onSelectFrame(index)}
                title={frame.name || `Slide ${index + 1}`}
                aria-label={frame.name || `Slide ${index + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="presentation-nav-btn"
            title="Next (→)"
            onClick={onNextFrame}
            disabled={activeFrameIndex === frames.length - 1}
          >
            →
          </button>
        </div>
        <div className="presentation-tools">
          <button
            type="button"
            className="presentation-tool-btn"
            title="Laser Pointer (L)"
            onClick={onToggleLaser}
          >
            🔴
          </button>
          <button
            type="button"
            className="presentation-tool-btn"
            title="Speaker Notes (N)"
            aria-label="Toggle speaker notes"
            aria-expanded={showNotes}
            onClick={toggleNotes}
          >
            📝
          </button>
        </div>
        <div className="presentation-shortcuts">
          <kbd>← →</kbd> Navigate
          <kbd>Space</kbd> Next
          <kbd>L</kbd> Laser
          <kbd>N</kbd> Notes
          <kbd>F</kbd> Fullscreen
          <kbd>?</kbd> Help
          <kbd>Esc</kbd> Exit
        </div>
      </footer>

      {/* Speaker Notes Panel */}
      {showNotes && (
        <aside
          className="presentation-notes-panel"
          role="complementary"
          aria-label="Speaker Notes"
        >
          <div className="presentation-notes-header">
            <h3>Speaker Notes</h3>
            <button
              type="button"
              className="presentation-notes-close"
              aria-label="Close speaker notes"
              onClick={() => {
                setShowNotes(false);
                overlayRef.current?.focus();
              }}
            >
              ✕
            </button>
          </div>
          <textarea
            className="presentation-notes-textarea"
            value={speakerNotes}
            onChange={(e) => onSpeakerNotesChange(e.target.value)}
            placeholder="Add speaker notes for this slide..."
            spellCheck={true}
          />
        </aside>
      )}

      {/* Keyboard Shortcuts Help */}
      {showHelp && (
        <div className="presentation-help-panel" role="dialog" aria-label="Presentation shortcuts">
          <div className="presentation-help-header">
            <h3>Keyboard Shortcuts</h3>
            <button type="button" className="presentation-notes-close" onClick={() => setShowHelp(false)}>
              ✕
            </button>
          </div>
          <dl className="presentation-help-list">
            {HELP_SHORTCUTS.map(([keys, label]) => (
              <div className="presentation-help-row" key={keys}>
                <dt><kbd>{keys}</kbd></dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
          <p className="presentation-help-footnote">
            Press <kbd>?</kbd> or <kbd>H</kbd> to close. Click anywhere on the slide to use the laser pointer.
          </p>
        </div>
      )}

      {/* Help Overlay Hint */}
      {showControls && !showHelp && (
        <div className="presentation-help-hint">
          Press <kbd>?</kbd> or <kbd>H</kbd> for shortcuts
        </div>
      )}
    </div>
  );
}