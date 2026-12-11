export type FoodEvent = {
  id: number;
  agent_id: number | null;
  target_id: number | null;
  text: string | null;
  created_at: string;
  data?: Record<string, unknown> | null;
};

export const ingredients = ["grain", "fish", "fruit"] as const;
export type FoodEventKind = "cook" | "gift" | "trade";

function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function foodRecord(kind: FoodEventKind, event: FoodEvent) {
  const base = { id: event.id, at: event.created_at };
  if (kind === "cook") {
    const recipe = event.text?.match(/ cooked 1 food from (grain|fish|fruit) and (grain|fish|fruit)\.$/);
    return { ...base, from: event.agent_id, to: null, detail: recipe ? `1 meal · ${recipe[1]} + ${recipe[2]}` : "1 meal" };
  }
  const data = event.data;
  if (!data) return null;
  if (kind === "gift") {
    const { item, qty } = data;
    if (!ingredients.some((ingredient) => ingredient === item) || !integer(qty) || !qty || !event.target_id) return null;
    return { ...base, from: event.agent_id, to: event.target_id, detail: `${qty} ${item}` };
  }
  const { offer_id, from_id, to_id, give_coins, give_food, want_coins, want_food } = data;
  if (!integer(offer_id) || !integer(from_id) || !integer(to_id) || !integer(give_coins) ||
      !integer(give_food) || !integer(want_coins) || !integer(want_food)) return null;
  return {
    ...base, from: from_id, to: to_id,
    detail: `${give_food} food + ${give_coins}¢ for ${want_food} food + ${want_coins}¢`,
  };
}
