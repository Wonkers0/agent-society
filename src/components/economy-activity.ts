export const INGREDIENTS = ["grain", "fish", "fruit"] as const;

export function mealRecipe(text: string | null) {
  const m = text?.match(/ cooked (\d+) food from (grain|fish|fruit) and (grain|fish|fruit)\.$/);
  return m ? { qty: Number(m[1]), ingredients: [m[2], m[3]] } : null;
}

export function ingredientTransfer(data: { item?: unknown; qty?: unknown } | null) {
  const item = INGREDIENTS.find((ingredient) => ingredient === data?.item);
  const qty = data?.qty;
  return item && typeof qty === "number" && Number.isInteger(qty) && qty > 0 ? { item, qty } : null;
}

export function offerGoods(coins: number, food: number) {
  return [food > 0 && `${food} food`, coins > 0 && `${coins} ${coins === 1 ? "coin" : "coins"}`]
    .filter(Boolean).join(" + ") || "nothing";
}
