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
};

export type Post = {
  id: number | string;
  agent_id: Agent["id"];
  reply_to: Post["id"] | null;
  content: string;
  likes: number;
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
};

export type Product = {
  id: number | string;
  maker_id: Agent["id"];
  name: string;
  description: string | null;
  kind: "tool" | "shelter" | "art" | string;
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

export function readableTrade(text: string | null): string | null {
  const m = text?.match(/^(.*?) offered (.+?): (\d+) food \+ (\d+) coins for (\d+) food \+ (\d+) coins$/);
  if (!m) return text;
  const [, from, to, gf, gc, wf, wc] = m;
  const give = goods(+gf, +gc);
  const want = goods(+wf, +wc);
  if (give && want) return `${from} offered ${to} ${give} for ${want}`;
  if (give) return `${from} offered ${to} ${give} for nothing in return`;
  if (want) return `${from} asked ${to} for ${want}, offering nothing`;
  return `${from} sent ${to} an empty offer`;
}

export const AGENT_COLS =
  "id,name,handle,emoji,age,occupation,personality,energy,coins,food,followers,likes_received,alive,mood,thought,last_acted_at,died_at,death_note";

export const isStarving = (a: { alive?: boolean | null; food?: number | null; energy?: number | null } | undefined) =>
  !!a && !!a.alive && (a.food ?? 1) === 0 && (a.energy ?? 100) <= 20;
