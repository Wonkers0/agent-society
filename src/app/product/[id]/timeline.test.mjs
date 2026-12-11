import assert from "node:assert/strict";
import test from "node:test";
import { productStory, productTimeline } from "./timeline.ts";

const at = (ms) => `2026-12-11T03:39:39.${String(ms).padStart(3, "0")}Z`;
const entry = (key, kind, ms, fields) => ({ key, kind, at: at(ms), ...fields });
const sale = { units: 2, buyers: 2, sinceBuild: 30 };

test("keeps stock failures with the relevant sellout across restocks", () => {
  const rows = productStory([
    entry("build", "build", 10),
    entry("early", "failed", 11, { reason: "not_enough_stock: 0 left" }),
    entry("short", "failed", 13, { reason: "not_enough_stock: 1 left" }),
    entry("first sale", "buy", 40, { soldOut: sale }),
    entry("coins", "failed", 45, { reason: "not_enough_coins: have 0" }),
    entry("out", "failed", 50, { reason: "not_enough_stock: 0 left" }),
    entry("restock", "restock", 55),
    entry("short again", "failed", 60, { reason: "not_enough_stock: 1 left" }),
    entry("second sale", "buy", 75, { soldOut: sale }),
    entry("out again", "failed", 80, { reason: "not_enough_stock: 0 left" }),
  ], []);

  assert.deepEqual(rows.map(({ entry }) => entry.key), ["build", "early", "first sale", "coins", "restock", "second sale"]);
  assert.deepEqual(rows[2].stockFailures.map(({ key }) => key), ["short", "out"]);
  assert.deepEqual(rows[5].stockFailures.map(({ key }) => key), ["short again", "out again"]);
});

test("adds food order fills but not other trades and preserves the failed buy's recorded time", () => {
  const product = { id: 10, maker_id: 81, name: "Lupe's Hearth" };
  const events = [
    { id: 1, kind: "build", agent_id: 81, text: 'Lupe built 2 × "Lupe\'s Hearth" (shelter) to sell at 10 coins.', created_at: at(10) },
    { id: 2, kind: "purchase", agent_id: 240, target_id: 81, text: 'Elif bought 2 × "Lupe\'s Hearth" from Lupe for 20 coins.', created_at: at(40) },
  ];
  const traces = [{ id: 42, agent_id: 192, created_at: at(60), steps: [
    { tool: "buy", args: { product_id: 10 }, result: { ok: false, error: "not_enough_stock: 0 left" } },
  ] }];
  const fill = "Elif filled Bao's order 1: 1 food for 10 coins.";
  const trades = [
    { id: 3, kind: "trade", text: fill, created_at: at(50) },
    { id: 4, kind: "trade", text: "Elif traded with Bao.", created_at: at(55) },
  ];
  const rows = productStory(productTimeline(product, events, traces), trades);

  assert.deepEqual(rows.map(({ entry }) => entry.kind), ["build", "buy", "fill"]);
  assert.equal(rows[1].entry.sinceLast, 30);
  assert.equal(rows[1].stockFailures[0].at, at(60));
  assert.equal(rows[2].entry.text, fill);
});

test("tracks the listing price for builds and restocks that report tool quality", () => {
  const product = { id: 7, maker_id: 81, name: "Lars grain" };
  const events = [
    { id: 1, kind: "build", agent_id: 81, text: 'Lars built 2 × "Lars grain" (tool, quality 3/3) to sell at 120 coins.', created_at: at(10) },
    { id: 2, kind: "build", agent_id: 81, text: 'Lars built 3 × "Lars grain" (tool, quality 3/3) to sell at 240 coins.', created_at: at(20) },
  ];
  assert.deepEqual(productTimeline(product, events, []).map(({ kind, price }) => [kind, price]), [["build", 120], ["restock", 240]]);
});
