import { createClient } from "@supabase/supabase-js";
import { firstName } from "@/components/types";
import { PAGE_SIZE, readPages } from "./readPages";
import { compactReadings, type EnergyReading, type Replay } from "./timeline";

type TraceStep = { result?: { you_now?: { energy?: number } } | null };

export async function loadReplay(): Promise<Replay> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const world = await db.from("world").select("started_at").eq("id", 1).single();
  if (world.error) throw new Error(world.error.message);
  const start = Date.parse(world.data.started_at);
  const end = Math.max(start, Date.now());
  const cutoff = new Date(end).toISOString();
  const agents: Replay["agents"] = [];
  const events: Replay["events"] = [];
  const readings = new Map<number, EnergyReading[]>();
  await Promise.all([
    readPages(
      (after) => db.from("agents").select("id,name,alive,energy,died_at").gt("id", after).order("id").limit(PAGE_SIZE),
      (row) => agents.push({
        id: row.id,
        name: firstName(row).name,
        alive: row.alive,
        energy: row.energy,
        diedAt: row.died_at ? Date.parse(row.died_at) : null,
        readings: [],
      }),
    ),
    readPages(
      (after) => db.from("events").select("id,kind,text,created_at")
        .gte("created_at", world.data.started_at).lte("created_at", cutoff).gt("id", after).order("id").limit(PAGE_SIZE),
      ({ id, kind, text, created_at }) => events.push({ id, kind, text, at: Date.parse(created_at) }),
    ),
    readPages(
      (after) => db.from("traces").select("id,agent_id,steps,created_at")
        .gte("created_at", world.data.started_at).lte("created_at", cutoff).gt("id", after).order("id").limit(PAGE_SIZE),
      (trace) => {
        if (!Array.isArray(trace.steps)) return;
        const steps = trace.steps as TraceStep[];
        for (let i = steps.length - 1; i >= 0; i--) {
          const energy = steps[i]?.result?.you_now?.energy;
          if (typeof energy !== "number") continue;
          const list = readings.get(trace.agent_id) ?? [];
          list.push([Date.parse(trace.created_at), energy]);
          readings.set(trace.agent_id, list);
          break;
        }
      },
    ),
  ]);
  const currentWorld = await db.from("world").select("started_at").eq("id", 1).single();
  if (currentWorld.error || currentWorld.data.started_at !== world.data.started_at) {
    throw new Error("The society changed while loading the replay");
  }

  for (const agent of agents) {
    agent.readings = compactReadings(readings.get(agent.id) ?? [], start);
  }
  events.sort((a, b) => a.at - b.at);
  return { start, end, agents, events };
}
