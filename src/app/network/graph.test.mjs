import assert from "node:assert/strict";
import test from "node:test";
import { aggregate, defaultFilter, filterGraph, huntInteractions, layout } from "./graph.ts";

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
  assert.deepEqual(graph.agents.map(({ name }) => name), ["Ada", "Grace"]);
  assert.deepEqual(graph.edges, [
    { from: 1, to: 2, kind: "dm", count: 2 },
    { from: 1, to: 2, kind: "purchase", count: 1 },
    { from: 1, to: 2, kind: "reply", count: 1 },
  ]);
  const map = layout(graph);
  assert.deepEqual([...map.activity.entries()], [[1, 4], [2, 4]]);
  assert.equal(graph.agentCount - graph.agents.length, 1);
  assert.ok(!map.positions.has(3));
  assert.equal(map.positions.size, 2);
});

test("connects every pair of members within each sampled hunt, not just the opener", () => {
  const hunts = [[3, 1, 2, 2], [7], [2, 1]].map((ids) => ({
    members: ids.map((agent_id) => ({ agent_id })),
  }));
  const agents = [1, 2, 3, 7].map((id) => ({ id, name: "Ada" }));
  const interactions = huntInteractions(hunts, 500);
  const graph = aggregate(agents, [
    ...interactions,
    { from: 3, to: 2, kind: "ingredientGift" },
    { from: 2, to: 3, kind: "offer" },
  ]);
  assert.deepEqual(graph.edges, [
    { from: 1, to: 2, kind: "hunt", count: 2 },
    { from: 1, to: 3, kind: "hunt", count: 1 },
    { from: 2, to: 3, kind: "hunt", count: 1 },
    { from: 2, to: 3, kind: "ingredientGift", count: 1 },
    { from: 2, to: 3, kind: "offer", count: 1 },
  ]);
  assert.deepEqual(huntInteractions(hunts, 3), interactions.slice(0, 3));
});

test("uses the full agent count without plotting agents absent from the interaction sample", () => {
  const graph = aggregate(
    [{ id: 1000, name: "Ada" }, { id: 1001, name: "Grace" }],
    [{ from: 1000, to: 1001, kind: "dm" }],
    1017,
  );
  assert.equal(graph.agentCount, 1017);
  assert.deepEqual([...layout(graph).positions.keys()], [1000, 1001]);
  assert.equal(layout(graph).height, layout(aggregate([], [], 1017)).height);
});

test("defaults to food and coin gifts and ranks only agents connected by the selected filter", () => {
  const agents = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `Agent${i + 1}` }));
  const graph = aggregate(agents, [
    ...[2, 3, 4, 5, 6, 7, 8].map((to) => ({ from: 1, to, kind: "dm" })),
    { from: 4, to: 5, kind: "gift" },
    { from: 4, to: 6, kind: "gift" },
    { from: 7, to: 8, kind: "ingredientGift" },
  ]);
  const gifts = filterGraph(graph, defaultFilter);
  assert.equal(defaultFilter, "gift");
  assert.equal(gifts.agentCount, 8);
  assert.deepEqual(gifts.agents.map(({ id }) => id), [4, 5, 6]);
  assert.ok(gifts.edges.every(({ kind }) => kind === "gift"));
  assert.equal([...layout(gifts).labeled][0], 4);
  assert.equal([...layout(filterGraph(graph, "dm")).labeled][0], 1);
  assert.equal(filterGraph(graph, "all"), graph);
});

test("lays out 1,000 connected agents and preserves positions when only edge weights change", () => {
  const agents = Array.from({ length: 1000 }, (_, id) => ({ id: id + 1, name: "Ada" }));
  const interactions = agents.slice(1).map(({ id }) => ({ from: id - 1, to: id, kind: "dm" }));
  const initial = layout(aggregate(agents, interactions));
  assert.equal(initial.positions.size, 1000);
  assert.ok(initial.labeled.size > 0 && initial.labeled.size <= 5);
  const labels = [...initial.labeled].map((id) => initial.positions.get(id));
  for (const [i, a] of labels.entries()) {
    assert.ok(labels.slice(i + 1).every((b) => Math.abs(a.y - b.y) >= 20 || Math.abs(a.x - b.x) >= 26));
  }
  assert.ok([...initial.positions.values()].every(({ x, y }) => x > 0 && x < 1000 && y > 0 && y < initial.height));
  const updated = layout(aggregate(agents, [...interactions, interactions[0]]), initial);
  assert.equal(updated.positions, initial.positions);
  assert.equal(updated.activity.get(1), 2);
  const next = layout(aggregate(agents, [...interactions, { from: 1, to: 1000, kind: "reply" }]), updated);
  assert.notEqual(next.positions, updated.positions);
  for (const [id, { x, y }] of next.positions) {
    const prior = updated.positions.get(id);
    assert.ok(Math.abs(x - prior.x) <= 36 && Math.abs(y - prior.y) <= 36);
  }
});
