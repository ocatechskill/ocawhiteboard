import { useEffect, useReducer, useState } from "react";
import {
  DEFAULT_TIMER_PREFERENCES,
  TIMER_ADD_SECONDS,
  TIMER_MAX_SECONDS,
  TIMER_PRESETS,
  clampDuration,
  createTimerState,
  formatTime,
  parseTimerDuration,
  parseTimerPreferences,
  serializeTimerDuration,
  serializeTimerPreferences,
  timerPhase,
  timerProgress,
  timerReducer,
  type TimerPreferences,
} from "../desktop/timer";
import { useWidgetDrag } from "./useWidgetDrag";

const STORAGE_KEY = "ocawhiteboard.timer.v1";
const PREFS_STORAGE_KEY = "ocawhiteboard.timer.prefs.v1";

type Props = {
  onClose: () => void;
  /** Duration in seconds. */
  initialDuration?: number;
};

function loadInitialDuration(fallback: number): number {
  try {
    if (typeof localStorage === "undefined") return clampDuration(fallback);
    return parseTimerDuration(localStorage.getItem(STORAGE_KEY)) ?? clampDuration(fallback);
  } catch {
    return clampDuration(fallback);
  }
}

function loadPreferences(): TimerPreferences {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_TIMER_PREFERENCES };
    return (
      parseTimerPreferences(localStorage.getItem(PREFS_STORAGE_KEY)) ?? {
        ...DEFAULT_TIMER_PREFERENCES,
      }
    );
  } catch {
    return { ...DEFAULT_TIMER_PREFERENCES };
  }
}

/** Short three-note chime using Web Audio (no external asset needed). */
function playTimerChime(): void {
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const start = ctx.currentTime + 0.02;
    [0, 0.28, 0.56].forEach((offset, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = index === 2 ? 1174.66 : 880;
      const at = start + offset;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.24);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    /* Audio unavailable; the visual flash still signals completion. */
  }
}

export function TimerWidget({ onClose, initialDuration = 600 }: Props) {
  const [state, dispatch] = useReducer(timerReducer, initialDuration, (fallback) =>
    createTimerState(loadInitialDuration(fallback)),
  );
  const [preferences, setPreferences] = useState<TimerPreferences>(loadPreferences);
  const [flash, setFlash] = useState(false);
  const [minutesInput, setMinutesInput] = useState(() => String(Math.floor(state.duration / 60)));
  const [secondsInput, setSecondsInput] = useState(() => String(state.duration % 60));
  const { widgetRef, dragging, style, dragHandleProps } = useWidgetDrag<HTMLDivElement>("timer");
  const expanded = preferences.expanded;
  const setExpanded = (next: boolean) => {
    setPreferences((current) =>
      current.expanded === next ? current : { ...current, expanded: next },
    );
  };

  const syncInputs = (total: number) => {
    setMinutesInput(String(Math.floor(total / 60)));
    setSecondsInput(String(total % 60));
  };

  // Keep the custom-time fields in sync with presets, "+1 min", and restores.
  useEffect(() => {
    syncInputs(state.duration);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.duration]);

  // Remember the last duration across widget close/reopen.
  useEffect(() => {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEY, serializeTimerDuration(state.duration));
      }
    } catch {
      /* storage unavailable */
    }
  }, [state.duration]);

  // Remember the expanded layout and the hide-when-finished preference.
  useEffect(() => {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(PREFS_STORAGE_KEY, serializeTimerPreferences(preferences));
      }
    } catch {
      /* storage unavailable */
    }
  }, [preferences]);

  // Tick while running. End-time math keeps the count accurate across slow ticks.
  useEffect(() => {
    if (!state.running) return;
    const id = window.setInterval(() => {
      dispatch({ type: "tick", now: Date.now() });
    }, 100);
    return () => window.clearInterval(id);
  }, [state.running]);

  // Chime + flash once when the countdown reaches zero.
  useEffect(() => {
    if (!state.finished) return;
    setFlash(true);
    playTimerChime();
    const timer = window.setTimeout(() => setFlash(false), 3000);
    return () => window.clearTimeout(timer);
  }, [state.finished]);

  // Optionally close the widget after a short "Time's up!" moment.
  useEffect(() => {
    if (!state.finished || !preferences.hideWhenFinished) return;
    const timer = window.setTimeout(() => onClose(), 1200);
    return () => window.clearTimeout(timer);
  }, [state.finished, preferences.hideWhenFinished, onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      const editable =
        Boolean(target?.isContentEditable) ||
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT";
      if (editable) return;
      // Do not hijack keys while a modal dialog or another floating panel
      // owns the interaction.
      if (
        document.querySelector(
          ".dialog-backdrop, [role='dialog'][aria-modal='true'], .voting-widget, .code-block-widget, .presentation-overlay",
        )
      ) {
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        // Let a focused button activate natively instead of double-toggling.
        if (tag === "BUTTON" || tag === "A") return;
        e.preventDefault();
        e.stopImmediatePropagation();
        dispatch({ type: "toggle", now: Date.now() });
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        e.stopImmediatePropagation();
        dispatch({ type: "reset" });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleMinutesChange = (value: string) => {
    setMinutesInput(value);
    const mins = Number.parseInt(value, 10);
    const secs = Number.parseInt(secondsInput, 10) || 0;
    if (value.trim() === "" || !Number.isFinite(mins) || mins < 0 || secs < 0 || secs > 59) return;
    const total = mins * 60 + secs;
    if (total >= 1) dispatch({ type: "setDuration", seconds: clampDuration(total) });
  };

  const handleSecondsChange = (value: string) => {
    setSecondsInput(value);
    const mins = Number.parseInt(minutesInput, 10) || 0;
    const secs = Number.parseInt(value, 10);
    if (value.trim() === "" || !Number.isFinite(secs) || secs < 0 || secs > 59 || mins < 0) return;
    const total = mins * 60 + secs;
    if (total >= 1) dispatch({ type: "setDuration", seconds: clampDuration(total) });
  };

  const phase = timerPhase(state.remaining);
  const progress = timerProgress(state.duration, state.remaining);
  const statusText = state.finished
    ? "Time's up!"
    : state.running
      ? "Running"
      : state.remaining < state.duration
        ? "Paused"
        : "Ready";
  const canReset = state.remaining !== state.duration || state.running || state.finished;
  const canExtend = state.finished || state.duration < TIMER_MAX_SECONDS;

  return (
    <div
      ref={widgetRef}
      style={style}
      className={`timer-widget ${expanded ? "expanded" : ""} ${flash ? "flash" : ""} ${state.finished ? "finished" : ""} ${dragging ? "dragging" : ""}`}
      role="region"
      aria-label="Timer"
    >
      <div
        className="timer-header"
        {...dragHandleProps}
        role="group"
        aria-label="Timer header: drag or arrow keys to move"
        title="Drag to move (arrow keys nudge when focused)"
      >
        <div className="timer-title-row">
          <span className="timer-icon" aria-hidden="true">
            ⏱
          </span>
          <span className="timer-label">Timer</span>
        </div>
        <div className="timer-controls">
          <button
            type="button"
            className="timer-btn"
            onClick={() => setExpanded(!expanded)}
            title={expanded ? "Hide presets" : "Show presets"}
            aria-label={expanded ? "Hide presets" : "Show presets"}
            aria-expanded={expanded}
          >
            {expanded ? "▴" : "▾"}
          </button>
          <button
            type="button"
            className="timer-btn timer-btn-close"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close timer"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="timer-display">
        <div
          className={`timer-time ${phase === "warning" ? "warning" : ""} ${phase === "critical" ? "critical" : ""} ${phase === "finished" ? "finished" : ""}`}
        >
          {formatTime(state.remaining)}
        </div>
        <div
          className={`timer-status ${state.running ? "running" : ""} ${state.finished ? "finished" : ""}`}
          aria-live="polite"
        >
          {statusText}
        </div>
        <div
          className="timer-progress-bar"
          role="progressbar"
          aria-label="Timer progress"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="timer-progress-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="timer-main-controls">
        <button
          type="button"
          className={`timer-btn-main ${state.running ? "running" : ""}`}
          onClick={() => dispatch({ type: "toggle", now: Date.now() })}
          aria-label={
            state.finished ? "Restart timer" : state.running ? "Pause timer" : "Start timer"
          }
          title={state.finished ? "Restart" : state.running ? "Pause (Space)" : "Start (Space)"}
        >
          {state.running ? "⏸" : "▶"}
        </button>
        <button
          type="button"
          className="timer-quick-btn timer-btn-icon"
          onClick={() => dispatch({ type: "reset" })}
          disabled={!canReset}
          aria-label="Reset timer"
          title="Reset (R)"
        >
          ↻
        </button>
        <button
          type="button"
          className="timer-quick-btn"
          onClick={() => dispatch({ type: "extend", now: Date.now() })}
          disabled={!canExtend}
          aria-label={`Add ${TIMER_ADD_SECONDS / 60} minute`}
          title="Add one minute"
        >
          +1 min
        </button>
      </div>

      {!expanded && (
        <button
          type="button"
          className="timer-expand-hint"
          onClick={() => setExpanded(true)}
        >
          Presets &amp; custom time
        </button>
      )}

      {expanded && (
        <div className="timer-expanded">
          <div className="timer-presets" role="group" aria-label="Timer presets">
            {TIMER_PRESETS.map((preset) => (
              <button
                type="button"
                key={preset.seconds}
                className={`timer-preset-btn ${state.duration === preset.seconds ? "active" : ""}`}
                onClick={() => dispatch({ type: "setDuration", seconds: preset.seconds })}
                disabled={state.running}
                aria-pressed={state.duration === preset.seconds}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="timer-duration-input">
            <span className="timer-duration-label">Custom</span>
            <div className="timer-duration-fields">
              <label>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  step={1}
                  value={minutesInput}
                  onChange={(e) => handleMinutesChange(e.target.value)}
                  onBlur={() => syncInputs(state.duration)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  disabled={state.running}
                  aria-label="Minutes"
                />
                <span>min</span>
              </label>
              <label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  step={1}
                  value={secondsInput}
                  onChange={(e) => handleSecondsChange(e.target.value)}
                  onBlur={() => syncInputs(state.duration)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  disabled={state.running}
                  aria-label="Seconds"
                />
                <span>sec</span>
              </label>
            </div>
          </div>

          <label className="timer-pref-toggle">
            <input
              type="checkbox"
              checked={preferences.hideWhenFinished}
              onChange={(e) =>
                setPreferences((current) => ({
                  ...current,
                  hideWhenFinished: e.target.checked,
                }))
              }
            />
            <span>Hide timer when time is up</span>
          </label>

          <div className="timer-shortcuts">
            <span>
              <kbd>Space</kbd> Start/Pause
            </span>
            <span>
              <kbd>R</kbd> Reset
            </span>
            <span>
              <kbd>Esc</kbd> Close
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
