import { getCache } from "@vercel/functions";

const KEY = "agent-society:stats-snapshot:v1";
export const REFRESH_MS = 20_000;

export function createStatsLoader<Stats>(
  load: () => Promise<Stats>,
  after: (task: () => Promise<void>) => void,
  cache: Pick<ReturnType<typeof getCache>, "get" | "set"> = getCache(),
) {
  type Snapshot = { stats: Stats; at: number };
  let pending: Promise<Snapshot> | undefined;

  function refresh() {
    pending ??= load().then(async (stats) => {
      const snapshot = { stats, at: Date.now() };
      await cache.set(KEY, snapshot);
      return snapshot;
    }).finally(() => { pending = undefined; });
    return pending;
  }

  return async function loadStats() {
    const cached = await cache.get(KEY).catch(() => null) as Snapshot | null;
    if (!cached) return (await refresh()).stats;
    if (Date.now() - cached.at >= REFRESH_MS) after(async () => { await refresh(); });
    return cached.stats;
  };
}
