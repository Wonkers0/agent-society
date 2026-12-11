import assert from "node:assert/strict";
import test from "node:test";
import { PAGE_SIZE, readPages } from "./readPages.ts";
import { FRAME_MS, compactReadings, getFrame } from "./timeline.ts";

const start = 1_000;
const end = start + 2 * FRAME_MS + 500;
const replay = {
  start,
  end,
  agents: [
    { id: 1, name: "Bo", alive: true, energy: 34, diedAt: null, readings: [[100, 42]] },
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

test("compacts sorted energy steps without changing frame energy", () => {
  const readings = compactReadings([[start + 200, 42], [start + 100, 42], [start, 70], [start + 6_000, 70]], start);
  assert.deepEqual(readings, [[100, 42], [6_000, 70]]);
  const data = { ...replay, agents: [{ ...replay.agents[0], readings }] };
  assert.deepEqual([0, 1, 2, 3].map((frame) => getFrame(data, frame).agents[0].energy), [70, 42, 70, 34]);
});

test("includes agents after the API row cap in historical and live counts", async () => {
  const source = Array.from({ length: 1_001 }, (_, i) => ({
    ...replay.agents[0],
    id: 2 * i + 1,
    alive: i !== 1_000,
    diedAt: i === 1_000 ? start + FRAME_MS : null,
  }));
  const agents = [];
  const cursors = [];
  await readPages(async (after) => {
    cursors.push(after);
    return { data: source.filter((row) => row.id > after).slice(0, PAGE_SIZE), error: null };
  }, (row) => agents.push(row));
  assert.deepEqual(cursors, [0, 999, 1999]);
  const data = { ...replay, agents };
  assert.equal(getFrame(data, 0).alive, 1_001);
  assert.equal(getFrame(data, 1).alive, 1_000);
  assert.equal(getFrame(data, 3).agents.length, 1_001);
  assert.equal(getFrame(data, 3).alive, 1_000);
});
