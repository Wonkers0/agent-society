import assert from "node:assert/strict";
import test from "node:test";
import { createEditionLoader } from "./edition-cache.ts";

const stale = { at: "2026-01-01T00:00:00.000Z", headline: "Previous edition" };

function setup(cached, generate) {
  const tasks = [];
  const load = createEditionLoader(generate, (task) => tasks.push(task), {
    get: async () => cached,
    set: async (_key, edition) => { cached = edition; },
  });
  return { load, tasks };
}

test("returns a fresh edition without scheduling a refresh", async () => {
  const fresh = { at: new Date().toISOString(), headline: "Latest edition" };
  const { load, tasks } = setup(fresh, () => assert.fail("must not generate"));
  assert.equal(await load(), fresh);
  assert.equal(tasks.length, 0);
});

test("serves stale editions immediately and shares an in-flight refresh", async () => {
  const fresh = { at: new Date().toISOString(), headline: "New edition" };
  let generated = 0;
  const { load, tasks } = setup(stale, async () => { generated++; return fresh; });

  assert.equal(await load(), stale);
  assert.equal(await load(), stale);
  assert.equal(generated, 0);
  await Promise.all(tasks.map((task) => task()));
  assert.equal(generated, 1);
  assert.equal(await load(), fresh);
});

test("returns promptly on a cold cache and saves the first edition after render", async () => {
  const fresh = { at: new Date().toISOString(), headline: "First edition" };
  const { load, tasks } = setup(null, async () => fresh);
  assert.equal(await load(), null);
  assert.equal(tasks.length, 1);
  await tasks[0]();
  assert.equal(await load(), fresh);
});

test("keeps the previous edition when generation fails and retries", async () => {
  const fresh = { at: new Date().toISOString(), headline: "New edition" };
  let attempts = 0;
  const { load, tasks } = setup(stale, async () => {
    if (++attempts === 1) throw new Error("database unavailable");
    return fresh;
  });
  assert.equal(await load(), stale);
  await assert.rejects(tasks[0](), /database unavailable/);
  assert.equal(await load(), stale);
  await tasks[1]();
  assert.equal(await load(), fresh);
});
