import assert from "node:assert/strict";
import test from "node:test";
import { aggregate, layout } from "./graph.ts";

test("counts connections in both directions separately by type, without self or missing-agent links", () => {
  const graph = aggregate(
    [{ id: 1, name: "Ada Lovelace" }, { id: 2, name: "Grace Hopper" }, { id: 3, name: "Edsger" }],
    [
      { from: 2, to: 1, kind: "dm" },
      { from: 1, to: 2, kind: "dm" },
      { from: 2, to: 1, kind: "reply" },
      { from: 2, to: 2, kind: "trade" },
      { from: 1, to: 4, kind: "gift" },
      { from: 1, to: 2, kind: "purchase" },
    ],
  );
  assert.deepEqual(graph.agents.map(({ name }) => name), ["Ada", "Grace", "Edsger"]);
  assert.deepEqual(graph.edges, [
    { from: 1, to: 2, kind: "dm", count: 2 },
    { from: 1, to: 2, kind: "purchase", count: 1 },
    { from: 1, to: 2, kind: "reply", count: 1 },
  ]);
  const map = layout(graph);
  assert.deepEqual([...map.activity.entries()], [[1, 4], [2, 4]]);
  assert.equal(map.idleCount, 1);
  assert.ok(map.positions.get(3).y > map.idleTop);
  assert.equal(map.positions.size, 3);
});
