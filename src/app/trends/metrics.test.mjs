import assert from "node:assert/strict";
import { test } from "node:test";
import { activityPoints, chartPoints, measure } from "./metrics.ts";

test("measures circulating balances, concentration, and available food", () => {
  const agents = Array.from({ length: 11 }, (_, i) => ({ coins: i === 0 ? 90 : 1, food: 2 }));
  const stats = measure(agents, { commonsStock: 12, foodForSale: [{ qty: 2 }, { qty: 4 }] });
  assert.equal(stats.agents_alive, 11);
  assert.equal(stats.total_coins, 100);
  assert.equal(stats.top_10_share, 0.91);
  assert.equal(stats.gini, 890 / 1100);
  assert.equal(stats.food_supply, 40);
});

test("handles empty and equal distributions", () => {
  assert.deepEqual(measure([], { commonsStock: 12, foodForSale: [] }), {
    agents_alive: 0, total_coins: 0, top_10_share: 0, gini: 0, food_supply: 12,
  });
  assert.equal(measure([{ coins: 3, food: 0 }, { coins: 3, food: 0 }]).gini, 0);
  assert.equal(measure([{ coins: 0, food: 0 }]).top_10_share, 0);
});

test("food supply matches the snapshot writer's whole meal equivalents", () => {
  assert.equal(measure([{ coins: 1, food: 3, grain: 3 }, { coins: 1, food: 1, fish: 1, fruit: 1 }]).food_supply, 6);
});

const point = (captured_at) => ({ captured_at, ...measure([]) });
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

test("buckets only current-run events, counting each closed hunt once", () => {
  const event = (kind, second, data = null) => ({
    kind, created_at: new Date(Date.parse(runStartedAt) + second * 1000).toISOString(), data,
  });
  const points = activityPoints([
    event("cook", -1),
    event("hunt", 1, { hunt_id: 1 }),
    event("hunt", 40, { hunt_id: 1, succeeded: true }),
    event("hunt", 40, { hunt_id: 1, succeeded: true }),
    event("cook", 50),
    event("hunt", 70, { hunt_id: 2, succeeded: false }),
    event("gift", 75, { coins: 2 }),
    event("gift", 76, { item: "fish", qty: 3 }),
    event("trade", 80, { order_id: 12 }),
    event("trade", 81, { offer_id: 1 }),
    event("cook", 100),
  ], runStartedAt, Date.parse(runStartedAt) + 90_000);
  assert.equal(points.length, 3);
  assert.equal(points[0].hunts_succeeded, 0);
  assert.equal(points[1].hunts_succeeded, 1);
  assert.equal(points[1].hunts_failed, 0);
  assert.deepEqual(points[2], {
    captured_at: "2026-12-11T03:01:30.000Z",
    hunts_succeeded: 1, hunts_failed: 1, meals_cooked: 1, gifts: 2, trades: 1, ingredients_given: 3,
  });
});
