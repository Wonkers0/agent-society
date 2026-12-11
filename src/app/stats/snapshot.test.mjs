import assert from "node:assert/strict";
import test from "node:test";
import { createStatsLoader, REFRESH_MS } from "./snapshot.ts";

function setup(cached, load) {
  const tasks = [];
  const loadStats = createStatsLoader(load, (task) => tasks.push(task), {
    get: async () => cached,
    set: async (_key, snapshot) => { cached = snapshot; },
  });
  return { loadStats, tasks };
}

test("blocks only on the first snapshot and shares simultaneous cold reads", async () => {
  let calls = 0;
  const { loadStats, tasks } = setup(null, async () => ({ steps: ++calls }));
  assert.deepEqual(await Promise.all([loadStats(), loadStats()]), [{ steps: 1 }, { steps: 1 }]);
  assert.deepEqual(await loadStats(), { steps: 1 });
  assert.equal(calls, 1);
  assert.equal(tasks.length, 0);
});

test("returns real stats immediately while refreshing a stale snapshot", async () => {
  let calls = 0;
  const cached = { at: Date.now() - REFRESH_MS, stats: { steps: 5 } };
  const { loadStats, tasks } = setup(cached, async () => ({ steps: 5 + ++calls }));
  assert.deepEqual(await loadStats(), cached.stats);
  assert.deepEqual(await loadStats(), cached.stats);
  assert.equal(calls, 0);
  await Promise.all(tasks.map((task) => task()));
  assert.equal(calls, 1);
  assert.deepEqual(await loadStats(), { steps: 6 });
});

test("retains the stale snapshot and retries after a failed refresh", async () => {
  let calls = 0;
  const cached = { at: Date.now() - REFRESH_MS, stats: { steps: 5 } };
  const { loadStats, tasks } = setup(cached, async () => {
    if (++calls === 1) throw new Error("Database unavailable");
    return { steps: 6 };
  });
  assert.deepEqual(await loadStats(), cached.stats);
  await assert.rejects(tasks.shift()(), /Database unavailable/);
  assert.deepEqual(await loadStats(), cached.stats);
  await tasks.shift()();
  assert.deepEqual(await loadStats(), { steps: 6 });
});
