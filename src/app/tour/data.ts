import { createClient } from "@supabase/supabase-js";
import { INGREDIENTS, ingredientTransfer } from "@/components/economy-activity";
import { firstName, type Agent, type Product, type World } from "@/components/types";
import { summarizeHunts } from "./market";
import { busiestThread } from "./thread";

export type TourAgent = Pick<Agent, "id" | "name" | "emoji" | "energy" | "alive" | "died_at" | "death_note">;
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

export type TourData = {
  agents: TourAgent[] | null;
  thread: ReturnType<typeof busiestThread> | undefined;
  trace: TourTrace | null | undefined;
  products: TourProduct[] | null;
  world: TourWorld | null;
  market: TourMarketActivity;
  updatedAt: string;
};

const POST_COLUMNS = "id,agent_id,reply_to,content,likes,created_at";

export async function loadTour(): Promise<TourData | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const db = createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const [agents, posts, trace, products, world, hunts, cooks, gifts] = await Promise.all([
    db.from("agents").select("id,name,emoji,energy,alive,died_at,death_note").order("id").limit(5000),
    db.from("posts").select(POST_COLUMNS).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(300),
    db.from("traces").select("id,agent_id,model,steps,error,created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    db.from("products").select("id,maker_id,name,description,kind,quality,price,stock,sold").order("sold", { ascending: false }).order("id", { ascending: false }).limit(6),
    db.from("world").select("tick").eq("id", 1).maybeSingle(),
    db.from("hunts").select("status").order("id", { ascending: false }).limit(30),
    db.from("events").select("agent_id", { count: "exact" }).eq("kind", "cook").gte("created_at", since)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1),
    db.from("events").select("agent_id,target_id,data", { count: "exact" }).eq("kind", "gift")
      .in("data->>item", [...INGREDIENTS]).gte("created_at", since)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1),
  ]);
  if ([agents, posts, trace, products, world].every((result) => result.error)) return null;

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
    agents: agents.data?.map(firstName) ?? null,
    thread: posts.error ? undefined : busiestThread(recent, known),
    trace: trace.error ? undefined : trace.data as TourTrace | null,
    products: products.data,
    world: world.data,
    market: {
      hunts: hunts.data ? summarizeHunts(hunts.data) : null,
      meals: cooks.count == null ? null : { count: cooks.count, cookId: cooks.data?.[0]?.agent_id ?? null },
      transfers: gifts.count == null ? null : {
        count: gifts.count,
        latest: gift && transferred ? { ...transferred, fromId: gift.agent_id, toId: gift.target_id } : null,
      },
    },
    updatedAt: new Date().toISOString(),
  };
}
