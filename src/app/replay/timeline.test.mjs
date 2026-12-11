import assert from "node:assert/strict";
import test from "node:test";
import { FRAME_MS, getFrame } from "./timeline.ts";

const start = 1_000;
const end = start + 2 * FRAME_MS + 500;
const replay = {
  start,
  end,
  agents: [
    { id: 1, name: "Bo", alive: true, energy: 34, diedAt: null, readings: [{ at: start + 100, energy: 42 }] },
    { id: 2, name: "Willa", alive: false, energy: 0, diedAt: start + 2 * FRAME_MS, readings: [] },
  ],
  events: [
    { id: 1, at: start + FRAME_MS, kind: "work", text: "Bo worked a shift for 5 coins." },
    { id: 2, at: start + 2 * FRAME_MS, kind: "death", text: "Willa starved." },
    { id: 3, at: end, kind: "eat", text: "Bo ate a meal." },
  ],
};

test("replays the starting state, recorded energy and death, then uses the current snapshot", () => {
  const snapshots = [0, 1, 2, 3].map((frame) => getFrame(replay, frame));
  assert.deepEqual(snapshots.map((frame) => frame.alive), [2, 2, 1, 1]);
  assert.deepEqual(snapshots.map((frame) => frame.agents.map((agent) => agent.energy)), [[70, 70], [42, 70], [42, 0], [34, 0]]);
  assert.equal(snapshots[3].at, end);
});

test("includes events exactly once, even at frame boundaries", () => {
  assert.deepEqual([0, 1, 2, 3].map((frame) => getFrame(replay, frame).events.map((event) => event.id)), [[], [1], [2], [3]]);
});
