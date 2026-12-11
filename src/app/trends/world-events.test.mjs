import assert from "node:assert/strict";
import test from "node:test";
import { visibleEventBands, worldEvent } from "./world-events.ts";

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
