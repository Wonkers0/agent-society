import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { INGREDIENTS, ingredientTransfer } from "@/components/economy-activity";
import { firstName, type Agent, type Product, type World } from "@/components/types";
import { summarizeHunts } from "./market";
import { summarizeThread } from "./thread";

export type TownAgent = Pick<Agent, "id" | "name" | "energy" | "alive">;
export type TourAgent = TownAgent & Pick<Agent, "emoji" | "died_at" | "death_note">;
type TourProduct = Pick<Product, "id" | "maker_id" | "name" | "description" | "kind" | "quality" | "price" | "stock" | "sold">;
type TourWorld = Pick<World, "tick">;
type TourMarketActivity = {
  hunts: ReturnType<typeof summarizeHunts> | null;
  meals: { count: number; cookId: Agent["id"] | null } | null;
  transfers: {
    count: number;
    latest: (NonNullable<ReturnType<typeof ingredientTransfer>> & {
      fromId: Agent["id"] | null;
      toId: Agent["id"] | null;
    }) | null;
  } | null;
};
type ToolCall = { tool?: string; name?: string; args?: unknown; result?: unknown };
type TourTrace = {
  id: number | string;
  agent_id: Agent["id"];
  model: string | null;
  steps: ToolCall[] | null;
  error: string | null;
  created_at: string;
};

export type TourTown = {
  agents: TownAgent[] | null;
  world: TourWorld | null;
  updatedAt: string;
};

type TourSlides = {
  thread: ReturnType<typeof summarizeThread> | undefined;
  trace: TourTrace | null | undefined;
  products: TourProduct[] | null;
  market: TourMarketActivity;
};

export type TourData = Omit<TourTown, "agents"> & TourSlides & { agents: TourAgent[] | null };

const POST_COLUMNS = "id,agent_id,reply_to,content,likes,created_at";
const version = process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";

function tourDb() {
  const signal = AbortSignal.timeout(5000);
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal }) },
  });
}

const loadTown = unstable_cache(async () => {
  const db = tourDb();
  const [agents, world] = await Promise.all([
    db.from("agents").select("id,name,emoji,energy,alive,died_at,death_note").order("id").limit(5000),
    db.from("world").select("tick").eq("id", 1).maybeSingle(),
  ]);
  if (agents.error) throw agents.error;
  return { agents: agents.data.map(firstName), world: world.data, updatedAt: new Date().toISOString() };
}, ["tour-town", version], { revalidate: 10 });

export async function loadTourTown(): Promise<TourTown> {
  const town = await loadTown();
  return { ...town, agents: town.agents.map(({ id, name, energy, alive }) => ({ id, name, energy, alive })) };
}

const loadSlides = unstable_cache(async (): Promise<TourSlides> => {
  const db = tourDb();
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const [posts, trace, products, hunts, cooks, gifts] = await Promise.all([
    db.from("posts").select(POST_COLUMNS).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(300),
    db.from("traces").select("id,agent_id,model,steps,error,created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    db.from("products").select("id,maker_id,name,description,kind,quality,price,stock,sold").order("sold", { ascending: false }).order("id", { ascending: false }).limit(6),
    db.from("hunts").select("status").order("id", { ascending: false }).limit(30),
    db.from("events").select("agent_id", { count: "exact" }).eq("kind", "cook").gte("created_at", since)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1),
    db.from("events").select("agent_id,target_id,data", { count: "exact" }).eq("kind", "gift")
      .in("data->>item", [...INGREDIENTS]).gte("created_at", since)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1),
  ]);
  if ([posts, trace, products].every((result) => result.error)) throw posts.error ?? trace.error ?? products.error;

  const recent = posts.data ?? [];
  const known = new Map(recent.map((post) => [post.id, post]));
  let frontier = recent;
  for (let depth = 0; depth < 4; depth++) {
    const missing = [...new Set(frontier.flatMap((post) =>
      post.reply_to != null && !known.has(post.reply_to) ? [post.reply_to] : [],
    ))];
    if (!missing.length) break;
    const { data } = await db.from("posts").select(POST_COLUMNS).in("id", missing);
    frontier = data ?? [];
    for (const post of frontier) known.set(post.id, post);
  }

  const gift = gifts.data?.[0];
  const transferred = ingredientTransfer(gift?.data);
  return {
    thread: posts.error ? undefined : summarizeThread(recent, known),
    trace: trace.error ? undefined : trace.data as TourTrace | null,
    products: products.data,
    market: {
      hunts: hunts.data ? summarizeHunts(hunts.data) : null,
      meals: cooks.count == null ? null : { count: cooks.count, cookId: cooks.data?.[0]?.agent_id ?? null },
      transfers: gifts.count == null ? null : {
        count: gifts.count,
        latest: gift && transferred ? { ...transferred, fromId: gift.agent_id, toId: gift.target_id } : null,
      },
    },
  };
}, ["tour-slides", version], { revalidate: 10 });

export async function loadTour(): Promise<TourData> {
  const [town, slides] = await Promise.all([loadTown().catch(() => null), loadSlides()]);
  return { agents: null, world: null, updatedAt: new Date().toISOString(), ...town, ...slides };
}
