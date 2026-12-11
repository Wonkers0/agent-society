import type { Agent, Product, SimEvent } from "./types";

type Kind = "Death" | "Offer refused" | "Large trade" | "Large gift" | "Sold out";

export type ToastEvent = SimEvent & {
  data?: { give_food: number; give_coins: number; want_food: number; want_coins: number } | null;
};

export type EventToast = {
  key: string;
  agentId: Agent["id"];
  kind: Kind;
  text: string;
};

const first = (name: string) => name.trim().split(/\s+/)[0];
const large = (food: number, coins: number) => food >= 5 || coins >= 40;
const amounts = (food: number, coins: number) =>
  [food ? `${food} food` : "", coins ? `${coins} coins` : ""].filter(Boolean).join(" and ");

export function eventToast(event: ToastEvent): EventToast | undefined {
  if (event.agent_id == null || !event.text) return;
  const base = { key: `event-${event.id}`, agentId: event.agent_id };

  switch (event.kind) {
    case "death":
      return { ...base, kind: "Death", text: `${first(event.text)} died.` };
    case "reject": {
      const match = event.text.match(/^(.+) rejected (.+)'s offer\.$/);
      if (match) return {
        ...base, kind: "Offer refused", text: `${first(match[1])} refused ${first(match[2])}'s offer.`,
      };
      break;
    }
    case "gift": {
      const match = event.text.match(/^(.+) gave (.+) (\d+) food and (\d+) coins\.$/);
      if (!match) break;
      const food = Number(match[3]);
      const coins = Number(match[4]);
      if (large(food, coins)) return {
        ...base, kind: "Large gift", text: `${first(match[1])} gave ${first(match[2])} ${amounts(food, coins)}.`,
      };
      break;
    }
    case "trade": {
      if (event.data) {
        const { give_food, give_coins, want_food, want_coins } = event.data;
        if (!large(give_food, give_coins) && !large(want_food, want_coins)) break;
        const names = event.text.match(/^(.+) accepted a deal with (.+?): /);
        if (!names) break;
        const accepted = first(names[1]);
        const offered = first(names[2]);
        const given = amounts(give_food, give_coins);
        const wanted = amounts(want_food, want_coins);
        const text = given
          ? `${offered} gave ${accepted} ${given}${wanted ? ` for ${wanted}` : ""}.`
          : `${accepted} gave ${offered} ${wanted}.`;
        return { ...base, kind: "Large trade", text };
      }
      const match = event.text.match(/^(.+) filled (.+)'s order \d+: (\d+) food for (\d+) coins\.$/);
      if (!match) break;
      const food = Number(match[3]);
      const coins = Number(match[4]);
      if (large(food, coins)) return {
        ...base, kind: "Large trade",
        text: `${first(match[1])} filled ${first(match[2])}'s order: ${food} food for ${coins} coins.`,
      };
      break;
    }
  }
}

export function soldOutToast(product: Product, previous: Partial<Product>): EventToast | undefined {
  if (product.stock !== 0 || product.sold <= 0 || previous.stock === 0) return;
  return {
    key: `product-${product.id}-${product.sold}`,
    agentId: product.maker_id,
    kind: "Sold out",
    text: `${product.name} sold out.`,
  };
}
