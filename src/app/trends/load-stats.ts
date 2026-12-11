import { createClient } from "@supabase/supabase-js";
import { measure, snapshotLimit, type Snapshot, type StatsData } from "./metrics";

const columns = "captured_at,agents_alive,total_coins,top_10_share,gini,food_supply";

export async function loadStats(): Promise<StatsData> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const signal = AbortSignal.timeout(8000);
  const world = await db.from("world").select("started_at,food_stock").eq("id", 1).abortSignal(signal).single();
  if (world.error) throw world.error;

  const runStartedAt = world.data.started_at;
  const [agents, orders, history] = await Promise.all([
    db.from("agents").select("coins,food").eq("alive", true).abortSignal(signal),
    db.from("food_orders").select("qty").eq("status", "open").eq("side", "sell").abortSignal(signal),
    db.from("society_snapshots").select(columns).eq("run_started_at", runStartedAt)
      .order("captured_at", { ascending: false }).limit(snapshotLimit - 1).abortSignal(signal),
  ]);
  if (agents.error) throw agents.error;
  if (orders.error) throw orders.error;
  if (history.error && !["PGRST205", "42P01"].includes(history.error.code)) throw history.error;

  return {
    runStartedAt,
    history: (history.data ?? []) as Snapshot[],
    current: {
      captured_at: new Date().toISOString(),
      ...measure(agents.data, world.data.food_stock, orders.data),
    },
  };
}
