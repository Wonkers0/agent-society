import assert from "node:assert/strict";
import test from "node:test";
import { ingredientTransfer, summarizeHunts } from "./market.ts";

test("reads ingredient gifts but not plain gifts or invalid amounts", () => {
  assert.deepEqual(ingredientTransfer({ item: "fish", qty: 2 }), { item: "fish", qty: 2 });
  for (const data of [null, {}, { item: "food", qty: 2 }, { item: "grain", qty: 0 }, { item: "fruit", qty: "2" }]) {
    assert.equal(ingredientTransfer(data), null);
  }
});

test("counts each hunt once and distinguishes pending from failed hunts", () => {
  assert.deepEqual(summarizeHunts([{ status: "open" }, { status: "succeeded" }, { status: "failed" }]), {
    opened: 3,
    succeeded: 1,
    failed: 1,
  });
});
