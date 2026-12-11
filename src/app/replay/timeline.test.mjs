import assert from "node:assert/strict";
import test from "node:test";
import { PAGE_SIZE, readPages } from "./readPages.ts";
import { CHUNK_MS, FRAME_MS, appendReadings, energyChunks, eventsForFrame, eventWindow, eventWindowBounds, frameWindow, getFrame, streamEnergyHistory } from "./timeline.ts";

const start = 1_000;
const end = start + 2 * FRAME_MS + 500;
const agents = () => [
  { id: 1, name: "Bo", alive: true, energy: 34, diedAt: null, readings: [[100, 42]] },
  { id: 2, name: "Willa", alive: false, energy: 0, diedAt: start + 2 * FRAME_MS, readings: [] },
];
const replay = { start, end, agents: agents() };

test("replays the starting state, recorded energy and death, then uses the current snapshot", () => {
  const snapshots = [0, 1, 2, 3].map((frame) => getFrame(replay, frame));
  assert.deepEqual(snapshots.map((frame) => frame.alive), [2, 2, 1, 1]);
  assert.deepEqual(snapshots.map((frame) => frame.agents.map((agent) => agent.energy)), [[70, 70], [42, 70], [42, 0], [34, 0]]);
  assert.equal(snapshots[3].at, end);
});

test("frame event windows tile the run without overlap", () => {
  assert.deepEqual([0, 1, 2, 3].map((frame) => frameWindow(replay, frame)), [
    [start - FRAME_MS, start], [start, start + FRAME_MS], [start + FRAME_MS, start + 2 * FRAME_MS], [start + 2 * FRAME_MS, end],
  ]);
});

test("prefetch windows cover consecutive playback frames, including the first events and partial final frame", () => {
  const end = start + 7 * FRAME_MS + 500;
  const data = { ...replay, end };
  assert.equal(eventWindow(0), 0);
  assert.equal(eventWindow(5), 0);
  assert.equal(eventWindow(6), 1);
  assert.deepEqual(eventWindowBounds(data, 0), [start - FRAME_MS, start + 5 * FRAME_MS]);
  assert.deepEqual(eventWindowBounds(data, 1), [start + 5 * FRAME_MS, end]);
  const events = [start, start + 100, start + 5 * FRAME_MS, start + 5 * FRAME_MS + 1, end].map((at) => ({ at }));
  assert.deepEqual(eventsForFrame(data, 0, events), [events[0]]);
  assert.deepEqual(eventsForFrame(data, 1, events), [events[1]]);
  assert.deepEqual(eventsForFrame(data, 5, events), [events[2]]);
  assert.deepEqual(eventsForFrame(data, 6, events), [events[3]]);
  assert.deepEqual(eventsForFrame(data, 8, events), [events[4]]);
});

test("appends chunked readings as energy changes and hides energy that is not loaded yet", () => {
  const data = { start, end, agents: agents().map((agent) => ({ ...agent, readings: [] })) };
  const byId = new Map(data.agents.map((agent) => [agent.id, agent]));
  appendReadings(data, [[1, start + 200, 42], [1, start + 100, 42], [9, start, 1], [1, start, 70]], byId);
  appendReadings(data, [[1, start + 6_000, 70]], byId);
  assert.deepEqual(data.agents[0].readings, [[100, 42], [6_000, 70]]);
  assert.deepEqual([0, 1, 2, 3].map((frame) => getFrame(data, frame).agents[0].energy), [70, 42, 70, 34]);
  const partial = getFrame(data, 2, start + FRAME_MS);
  assert.equal(partial.known, false);
  assert.deepEqual(partial.agents.map((agent) => agent.energy), [null, 0]);
  assert.equal(getFrame(data, 3, start).agents[0].energy, 34);
  assert.equal(getFrame(data, 1, start + FRAME_MS).agents[0].energy, null);
});

test("splits the run into minute chunks ending at the snapshot", () => {
  assert.deepEqual(energyChunks(0, 2 * CHUNK_MS + 5), [[0, CHUNK_MS], [CHUNK_MS, 2 * CHUNK_MS], [2 * CHUNK_MS, 2 * CHUNK_MS + 5]]);
  assert.deepEqual(energyChunks(7, 7), []);
});

test("recovers a failed minute with smaller requests before applying later readings", async () => {
  const end = 3 * CHUNK_MS;
  const progress = [];
  const read = async (from, to) => {
    if (from === CHUNK_MS && to - from === CHUNK_MS) throw new Error("Timed out");
    return [[1, from, 42]];
  };
  for await (const chunk of streamEnergyHistory(0, end, read, new AbortController().signal)) {
    progress.push([chunk.readings[0][1], chunk.to]);
  }
  assert.deepEqual(progress, [[0, 60_000], [60_000, 90_000], [90_000, 120_000], [120_000, 180_000]]);
});

test("stops coverage at the first unavailable range instead of applying readings across a gap", async () => {
  const progress = [];
  const read = async (from, to) => {
    if (from < 90_000 && to > 75_000) throw new Error("Unavailable");
    return [];
  };
  await assert.rejects(async () => {
    for await (const { to } of streamEnergyHistory(0, 3 * CHUNK_MS, read, new AbortController().signal)) {
      progress.push(to);
    }
  }, /Unavailable/);
  assert.deepEqual(progress, [60_000, 75_000]);
});

test("reads every page past the API row cap", async () => {
  const source = Array.from({ length: 1_001 }, (_, i) => ({ id: 2 * i + 1 }));
  const rows = [];
  const cursors = [];
  await readPages(async (after) => {
    cursors.push(after);
    return { data: source.filter((row) => row.id > after).slice(0, PAGE_SIZE), error: null };
  }, (row) => rows.push(row));
  assert.deepEqual(cursors, [0, 999, 1999]);
  assert.equal(rows.length, 1_001);
});
