import assert from "node:assert/strict";
import test from "node:test";
import { busiestThread } from "./thread.ts";

const post = (id, reply_to = null, likes = 0) => ({
  id, reply_to, likes, created_at: new Date(id * 1000).toISOString(),
});
const index = (posts) => new Map(posts.map((p) => [p.id, p]));

test("counts nested recent replies toward their older root", () => {
  const oldest = post(1);
  const intermediate = post(2, 1);
  const popular = post(3, null, 30);
  const recent = [post(6, 3), post(5, 2), post(4, 1), popular];
  assert.deepEqual(busiestThread(recent, index([...recent, oldest, intermediate])), {
    root: oldest,
    replies: [recent[1], recent[2]],
  });
});

test("uses the most recently active thread when reply counts are tied", () => {
  const older = post(1, null, 30);
  const newer = post(2);
  const recent = [post(4, 2), post(3, 1), newer, older];
  assert.equal(busiestThread(recent, index(recent)).root, newer);
});

test("falls back to the newest post with no replies, and handles an empty feed", () => {
  const recent = [post(2), post(1)];
  assert.deepEqual(busiestThread(recent, index(recent)), { root: recent[0], replies: [] });
  assert.equal(busiestThread([], new Map()), null);
});
