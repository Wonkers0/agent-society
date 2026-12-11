import assert from "node:assert/strict";
import { test } from "node:test";
import { chartPoints, measure } from "./metrics.ts";

test("measures circulating balances, concentration, and available food", () => {
  const agents = Array.from({ length: 11 }, (_, i) => ({ coins: i === 0 ? 90 : 1, food: 2 }));
  const stats = measure(agents, 12, [{ qty: 2 }, { qty: 4 }]);
  assert.equal(stats.agents_alive, 11);
  assert.equal(stats.total_coins, 100);
  assert.equal(stats.top_10_share, 0.91);
  assert.equal(stats.gini, 890 / 1100);
  assert.equal(stats.food_supply, 40);
});

test("handles empty and equal distributions", () => {
  assert.deepEqual(measure([], 12, []), {
    agents_alive: 0, total_coins: 0, top_10_share: 0, gini: 0, food_supply: 12,
  });
  assert.equal(measure([{ coins: 3, food: 0 }, { coins: 3, food: 0 }], 0, []).gini, 0);
  assert.equal(measure([{ coins: 0, food: 0 }], 0, []).top_10_share, 0);
});

const point = (captured_at) => ({ captured_at, ...measure([], 0, []) });
const runStartedAt = "2026-12-11T03:00:00Z";
const first = point(runStartedAt);
const second = point("2026-12-11T03:00:20Z");
const third = point("2026-12-11T03:00:40Z");
const previous = { runStartedAt, points: [first] };

test("keeps live observations for the same run only", () => {
  assert.deepEqual(chartPoints({ runStartedAt, history: [], current: second }, previous), [first, second]);
  assert.deepEqual(chartPoints({ runStartedAt: second.captured_at, history: [], current: second }, previous), [second]);
});

test("shared snapshots replace visit history, sort by time, and deduplicate", () => {
  const duplicate = point("2026-12-11T03:00:40+00:00");
  assert.deepEqual(chartPoints({ runStartedAt, history: [duplicate, second], current: third }, previous), [second, third]);
});
