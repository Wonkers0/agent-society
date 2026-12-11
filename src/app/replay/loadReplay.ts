import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { firstName } from "@/components/types";
import { PAGE_SIZE, readPages } from "./readPages";
import type { Replay } from "./timeline";

// Only the roster and run start are read when the page renders; energy history and events stream in from /api/replay.
async function fetchReplay(): Promise<Replay> {
  const signal = AbortSignal.timeout(8000);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal }) },
  });
  const world = await db.from("world").select("started_at").eq("id", 1).single();
  if (world.error) throw new Error(world.error.message);
  const start = Date.parse(world.data.started_at);
  const agents: Replay["agents"] = [];
  await readPages(
    (after) => db.from("agents").select("id,name,alive,energy,died_at").gt("id", after).order("id").limit(PAGE_SIZE),
    (row) => agents.push({
      id: row.id,
      name: firstName(row).name,
      alive: row.alive,
      energy: row.energy,
      diedAt: row.died_at ? Date.parse(row.died_at) : null,
      readings: [],
    }),
  );
  return { start, end: Math.max(start, Date.now()), agents };
}

export const loadReplay = unstable_cache(fetchReplay, ["replay", process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"], { revalidate: 5 });
