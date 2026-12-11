import type { Agent, Product, SimEvent } from "./types";

type Kind = "Death" | "Offer refused" | "Large trade" | "Large gift" | "Sold out"
  | "Hunt succeeded" | "Hunt failed" | "Meal cooked" | "Ingredient transfer";

type Ingredient = "grain" | "fish" | "fruit";

export type ToastEvent = SimEvent & {
  data?:
    | { give_food: number; give_coins: number; want_food: number; want_coins: number }
    | { hunt_id: number | string; members?: number; succeeded?: boolean; starter?: Agent["id"] }
    | { item: Ingredient; qty: number }
    | null;
};

export type EventToast = {
  key: string;
  agentId: Agent["id"];
  kind: Kind;
  text: string;
};

type ToastBatch = { toast: EventToast; count: number };
export type VisibleToast = ToastBatch & { expiresAt: number };

export const TOAST_INTERVAL_MS = 2_000;
const DISPLAY_MS = 10_000;
const RECENT_KEYS = 128;
const summaries: Record<Kind, (count: number) => string> = {
  "Death": (count) => `${count} agents died.`,
  "Offer refused": (count) => `${count} offers were refused.`,
  "Large trade": (count) => `${count} large trades settled.`,
  "Large gift": (count) => `${count} large gifts were given.`,
  "Sold out": (count) => `${count} sellouts.`,
  "Hunt succeeded": (count) => `${count} hunts succeeded.`,
  "Hunt failed": (count) => `${count} hunts failed.`,
  "Meal cooked": (count) => `${count} meals were cooked.`,
  "Ingredient transfer": (count) => `${count} ingredient transfers.`,
};

export function createToastQueue() {
  const pending = new Map<Kind, ToastBatch>();
  const seen = new Set<string>();
  return {
    add(toast: EventToast | undefined) {
      if (!toast || seen.has(toast.key)) return;
      seen.add(toast.key);
      if (seen.size > RECENT_KEYS) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) seen.delete(oldest);
      }
      const batch = pending.get(toast.kind);
      pending.set(toast.kind, batch ? { toast: batch.toast, count: batch.count + 1 } : { toast, count: 1 });
    },
    take(): ToastBatch | undefined {
      const first = pending.entries().next().value;
      if (!first) return;
      const [kind, batch] = first;
      pending.delete(kind);
      return batch;
    },
  };
}

export function advanceToast(current: VisibleToast | null, batch: ToastBatch | undefined, now: number): VisibleToast | null {
  const active = current && current.expiresAt > now ? current : null;
  if (!batch) return active;
  const expiresAt = now + DISPLAY_MS;
  if (active?.toast.kind === batch.toast.kind) {
    return { toast: active.toast, count: active.count + batch.count, expiresAt };
  }
  return { ...batch, expiresAt };
}

export function toastText({ toast, count }: ToastBatch) {
  return count === 1 ? toast.text : summaries[toast.kind](count);
}

const first = (name: string) => name.trim().split(/\s+/)[0];
const large = (food: number, coins: number) => food >= 5 || coins >= 40;
const amounts = (food: number, coins: number) =>
  [food ? `${food} food` : "", coins ? `${coins} coins` : ""].filter(Boolean).join(" and ");

export function eventToast(event: ToastEvent): EventToast | undefined {
  if (event.agent_id == null || !event.text) return;
  const base = { key: `event-${event.id}`, agentId: event.agent_id };
  const data = event.data;

  switch (event.kind) {
    case "death":
      return { ...base, kind: "Death", text: `${first(event.text)} died.` };
    case "hunt": {
      if (!data || !("hunt_id" in data) || typeof data.succeeded !== "boolean" || data.members == null) break;
      const members = `${data.members} ${data.members === 1 ? "agent" : "agents"}`;
      const kind = data.succeeded ? "Hunt succeeded" : "Hunt failed";
      return {
        key: `hunt-${data.hunt_id}`, agentId: data.starter ?? base.agentId, kind, text: `${kind} with ${members}.`,
      };
    }
    case "cook": {
      const match = event.text.match(/^(.+) cooked 1 food from (grain|fish|fruit) and (grain|fish|fruit)\.$/);
      if (match) return {
        ...base, kind: "Meal cooked", text: `${first(match[1])} cooked a meal with ${match[2]} and ${match[3]}.`,
      };
      break;
    }
    case "reject": {
      const match = event.text.match(/^(.+) rejected (.+)'s offer\.$/);
      if (match) return {
        ...base, kind: "Offer refused", text: `${first(match[1])} refused ${first(match[2])}'s offer.`,
      };
      break;
    }
    case "gift": {
      if (data && "item" in data) {
        const match = event.text.match(/^(.+) gave (.+) \d+ (?:grain|fish|fruit)\.$/);
        if (match) return {
          ...base, kind: "Ingredient transfer", text: `${first(match[1])} gave ${first(match[2])} ${data.qty} ${data.item}.`,
        };
        break;
      }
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
      if (data && "give_food" in data) {
        const { give_food, give_coins, want_food, want_coins } = data;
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
