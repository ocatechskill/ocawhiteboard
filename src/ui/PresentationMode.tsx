import { useEffect, useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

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
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  onNextFrame: () => void;
  onPrevFrame: () => void;
  onToggleLaser: () => void;
  frames: FrameElement[];
  activeFrameIndex: number;
  speakerNotes: string;
  onSpeakerNotesChange: (notes: string) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
};

export function PresentationMode({
  api,
  onClose,
  onNextFrame,
  onPrevFrame,
  onToggleLaser,
  frames,
  activeFrameIndex,
  speakerNotes,
  onSpeakerNotesChange,
  isFullscreen,
  onToggleFullscreen,
}: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [showControls, setShowControls] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const controlsTimeoutRef = useRef<number | null>(null);

  // Auto-hide controls after 3s of inactivity
  const resetControlsTimer = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = window.setTimeout(() => setShowControls(false), 3000);
  };

  useEffect(() => {
    const onMouseMove = () => resetControlsTimer();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      switch (e.key) {
        case "Escape":
          onClose();
          break;
        case "ArrowRight":
        case " ":
        case "PageDown":
          e.preventDefault();
          onNextFrame();
          break;
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          onPrevFrame();
          break;
        case "l":
        case "L":
          e.preventDefault();
          onToggleLaser();
          break;
        case "n":
        case "N":
          e.preventDefault();
          setShowNotes((v) => !v);
          break;
        case "f":
        case "F":
          e.preventDefault();
          onToggleFullscreen();
          break;
      }
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("keydown", onKeyDown);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [onClose, onNextFrame, onPrevFrame, onToggleLaser, onToggleFullscreen]);

  useEffect(() => {
    resetControlsTimer();
  }, []);

  const goToFrame = (index: number) => {
    const instance = api();
    const frame = frames[index];
    if (!frame) return;
    instance.scrollToContent([frame as any], { animate: true });
  };

  const currentFrame = frames[activeFrameIndex];
  const frameName = currentFrame?.name || `Slide ${activeFrameIndex + 1}`;

  return (
    <div
      ref={overlayRef}
      className={`presentation-overlay ${isFullscreen ? "fullscreen" : ""} ${showControls ? "show-controls" : ""}`}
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
            onClick={() => setShowNotes((v) => !v)}
          >
            📝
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
                onClick={() => goToFrame(index)}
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
            onClick={() => setShowNotes((v) => !v)}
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
          <kbd>Esc</kbd> Exit
        </div>
      </footer>

      {/* Speaker Notes Panel */}
      {showNotes && (
        <aside className="presentation-notes-panel" role="complementary" aria-label="Speaker Notes">
          <div className="presentation-notes-header">
            <h3>Speaker Notes</h3>
            <button type="button" className="presentation-notes-close" onClick={() => setShowNotes(false)}>
              ✕
            </button>
          </div>
          <textarea
            ref={notesRef}
            className="presentation-notes-textarea"
            value={speakerNotes}
            onChange={(e) => onSpeakerNotesChange(e.target.value)}
            placeholder="Add speaker notes for this slide..."
            spellCheck={true}
          />
        </aside>
      )}

      {/* Help Overlay */}
      {showControls && (
        <div className="presentation-help-hint">
          Press <kbd>?</kbd> or <kbd>H</kbd> for shortcuts
        </div>
      )}
    </div>
  );
}