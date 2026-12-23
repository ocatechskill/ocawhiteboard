/** Pure timer state, formatting, and persistence helpers. */

export const TIMER_MIN_SECONDS = 1;
export const TIMER_MAX_SECONDS = 86400;
export const TIMER_ADD_SECONDS = 60;

export type TimerPreset = { label: string; seconds: number };

export const TIMER_PRESETS: TimerPreset[] = [
  { label: "1 min", seconds: 60 },
  { label: "5 min", seconds: 300 },
  { label: "10 min", seconds: 600 },
  { label: "15 min", seconds: 900 },
  { label: "25 min", seconds: 1500 },
  { label: "30 min", seconds: 1800 },
  { label: "45 min", seconds: 2700 },
  { label: "60 min", seconds: 3600 },
];

export type TimerPhase = "normal" | "warning" | "critical" | "finished";

export type TimerPreferences = {
  expanded: boolean;
  hideWhenFinished: boolean;
};

export const DEFAULT_TIMER_PREFERENCES: TimerPreferences = {
  expanded: false,
  hideWhenFinished: false,
};

export function normalizeTimerPreferences(raw: unknown): TimerPreferences {
  const record =
    raw && typeof raw === "object" ? (raw as { expanded?: unknown; hideWhenFinished?: unknown }) : {};
  return {
    expanded: record.expanded === true,
    hideWhenFinished: record.hideWhenFinished === true,
  };
}

export function serializeTimerPreferences(preferences: TimerPreferences): string {
  return JSON.stringify({
    version: 1,
    expanded: Boolean(preferences.expanded),
    hideWhenFinished: Boolean(preferences.hideWhenFinished),
  });
}

export function parseTimerPreferences(raw: string | null): TimerPreferences | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return normalizeTimerPreferences(parsed);
  } catch {
    return null;
  }
}

export type TimerState = {
  duration: number;
  remaining: number;
  running: boolean;
  /** Epoch ms when the running timer reaches zero. */
  endAt: number | null;
  /** True once the countdown reaches zero (until reset/restart/resize). */
  finished: boolean;
};

export type TimerAction =
  | { type: "toggle"; now: number }
  | { type: "tick"; now: number }
  | { type: "reset" }
  | { type: "setDuration"; seconds: number }
  | { type: "extend"; now: number; seconds?: number };

/** Clamp a duration to the supported range and whole seconds. */
export function clampDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return TIMER_MIN_SECONDS;
  return Math.min(TIMER_MAX_SECONDS, Math.max(TIMER_MIN_SECONDS, Math.round(seconds)));
}

export function createTimerState(duration: number): TimerState {
  const safe = clampDuration(duration);
  return { duration: safe, remaining: safe, running: false, endAt: null, finished: false };
}

/** Format seconds as mm:ss, or h:mm:ss for hour-long timers. */
export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Elapsed percentage of the current duration, clamped to 0..100. */
export function timerProgress(duration: number, remaining: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const elapsed = (duration - remaining) / duration;
  return Math.min(100, Math.max(0, elapsed * 100));
}

export function timerPhase(remaining: number): TimerPhase {
  if (remaining <= 0) return "finished";
  if (remaining <= 10) return "critical";
  if (remaining <= 60) return "warning";
  return "normal";
}

function remainingAt(state: TimerState, now: number): number {
  if (state.endAt == null) return state.remaining;
  return Math.max(0, Math.ceil((state.endAt - now) / 1000));
}

export function timerReducer(state: TimerState, action: TimerAction): TimerState {
  switch (action.type) {
    case "toggle": {
      if (state.running) {
        const remaining = remainingAt(state, action.now);
        const finished = remaining <= 0;
        return {
          ...state,
          remaining: finished ? 0 : remaining,
          running: false,
          endAt: null,
          finished,
        };
      }
      const startFrom = state.finished || state.remaining <= 0 ? state.duration : state.remaining;
      return {
        ...state,
        remaining: startFrom,
        running: true,
        endAt: action.now + startFrom * 1000,
        finished: false,
      };
    }
    case "tick": {
      if (!state.running || state.endAt == null) return state;
      const remaining = remainingAt(state, action.now);
      if (remaining <= 0) {
        if (state.remaining === 0 && state.finished) return state;
        return { ...state, remaining: 0, running: false, endAt: null, finished: true };
      }
      if (remaining === state.remaining) return state;
      return { ...state, remaining, finished: false };
    }
    case "reset":
      return { ...state, remaining: state.duration, running: false, endAt: null, finished: false };
    case "setDuration": {
      if (state.running) return state;
      const duration = clampDuration(action.seconds);
      return { ...state, duration, remaining: duration, endAt: null, finished: false };
    }
    case "extend": {
      const seconds = clampDuration(action.seconds ?? TIMER_ADD_SECONDS);
      // At zero the timer is over; "+1 min" starts a fresh single-minute timer.
      if (state.finished) {
        return createTimerState(seconds);
      }
      const room = TIMER_MAX_SECONDS - state.duration;
      const extra = Math.min(seconds, Math.max(0, room));
      if (extra <= 0) return state;
      const remaining = Math.min(TIMER_MAX_SECONDS, state.remaining + extra);
      if (state.running && state.endAt != null) {
        return {
          ...state,
          duration: state.duration + extra,
          remaining,
          endAt: state.endAt + extra * 1000,
        };
      }
      return { ...state, duration: state.duration + extra, remaining, finished: false };
    }
    default:
      return state;
  }
}

export function serializeTimerDuration(duration: number): string {
  return JSON.stringify({ version: 1, duration: clampDuration(duration) });
}

export function parseTimerDuration(raw: string | null): number | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { duration?: unknown };
    if (typeof parsed?.duration !== "number" || !Number.isFinite(parsed.duration)) return null;
    return clampDuration(parsed.duration);
  } catch {
    return null;
  }
}
