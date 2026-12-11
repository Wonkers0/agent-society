import { createClient } from "@supabase/supabase-js";
import { AGENT_COLS, firstName, type Agent, type Dm, type Post, type Product, type SimEvent, type World } from "@/components/types";

export type SocietyInitial = {
  agents: Agent[];
  posts: Post[];
  events: SimEvent[];
  dms: Dm[];
  products: Product[];
  world: World | null;
  traces: unknown[];
};

export async function loadSociety(postLimit = 80, signal?: AbortSignal): Promise<SocietyInitial | undefined> {
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
      global: signal ? { fetch: (input, init) => fetch(input, { ...init, signal }) } : undefined,
    });
    const [a, p, e, w, d, pr, t] = await Promise.all([
      sb.from("agents").select(AGENT_COLS).order("id").limit(1000),
      sb.from("posts").select("*").order("created_at", { ascending: false }).limit(postLimit),
      sb.from("events").select("*").order("created_at", { ascending: false }).limit(300),
      sb.from("world").select("*").eq("id", 1).maybeSingle(),
      sb.from("dms").select("*").order("created_at", { ascending: false }).limit(300),
      sb.from("products").select("*").order("sold", { ascending: false }).limit(200),
      sb.from("traces").select("id,agent_id,tick,steps,created_at").order("created_at", { ascending: false }).limit(40),
    ]);
    if (!a.data?.length) return undefined;
    return {
      agents: (a.data as Agent[]).map(firstName),
      posts: (p.data ?? []) as Post[],
      events: (e.data ?? []) as SimEvent[],
      dms: (d.data ?? []) as Dm[],
      products: (pr.data ?? []) as Product[],
      world: (w.data ?? null) as World | null,
      traces: t.data ?? [],
    };
  } catch {
    return undefined;
  }
}
