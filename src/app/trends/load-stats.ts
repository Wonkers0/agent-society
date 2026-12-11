import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { activityPoints, measure, snapshotLimit, type ActivityEvent, type Snapshot, type StatsData } from "./metrics";

const columns = "captured_at,agents_alive,total_coins,top_10_share,gini,food_supply";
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

export async function loadStats(): Promise<StatsData> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const signal = AbortSignal.timeout(8000);
  const world = await db.from("world").select("started_at").eq("id", 1).abortSignal(signal).single();
  if (world.error) throw world.error;

  const runStartedAt = world.data.started_at;
  const [live, history, activity] = await Promise.all([
    loadCurrent(db, signal).then((value) => ({ value, error: null }), (error: unknown) => ({ value: null, error })),
    db.from("society_snapshots").select(columns).eq("run_started_at", runStartedAt)
      .order("captured_at", { ascending: false }).limit(snapshotLimit - 1).abortSignal(signal),
    loadActivity(db, runStartedAt, signal).catch(() => []),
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
    activity,
  };
}

// The activity scan reads the whole run; one read per 30s is shared by every viewer.
export const loadStatsCached = unstable_cache(loadStats, ["trends", process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"], { revalidate: 30 });
