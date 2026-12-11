import assert from "node:assert/strict";
import test from "node:test";
import { includeLinkedClan, parseClanId } from "./clan-selection.ts";

test("only a single valid clan ID selects a clan", () => {
  assert.equal(parseClanId("27"), 27);
  for (const value of [undefined, ["27", "30"], "", "0", "-1", "1.5", "1e2", "2147483648"]) {
    assert.equal(parseClanId(value), null);
  }
});

test("a linked clan outside this directory page stays available for selection", () => {
  const page = [{ id: 30 }, { id: 29 }];
  const linked = { id: 3 };
  assert.deepEqual(includeLinkedClan(page, linked), [linked, ...page]);
  assert.deepEqual(includeLinkedClan(page, { id: 29 }), page);
  assert.deepEqual(includeLinkedClan(page, null), page);
});
