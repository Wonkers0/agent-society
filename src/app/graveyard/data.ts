import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { lastWords, type Message } from "./last-words";

type DeathRecord = {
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
  posts: (Message & { id: number; reply_to: number | null })[];
  sent_dms: Message[];
};

const PAGE_SIZE = 100;
const version = process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";
type Death = Pick<DeathRecord, "id" | "created_at" | "died_at">;
export type DeathCardRecord = Omit<DeathRecord, "traces" | "sent_dms"> & {
  history: ReturnType<typeof recentHistory>;
  lastWords: ReturnType<typeof lastWords>;
};

function graveyardDb() {
  const signal = AbortSignal.timeout(5000);
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal }) },
  });
}

export const loadGraveyard = unstable_cache(async () => {
  const db = graveyardDb();
  async function loadDeaths() {
    const records: Death[] = [];
    for (let after = 0; ;) {
      const { data, error } = await db.from("agents")
        .select("id,created_at,died_at")
        .eq("alive", false)
        .gt("id", after)
        .order("id")
        .limit(PAGE_SIZE);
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

  return { records, alive: alive.count ?? 0, startedAt: world.data?.started_at ?? null };
}, ["graveyard-summary", version], { revalidate: 30 });

export const loadDeathCards = unstable_cache(async (ids: number[]): Promise<DeathCardRecord[]> => {
  if (!ids.length) return [];
  const { data, error } = await graveyardDb().from("agents")
    .select("id,name,emoji,created_at,died_at,death_note,energy,traces(steps),posts(id,content,created_at,reply_to),sent_dms:dms!dms_from_id_fkey(content,created_at)")
    .in("id", ids)
    .order("id", { referencedTable: "traces", ascending: false })
    .limit(8, { referencedTable: "traces" })
    .order("created_at", { referencedTable: "posts", ascending: false })
    .order("id", { referencedTable: "posts", ascending: false })
    .limit(3, { referencedTable: "posts" })
    .order("created_at", { referencedTable: "sent_dms", ascending: false })
    .order("id", { referencedTable: "sent_dms", ascending: false })
    .limit(1, { referencedTable: "sent_dms" })
    .returns<DeathRecord[]>();
  if (error) throw error;
  const byId = new Map(data.map((record) => [record.id, record]));
  return ids.flatMap((id) => {
    const record = byId.get(id);
    if (!record) return [];
    const { traces, sent_dms, ...card } = record;
    return { ...card, history: recentHistory(traces), lastWords: lastWords(card.posts[0], sent_dms[0]) };
  });
}, ["graveyard-records", version], { revalidate: 30 });

export function summarizeLife(records: Death[], startedAt: string | null) {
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

function recentHistory(traces: DeathRecord["traces"]) {
  const steps = traces.flatMap((trace) => [...(trace.steps ?? [])].reverse());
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
