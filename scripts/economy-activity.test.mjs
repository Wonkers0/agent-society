import assert from "node:assert/strict";
import test from "node:test";
import { ingredientTransfer, mealRecipe, offerGoods } from "../src/components/economy-activity.ts";

test("cook events identify both ingredients without assuming their origin", () => {
  assert.deepEqual(mealRecipe("Mel cooked 1 food from grain and fish."), { qty: 1, ingredients: ["grain", "fish"] });
  assert.deepEqual(mealRecipe("Lev cooked 1 food from fish and fruit."), { qty: 1, ingredients: ["fish", "fruit"] });
  assert.equal(mealRecipe("Mel paid for 1 food."), null);
});

test("ingredient transfers use structured item and quantity, not general gifts", () => {
  assert.deepEqual(ingredientTransfer({ item: "fish", qty: 2 }), { item: "fish", qty: 2 });
  assert.equal(ingredientTransfer(null), null);
  assert.equal(ingredientTransfer({ item: "food", qty: 2 }), null);
  assert.equal(ingredientTransfer({ item: "fish", qty: 0 }), null);
});

test("offer amounts distinguish what is given and requested", () => {
  assert.equal(offerGoods(4, 2), "2 food + 4 coins");
  assert.equal(offerGoods(1, 0), "1 coin");
  assert.equal(offerGoods(0, 0), "nothing");
});
