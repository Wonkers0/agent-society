import { createClient } from "@supabase/supabase-js";
import { firstName, type Agent, type Product, type World } from "@/components/types";
import { busiestThread } from "./thread";

export type TourAgent = Pick<Agent, "id" | "name" | "emoji" | "energy" | "alive" | "died_at" | "death_note">;
type TourProduct = Pick<Product, "id" | "maker_id" | "name" | "description" | "kind" | "price" | "stock" | "sold">;
type TourWorld = Pick<World, "tick" | "food_price" | "food_stock">;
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
  const [agents, posts, trace, products, world] = await Promise.all([
    db.from("agents").select("id,name,emoji,energy,alive,died_at,death_note").order("id").limit(1000),
    db.from("posts").select(POST_COLUMNS).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(300),
    db.from("traces").select("id,agent_id,model,steps,error,created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    db.from("products").select("id,maker_id,name,description,kind,price,stock,sold").order("sold", { ascending: false }).order("id", { ascending: false }).limit(12),
    db.from("world").select("tick,food_price,food_stock").eq("id", 1).maybeSingle(),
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

  return {
    agents: agents.data?.map(firstName) ?? null,
    thread: posts.error ? undefined : busiestThread(recent, known),
    trace: trace.error ? undefined : trace.data as TourTrace | null,
    products: products.data,
    world: world.data,
    updatedAt: new Date().toISOString(),
  };
}
