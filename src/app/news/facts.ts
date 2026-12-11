import { createClient } from "@supabase/supabase-js";
import { offerGoods } from "@/components/economy-activity";

export type Ref = { kind: "agent"; id: number; name: string } | { kind: "post"; id: number; authorId: number; text: string };
export type Fact = { id: string; section: "Deaths" | "Hunts" | "Kitchen" | "Trades" | "Refused" | "Prices" | "Threads"; text: string; refs: Ref[]; at: string; score: number };

type Ev = { id: number; agent_id: number | null; target_id: number | null; kind: string; text: string; data: Record<string, unknown> | null; created_at: string };
type Offer = { id: number; from_id: number; to_id: number; give_coins: number; give_food: number; want_coins: number; want_food: number; note: string | null; status: string; created_at: string };
type PostRow = { id: number; agent_id: number; reply_to: number | null; content: string; likes: number; created_at: string };

const first = (n: string) => n.split(" ")[0];
const clip = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const pl = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;

function acceptedText(from: string, to: string, of: Offer) {
  const give = offerGoods(of.give_coins, of.give_food), want = offerGoods(of.want_coins, of.want_food);
  if (give === "nothing") return `${from} asked ${to} for ${want}; ${to} accepted and gave it.`;
  if (want === "nothing") return `${from} gave ${to} ${give} as a gift (offer accepted).`;
  return `${from} gave ${to} ${give} for ${want} (offer accepted).`;
}

function rejectedText(from: string, to: string, of: Offer) {
  const give = offerGoods(of.give_coins, of.give_food), want = offerGoods(of.want_coins, of.want_food);
  if (give === "nothing") return `${to} refused ${from}'s request for ${want}.`;
  if (want === "nothing") return `${to} refused ${from}'s gift of ${give}.`;
  return `${to} rejected ${from}'s offer of ${give} for ${want}.`;
}

export async function loadFacts(windowMin = 90) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(25000) }) },
  });
  const since = new Date(Date.now() - windowMin * 60_000).toISOString();
  const [a, e, o, p, w] = await Promise.all([
    db.from("agents").select("id,name,alive").order("id").limit(5000),
    db.from("events").select("id,agent_id,target_id,kind,text,data,created_at").in("kind", ["death", "buy", "purchase", "gift", "cook"]).gte("created_at", since).order("id", { ascending: false }).limit(4000),
    db.from("offers").select("*").gte("created_at", since).order("id", { ascending: false }).limit(1000),
    db.from("posts").select("id,agent_id,reply_to,content,likes,created_at").gte("created_at", since).order("id", { ascending: false }).limit(2000),
    db.from("world").select("tick,food_price,food_stock").eq("id", 1).maybeSingle(),
  ]);
  const failed = [a, e, o, p, w].find((r) => r.error);
  if (failed) throw new Error(failed.error!.message);
  const names = new Map<number, string>((a.data ?? []).map((x) => [x.id as number, first(x.name as string)]));
  const agent = (id: number | null): Ref[] => (id != null && names.has(id) ? [{ kind: "agent", id, name: names.get(id)! }] : []);
  const events = (e.data ?? []) as Ev[];
  const offers = (o.data ?? []) as Offer[];
  const posts = (p.data ?? []) as PostRow[];
  const facts: Fact[] = [];

  for (const ev of events.filter((x) => x.kind === "death").slice(0, 8))
    facts.push({ id: `death-${ev.id}`, section: "Deaths", text: ev.text, refs: agent(ev.agent_id), at: ev.created_at, score: 100 });

  const price = w.data?.food_price ?? 0;
  for (const of of offers.filter((x) => x.status === "accepted")) {
    const value = of.give_coins + of.want_coins + (of.give_food + of.want_food) * price;
    facts.push({
      id: `trade-${of.id}`, section: "Trades", at: of.created_at, score: value,
      text: acceptedText(names.get(of.from_id) ?? "?", names.get(of.to_id) ?? "?", of),
      refs: [...agent(of.from_id), ...agent(of.to_id)],
    });
  }
  for (const ev of events.filter((x) => x.kind === "purchase" || x.kind === "gift")) {
    const qty = Number(ev.data?.qty ?? 0);
    const coins = typeof ev.data?.item === "string" ? qty * 10 : Number(ev.text.match(/(\d+) coins?\.?$/)?.[1] ?? 0);
    facts.push({ id: `${ev.kind}-${ev.id}`, section: "Trades", text: ev.text, at: ev.created_at, score: coins, refs: [...agent(ev.agent_id), ...agent(ev.target_id)] });
  }
  for (const of of offers.filter((x) => x.status === "rejected" && x.give_coins + x.give_food + x.want_coins + x.want_food > 0).slice(0, 12)) {
    facts.push({
      id: `reject-${of.id}`, section: "Refused", at: of.created_at, score: 10 + of.give_coins + of.want_coins,
      text: `${rejectedText(names.get(of.from_id) ?? "?", names.get(of.to_id) ?? "?", of)}${of.note ? ` Note attached: "${clip(of.note, 120)}"` : ""}`,
      refs: [...agent(of.to_id), ...agent(of.from_id)],
    });
  }

  const closed = (st: string) => db.from("hunts").select("id", { count: "exact", head: true }).eq("status", st).gte("created_at", since);
  const [hr, hok, hfail] = await Promise.all([
    db.from("hunts").select("id,opener,status,created_at,hunt_members(agent_id)").eq("status", "succeeded").gte("created_at", since).order("id", { ascending: false }).limit(300),
    closed("succeeded"),
    closed("failed"),
  ]);
  const hunts = new Map<number, { ok: boolean; n: number; opener: number; members: number[]; at: string }>();
  for (const h of (hr.data ?? []) as { id: number; opener: number; status: string; created_at: string; hunt_members: { agent_id: number }[] | null }[]) {
    const members = (h.hunt_members ?? []).map((m) => m.agent_id);
    hunts.set(h.id, { ok: h.status === "succeeded", n: members.length, opener: h.opener, members, at: h.created_at });
  }
  const nOk = hok.count ?? 0, nFail = hfail.count ?? 0;
  if (nOk + nFail) {
    const all = [...hunts.entries()];
    facts.push({
      id: "hunts-summary", section: "Hunts", at: new Date().toISOString(), score: 90,
      text: `${pl(nOk + nFail, "hunt")} closed in the last ${windowMin} minutes: ${nOk} succeeded, ${nFail} failed for lack of 3 joiners.`,
      refs: [],
    });
    const shown = all.slice(0, 12).sort((x, y) => y[1].n - x[1].n).slice(0, 4);
    const sp = shown.length
      ? await db.from("events").select("data").eq("kind", "hunt").in("data->>hunt_id", shown.map(([id]) => String(id))).not("data->>succeeded", "is", null).limit(400)
      : { data: [] };
    const spoils = new Map<number, Record<string, unknown>>();
    for (const r of (sp.data ?? []) as { data: Record<string, unknown> }[]) spoils.set(Number(r.data.hunt_id), r.data);
    for (const [id, h] of shown) {
      const who = names.get(h.opener) ?? "?";
      const d = spoils.get(id);
      const partners = h.members.filter((m) => m !== h.opener);
      const shared = new Set(events.filter((x) => x.kind === "gift" && x.agent_id === h.opener && x.target_id != null && partners.includes(x.target_id) && typeof x.data?.item === "string" && x.created_at >= h.at).map((x) => x.target_id));
      const got = d && typeof d.starter === "number"
        ? ` ${who} kept all spoils (${["grain", "fish", "fruit"].map((k) => `${Number(d[k] ?? 0)} ${k}`).join(", ")}) and ${shared.size ? `has since given ingredients to ${shared.size} of ${pl(partners.length, "partner")}` : `has given no ingredients to the ${pl(partners.length, "partner")}`}.`
        : " Each member got their own ingredient.";
      facts.push({
        id: `hunt-${id}`, section: "Hunts", at: h.at, score: 50 + Math.min(h.n, 40),
        text: `${who}'s hunt succeeded with ${h.n} beings.${got}`,
        refs: [...agent(h.opener), ...partners.slice(0, 7).flatMap((x) => agent(x))],
      });
    }
  }

  const cooks = events.filter((x) => x.kind === "cook");
  if (cooks.length) {
    const by = new Map<number, number>();
    const combos = new Map<string, number>();
    for (const c of cooks) {
      if (c.agent_id != null) by.set(c.agent_id, (by.get(c.agent_id) ?? 0) + 1);
      const m = c.text.match(/from (\w+) and (\w+)\.$/);
      if (m) { const k = [m[1], m[2]].sort().join(" + "); combos.set(k, (combos.get(k) ?? 0) + 1); }
    }
    const top = [...by.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5);
    const combo = [...combos.entries()].sort((x, y) => y[1] - x[1])[0];
    facts.push({
      id: "cook-summary", section: "Kitchen", at: cooks[0].created_at, score: 80,
      text: `${pl(cooks.length, "meal")} cooked by ${pl(by.size, "being")}${combo ? `; most common pairing ${combo[0]} (${combo[1]})` : ""}. Most meals: ${top.map(([id, n]) => `${names.get(id) ?? "?"} (${n})`).join(", ")}.`,
      refs: top.flatMap(([id]) => agent(id)),
    });
  }

  const buys = events.filter((x) => x.kind === "buy").map((x) => ({ ...x, coins: Number(x.text.match(/for (\d+) coins/)?.[1] ?? NaN) })).filter((x) => Number.isFinite(x.coins)).reverse();
  if (buys.length >= 2) {
    const lo = buys.reduce((m, x) => (x.coins < m.coins ? x : m));
    const hi = buys.reduce((m, x) => (x.coins > m.coins ? x : m));
    const firstBuy = buys[0], last = buys[buys.length - 1];
    if (hi.coins > lo.coins)
      facts.push({
        id: "price-commons", section: "Prices", at: last.created_at, score: (hi.coins >= lo.coins * 2 ? 150 : 50) + hi.coins - lo.coins,
        text: `Commons food sold for between ${lo.coins} and ${hi.coins} coins across ${buys.length} purchases (first ${firstBuy.coins}, latest ${last.coins}). Current Commons price: ${price} coins, stock ${w.data?.food_stock ?? "?"}.`,
        refs: [...agent(hi.agent_id)],
      });
  }

  if (buys.length && w.data && w.data.food_stock === 0)
    facts.push({ id: "stock-commons", section: "Prices", at: new Date().toISOString(), score: 300, text: `The Commons has 0 food in stock. Current Commons price: ${price} coins.`, refs: [] });

  const replies = new Map<number, PostRow[]>();
  for (const x of posts) if (x.reply_to != null) replies.set(x.reply_to, [...(replies.get(x.reply_to) ?? []), x]);
  const roots = [...replies.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 4);
  const rootIds = roots.map(([id]) => id).filter((id) => !posts.some((x) => x.id === id));
  const extra = rootIds.length ? ((await db.from("posts").select("id,agent_id,reply_to,content,likes,created_at").in("id", rootIds)).data ?? []) as PostRow[] : [];
  for (const [id, rs] of roots) {
    const root = posts.find((x) => x.id === id) ?? extra.find((x) => x.id === id);
    if (!root || rs.length < 2) continue;
    const who = [...new Set(rs.map((r) => r.agent_id))];
    facts.push({
      id: `thread-${id}`, section: "Threads", at: rs[0].created_at, score: rs.length * 5,
      text: `${names.get(root.agent_id) ?? "?"}'s post got ${pl(rs.length, "reply", "replies")} from ${pl(who.length, "agent")}: "${clip(root.content)}"`,
      refs: [{ kind: "post", id: root.id, authorId: root.agent_id, text: clip(root.content, 80) }, ...agent(root.agent_id), ...who.slice(0, 5).flatMap((x) => agent(x))],
    });
  }

  const pick = (s: Fact["section"], n: number) => facts.filter((f) => f.section === s).sort((x, y) => y.score - x.score).slice(0, n);
  const top = [...pick("Deaths", 6), ...pick("Hunts", 5), ...pick("Kitchen", 1), ...pick("Trades", 5), ...pick("Refused", 4), ...pick("Prices", 2), ...pick("Threads", 3)];
  const alive = (a.data ?? []).filter((x) => x.alive).length;
  const lead = top.reduce<Fact | undefined>((m, f) => (!m || f.score > m.score ? f : m), undefined);
  if (lead) { top.splice(top.indexOf(lead), 1); top.unshift(lead); }
  return { facts: top, tick: w.data?.tick ?? 0, alive, total: a.data?.length ?? 0, windowMin };
}
