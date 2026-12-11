import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { activityPoints, measure, snapshotLimit, type ActivityEvent, type Snapshot, type StatsCore } from "./metrics";
import { worldEvent, type WorldEvent } from "./world-events";

const columns = "captured_at,agents_alive,total_coins,top_10_share,gini,food_supply";

function client() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
}

async function loadActivity(db: SupabaseClient, runStartedAt: string, signal: AbortSignal) {
  const events: ActivityEvent[] = [];
  let lastId = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await db.from("events").select("id,kind,created_at,data")
      .gte("created_at", runStartedAt).in("kind", ["hunt", "cook", "gift", "trade"])
      .gt("id", lastId).order("id").limit(pageSize).abortSignal(signal);
    if (error) throw error;
    events.push(...data);
    if (data.length < pageSize) return activityPoints(events, runStartedAt, Date.now());
    lastId = data[data.length - 1].id;
  }
}

async function loadCurrent(db: SupabaseClient, signal: AbortSignal) {
  const inventories = await db.from("agents").select("coins,food,grain,fish,fruit").eq("alive", true).abortSignal(signal);
  if (!inventories.error) {
    return { foodMode: "meals" as const, metrics: measure(inventories.data) };
  }
  if (!["42703", "PGRST204"].includes(inventories.error.code)) throw inventories.error;

  const [agents, store, orders] = await Promise.all([
    db.from("agents").select("coins,food").eq("alive", true).abortSignal(signal),
    db.from("world").select("food_stock").eq("id", 1).abortSignal(signal).single(),
    db.from("food_orders").select("qty").eq("status", "open").eq("side", "sell").abortSignal(signal),
  ]);
  if (agents.error) throw agents.error;
  if (store.error) throw store.error;
  if (orders.error) throw orders.error;
  return {
    foodMode: "legacy" as const,
    metrics: measure(agents.data, { commonsStock: store.data.food_stock, foodForSale: orders.data }),
  };
}

async function loadWorldEvents(runStartedAt: string) {
  const db = client();
  const signal = AbortSignal.timeout(4000);
  const events: WorldEvent[] = [];
  const pageSize = 1000;
  let lastId = 0;
  while (true) {
    const { data, error } = await db.from("events").select("id,created_at,data")
      .eq("kind", "world_event").gte("created_at", runStartedAt)
      .gt("id", lastId).order("id").limit(pageSize).abortSignal(signal);
    if (error) throw error;
    for (const row of data) {
      const event = worldEvent(row);
      if (event) events.push(event);
    }
    if (data.length < pageSize) return events;
    lastId = data[data.length - 1].id;
  }
}

async function loadStats(): Promise<StatsCore> {
  const db = client();
  const signal = AbortSignal.timeout(8000);
  const world = await db.from("world").select("started_at").eq("id", 1).abortSignal(signal).single();
  if (world.error) throw world.error;

  const runStartedAt = world.data.started_at;
  const [live, history] = await Promise.all([
    loadCurrent(db, signal).then((value) => ({ value, error: null }), (error: unknown) => ({ value: null, error })),
    db.from("society_snapshots").select(columns).eq("run_started_at", runStartedAt)
      .order("captured_at", { ascending: false }).limit(snapshotLimit - 1).abortSignal(signal),
  ]);
  const snapshots = (history.data ?? []) as Snapshot[];
  const current = live.value
    ? { captured_at: new Date().toISOString(), ...live.value.metrics }
    : snapshots[0];
  if (!current) throw live.error;

  return {
    runStartedAt,
    history: snapshots,
    current,
    foodMode: live.value?.foodMode ?? "unknown",
  };
}

const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";

export const loadStatsCached = unstable_cache(loadStats, ["trends-core", revision], { revalidate: 30 });

export const loadActivityCached = unstable_cache(
  (runStartedAt: string) => loadActivity(client(), runStartedAt, AbortSignal.timeout(8000)).catch(() => []),
  ["trends-activity", revision],
  { revalidate: 30 },
);

export const loadWorldEventsCached = unstable_cache(loadWorldEvents, ["trends-world-events", revision], { revalidate: 30 });
