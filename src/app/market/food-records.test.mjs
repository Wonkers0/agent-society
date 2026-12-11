import assert from "node:assert/strict";
import test from "node:test";
import { foodRecord } from "./food-records.ts";

const event = { id: 1, agent_id: 7, target_id: 9, text: null, created_at: "2026-12-11T03:40:00Z" };

test("cooking uses the recipe without repeating the agent's stored name", () => {
  assert.deepEqual(foodRecord("cook", { ...event, text: "Marin Oldname cooked 1 food from grain and fish." }), {
    id: 1, at: event.created_at, from: 7, to: null, detail: "1 meal · grain + fish",
  });
});

test("only recorded ingredient gifts appear as ingredient transfers", () => {
  assert.equal(foodRecord("gift", event), null);
  assert.equal(foodRecord("gift", { ...event, data: { item: "food", qty: 2 } }), null);
  assert.equal(foodRecord("gift", { ...event, data: { item: "fruit", qty: 2 } }).detail, "2 fruit");
});

test("settled offers preserve the offer's direction and exclude old food order fills", () => {
  assert.equal(foodRecord("trade", { ...event, data: { order_id: 41 } }), null);
  const data = { offer_id: 41, from_id: 9, to_id: 7, give_coins: 0, give_food: 2, want_coins: 8, want_food: 0 };
  assert.deepEqual(foodRecord("trade", { ...event, data }), {
    id: 1, at: event.created_at, from: 9, to: 7, detail: "2 food + 0¢ for 0 food + 8¢",
  });
});
