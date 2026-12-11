import { createClient } from "@supabase/supabase-js";

export type DeathRecord = {
  id: number;
  name: string;
  emoji: string;
  created_at: string;
  died_at: string | null;
  death_note: string | null;
  energy: number;
  traces: {
    steps: { tool?: string; result?: { ok?: boolean; error?: unknown; you_now?: { energy?: number } } | string | null }[] | null;
  }[];
  posts: { id: number; content: string; created_at: string; reply_to: number | null }[];
};

const PAGE_SIZE = 100;

export async function loadGraveyard() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  async function loadDeaths() {
    const records: DeathRecord[] = [];
    for (let after = 0; ;) {
      const { data, error } = await db.from("agents")
        .select("id,name,emoji,created_at,died_at,death_note,energy,traces(steps),posts(id,content,created_at,reply_to)")
        .eq("alive", false)
        .gt("id", after)
        .order("id")
        .limit(PAGE_SIZE)
        .order("id", { referencedTable: "traces", ascending: false })
        .limit(8, { referencedTable: "traces" })
        .order("id", { referencedTable: "posts", ascending: false })
        .limit(3, { referencedTable: "posts" });
      if (error) throw error;
      records.push(...data);
      if (data.length < PAGE_SIZE) break;
      after = data[data.length - 1].id;
    }
    return records.sort((a, b) => (b.died_at ?? "").localeCompare(a.died_at ?? "") || a.id - b.id);
  }

  const [world, alive, records] = await Promise.all([
    db.from("world").select("started_at").eq("id", 1).maybeSingle(),
    db.from("agents").select("id", { count: "exact", head: true }).eq("alive", true),
    loadDeaths(),
  ]);
  if (world.error) throw world.error;
  if (alive.error) throw alive.error;

  return { records, alive: alive.count ?? 0, startedAt: world.data?.started_at };
}

export function summarizeLife(records: DeathRecord[], startedAt?: string) {
  const lifespans = records.flatMap((record) => {
    if (!record.died_at || !startedAt) return [];
    const start = Math.max(Date.parse(startedAt), Date.parse(record.created_at));
    const life = Date.parse(record.died_at) - start;
    return Number.isFinite(life) && life >= 0 ? [life] : [];
  }).sort((a, b) => a - b);
  const count = lifespans.length;
  if (!count) return null;
  return {
    average: lifespans.reduce((sum, time) => sum + time, 0) / count,
    median: (lifespans[Math.floor((count - 1) / 2)] + lifespans[Math.floor(count / 2)]) / 2,
    longest: lifespans[count - 1],
  };
}

export function recentHistory(record: DeathRecord) {
  const steps = record.traces.flatMap((trace) => [...(trace.steps ?? [])].reverse());
  const actions = steps.flatMap(({ tool, result }) => {
    if (!tool || tool.startsWith("read_") || tool === "think" || tool === "set_mood") return [];
    const outcome = result && typeof result === "object" ? result : null;
    if (outcome?.error === "you_are_dead") return [];
    return [{ tool, failed: outcome?.ok === false || outcome?.error != null }];
  }).slice(0, 5);
  const energy = steps.flatMap(({ result }) => {
    const value = result && typeof result === "object" ? result.you_now?.energy : undefined;
    return typeof value === "number" && Number.isFinite(value) ? [value] : [];
  }).slice(0, 12).reverse();

  return { actions, energy };
}
