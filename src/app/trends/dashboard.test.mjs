import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { PassThrough, Readable } from "node:stream";
import test from "node:test";
import { createElement } from "react";
import { renderToPipeableStream } from "react-dom/server";
import ts from "typescript";

const dashboard = new URL("./StatsDashboard.tsx", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(context.parentURL === dashboard && ["./metrics", "./world-events"].includes(specifier) ? `${specifier}.ts` : specifier, context);
  },
  load(url, context, nextLoad) {
    if (url !== dashboard) return nextLoad(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      fileName: "StatsDashboard.tsx",
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});
const { default: StatsDashboard } = await import(dashboard);
hooks.deregister();

const captured_at = "2026-12-11T04:00:00Z";
const initial = {
  runStartedAt: captured_at, foodMode: "meals", history: [],
  current: { captured_at, agents_alive: 1, total_coins: 2, top_10_share: 1, gini: 0, food_supply: 3 },
};

function render(props) {
  const output = new PassThrough();
  const stream = renderToPipeableStream(createElement(StatsDashboard, props), {
    onShellReady: () => stream.pipe(output),
    onError: (error) => output.destroy(error),
  });
  return Readable.toWeb(output);
}

test("streams the main Trends charts before activity data is ready", { timeout: 5000 }, async (t) => {
  const { promise: initialActivity, resolve } = Promise.withResolvers();
  t.after(() => resolve([]));
  const stream = render({ initial, initialActivity });
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let html = "";
  while (!html.includes("Food supply")) {
    const { done, value } = await reader.read();
    assert.equal(done, false);
    html += decoder.decode(value, { stream: true });
  }
  assert.match(html, /Agents alive/);
  assert.doesNotMatch(html, /Meals cooked/);

  resolve([{ captured_at, hunts_succeeded: 0, hunts_failed: 0, meals_cooked: 1, gifts: 0, trades: 0, ingredients_given: 0 }]);
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    html += decoder.decode(chunk.value, { stream: true });
  }
  assert.match(html, /Meals cooked/);
});

test("empty activity does not hide the main charts", async () => {
  const stream = render({ initial, initialActivity: Promise.resolve([]) });
  const html = await new Response(stream).text();
  assert.match(html, /Food supply/);
  assert.doesNotMatch(html, /Meals cooked/);
});

test("unavailable initial readings still render the polling retry state", async () => {
  const stream = render({ initial: null, initialActivity: null });
  const html = await new Response(stream).text();
  assert.match(html, /Stats unavailable · retrying/);
  assert.doesNotMatch(html, /<figure/);
});

test("world event bands render on both core and activity charts without blocking the core chart HTML", { timeout: 5000 }, async (t) => {
  const { promise: initialEvents, resolve } = Promise.withResolvers();
  t.after(() => resolve([]));
  const history = [{ ...initial.current, food_supply: 5754 }];
  const end = "2026-12-11T04:01:00Z";
  const activity = { captured_at, hunts_succeeded: 0, hunts_failed: 0, meals_cooked: 1, gifts: 0, trades: 0, ingredients_given: 0 };
  const stream = render({
    initial: { ...initial, history, current: { ...initial.current, captured_at: end, food_supply: 2823 } },
    initialActivity: Promise.resolve([activity, { ...activity, captured_at: end }]),
    initialEvents,
  });
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let html = "";
  while (!html.includes("Food supply over time")) {
    const { done, value } = await reader.read();
    assert.equal(done, false);
    html += decoder.decode(value, { stream: true });
  }
  assert.doesNotMatch(html, /Spoilage/);
  const start = Date.parse(captured_at) + 15_000;
  resolve([{ id: 1, title: "Spoilage", startTick: 308, endTick: 310, start, end: start + 30_000 }]);
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    html += decoder.decode(chunk.value, { stream: true });
  }
  assert.equal([...html.matchAll(/<title>Spoilage · ticks 308–310<\/title>/g)].length, 5);
  assert.match(html, /<rect x="153" y="13" width="200" height="116"/);
  assert.match(html, />Spoilage<\/text>/);
  assert.equal([...html.matchAll(/>Spoilage<\/text>/g)].length, 1);
  assert.equal([...html.matchAll(/role="button" tabindex="0" aria-label="Spoilage · ticks 308–310"/g)].length, 5);
});
