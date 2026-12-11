import type { WorldEvent } from "./world-events";

export type Snapshot = {
  captured_at: string;
  agents_alive: number;
  total_coins: number;
  top_10_share: number;
  gini: number;
  food_supply: number;
};

export type StatsCore = {
  runStartedAt: string;
  history: Snapshot[];
  current: Snapshot;
  foodMode: "legacy" | "meals" | "unknown";
};

export type StatsData = StatsCore & { activity: ActivityPoint[]; events: WorldEvent[] };

export type ActivityEvent = {
  kind: string;
  created_at: string;
  data: { hunt_id?: number; succeeded?: boolean; offer_id?: number; item?: string; qty?: number } | null;
};

const initialActivity = { hunts_succeeded: 0, hunts_failed: 0, meals_cooked: 0, gifts: 0, trades: 0, ingredients_given: 0 };
export type ActivityPoint = typeof initialActivity & { captured_at: string };

export function activityPoints(events: ActivityEvent[], runStartedAt: string, now: number): ActivityPoint[] {
  const start = Date.parse(runStartedAt);
  const minute = 60_000;
  const interval = Math.max(1, Math.ceil((now - start) / (120 * minute))) * minute;
  const closed = new Set<number>();
  const buckets = new Map<number, typeof initialActivity>();
  for (const { kind, created_at, data } of events) {
    const time = Date.parse(created_at);
    if (!Number.isFinite(time) || time < start || time > now) continue;
    const bucket = Math.min(now, start + (Math.floor((time - start) / interval) + 1) * interval);
    const totals = buckets.get(bucket) ?? { ...initialActivity };
    if (kind === "hunt" && typeof data?.hunt_id === "number" && typeof data.succeeded === "boolean") {
      if (closed.has(data.hunt_id)) continue;
      closed.add(data.hunt_id);
      totals[data.succeeded ? "hunts_succeeded" : "hunts_failed"]++;
    } else if (kind === "cook") {
      totals.meals_cooked++;
    } else if (kind === "gift") {
      totals.gifts++;
      const qty = data?.qty;
      if (data?.item && ["grain", "fish", "fruit"].includes(data.item) && typeof qty === "number" && Number.isSafeInteger(qty) && qty > 0) {
        totals.ingredients_given += qty;
      }
    } else if (kind === "trade" && typeof data?.offer_id === "number") {
      totals.trades++;
    } else {
      continue;
    }
    buckets.set(bucket, totals);
  }
  if (!buckets.size) return [];
  const totals = { ...initialActivity };
  const at = (time: number) => ({ captured_at: new Date(time).toISOString(), ...totals });
  const points = [at(start)];
  for (let end = Math.min(start + interval, now); end > start; end = Math.min(end + interval, now)) {
    const bucket = buckets.get(end);
    if (bucket) {
      for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += bucket[key];
    }
    points.push(at(end));
    if (end === now) break;
  }
  return points;
}

export const snapshotLimit = 180;

type AgentInventory = { coins: number; food: number; grain?: number; fish?: number; fruit?: number };

export function measure(agents: AgentInventory[], legacy?: { commonsStock: number; foodForSale: { qty: number }[] }) {
  const balances = agents.map(({ coins }) => Math.max(0, coins)).sort((a, b) => a - b);
  const n = balances.length;
  const total = balances.reduce((sum, coins) => sum + coins, 0);
  const top = balances.slice(n - Math.ceil(n / 10)).reduce((sum, coins) => sum + coins, 0);
  const weighted = balances.reduce((sum, coins, i) => sum + (2 * i + 1 - n) * coins, 0);

  return {
    agents_alive: n,
    total_coins: agents.reduce((sum, { coins }) => sum + coins, 0),
    top_10_share: total ? top / total : 0,
    gini: total ? weighted / (n * total) : 0,
    food_supply: agents.reduce((sum, { food }) => sum + food, 0)
      + (legacy
        ? legacy.commonsStock + legacy.foodForSale.reduce((sum, { qty }) => sum + qty, 0)
        : Math.floor(agents.reduce((sum, { grain = 0, fish = 0, fruit = 0 }) => sum + grain + fish + fruit, 0) / 2)),
  };
}

export function chartPoints(next: StatsCore, previous?: { runStartedAt: string; points: Snapshot[] }) {
  // Once shared history exists, use it in place of browser observations.
  const history = next.history.length
    ? next.history
    : previous?.runStartedAt === next.runStartedAt ? previous.points : [];
  const byTime = new Map([...history, next.current].map((point) => [Date.parse(point.captured_at), point]));
  return [...byTime.entries()].sort(([a], [b]) => a - b).slice(-snapshotLimit).map(([, point]) => point);
}
