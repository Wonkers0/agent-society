export type Snapshot = {
  captured_at: string;
  agents_alive: number;
  total_coins: number;
  top_10_share: number;
  gini: number;
  food_supply: number;
};

export type StatsData = {
  runStartedAt: string;
  history: Snapshot[];
  current: Snapshot;
};

export const snapshotLimit = 180;

export function measure(
  agents: { coins: number; food: number }[],
  commonsStock: number,
  foodForSale: { qty: number }[],
) {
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
    food_supply: commonsStock
      + agents.reduce((sum, { food }) => sum + food, 0)
      + foodForSale.reduce((sum, { qty }) => sum + qty, 0),
  };
}

export function chartPoints(next: StatsData, previous?: { runStartedAt: string; points: Snapshot[] }) {
  // Once shared history exists, use it in place of browser observations.
  const history = next.history.length
    ? next.history
    : previous?.runStartedAt === next.runStartedAt ? previous.points : [];
  const byTime = new Map([...history, next.current].map((point) => [Date.parse(point.captured_at), point]));
  return [...byTime.entries()].sort(([a], [b]) => a - b).slice(-snapshotLimit).map(([, point]) => point);
}
