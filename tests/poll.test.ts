import { describe, expect, it } from "vitest";
import {
  MAX_POLL_OPTIONS,
  createPoll,
  nextOptionId,
  normalizePollState,
  parseStoredPoll,
  pollLeaders,
  pollPercent,
  pollReducer,
  pollTotalVotes,
  serializePoll,
} from "../src/desktop/poll";

describe("poll helpers", () => {
  it("creates a default Yes/No poll with unique ids", () => {
    const poll = createPoll("Lunch?", undefined, 1000);
    expect(poll.question).toBe("Lunch?");
    expect(poll.options.map((o) => o.text)).toEqual(["Yes", "No"]);
    expect(poll.options.map((o) => o.votes)).toEqual([0, 0]);
    expect(new Set(poll.options.map((o) => o.id)).size).toBe(2);
    expect(poll.showResults).toBe(true);
  });

  it("falls back to Yes/No for fewer than two options and caps at 10", () => {
    expect(createPoll("", ["Only"], 5).options.map((o) => o.text)).toEqual(["Yes", "No"]);
    const many = Array.from({ length: 15 }, (_, i) => `Option ${i + 1}`);
    expect(createPoll("", many, 5).options).toHaveLength(MAX_POLL_OPTIONS);
  });

  it("generates unique option ids for the same timestamp", () => {
    const existing = [{ id: "opt-1000" }, { id: "opt-1000-1" }];
    expect(nextOptionId(existing, 1000)).toBe("opt-1000-2");
    expect(nextOptionId([], 1000)).toBe("opt-1000");
  });

  it("totals, percents and leaders", () => {
    const options = [
      { id: "a", text: "A", votes: 3 },
      { id: "b", text: "B", votes: 1 },
      { id: "c", text: "C", votes: 0 },
    ];
    expect(pollTotalVotes(options)).toBe(4);
    expect(pollPercent(3, 4)).toBe(75);
    expect(pollPercent(1, 3)).toBeCloseTo(33.333, 2);
    expect(pollPercent(1, 0)).toBe(0);
    expect(pollLeaders(options)).toEqual(["a"]);
    expect(
      pollLeaders([
        { id: "a", text: "A", votes: 2 },
        { id: "b", text: "B", votes: 2 },
        { id: "c", text: "C", votes: 0 },
      ]),
    ).toEqual(["a", "b"]);
    expect(pollLeaders(options.map((o) => ({ ...o, votes: 0 })))).toEqual([]);
  });

  it("serializes and restores a poll", () => {
    let poll = createPoll("Question", ["A", "B"], 1000);
    poll = pollReducer(poll, { type: "vote", id: poll.options[0].id, delta: 1 });
    poll = pollReducer(poll, { type: "toggleResults" });
    const restored = parseStoredPoll(serializePoll(poll));
    expect(restored).toEqual(poll);
    expect(parseStoredPoll(null)).toBeNull();
    expect(parseStoredPoll("bad json")).toBeNull();
  });

  it("normalizes stored polls and rejects unusable data", () => {
    expect(
      normalizePollState({
        options: [
          { id: "a", text: "A", votes: -4 },
          { id: "b", text: "B", votes: 2.9 },
          { id: "a", text: "dup", votes: 9 },
          { id: "c", text: 5, votes: "3" },
        ],
      }),
    ).toEqual({
      question: "",
      options: [
        { id: "a", text: "A", votes: 0 },
        { id: "b", text: "B", votes: 2 },
        { id: "c", text: "", votes: 0 },
      ],
      showResults: true,
    });
    expect(
      normalizePollState({ options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], showResults: false })
        ?.showResults,
    ).toBe(false);
    expect(normalizePollState({ options: [{ id: "a", text: "A", votes: 1 }] })).toBeNull();
    expect(normalizePollState(null)).toBeNull();
    expect(normalizePollState({ options: "nope" })).toBeNull();
  });
});

describe("poll reducer", () => {
  it("sets question, edits options and toggles results", () => {
    let poll = createPoll("", ["A", "B"], 100);
    poll = pollReducer(poll, { type: "setQuestion", question: "Best?" });
    expect(poll.question).toBe("Best?");
    expect(pollReducer(poll, { type: "setQuestion", question: "Best?" })).toBe(poll);
    const id = poll.options[0].id;
    poll = pollReducer(poll, { type: "updateOption", id, text: "Alpha" });
    expect(poll.options[0].text).toBe("Alpha");
    expect(pollReducer(poll, { type: "updateOption", id, text: "Alpha" })).toBe(poll);
    const hidden = pollReducer(poll, { type: "toggleResults" });
    expect(hidden.showResults).toBe(false);
  });

  it("adds options up to the maximum and rejects duplicate ids", () => {
    let poll = createPoll("", ["A", "B"], 100);
    poll = pollReducer(poll, { type: "addOption", id: "new-1" });
    expect(poll.options).toHaveLength(3);
    expect(poll.options[2]).toEqual({ id: "new-1", text: "", votes: 0 });
    expect(pollReducer(poll, { type: "addOption", id: "new-1" })).toBe(poll);
    for (let i = 0; i < 20; i += 1) {
      poll = pollReducer(poll, { type: "addOption", id: `x-${i}` });
    }
    expect(poll.options).toHaveLength(MAX_POLL_OPTIONS);
  });

  it("removes options but never drops below two", () => {
    let poll = createPoll("", ["A", "B", "C"], 100);
    poll = pollReducer(poll, { type: "removeOption", id: poll.options[2].id });
    expect(poll.options.map((o) => o.text)).toEqual(["A", "B"]);
    expect(pollReducer(poll, { type: "removeOption", id: poll.options[0].id })).toBe(poll);
    expect(pollReducer(poll, { type: "removeOption", id: "missing" })).toBe(poll);
  });

  it("tallies multiple votes and clamps decrements at zero", () => {
    let poll = createPoll("", ["A", "B"], 100);
    const id = poll.options[0].id;
    for (let i = 0; i < 3; i += 1) {
      poll = pollReducer(poll, { type: "vote", id, delta: 1 });
    }
    expect(poll.options[0].votes).toBe(3);
    poll = pollReducer(poll, { type: "vote", id, delta: -1 });
    expect(poll.options[0].votes).toBe(2);
    poll = pollReducer(poll, { type: "vote", id, delta: -1 });
    poll = pollReducer(poll, { type: "vote", id, delta: -1 });
    expect(poll.options[0].votes).toBe(0);
    expect(pollReducer(poll, { type: "vote", id, delta: -1 })).toBe(poll);
    expect(pollReducer(poll, { type: "vote", id: "missing", delta: 1 })).toBe(poll);
  });

  it("resets all votes while keeping question and options", () => {
    let poll = createPoll("Keep", ["A", "B"], 100);
    poll = pollReducer(poll, { type: "vote", id: poll.options[0].id, delta: 1 });
    poll = pollReducer(poll, { type: "vote", id: poll.options[1].id, delta: 1 });
    const reset = pollReducer(poll, { type: "resetVotes" });
    expect(reset.question).toBe("Keep");
    expect(reset.options.map((o) => o.text)).toEqual(["A", "B"]);
    expect(reset.options.map((o) => o.votes)).toEqual([0, 0]);
    expect(pollReducer(reset, { type: "resetVotes" })).toBe(reset);
  });
});
