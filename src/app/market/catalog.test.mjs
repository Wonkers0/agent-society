import assert from "node:assert/strict";
import test from "node:test";
import { defaultSort, emptyHistory, pageSize, sortCatalog } from "./catalog.ts";

test("defaults to the forty products with the most distinct buyers", () => {
  const products = Array.from({ length: 41 }, (_, i) => ({ id: String(i + 1), name: "Aaliyah", buyerCount: i }));
  const sorted = sortCatalog(products, defaultSort, null);
  assert.equal(sorted.slice(0, pageSize).length, 40);
  assert.equal(sorted[0].buyerCount, 40);
  assert.equal(sorted[pageSize - 1].buyerCount, 1);
  assert.equal(sorted[pageSize].buyerCount, 0);
});

test("the first catalog page can show real prices and stock without history", () => {
  const products = Array.from({ length: pageSize + 1 }, (_, i) => ({
    id: String(i + 1), name: "Tools", price: i + 1, stock: 5,
  }));
  const sorted = sortCatalog(products, { key: "price", ascending: false }, null);
  assert.equal(sorted.slice(0, pageSize)[0].price, pageSize + 1);
  assert.equal(sorted[pageSize].price, 1);
  assert.equal(products[0].price, 1);
});

test("historical sorting joins details by product ID and puts unrecorded prices last", () => {
  const products = [{ id: "1", name: "A" }, { id: "2", name: "B" }, { id: "3", name: "C" }];
  const details = {
    3: { ...emptyHistory, failedBuys: 3, history: [{ price: 20 }] },
    1: { ...emptyHistory, failedBuys: 1, history: [{ price: 10 }] },
  };
  assert.deepEqual(sortCatalog(products, { key: "history", ascending: true }, details).map((p) => p.id), ["1", "3", "2"]);
  assert.deepEqual(sortCatalog(products, { key: "failedBuys", ascending: false }, details).map((p) => p.id), ["3", "1", "2"]);
});
