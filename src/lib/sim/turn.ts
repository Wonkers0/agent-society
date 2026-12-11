import { generateText, isStepCount, tool, type ModelMessage, type ToolSet } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIONS, CLAN_TOOLS, READS, RULES } from "./prompt";

const first = (name: string) => name.split(" ")[0];

export const MODEL = process.env.SIM_MODEL || "openai/gpt-6-luna";
export const FALLBACK_MODEL = process.env.SIM_FALLBACK_MODEL || "google/gemini-2.5-flash-lite";
const MAX_STEPS = 30;
const KEEP_MESSAGES = 40;
const CHUNK_MS = 12_000;
const BYOK_KEY = process.env.OPENAI_BYOK_KEY;
const REASONING_EFFORT = "none";
let primaryBlockedUntil = 0;


type Step = { tool: string; args: unknown; result: unknown };

export function buildTools(db: SupabaseClient, agentId: number, secret: string, names: Map<number, string>) {
  const tools: ToolSet = {};
  tools.read_market = tool({ ...READS.read_market, execute: async () => {
    return `MARKET (in stock, newest first, up to 20):\n${fmtProducts(await readProducts(db, 20), names)}`;
  } });
  tools.read_feed = tool({ ...READS.read_feed, execute: async () => {
    const [{ data }, boosted] = await Promise.all([
      db.from("posts").select("id,agent_id,reply_to,content,likes").order("id", { ascending: false }).limit(20),
      readBoosted(db),
    ]);
    return `${boosted ? `BOOSTED:\n${fmtPosts(boosted, names)}\n\n` : ""}${fmtPosts((data ?? []).reverse(), names) || "(no posts yet)"}`;
  } });
  tools.read_thread = tool({ ...READS.read_thread, execute: async ({ post_id }: { post_id: number }) => {
    const { data } = await db.from("posts").select("id,agent_id,reply_to,content,likes").or(`id.eq.${post_id},reply_to.eq.${post_id}`).order("id").limit(40);
    return fmtPosts(data ?? [], names) || `no_such_post: ${post_id}`;
  } });
  tools.read_leaderboard = tool({ ...READS.read_leaderboard, execute: async ({ page }: { page: number | null }) => {
    const n = Math.max(1, page ?? 1), from = (n - 1) * 10;
    const { data, count } = await db.from("agents").select("id,name,coins", { count: "exact" }).eq("alive", true)
      .order("coins", { ascending: false }).order("id").range(from, from + 9);
    const pages = Math.max(1, Math.ceil((count ?? 0) / 10));
    if (!data?.length) return `no_such_page: ${n} (pages: ${pages})`;
    return `RICHEST LIVING BEINGS, page ${n} of ${pages}:\n${data.map((a, i) => `${from + i + 1}. ${first(a.name)} (#${a.id}): ${a.coins} coins`).join("\n")}`;
  } });
  tools.read_hunts = tool({ ...READS.read_hunts, execute: async ({ being_id }: { being_id: number }) => {
    const { data: hunts } = await db.from("hunts").select("id,opened_tick,status,created_at").eq("opener", being_id).order("id", { ascending: false }).limit(10);
    const who = `${names.get(being_id) ?? "?"} (#${being_id})`;
    if (!hunts?.length) return `${who} has not started any hunts.`;
    const ids = hunts.map((h) => h.id);
    const [{ data: members }, { data: results }, { data: gifts }] = await Promise.all([
      db.from("hunt_members").select("hunt_id,agent_id").in("hunt_id", ids),
      db.from("events").select("data,created_at").eq("kind", "hunt").eq("agent_id", being_id).in("data->>hunt_id", ids.map(String)).not("data->succeeded", "is", null),
      db.from("events").select("target_id,text,created_at").eq("kind", "gift").eq("agent_id", being_id).gte("created_at", hunts[hunts.length - 1].created_at).order("id"),
    ]);
    const spoils = new Map((results ?? []).map((r) => [Number(r.data.hunt_id), r.data]));
    const endedAt = new Map((results ?? []).map((r) => [Number(r.data.hunt_id), new Date(r.created_at).getTime()]));
    const lines = hunts.map((h) => {
      const from = endedAt.get(h.id) ?? new Date(h.created_at).getTime();
      const joiners = (members ?? []).filter((m) => m.hunt_id === h.id && m.agent_id !== being_id).map((m) => m.agent_id);
      const sp = spoils.get(h.id);
      const got = h.status === "succeeded" && sp ? ` Spoils to the starter: ${sp.grain ?? 0} grain, ${sp.fish ?? 0} fish, ${sp.fruit ?? 0} fruit.` : "";
      const gave = h.status === "succeeded" ? ` Given by the starter to each joiner since this hunt ended: ${joiners.map((j) => {
        const g = (gifts ?? []).filter((e) => e.target_id === j && new Date(e.created_at).getTime() >= from);
        return `${names.get(j) ?? "?"} (#${j}): ${g.length ? g.map((e) => e.text.replace(/^.*? gave .*? /, "").replace(/\.$/, "")).join(", ") : "nothing"}`;
      }).join("; ") || "no joiners"}.` : "";
      return `- hunt ${h.id} (opened tick ${h.opened_tick}, ${h.status}): joiners ${joiners.map((j) => `${names.get(j) ?? "?"} (#${j})`).join(", ") || "none"}.${got}${gave}`;
    });
    return `HUNTS STARTED BY ${who}, latest ${hunts.length}:\n${lines.join("\n")}`;
  } });
  for (const [type, def] of Object.entries(ACTIONS)) {
    tools[type] = tool({
      ...(def as { description: string; inputSchema: typeof READS.read_thread.inputSchema }),
      execute: async (args: Record<string, unknown>) => {
        const action = type === "build" ? { ...args, type, text: args.description } : { ...args, type };
        const { data, error } = await db.rpc("act", { p_agent: agentId, p_action: action, p_secret: secret });
        if (error) throw error;
        return data;
      },
    });
  }
  for (const [type, def] of Object.entries(CLAN_TOOLS)) {
    tools[type] = tool({
      ...def,
      execute: async (args: Record<string, unknown>) => {
        const { data, error } = await db.rpc("clan_action", { p_agent: agentId, p_action: { ...args, type }, p_secret: secret });
        if (error) throw error;
        return data;
      },
    });
  }
  return tools;
}

type Partial_ = { steps: Step[]; messages: ModelMessage[] };
async function think(system: string, messages: ModelMessage[], tools: ToolSet, partial: Partial_) {
  const t0 = Date.now();
  const call = (model: string) =>
    generateText({
      model, system, messages, tools,
      stopWhen: [isStepCount(MAX_STEPS), () => Date.now() - t0 > CHUNK_MS],
      onStepFinish: (st) => {
        partial.steps.push(...st.toolResults.map((tr) => ({ tool: tr.toolName, args: tr.input, result: tr.output })));
        partial.messages = st.response.messages;
      },
      providerOptions: model.startsWith("openai/")
        ? { openai: { reasoningEffort: REASONING_EFFORT }, ...(BYOK_KEY ? { gateway: { byok: { openai: [{ apiKey: BYOK_KEY }] } } } : {}) }
        : undefined,
      abortSignal: AbortSignal.timeout(25000),
      maxRetries: 0,
    });
  const withRetry = async (model: string) => {
    for (;;) {
      try {
        return await call(model);
      } catch (e) {
        const limited = /429|rate.?limit|too many requests/i.test(String(e)) || (e as { statusCode?: number }).statusCode === 429;
        if (!limited || partial.steps.length > 0 || Date.now() - t0 > CHUNK_MS) throw e;
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 1200));
      }
    }
  };
  if (Date.now() >= primaryBlockedUntil) {
    try {
      return { result: await withRetry(MODEL), model: MODEL };
    } catch (e) {
      if (!/free tier|credit|RestrictedModels|customer_verification/i.test(String(e))) throw e;
      primaryBlockedUntil = Date.now() + 60_000;
    }
  }
  return { result: await withRetry(FALLBACK_MODEL), model: FALLBACK_MODEL };
}

type Agent = {
  id: number; name: string; handle: string | null; emoji: string; age: number | null; occupation: string | null;
  personality: string; backstory: string | null; traits: string[]; speaking_style: string | null;
  energy: number; coins: number; food: number; followers: number; likes_received: number; forage_xp?: number; skill: string; grain: number; fish: number; fruit: number; mood: string; thought: string | null;
  convo: ModelMessage[] | null; seen_at: string | null;
};

type Post = { id: number; agent_id: number; reply_to: number | null; content: string; likes: number };
type Product = { id: number; maker_id: number; name: string; description: string | null; kind: string; quality: number; price: number; stock: number; sold: number };

async function readBoosted(db: SupabaseClient): Promise<Post[] | null> {
  const { data: w } = await db.from("world").select("tick").eq("id", 1).single();
  const { data } = await db.from("posts").select("id,agent_id,reply_to,content,likes").gte("boosted_until_tick", w?.tick ?? 0).order("boost_coins", { ascending: false }).limit(5);
  return data?.length ? data : null;
}
const fmtPosts = (posts: Post[], names: Map<number, string>) =>
  posts.map((p) => `[post ${p.id}] ${names.get(p.agent_id)} (#${p.agent_id})${p.reply_to ? ` replying to post ${p.reply_to}` : ""}: ${p.content} (${p.likes} likes)`).join("\n");
const readProducts = async (db: SupabaseClient, n: number) =>
  ((await db.from("products").select("id,maker_id,name,description,kind,quality,price,stock,sold").gt("stock", 0).order("id", { ascending: false }).limit(n)).data ?? []) as Product[];
const fmtKind = ({ kind, quality }: { kind: string; quality: number }) =>
  kind === "tool" ? `tool, quality ${quality}/3` : kind;
const fmtProducts = (products: Product[], names: Map<number, string>) =>
  products.map((p) => `[product ${p.id}] "${p.name}" (${fmtKind(p)}) by ${names.get(p.maker_id)} (#${p.maker_id}), base price ${p.price} coins, ${p.stock} in stock. ${p.description ?? ""}`).join("\n") || "(nothing for sale)";

type Shared = {
  deaths: string;
  world: {
    tick: number;
    food_price: number;
    food_stock: number;
    wild_food: number;
    active_event?: string | null;
    active_event_title?: string | null;
    active_event_summary?: string | null;
    active_event_ends_tick?: number | null;
  };
  alive: number;
  names: Map<number, string>;
  richest: string;
  boosted: string;
};

export async function loadShared(db: SupabaseClient): Promise<Shared> {
  const [deaths, world, agents, boosted] = await Promise.all([
    db.from("agents").select("id,name,died_tick").eq("alive", false).order("died_at", { ascending: false }).limit(5),
    db.from("world").select("*").eq("id", 1).single(),
    db.from("agents").select("id,name,alive,coins"),
    readBoosted(db),
  ]);
  const names = new Map<number, string>();
  let alive = 0;
  for (const a of agents.data ?? []) {
    names.set(a.id, first(a.name));
    if (a.alive) alive++;
  }
  return {
    deaths: (deaths.data ?? []).map((d) => `- ${JSON.stringify({ name: first(d.name), id: `#${d.id}`, cause: "starved", tick: d.died_tick })}`).join("\n") || "(nobody has died yet)",
    world: world.data ?? { tick: 0, food_price: 12, food_stock: 0, wild_food: 0 },
    alive,
    names,
    richest: (agents.data ?? []).filter((a) => a.alive).sort((a, b) => b.coins - a.coins).slice(0, 10)
      .map((a, i) => `${i + 1}. ${first(a.name)} (#${a.id}): ${a.coins} coins`).join("\n"),
    boosted: boosted ? fmtPosts(boosted, names) : "(none)",
  };
}

async function buildUpdate(db: SupabaseClient, me: Agent, s: Shared, secret: string) {
  const since = me.seen_at ?? "1970-01-01";
  const { data: u, error: uErr } = await db.rpc("agent_update", { p_agent: me.id, p_since: since, p_secret: secret });
  if (uErr) throw new Error(`agent_update: ${uErr.message}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (k: string) => ({ data: ((u ?? {}) as Record<string, unknown[]>)[k] ?? [] }) as { data: any[] };
  const [dms, offersIn, offersOut, history, made, replies] = ["dms", "offers_in", "offers_out", "history", "made", "replies"].map(d);
  const owned = d("owned");
  const hunt = (u as { hunt?: { id: number; members: number; closes_tick: number } | null } | null)?.hunt ?? null;
  const cap = (k: string, n: number) => (d(k).data.length >= n ? ` (partial: showing the latest ${n}; more exist)` : "");
  const nm = (id: number) => `${s.names.get(id) ?? "someone"} (#${id})`;
  const dmText = ((dms.data ?? []) as { from_id: number; content: string }[]).reverse().map((d) => `${nm(d.from_id)}: ${d.content}`).join("\n");
  const offerFmt = (o: { id: number; from_id: number; to_id: number; give_coins: number; give_food: number; want_coins: number; want_food: number; note: string | null; status: string }, incoming: boolean) =>
    incoming
      ? `[offer ${o.id}] from ${nm(o.from_id)}: they give ${o.give_food} food + ${o.give_coins} coins, they want ${o.want_food} food + ${o.want_coins} coins. "${o.note ?? ""}"`
      : `to ${nm(o.to_id)}: you give ${o.give_food} food + ${o.give_coins} coins for ${o.want_food} food + ${o.want_coins} coins -> ${o.status}`;

  const worldEvent = s.world.active_event
    ? `\nWORLD EVENT (until tick ${s.world.active_event_ends_tick}): ${s.world.active_event_title} — ${s.world.active_event_summary}`
    : "";
  const user = `UPDATE. Tick: ${s.world.tick}. Your id: #${me.id}. Beings alive: ${s.alive} of ${s.names.size}.${worldEvent}
YOU: energy ${me.energy}/100, ${me.food} food, ${me.coins} coins, ${me.followers} followers, ${me.likes_received} likes received.
YOU OWN: ${(owned.data ?? []).map((h) => `${h.qty} × "${h.name}" (${fmtKind(h)})`).join(", ") || "nothing"}
PRODUCTS YOU MAKE: ${(made.data ?? []).map((p) => `[product ${p.id}] "${p.name}" (${fmtKind(p)}) base price ${p.price} coins, ${p.stock} in stock`).join("; ") || "none"}
YOUR SKILL: ${me.skill}. INGREDIENTS: ${me.grain} grain, ${me.fish} fish, ${me.fruit} fruit.
YOUR OPEN HUNT: ${hunt ? `hunt ${hunt.id}, ${hunt.members} member(s), closes at tick ${hunt.closes_tick}` : "none"}

EVENTS involving you since your last update${cap("history", 15)} (newest last; [you] = your action, [engine] = automatic, [#id] = another being's action):
${(history.data ?? []).reverse().map((m) => `- ${m.kind === "auto_eat" ? "[engine]" : m.agent_id === me.id ? "[you]" : `[#${m.agent_id}]`} ${m.text}`).join("\n") || "(none)"}

NEW REPLIES to your posts${cap("replies", 15)}:
${fmtPosts(((replies.data ?? []) as Post[]).reverse(), s.names) || "(none)"}

NEW DMs to you${cap("dms", 20)}:
${dmText || "(none)"}

OFFERS TO YOU (open)${cap("offers_in", 5)}:
${(offersIn.data ?? []).map((o) => offerFmt(o, true)).join("\n") || "(none)"}

YOUR OFFERS since your last update${cap("offers_out", 4)}:
${(offersOut.data ?? []).map((o) => offerFmt(o, false)).join("\n") || "(none)"}

BOOSTED POSTS:
${s.boosted}

RECENT DEATHS:
${s.deaths}`;
  return user;
}

const trim = (msgs: ModelMessage[]) => {
  if (msgs.length <= KEEP_MESSAGES) return msgs;
  let i = msgs.length - KEEP_MESSAGES;
  while (i < msgs.length && msgs[i].role !== "user") i++;
  return msgs.slice(i);
};

export async function runTurn(db: SupabaseClient, me: Agent, s: Shared, secret: string) {
  const started = new Date().toISOString();
  const system = `Name: ${first(me.name)}\n\n${RULES.replace("There are 300 beings", `There are ${s.names.size} beings`)}`;
  const update = await buildUpdate(db, me, s, secret);
  const history = Array.isArray(me.convo) ? me.convo : [];
  const messages: ModelMessage[] = [...history, { role: "user", content: update }];
  const tools = buildTools(db, me.id, secret, s.names);
  let model = MODEL;
  let steps: Step[] = [];
  let finalText: string | null = null;
  let reasoning: string | null = null;
  let usage = { inputTokens: undefined as number | undefined, outputTokens: undefined as number | undefined };
  let error: string | null = null;
  let stopReason = "error";
  let convo = messages;
  const partial: Partial_ = { steps: [], messages: [] };
  try {
    const r = await think(system, messages, tools, partial);
    model = r.model;
    steps = r.result.steps.flatMap((st) => st.toolResults.map((tr) => ({ tool: tr.toolName, args: tr.input, result: tr.output })));
    finalText = r.result.text || null;
    reasoning = r.result.steps.map((st) => st.reasoningText).filter(Boolean).join("\n\n") || null;
    usage = r.result.totalUsage;
    stopReason = r.result.finishReason === "tool-calls" ? "chunk_boundary" : `model_finished:${r.result.finishReason}`;
    convo = [...messages, ...r.result.response.messages];
  } catch (e) {
    error = String(e).slice(0, 500);
    if (partial.steps.length === 0) throw e;
    steps = partial.steps;
    convo = [...messages, ...partial.messages];
    stopReason = "aborted";
  }
  const { error: dbError } = await db.rpc("finish_turn", {
    p_agent: me.id,
    p_thought: null,
    p_mood: null,
    p_trace: {
      tick: s.world.tick, model, reasoning_effort: model.startsWith("openai/") ? REASONING_EFFORT : "provider default", stop_reason: stopReason,
      prompt: history.length ? update : `${system}\n\n---\n\n${update}`, reasoning, steps, final_text: finalText, error,
      input_tokens: usage.inputTokens ?? null, output_tokens: usage.outputTokens ?? null,
    },
    p_secret: secret,
  });
  if (dbError) throw dbError;
  const { error: saveError } = await db.rpc("save_convo", { p_agent: me.id, p_convo: trim(convo), p_seen: started, p_secret: secret });
  if (saveError) throw saveError;
  return { id: me.id, name: me.name, model, steps: steps.map((x) => x.tool), error, stopReason };
}
