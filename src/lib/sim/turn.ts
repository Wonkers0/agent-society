import { generateObject } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RULES, turnSchema } from "./prompt";

export const MODEL = process.env.SIM_MODEL || "openai/gpt-6-luna";
export const FALLBACK_MODEL = process.env.SIM_FALLBACK_MODEL || "google/gemini-2.5-flash-lite";
let primaryBlockedUntil = 0;

async function think(system: string, prompt: string) {
  const call = (model: string) =>
    generateObject({ model, schema: turnSchema, system, prompt, abortSignal: AbortSignal.timeout(45000) });
  if (Date.now() >= primaryBlockedUntil) {
    try {
      return { ...(await call(MODEL)), model: MODEL };
    } catch (e) {
      if (!/free tier|credit|RestrictedModels|customer_verification/i.test(String(e))) throw e;
      primaryBlockedUntil = Date.now() + 60_000;
    }
  }
  return { ...(await call(FALLBACK_MODEL)), model: FALLBACK_MODEL };
}

type Agent = {
  id: number; name: string; handle: string | null; emoji: string; age: number | null; occupation: string | null;
  personality: string; backstory: string | null; traits: string[]; speaking_style: string | null;
  energy: number; coins: number; food: number; followers: number; likes_received: number; mood: string; thought: string | null;
};

type Shared = {
  feed: string;
  deaths: string;
  world: { tick: number; food_price: number; food_stock: number };
  alive: number;
  names: Map<number, string>;
  weakest: string;
  richest: string;
};

type Row = { id: number; name: string; alive: boolean; energy: number; food: number; coins: number; followers: number };
const ranked = (rows: Row[] | null, cmp: (a: Row, b: Row) => number) =>
  (rows ?? []).filter((a) => a.alive).sort(cmp).slice(0, 5)
    .map((a) => `- ${a.name} (#${a.id}): energy ${a.energy}, ${a.food} food, ${a.coins} coins, ${a.followers} followers`).join("\n");

export async function loadShared(db: SupabaseClient): Promise<Shared> {
  const [posts, deaths, world, agents] = await Promise.all([
    db.from("posts").select("id,agent_id,reply_to,content,likes,created_at").order("id", { ascending: false }).limit(18),
    db.from("events").select("text,created_at").eq("kind", "death").order("id", { ascending: false }).limit(5),
    db.from("world").select("tick,food_price,food_stock").eq("id", 1).single(),
    db.from("agents").select("id,name,alive,energy,food,coins,followers"),
  ]);
  const names = new Map<number, string>();
  let alive = 0;
  for (const a of agents.data ?? []) {
    names.set(a.id, a.name);
    if (a.alive) alive++;
  }
  const feed = (posts.data ?? [])
    .reverse()
    .map((p) => `[post ${p.id}] ${names.get(p.agent_id)} (#${p.agent_id})${p.reply_to ? ` replying to post ${p.reply_to}` : ""}: ${p.content} (${p.likes} likes)`)
    .join("\n");
  return {
    feed: feed || "(the feed is empty, nobody has posted yet)",
    deaths: (deaths.data ?? []).map((d) => `- ${d.text}`).join("\n") || "(nobody has died yet)",
    world: world.data ?? { tick: 0, food_price: 12, food_stock: 0 },
    alive,
    names,
    weakest: ranked(agents.data, (a, b) => a.energy - b.energy),
    richest: ranked(agents.data, (a, b) => b.coins - a.coins),
  };
}

async function buildPrompt(db: SupabaseClient, me: Agent, s: Shared) {
  const [dms, offersIn, offersOut, myPosts, memory] = await Promise.all([
    db.from("dms").select("from_id,to_id,content,created_at").or(`from_id.eq.${me.id},to_id.eq.${me.id}`).order("id", { ascending: false }).limit(16),
    db.from("offers").select("*").eq("to_id", me.id).eq("status", "open").order("id", { ascending: false }).limit(5),
    db.from("offers").select("*").eq("from_id", me.id).order("id", { ascending: false }).limit(4),
    db.from("posts").select("id,content,likes").eq("agent_id", me.id).order("id", { ascending: false }).limit(3),
    db.from("events").select("text").eq("agent_id", me.id).eq("kind", "thought").order("id", { ascending: false }).limit(3),
  ]);
  const myIds = (myPosts.data ?? []).map((p) => p.id);
  const replies = myIds.length
    ? await db.from("posts").select("agent_id,reply_to,content").in("reply_to", myIds).neq("agent_id", me.id).order("id", { ascending: false }).limit(5)
    : { data: [] as { agent_id: number; reply_to: number; content: string }[] };
  const nm = (id: number) => `${s.names.get(id) ?? "someone"} (#${id})`;
  const threads = new Map<number, { from: number; content: string }[]>();
  for (const d of (dms.data ?? []).reverse()) {
    const other = d.from_id === me.id ? d.to_id : d.from_id;
    if (!threads.has(other)) threads.set(other, []);
    threads.get(other)!.push({ from: d.from_id, content: d.content });
  }
  const unanswered: string[] = [];
  const dmText = [...threads.entries()]
    .map(([other, msgs]) => {
      const last = msgs[msgs.length - 1];
      if (last.from === me.id) unanswered.push(nm(other));
      return `Conversation with ${nm(other)}:\n` + msgs.map((m) => `  ${m.from === me.id ? "You" : s.names.get(m.from)}: ${m.content}`).join("\n");
    })
    .join("\n");
  const offerFmt = (o: { id: number; from_id: number; to_id: number; give_coins: number; give_food: number; want_coins: number; want_food: number; note: string | null; status: string }, incoming: boolean) =>
    incoming
      ? `[offer ${o.id}] from ${nm(o.from_id)}: they give ${o.give_food} food + ${o.give_coins} coins, they want ${o.want_food} food + ${o.want_coins} coins. "${o.note ?? ""}"`
      : `to ${nm(o.to_id)}: you give ${o.give_food} food + ${o.give_coins} coins for ${o.want_food} food + ${o.want_coins} coins -> ${o.status}`;

  const system = `You are ${me.name} (#${me.id}), one of ${s.names.size} beings living in a small society. ${me.age ? `You are ${me.age}. ` : ""}${me.occupation ? `You were ${me.occupation}. ` : ""}${me.personality}${me.backstory ? " " + me.backstory : ""}${me.traits?.length ? ` Traits: ${me.traits.join(", ")}.` : ""}${me.speaking_style ? ` You speak: ${me.speaking_style}.` : ""}
Nobody gave you a purpose. You are free to do whatever you want, or nothing. The others are beings like you.

${RULES}

Be yourself. Write posts and DMs in your own voice, short like real social media. Never mention being an AI or a simulation.`;

  const hungry = me.energy <= 20 ? " You feel weak and dizzy from hunger." : me.energy <= 40 ? " Your stomach is growling." : "";
  const user = `Time ${s.world.tick}. ${s.alive} beings are still alive.
YOU: energy ${me.energy}/100, ${me.food} food, ${me.coins} coins, ${me.followers} followers, ${me.likes_received} likes received.${hungry}
Commons store: ${s.world.food_stock} food left at ${s.world.food_price} coins each.

Your recent private thoughts:
${(memory.data ?? []).reverse().map((m) => `- ${m.text}`).join("\n") || "(you just woke up for the first time)"}

Your recent posts: ${(myPosts.data ?? []).map((p) => `[post ${p.id}] "${p.content}" (${p.likes} likes)`).join("; ") || "(none)"}

Replies to your posts: ${(replies.data ?? []).map((r) => `${nm(r.agent_id)} on post ${r.reply_to}: "${r.content}"`).join("; ") || "(none)"}

LOWEST ENERGY RIGHT NOW:
${s.weakest}

MOST COINS RIGHT NOW:
${s.richest}

PUBLIC FEED (latest):
${s.feed}

RECENT DEATHS:
${s.deaths}

YOUR DMs:
${dmText || "(nobody has ever messaged you, and you have never messaged anyone)"}
${unanswered.length ? `Still no reply from: ${unanswered.join(", ")}.` : ""}

OFFERS TO YOU (open):
${(offersIn.data ?? []).map((o) => offerFmt(o, true)).join("\n") || "(none)"}

YOUR RECENT OFFERS:
${(offersOut.data ?? []).map((o) => offerFmt(o, false)).join("\n") || "(none)"}

What goes through your mind, and what do you do?`;
  return { system, user };
}

export async function runTurn(db: SupabaseClient, me: Agent, s: Shared, secret: string) {
  const { system, user } = await buildPrompt(db, me, s);
  const { object, model } = await think(system, user);
  const { error } = await db.rpc("apply_turn", {
    p_agent: me.id,
    p_thought: object.thought,
    p_mood: object.mood,
    p_actions: object.actions,
    p_secret: secret,
  });
  if (error) throw error;
  return { id: me.id, name: me.name, model, ...object };
}
