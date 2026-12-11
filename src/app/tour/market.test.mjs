import assert from "node:assert/strict";
import test from "node:test";
import { summarizeHunts } from "./market.ts";

test("counts each hunt once and distinguishes pending from failed hunts", () => {
  assert.deepEqual(summarizeHunts([{ status: "open" }, { status: "succeeded" }, { status: "failed" }]), {
    opened: 3,
    succeeded: 1,
    failed: 1,
  });
});
