import { generateText, isStepCount, tool, type ToolSet } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIONS, READS, RULES, SET_MOOD, THINK } from "./prompt";

const first = (name: string) => name.split(" ")[0];

export const MODEL = process.env.SIM_MODEL || "openai/gpt-6-luna";
export const FALLBACK_MODEL = process.env.SIM_FALLBACK_MODEL || "google/gemini-2.5-flash-lite";
const MAX_ACTIONS = 5;
const MAX_ATTEMPTS = 8;
const MAX_STEPS = 10;
const REASONING_EFFORT = "none";
let primaryBlockedUntil = 0;

type Mind = { thoughts: string[]; mood: string | null; acted: number; attempts: number };
const outOfActions = (m: Mind) => m.acted >= MAX_ACTIONS || m.attempts >= MAX_ATTEMPTS;

type Step = { tool: string; args: unknown; result: unknown };

function buildTools(db: SupabaseClient, agentId: number, secret: string, mind: Mind, names: Map<number, string>) {
  const tools: ToolSet = {
    think: tool({ ...THINK, execute: async ({ thought }: { thought: string }) => { mind.thoughts.push(thought); return "ok"; } }),
    set_mood: tool({ ...SET_MOOD, execute: async ({ mood }: { mood: string }) => { mind.mood = mood; return "ok"; } }),
  };
  tools.read_market = tool({ ...READS.read_market, execute: async () => {
    const [products, orders] = await Promise.all([readProducts(db, 20), readOrders(db)]);
    return `MARKET (newest first):\n${fmtProducts(products, names)}\n\nFOOD ORDER BOOK (open):\n${fmtOrders(orders, names)}`;
  } });
  tools.read_feed = tool({ ...READS.read_feed, execute: async () => {
    const { data } = await db.from("posts").select("id,agent_id,reply_to,content,likes").order("id", { ascending: false }).limit(20);
    return fmtPosts((data ?? []).reverse(), names) || "(no posts yet)";
  } });
  tools.read_thread = tool({ ...READS.read_thread, execute: async ({ post_id }: { post_id: number }) => {
    const { data } = await db.from("posts").select("id,agent_id,reply_to,content,likes").or(`id.eq.${post_id},reply_to.eq.${post_id}`).order("id").limit(40);
    return fmtPosts(data ?? [], names) || `no_such_post: ${post_id}`;
  } });
  for (const [type, def] of Object.entries(ACTIONS)) {
    tools[type] = tool({
      ...(def as { description: string; inputSchema: typeof THINK.inputSchema }),
      execute: async (args: Record<string, unknown>) => {
        if (outOfActions(mind)) return { ok: false, error: "wake_over" };
        mind.attempts++;
        const action = type === "build" ? { ...args, type, text: args.description } : { ...args, type };
        const { data, error } = await db.rpc("act", { p_agent: agentId, p_action: action, p_secret: secret });
        if (error) throw error;
        if (data?.ok) mind.acted++;
        return data;
      },
    });
  }
  return tools;
}

async function think(system: string, prompt: string, tools: ToolSet, outOfActions: () => boolean) {
  const call = (model: string) =>
    generateText({
      model, system, prompt, tools,
      stopWhen: [isStepCount(MAX_STEPS), outOfActions],
      providerOptions: model.startsWith("openai/") ? { openai: { reasoningEffort: REASONING_EFFORT } } : undefined,
      abortSignal: AbortSignal.timeout(50000),
    });
  if (Date.now() >= primaryBlockedUntil) {
    try {
      return { result: await call(MODEL), model: MODEL };
    } catch (e) {
      if (!/free tier|credit|RestrictedModels|customer_verification/i.test(String(e))) throw e;
      primaryBlockedUntil = Date.now() + 60_000;
    }
  }
  return { result: await call(FALLBACK_MODEL), model: FALLBACK_MODEL };
}

type Agent = {
  id: number; name: string; handle: string | null; emoji: string; age: number | null; occupation: string | null;
  personality: string; backstory: string | null; traits: string[]; speaking_style: string | null;
  energy: number; coins: number; food: number; followers: number; likes_received: number; forage_xp?: number; mood: string; thought: string | null;
};

type Post = { id: number; agent_id: number; reply_to: number | null; content: string; likes: number };
type Product = { id: number; maker_id: number; name: string; description: string | null; kind: string; price: number; stock: number; sold: number };
type Order = { id: number; agent_id: number; side: string; qty: number; price: number };

const fmtPosts = (posts: Post[], names: Map<number, string>) =>
  posts.map((p) => `[post ${p.id}] ${names.get(p.agent_id)} (#${p.agent_id})${p.reply_to ? ` replying to post ${p.reply_to}` : ""}: ${p.content} (${p.likes} likes)`).join("\n");
const readProducts = async (db: SupabaseClient, n: number) =>
  ((await db.from("products").select("id,maker_id,name,description,kind,price,stock,sold").gt("stock", 0).order("id", { ascending: false }).limit(n)).data ?? []) as Product[];
const fmtProducts = (products: Product[], names: Map<number, string>) =>
  products.map((p) => `[product ${p.id}] "${p.name}" (${p.kind}) by ${names.get(p.maker_id)} (#${p.maker_id}), ${p.price} coins, ${p.stock} in stock. ${p.description ?? ""}`).join("\n") || "(nothing for sale)";
const readOrders = async (db: SupabaseClient) => {
  const [sells, buys] = await Promise.all([
    db.from("food_orders").select("id,agent_id,side,qty,price").eq("status", "open").eq("side", "sell").order("price").limit(8),
    db.from("food_orders").select("id,agent_id,side,qty,price").eq("status", "open").eq("side", "buy").order("price", { ascending: false }).limit(8),
  ]);
  return [...(sells.data ?? []), ...(buys.data ?? [])] as Order[];
};
const fmtOrders = (orders: Order[], names: Map<number, string>) =>
  orders.map((o) => `[order ${o.id}] ${names.get(o.agent_id)} (#${o.agent_id}) ${o.side}s ${o.qty} food at ${o.price} coins each`).join("\n") || "(no open orders)";

type Shared = {
  orders: string;
  deaths: string;
  world: { tick: number; food_price: number; food_stock: number };
  alive: number;
  names: Map<number, string>;
  richest: string;
  market: string;
};

export async function loadShared(db: SupabaseClient): Promise<Shared> {
  const [deaths, world, agents, products, orders] = await Promise.all([
    db.from("agents").select("name,died_tick").eq("alive", false).order("died_at", { ascending: false }).limit(5),
    db.from("world").select("tick,food_price,food_stock").eq("id", 1).single(),
    db.from("agents").select("id,name,alive,coins"),
    readProducts(db, 15),
    readOrders(db),
  ]);
  const names = new Map<number, string>();
  let alive = 0;
  for (const a of agents.data ?? []) {
    names.set(a.id, first(a.name));
    if (a.alive) alive++;
  }
  return {
    orders: fmtOrders(orders, names),
    deaths: (deaths.data ?? []).map((d) => `- ${JSON.stringify({ name: first(d.name), cause: "starved", tick: d.died_tick })}`).join("\n") || "(nobody has died yet)",
    world: world.data ?? { tick: 0, food_price: 12, food_stock: 0 },
    alive,
    names,
    market: fmtProducts(products, names),
    richest: (agents.data ?? []).filter((a) => a.alive).sort((a, b) => b.coins - a.coins).slice(0, 10)
      .map((a, i) => `${i + 1}. ${first(a.name)} (#${a.id}): ${a.coins} coins`).join("\n"),
  };
}

async function buildPrompt(db: SupabaseClient, me: Agent, s: Shared) {
  const [followees, myPostIds] = await Promise.all([
    db.from("follows").select("followee").eq("follower", me.id),
    db.from("posts").select("id").eq("agent_id", me.id).order("id", { ascending: false }).limit(30),
  ]);
  const near = Array.from({ length: 17 }, (_, i) => me.id - 8 + i).filter((x) => x !== me.id && x > 0);
  const feedIds = [...new Set([...near, ...(followees.data ?? []).map((f) => f.followee)])];
  const mine = (myPostIds.data ?? []).map((p) => p.id);
  const [dms, offersIn, offersOut, myPosts, history, owned, made, feedPosts] = await Promise.all([
    db.from("dms").select("from_id,to_id,content,created_at").or(`from_id.eq.${me.id},to_id.eq.${me.id}`).order("id", { ascending: false }).limit(16),
    db.from("offers").select("*").eq("to_id", me.id).eq("status", "open").order("id", { ascending: false }).limit(5),
    db.from("offers").select("*").eq("from_id", me.id).order("id", { ascending: false }).limit(4),
    db.from("posts").select("id,content,likes").eq("agent_id", me.id).order("id", { ascending: false }).limit(3),
    db.from("events").select("agent_id,kind,text").or(`agent_id.eq.${me.id},target_id.eq.${me.id}`).not("kind", "in", "(thought,death,dm)").order("id", { ascending: false }).limit(12),
    db.from("holdings").select("qty,products(name,kind)").eq("agent_id", me.id).gt("qty", 0),
    db.from("products").select("id,name,kind,price,stock,sold").eq("maker_id", me.id),
    db.from("posts").select("id,agent_id,reply_to,content,likes")
      .or(`agent_id.in.(${feedIds.join(",")})${mine.length ? `,reply_to.in.(${mine.join(",")})` : ""}`)
      .neq("agent_id", me.id).order("id", { ascending: false }).limit(15),
  ]);
  const nm = (id: number) => `${s.names.get(id) ?? "someone"} (#${id})`;
  const threads = new Map<number, { from: number; content: string }[]>();
  for (const d of (dms.data ?? []).reverse()) {
    const other = d.from_id === me.id ? d.to_id : d.from_id;
    if (!threads.has(other)) threads.set(other, []);
    threads.get(other)!.push({ from: d.from_id, content: d.content });
  }
  const dmText = [...threads.entries()]
    .map(([other, msgs]) => {
      return `Conversation with ${nm(other)}:\n` + msgs.map((m) => `  ${m.from === me.id ? "You" : s.names.get(m.from)}: ${m.content}`).join("\n");
    })
    .join("\n");
  const offerFmt = (o: { id: number; from_id: number; to_id: number; give_coins: number; give_food: number; want_coins: number; want_food: number; note: string | null; status: string }, incoming: boolean) =>
    incoming
      ? `[offer ${o.id}] from ${nm(o.from_id)}: they give ${o.give_food} food + ${o.give_coins} coins, they want ${o.want_food} food + ${o.want_coins} coins. "${o.note ?? ""}"`
      : `to ${nm(o.to_id)}: you give ${o.give_food} food + ${o.give_coins} coins for ${o.want_food} food + ${o.want_coins} coins -> ${o.status}`;

  const system = `Name: ${first(me.name)}

${RULES}`;

  const user = `Your id: #${me.id}. Tick: ${s.world.tick}. Beings alive: ${s.alive} of ${s.names.size}.
YOU: energy ${me.energy}/100, ${me.food} food, ${me.coins} coins, ${me.followers} followers, ${me.likes_received} likes received.
Commons store: ${s.world.food_stock} food left at ${s.world.food_price} coins each.

RECENT EVENTS involving you (newest last; [you] = your action, [engine] = automatic, [#id] = another being's action):
${(history.data ?? []).reverse().map((m) => `- ${m.kind === "auto_eat" ? "[engine]" : m.agent_id === me.id ? "[you]" : `[#${m.agent_id}]`} ${m.text}`).join("\n") || "(none)"}

Your recent posts: ${(myPosts.data ?? []).map((p) => `[post ${p.id}] "${p.content}" (${p.likes} likes)`).join("; ") || "(none)"}

YOU OWN: ${(owned.data ?? []).map((h) => { const pr = h.products as unknown as { name: string; kind: string } | null; return `${h.qty} × "${pr?.name}" (${pr?.kind})`; }).join(", ") || "nothing"}
PRODUCTS YOU MAKE: ${(made.data ?? []).map((p) => `[product ${p.id}] "${p.name}" (${p.kind}) ${p.price} coins, ${p.stock} in stock, ${p.sold} sold`).join("; ") || "none"}
Times you have foraged: ${me.forage_xp ?? 0}.

MOST COINS (leaderboard):
${s.richest}

YOUR FEED (latest posts from beings you follow, beings with ids within 8 of yours, and replies to your posts):
${fmtPosts(((feedPosts.data ?? []) as Post[]).reverse(), s.names) || "(empty)"}

RECENT DEATHS:
${s.deaths}

YOUR DMs:
${dmText || "(none)"}

OFFERS TO YOU (open):
${(offersIn.data ?? []).map((o) => offerFmt(o, true)).join("\n") || "(none)"}

YOUR RECENT OFFERS:
${(offersOut.data ?? []).map((o) => offerFmt(o, false)).join("\n") || "(none)"}`;
  return { system, user };
}

export async function runTurn(db: SupabaseClient, me: Agent, s: Shared, secret: string) {
  const { system, user } = await buildPrompt(db, me, s);
  const mind: Mind = { thoughts: [], mood: null, acted: 0, attempts: 0 };
  const tools = buildTools(db, me.id, secret, mind, s.names);
  let model = MODEL;
  let steps: Step[] = [];
  let finalText: string | null = null;
  let reasoning: string | null = null;
  let usage = { inputTokens: undefined as number | undefined, outputTokens: undefined as number | undefined };
  let error: string | null = null;
  let stopReason = "error";
  try {
    const r = await think(system, user, tools, () => outOfActions(mind));
    model = r.model;
    steps = r.result.steps.flatMap((st) => st.toolResults.map((tr) => ({ tool: tr.toolName, args: tr.input, result: tr.output })));
    finalText = r.result.text || null;
    reasoning = r.result.steps.map((st) => st.reasoningText).filter(Boolean).join("\n\n") || null;
    usage = r.result.totalUsage;
    stopReason = outOfActions(mind) ? "action_budget" : r.result.steps.length >= MAX_STEPS ? "step_limit" : `model_finished:${r.result.finishReason}`;
  } catch (e) {
    if (mind.attempts === 0 && mind.thoughts.length === 0) throw e;
    error = String(e).slice(0, 500);
  }
  const { error: dbError } = await db.rpc("finish_turn", {
    p_agent: me.id,
    p_thought: mind.thoughts.length ? mind.thoughts.join("\n") : null,
    p_mood: mind.mood,
    p_trace: {
      tick: s.world.tick, model, reasoning_effort: model.startsWith("openai/") ? REASONING_EFFORT : "provider default", stop_reason: stopReason, prompt: `${system}\n\n---\n\n${user}`, reasoning, steps, final_text: finalText, error,
      input_tokens: usage.inputTokens ?? null, output_tokens: usage.outputTokens ?? null,
    },
    p_secret: secret,
  });
  if (dbError) throw dbError;
  return { id: me.id, name: me.name, model, thought: mind.thoughts.join(" ") || null, mood: mind.mood, steps: steps.map((x) => x.tool), error };
}
