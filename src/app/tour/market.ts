export const INGREDIENTS = ["grain", "fish", "fruit"] as const;

export function ingredientTransfer(data: unknown) {
  if (!data || typeof data !== "object" || !("item" in data) || !("qty" in data)) return null;
  const item = INGREDIENTS.find((ingredient) => ingredient === data.item);
  if (!item || typeof data.qty !== "number" || !Number.isInteger(data.qty) || data.qty < 1) return null;
  return { item, qty: data.qty };
}

export function summarizeHunts(hunts: { status: string }[]) {
  return {
    opened: hunts.length,
    succeeded: hunts.filter(({ status }) => status === "succeeded").length,
    failed: hunts.filter(({ status }) => status === "failed").length,
  };
}
