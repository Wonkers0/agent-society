import assert from "node:assert/strict";
import test from "node:test";
import { selectEventLabels, visibleEventBands, worldEvent } from "./world-events.ts";

const row = {
  id: 266708,
  created_at: "2026-12-11T05:16:57.599322Z",
  data: { title: "Spoilage", started_tick: 308, ends_tick: 310 },
};

test("anchors a recorded world event to its own timestamp and converts its tick duration", () => {
  const event = worldEvent(row);
  const start = Date.parse(row.created_at);
  assert.deepEqual(event, { id: row.id, title: "Spoilage", startTick: 308, endTick: 310, start, end: start + 30_000 });
});

test("ignores missing or invalid public event data", () => {
  assert.equal(worldEvent({ ...row, data: null }), null);
  assert.equal(worldEvent({ ...row, created_at: "not a date" }), null);
  assert.equal(worldEvent({ ...row, data: { ...row.data, ends_tick: 308 } }), null);
});

test("clips bands to the chart window and omits offscreen events and zero-length windows", () => {
  const event = worldEvent(row);
  const { start, end } = event;
  assert.deepEqual(visibleEventBands([event], start + 1000, end - 1000), [{ ...event, from: start + 1000, to: end - 1000 }]);
  assert.deepEqual(visibleEventBands([event], end, end + 1000), []);
  assert.deepEqual(visibleEventBands([event], start, start), []);
  assert.deepEqual(visibleEventBands([], start, end), []);
});

const asBand = (id, title, from, to) => ({ ...worldEvent(row), id, title, from, to });
const read = (at, ...values) => ({ at, values });
const labelPositions = (bands, readings, right = 400) => selectEventLabels(bands, readings, (x) => x, 0, right);

test("labels a marked step, not a steady series, and ignores ambiguous intervals", () => {
  const spoilage = asBand(1, "Spoilage", 28, 33);
  const other = asBand(2, "Drought", 50, 57);
  assert.deepEqual([...labelPositions([spoilage, other], [
    read(0, 0.74, 0.2), read(26, 0.7, 0.22), read(35, 0.36, 0.24), read(58, 0.35, 0.26),
  ])], [[1, 30.5]]);
  assert.equal(labelPositions([spoilage, other], [read(0, 0), read(40, 0.07), read(60, 0.12)]).size, 0);
  assert.equal(labelPositions([spoilage, other], [read(26, 0.8), read(58, 0.2)]).size, 0);
  assert.equal(labelPositions([], [read(26, 0.8), read(58, 0.2)]).size, 0);
});

test("fits at most two labels, skipping overlapping or oversized labels in favor of larger steps", () => {
  const bands = [
    asBand(1, "Bumper Harvest", 20, 25), asBand(2, "Spoilage", 50, 55),
    asBand(3, "Drought", 145, 150), asBand(4, "Storm", 250, 255),
    asBand(5, "Plague", 399, 400),
  ];
  const readings = [
    read(0, 0.5), read(30, 0.7), read(60, 0.1), read(160, 0.5), read(260, 0.65), read(400, 0.8),
  ];
  assert.deepEqual([...labelPositions(bands, readings)], [[2, 52.5], [3, 147.5]]);
  assert.deepEqual([...labelPositions([bands[4]], readings)], [[5, 378]]);
  assert.equal(labelPositions([bands[1]], readings, 40).size, 0);
  assert.deepEqual([...labelPositions([bands[0], bands[1]], readings)], [[2, 52.5]]);
});
