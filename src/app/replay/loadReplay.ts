import { createClient } from "@supabase/supabase-js";
import { firstName } from "@/components/types";
import type { Replay, ReplayAgent } from "./timeline";

const PAGE_SIZE = 500;

async function readPages<T extends { id: number }>(
  fetchPage: (after: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const rows: T[] = [];
  let after = 0;
  while (true) {
    const { data, error } = await fetchPage(after);
    if (error || !data) throw new Error(error?.message ?? "Missing replay data");
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
    after = data[data.length - 1].id;
  }
}

type TraceStep = { result?: { you_now?: { energy?: number } } | null };

export async function loadReplay(): Promise<Replay> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const world = await db.from("world").select("started_at").eq("id", 1).single();
  if (world.error) throw new Error(world.error.message);
  const start = Date.parse(world.data.started_at);
  const { data: agents, error } = await db.from("agents").select("id,name,alive,energy,died_at").order("id");
  if (error) throw new Error(error.message);
  const end = Math.max(start, Date.now());
  const cutoff = new Date(end).toISOString();
  const [events, traces] = await Promise.all([
    readPages((after) => db.from("events").select("id,kind,text,created_at")
      .gte("created_at", world.data.started_at).lte("created_at", cutoff).gt("id", after).order("id").limit(PAGE_SIZE)),
    readPages((after) => db.from("traces").select("id,agent_id,steps,created_at")
      .gte("created_at", world.data.started_at).lte("created_at", cutoff).gt("id", after).order("id").limit(PAGE_SIZE)),
  ]);
  const currentWorld = await db.from("world").select("started_at").eq("id", 1).single();
  if (currentWorld.error || currentWorld.data.started_at !== world.data.started_at) {
    throw new Error("The society changed while loading the replay");
  }

  const readings = new Map<number, ReplayAgent["readings"]>();
  for (const trace of traces) {
    if (!Array.isArray(trace.steps)) continue;
    const steps = trace.steps as TraceStep[];
    for (let i = steps.length - 1; i >= 0; i--) {
      const energy = steps[i]?.result?.you_now?.energy;
      if (typeof energy !== "number") continue;
      const list = readings.get(trace.agent_id) ?? [];
      list.push({ at: Date.parse(trace.created_at), energy });
      readings.set(trace.agent_id, list);
      break;
    }
  }

  return {
    start,
    end,
    agents: agents.map((row) => ({
      id: row.id,
      name: firstName(row).name,
      alive: row.alive,
      energy: row.energy,
      diedAt: row.died_at ? Date.parse(row.died_at) : null,
      readings: (readings.get(row.id) ?? []).sort((a, b) => a.at - b.at),
    })),
    events: events.map(({ id, kind, text, created_at }) => ({ id, kind, text, at: Date.parse(created_at) }))
      .sort((a, b) => a.at - b.at),
  };
}
