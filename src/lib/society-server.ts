import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { firstName, selectAgents, type Agent, type Dm, type Post, type Product, type SimEvent, type World } from "@/components/types";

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
  const cached = cachedSociety(postLimit);
  if (!signal) return cached;
  return Promise.race([cached, new Promise<undefined>((resolve) => signal.addEventListener("abort", () => resolve(undefined), { once: true }))]);
}

// One database read per few seconds for every SSR of the homepage and /chirper, instead of one per page view.
const cachedSociety = unstable_cache(fetchSociety, ["society", process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"], { revalidate: 5 });

async function fetchSociety(postLimit: number): Promise<SocietyInitial | undefined> {
  const signal = AbortSignal.timeout(8000);
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
      global: signal ? { fetch: (input, init) => fetch(input, { ...init, signal }) } : undefined,
    });
    const [a, p, e, w, d, pr, t] = await Promise.all([
      selectAgents((cols) => sb.from("agents").select(cols).order("id").limit(5000)),
      sb.from("posts").select("*,parent:reply_to(agent_id)").order("created_at", { ascending: false }).limit(postLimit),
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

export const agentCount = unstable_cache(
  async (): Promise<number | null> => {
    try {
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false },
        global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(1500) }) },
      });
      const { count } = await sb.from("agents").select("id", { count: "exact", head: true });
      return count || null;
    } catch {
      return null;
    }
  },
  ["agent-count"],
  { revalidate: 10 },
);

export const skillsLive = unstable_cache(
  async (): Promise<boolean> => {
    try {
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false },
        global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(1500) }) },
      });
      const { data, error } = await sb.from("agents").select("skill").not("skill", "is", null).limit(1);
      return !error && !!data?.length;
    } catch {
      return false;
    }
  },
  ["skills-live"],
  { revalidate: 15 },
);
