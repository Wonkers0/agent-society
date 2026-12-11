import assert from "node:assert/strict";
import test from "node:test";
import { eventToast, soldOutToast } from "../src/components/live-event-toast.ts";

const event = (kind, text) => ({ id: 3, agent_id: 7, target_id: 12, kind, text });

test("death and refused offers link to the acting agent and use first names", () => {
  assert.deepEqual(eventToast(event("death", "Ada Reed starved (tick 15).")), {
    key: "event-3", agentId: 7, kind: "Death", text: "Ada died.",
  });
  assert.deepEqual(eventToast(event("reject", "Ada Reed rejected Jon Ito's offer.")), {
    key: "event-3", agentId: 7, kind: "Offer refused", text: "Ada refused Jon's offer.",
  });
  assert.equal(eventToast(event("reject", "Deal between Ada and Jon fell through: someone could not pay.")), undefined);
});

test("only trades and gifts meeting the amount threshold qualify", () => {
  assert.equal(eventToast(event("gift", "Ada gave Jon 4 food and 39 coins.")), undefined);
  assert.equal(eventToast(event("gift", "Ada gave Jon 0 food and 40 coins.")).text, "Ada gave Jon 40 coins.");
  assert.equal(eventToast(event("trade", "Ada filled Jon's order 85: 5 food for 10 coins.")).kind, "Large trade");
  assert.equal(eventToast(event("trade", "Ada filled Jon's order 85: 1 food for 15 coins.")), undefined);
});

test("settled direct trades use structured amounts from either side", () => {
  const trade = event("trade", "Ada Reed accepted a deal with Jon Ito: Jon Ito gave 2 food + 0 coins for 0 food + 40 coins.");
  const data = { offer_id: 15, from_id: 12, to_id: 7, give_food: 2, give_coins: 0, want_food: 0, want_coins: 40 };
  assert.equal(eventToast(trade), undefined);
  assert.equal(eventToast({ ...trade, data: { ...data, want_coins: 39 } }), undefined);
  assert.deepEqual(eventToast({ ...trade, data }), {
    key: "event-3", agentId: 7, kind: "Large trade", text: "Jon gave Ada 2 food for 40 coins.",
  });

  assert.equal(eventToast({
    ...event("trade", "Ada accepted a deal with Jon: Jon gave 5 food + 0 coins for 0 food + 0 coins."),
    data: { ...data, give_food: 5, want_coins: 0 },
  }).text, "Jon gave Ada 5 food.");
});

test("a sold-out product links to the maker and can sell out again after restocking", () => {
  const product = { id: 3, maker_id: 19, name: "Bread", stock: 0, sold: 2 };
  assert.deepEqual(soldOutToast(product, { id: 3 }), {
    key: "product-3-2", agentId: 19, kind: "Sold out", text: "Bread sold out.",
  });
  assert.equal(soldOutToast(product, { stock: 0 }), undefined);
  assert.equal(soldOutToast({ ...product, stock: 1 }, {}), undefined);
  assert.equal(soldOutToast({ ...product, sold: 0 }, {}), undefined);
  assert.equal(soldOutToast({ ...product, sold: 4 }, { stock: 2 }).key, "product-3-4");
});
