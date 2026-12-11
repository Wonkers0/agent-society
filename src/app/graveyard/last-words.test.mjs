import assert from "node:assert/strict";
import test from "node:test";
import { lastWords } from "./last-words.ts";

const chirp = { content: "Still foraging.", created_at: "2026-12-11T04:00:00.123455+00:00" };
const dm = { content: "Can you spare a meal?", created_at: "2026-12-11T04:00:00.123456+00:00" };

test("chooses the most recent chirp or DM at database timestamp precision", () => {
  assert.deepEqual(lastWords(chirp, dm), { kind: "dm", content: dm.content });
  assert.deepEqual(lastWords({ ...chirp, created_at: "2026-12-11T04:00:01+00:00" }, dm), {
    kind: "chirp", content: chirp.content,
  });
  assert.deepEqual(lastWords({ ...chirp, created_at: dm.created_at }, dm), { kind: "chirp", content: chirp.content });
});

test("uses whichever message exists or omits the quote when neither exists", () => {
  assert.deepEqual(lastWords(chirp), { kind: "chirp", content: chirp.content });
  assert.deepEqual(lastWords(undefined, dm), { kind: "dm", content: dm.content });
  assert.equal(lastWords(), null);
});
