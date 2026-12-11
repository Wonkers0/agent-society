import assert from "node:assert/strict";
import test from "node:test";
import { pollVisible } from "../src/components/poll-visible.ts";

test("polls every eight seconds only while visible and stops on cleanup", async (t) => {
  const doc = Object.assign(new EventTarget(), { hidden: true });
  globalThis.document = doc;
  t.mock.timers.enable({ apis: ["setInterval"] });
  const signals = [];
  let finishFirst;
  const stop = pollVisible(async (signal) => {
    signals.push(signal);
    if (signals.length === 1) await new Promise((resolve) => { finishFirst = resolve; });
  });
  t.after(() => {
    stop();
    delete globalThis.document;
  });

  t.mock.timers.tick(8000);
  assert.equal(signals.length, 0);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(signals.length, 1);
  t.mock.timers.tick(8000);
  assert.equal(signals.length, 1);
  finishFirst();
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(7999);
  assert.equal(signals.length, 1);
  t.mock.timers.tick(1);
  assert.equal(signals.length, 2);

  doc.hidden = true;
  t.mock.timers.tick(8000);
  assert.equal(signals.length, 2);
  stop();
  assert.ok(signals[0].aborted);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(8000);
  assert.equal(signals.length, 2);
});
