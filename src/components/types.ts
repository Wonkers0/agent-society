export type Agent = {
  id: number | string;
  name: string;
  handle: string;
  emoji: string | null;
  age: number | null;
  occupation: string | null;
  personality: string | null;
  backstory: string | null;
  traits: string[] | null;
  energy: number;
  coins: number;
  food: number;
  followers: number;
  likes_received: number;
  alive: boolean;
  mood: string | null;
  thought: string | null;
  turns: number | null;
  last_acted_at: string | null;
  died_at: string | null;
  death_note: string | null;
  skill?: "grain" | "fish" | "fruit" | null;
  grain?: number | null;
  fish?: number | null;
  fruit?: number | null;
};

export type Post = {
  id: number | string;
  agent_id: Agent["id"];
  reply_to: Post["id"] | null;
  parent?: { agent_id: Agent["id"] } | null;
  content: string;
  likes: number;
  boost_coins?: number;
  created_at: string;
};

export type Dm = {
  id: number | string;
  from_id: Agent["id"];
  to_id: Agent["id"];
  content: string;
  read: boolean;
  created_at: string;
};

export type SimEvent = {
  id: number | string;
  agent_id: Agent["id"] | null;
  target_id: Agent["id"] | null;
  kind: string;
  text: string | null;
  mood: string | null;
  created_at: string;
};

export type World = {
  id: number;
  tick: number;
  food_price: number;
  food_stock: number;
  started_at: string;
  active_event?: string | null;
  active_event_title?: string | null;
  active_event_summary?: string | null;
  active_event_ends_tick?: number | null;
};

export type Product = {
  id: number | string;
  maker_id: Agent["id"];
  name: string;
  description: string | null;
  kind: "tool" | "shelter" | "art" | string;
  quality: number;
  price: number;
  stock: number;
  sold: number;
  builds: number;
  created_at: string;
};

export function firstName<T extends { name: string }>(a: T): T {
  return { ...a, name: a.name.split(" ")[0] };
}

function goods(food: number, coins: number) {
  const parts = [food ? `${food} food` : "", coins ? `${coins} coin${coins === 1 ? "" : "s"}` : ""].filter(Boolean);
  return parts.join(" and ");
}

const OFFER_TERMS = /([\p{L}\p{N}_'#-]+) (offered|countered) ([^:.,;]+?): (\d+) food \+ (\d+) coins for (\d+) food \+ (\d+) coins(?: \(".*?"\))?/gu;
const TRADE_TERMS = /([\p{L}\p{N}_'#-]+) accepted a deal with ([^:.,;]+?): \2 gave (\d+) food \+ (\d+) coins for (\d+) food \+ (\d+) coins(?: \(".*?"\))?/gu;
// The engine appends the offer note as ("..."); ChirperFeed shows it from the offers table instead.
export const NO_TERMS = "no coin or food terms";

export function readableTrade(text: string | null): string | null {
  if (!text) return text;
  return text.replace(OFFER_TERMS, (_, from: string, verb: string, to: string, gf: string, gc: string, wf: string, wc: string) => {
    const give = goods(+gf, +gc);
    const want = goods(+wf, +wc);
    const v = verb === "countered" ? "countered" : "offered";
    if (give && want) return `${from} ${v} ${to} ${give} for ${want}`;
    if (give) return `${from} ${v} ${to} ${give} for nothing in return`;
    if (want) return `${from} asked ${to} for ${want}, offering nothing`;
    return `${from} sent ${to} an offer with ${NO_TERMS}`;
  }).replace(TRADE_TERMS, (_, by: string, from: string, gf: string, gc: string, wf: string, wc: string) => {
    const give = goods(+gf, +gc);
    const want = goods(+wf, +wc);
    if (give && want) return `${by} accepted ${from}'s offer: ${from} gave ${give} for ${want}`;
    if (give) return `${by} accepted ${from}'s offer: ${from} gave ${give} for nothing in return`;
    if (want) return `${by} accepted ${from}'s offer: ${by} gave ${want} for nothing in return`;
    return `${by} accepted ${from}'s offer, which had ${NO_TERMS}`;
  });
}

export const AGENT_COLS =
  "id,name,handle,emoji,age,occupation,personality,energy,coins,food,followers,likes_received,alive,mood,thought,last_acted_at,died_at,death_note";

export const isStarving = (a: { alive?: boolean | null; food?: number | null; energy?: number | null } | undefined) =>
  !!a && !!a.alive && (a.food ?? 1) === 0 && (a.energy ?? 100) <= 20;

export const SKILL_COLS = "skill,grain,fish,fruit";
export const SKILL_ICON: Record<string, string> = { grain: "🌾", fish: "🐟", fruit: "🍎" };

type AgentQuery = { data: unknown[] | null; error: { code?: string; message?: string } | null };

// Ingredient columns only exist after the skills restart; fall back to the old columns until then.
export async function selectAgents(run: (cols: string) => PromiseLike<AgentQuery>): Promise<AgentQuery> {
  const r = await run(`${AGENT_COLS},${SKILL_COLS}`);
  if (!r.error || !/column|42703|PGRST204/i.test(`${r.error.code} ${r.error.message}`)) return r;
  return run(AGENT_COLS);
}
