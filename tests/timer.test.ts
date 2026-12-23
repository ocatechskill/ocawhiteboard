import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIMER_PREFERENCES,
  TIMER_MAX_SECONDS,
  TIMER_PRESETS,
  clampDuration,
  createTimerState,
  formatTime,
  normalizeTimerPreferences,
  parseTimerDuration,
  parseTimerPreferences,
  serializeTimerDuration,
  serializeTimerPreferences,
  timerPhase,
  timerProgress,
  timerReducer,
} from "../src/desktop/timer";

describe("timer helpers", () => {
  it("clamps durations to supported whole seconds", () => {
    expect(clampDuration(0)).toBe(1);
    expect(clampDuration(-50)).toBe(1);
    expect(clampDuration(12.6)).toBe(13);
    expect(clampDuration(TIMER_MAX_SECONDS + 100)).toBe(TIMER_MAX_SECONDS);
    expect(clampDuration(Number.NaN)).toBe(1);
  });

  it("formats mm:ss under an hour and h:mm:ss from an hour", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(59)).toBe("00:59");
    expect(formatTime(60)).toBe("01:00");
    expect(formatTime(599)).toBe("09:59");
    expect(formatTime(3599)).toBe("59:59");
    expect(formatTime(3600)).toBe("1:00:00");
    expect(formatTime(3661)).toBe("1:01:01");
    expect(formatTime(TIMER_MAX_SECONDS)).toBe("24:00:00");
    expect(formatTime(-5)).toBe("00:00");
  });

  it("computes clamped elapsed progress", () => {
    expect(timerProgress(600, 600)).toBe(0);
    expect(timerProgress(600, 300)).toBe(50);
    expect(timerProgress(600, 0)).toBe(100);
    expect(timerProgress(0, 0)).toBe(0);
    expect(timerProgress(600, 900)).toBe(0);
  });

  it("classifies normal, warning, critical and finished phases", () => {
    expect(timerPhase(61)).toBe("normal");
    expect(timerPhase(60)).toBe("warning");
    expect(timerPhase(11)).toBe("warning");
    expect(timerPhase(10)).toBe("critical");
    expect(timerPhase(1)).toBe("critical");
    expect(timerPhase(0)).toBe("finished");
  });

  it("exposes 8 presets from 1 to 60 minutes", () => {
    expect(TIMER_PRESETS).toHaveLength(8);
    expect(TIMER_PRESETS[0]).toEqual({ label: "1 min", seconds: 60 });
    expect(TIMER_PRESETS[7]).toEqual({ label: "60 min", seconds: 3600 });
  });

  it("round-trips persisted duration and ignores invalid stored data", () => {
    expect(parseTimerDuration(serializeTimerDuration(1500))).toBe(1500);
    expect(parseTimerDuration(serializeTimerDuration(999999))).toBe(TIMER_MAX_SECONDS);
    expect(parseTimerDuration(null)).toBeNull();
    expect(parseTimerDuration("not json")).toBeNull();
    expect(parseTimerDuration(JSON.stringify({ duration: "10" }))).toBeNull();
    expect(parseTimerDuration(JSON.stringify({ duration: 5 }))).toBe(5);
  });

  it("round-trips timer preferences and defaults invalid fields", () => {
    const prefs = { expanded: true, hideWhenFinished: true };
    expect(parseTimerPreferences(serializeTimerPreferences(prefs))).toEqual(prefs);
    expect(serializeTimerPreferences({ expanded: false, hideWhenFinished: true })).toBe(
      JSON.stringify({ version: 1, expanded: false, hideWhenFinished: true }),
    );
    expect(parseTimerPreferences(null)).toBeNull();
    expect(parseTimerPreferences("not json")).toBeNull();
    expect(parseTimerPreferences("[]")).toBeNull();
    expect(normalizeTimerPreferences(null)).toEqual(DEFAULT_TIMER_PREFERENCES);
    expect(normalizeTimerPreferences({ expanded: true, hideWhenFinished: "yes" })).toEqual({
      expanded: true,
      hideWhenFinished: false,
    });
    expect(parseTimerPreferences(JSON.stringify({ expanded: 1 }))).toEqual(
      DEFAULT_TIMER_PREFERENCES,
    );
  });
});

describe("timer reducer", () => {
  it("starts and computes remaining from end time", () => {
    const initial = createTimerState(600);
    const running = timerReducer(initial, { type: "toggle", now: 1000 });
    expect(running.running).toBe(true);
    expect(running.endAt).toBe(601000);
    expect(running.remaining).toBe(600);
    const ticked = timerReducer(running, { type: "tick", now: 61000 });
    expect(ticked.remaining).toBe(540);
  });

  it("returns the same state when a tick does not change remaining", () => {
    const running = timerReducer(createTimerState(600), { type: "toggle", now: 1000 });
    const ticked = timerReducer(running, { type: "tick", now: 1000 });
    expect(ticked).toBe(running);
  });

  it("pauses with the elapsed time preserved", () => {
    const running = timerReducer(createTimerState(600), { type: "toggle", now: 1000 });
    const paused = timerReducer(running, { type: "toggle", now: 121000 });
    expect(paused.running).toBe(false);
    expect(paused.endAt).toBeNull();
    expect(paused.remaining).toBe(480);
    expect(timerReducer(paused, { type: "tick", now: 999999 })).toBe(paused);
  });

  it("finishes at zero and restarts from the full duration", () => {
    const running = timerReducer(createTimerState(60), { type: "toggle", now: 1000 });
    const finished = timerReducer(running, { type: "tick", now: 61000 });
    expect(finished).toMatchObject({ remaining: 0, running: false, endAt: null, finished: true });
    const restarted = timerReducer(finished, { type: "toggle", now: 70000 });
    expect(restarted.running).toBe(true);
    expect(restarted.finished).toBe(false);
    expect(restarted.remaining).toBe(60);
    expect(restarted.endAt).toBe(130000);
  });

  it("resets and updates duration only while paused", () => {
    let state = createTimerState(300);
    state = timerReducer(state, { type: "setDuration", seconds: 90 });
    expect(state).toMatchObject({ duration: 90, remaining: 90 });
    state = timerReducer(state, { type: "toggle", now: 1000 });
    const ignored = timerReducer(state, { type: "setDuration", seconds: 30 });
    expect(ignored).toBe(state);
    const paused = timerReducer(state, { type: "toggle", now: 11000 });
    expect(paused.remaining).toBe(80);
    const reset = timerReducer(paused, { type: "reset" });
    expect(reset).toMatchObject({ duration: 90, remaining: 90, running: false, finished: false });
  });

  it("extends paused and running timers by one minute", () => {
    const paused = timerReducer(createTimerState(600), { type: "setDuration", seconds: 600 });
    const extended = timerReducer(paused, { type: "extend", now: 1000 });
    expect(extended).toMatchObject({ duration: 660, remaining: 660, running: false });
    const running = timerReducer(extended, { type: "toggle", now: 1000 });
    const ticked = timerReducer(running, { type: "tick", now: 61000 });
    expect(ticked.remaining).toBe(600);
    const more = timerReducer(ticked, { type: "extend", now: 61000 });
    expect(more.duration).toBe(720);
    expect(more.remaining).toBe(660);
    expect(more.endAt).toBe(661000 + 60000);
  });

  it("turns +1 min at zero into a fresh one-minute timer", () => {
    const running = timerReducer(createTimerState(10), { type: "toggle", now: 1000 });
    const finished = timerReducer(running, { type: "tick", now: 11000 });
    const revived = timerReducer(finished, { type: "extend", now: 12000 });
    expect(revived).toMatchObject({
      duration: 60,
      remaining: 60,
      running: false,
      finished: false,
      endAt: null,
    });
  });

  it("caps extensions at the maximum duration", () => {
    let state = createTimerState(TIMER_MAX_SECONDS - 20);
    state = timerReducer(state, { type: "extend", now: 1000 });
    expect(state.duration).toBe(TIMER_MAX_SECONDS);
    expect(state.remaining).toBe(TIMER_MAX_SECONDS);
    expect(timerReducer(state, { type: "extend", now: 1000 })).toBe(state);
  });
});
