import { useEffect, useRef, useState } from "react";

type Props = {
  onClose: () => void;
  initialDuration?: number; // in seconds
};

export function TimerWidget({ onClose, initialDuration = 600 }: Props) {
  const [duration, setDuration] = useState(initialDuration);
  const [remaining, setRemaining] = useState(initialDuration);
  const [isRunning, setIsRunning] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const intervalRef = useRef<number | null>(null);
  const endTimeRef = useRef<number | null>(null);
  const [showPreset, setShowPreset] = useState(false);
  const [flash, setFlash] = useState(false);

  const presets = [
    { label: "1 min", seconds: 60 },
    { label: "5 min", seconds: 300 },
    { label: "10 min", seconds: 600 },
    { label: "15 min", seconds: 900 },
    { label: "25 min", seconds: 1500 },
    { label: "30 min", seconds: 1800 },
    { label: "45 min", seconds: 2700 },
    { label: "60 min", seconds: 3600 },
  ];

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const startTimer = () => {
    if (isRunning) return;
    endTimeRef.current = Date.now() + remaining * 1000;
    setIsRunning(true);
    intervalRef.current = window.setInterval(() => {
      if (endTimeRef.current) {
        const newRemaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
        setRemaining(newRemaining);
        if (newRemaining <= 0) {
          clearInterval(intervalRef.current!);
          intervalRef.current = null;
          setIsRunning(false);
          endTimeRef.current = null;
          setFlash(true);
          setTimeout(() => setFlash(false), 3000);
          // Play notification sound
          try {
            const audio = new Audio("data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAA==");
            audio.play().catch(() => {});
          } catch {}
        }
      }
    }, 100);
  };

  const pauseTimer = () => {
    if (!isRunning) return;
    clearInterval(intervalRef.current!);
    intervalRef.current = null;
    setIsRunning(false);
    if (endTimeRef.current) {
      setRemaining(Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000)));
      endTimeRef.current = null;
    }
  };

  const resetTimer = () => {
    clearInterval(intervalRef.current!);
    intervalRef.current = null;
    setIsRunning(false);
    endTimeRef.current = null;
    setRemaining(duration);
  };

  const setPresetTime = (seconds: number) => {
    if (isRunning) return;
    setDuration(seconds);
    setRemaining(seconds);
    setShowPreset(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    switch (e.key) {
      case " ":
        e.preventDefault();
        isRunning ? pauseTimer() : startTimer();
        break;
      case "r":
      case "R":
        e.preventDefault();
        resetTimer();
        break;
      case "Escape":
        onClose();
        break;
    }
  };

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRunning]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const progress = ((duration - remaining) / duration) * 100;
  const isWarning = remaining <= 60 && remaining > 10;
  const isCritical = remaining <= 10 && remaining > 0;
  const isFinished = remaining === 0 && duration > 0;

  return (
    <div className={`timer-widget ${isExpanded ? "expanded" : ""} ${flash ? "flash" : ""} ${isFinished ? "finished" : ""}`} role="timer" aria-live="polite">
      <div className="timer-header">
        <div className="timer-title-row">
          <span className="timer-icon">⏱</span>
          <span className="timer-label">Timer</span>
          {isExpanded && (
            <div className="timer-presets-toggle" onClick={() => setShowPreset(!showPreset)}>
              {showPreset ? "▲" : "▼"} Presets
            </div>
          )}
        </div>
        <div className="timer-controls">
          <button
            className="timer-btn timer-btn-minimize"
            onClick={() => setIsExpanded(!isExpanded)}
            title={isExpanded ? "Minimize" : "Expand"}
            aria-label={isExpanded ? "Minimize" : "Expand"}
          >
            {isExpanded ? "⛶" : "⛶"}
          </button>
          <button
            className="timer-btn timer-btn-close"
            onClick={onClose}
            title="Close"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="timer-display" style={{ "--progress": `${progress}%` } as React.CSSProperties}>
        <div className={`timer-time ${isWarning ? "warning" : ""} ${isCritical ? "critical" : ""} ${isFinished ? "finished" : ""}`}>
          {formatTime(remaining)}
        </div>
        <div className="timer-progress-bar" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="timer-progress-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="timer-main-controls">
        <button
          className={`timer-btn timer-btn-main ${isRunning ? "running" : ""}`}
          onClick={isRunning ? pauseTimer : startTimer}
          disabled={remaining === 0}
          aria-label={isRunning ? "Pause" : "Start"}
        >
          {isRunning ? "⏸" : "▶"}
        </button>
        <button
          className="timer-btn timer-btn-main"
          onClick={resetTimer}
          disabled={remaining === duration && !isRunning}
          aria-label="Reset"
        >
          ↻
        </button>
      </div>

      {!isExpanded && (
        <button className="timer-expand-hint" onClick={() => setIsExpanded(true)}>
          Click to expand for presets
        </button>
      )}

      {isExpanded && (
        <div className="timer-expanded">
          <div className="timer-duration-input">
            <label>
              Duration:
              <input
                type="number"
                min="1"
                max="86400"
                step="1"
                value={duration}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(86400, parseInt(e.target.value) || 1));
                  setDuration(val);
                  if (!isRunning) setRemaining(val);
                }}
                aria-label="Duration in seconds"
              />
              <span>seconds</span>
            </label>
          </div>

          {showPreset && (
            <div className="timer-presets">
              {presets.map((preset) => (
                <button
                  key={preset.seconds}
                  className={`timer-preset-btn ${duration === preset.seconds ? "active" : ""}`}
                  onClick={() => setPresetTime(preset.seconds)}
                  disabled={isRunning}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          <div className="timer-shortcuts">
            <kbd>Space</kbd> Start/Pause
            <kbd>R</kbd> Reset
            <kbd>Esc</kbd> Close
          </div>
        </div>
      )}
    </div>
  );
}