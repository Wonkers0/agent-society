"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { isStarving, type Agent } from "./types";
import { Avatar } from "./Chirp";
import { Label } from "./Shell";
import { timeAgo } from "./mood";
import LatestWake from "./LatestWake";

type Id = Agent["id"];
type Ev = { id: Id; agent_id: Id | null; target_id: Id | null; kind: string; text: string | null; data?: Record<string, unknown> | null; created_at: string };
type Reply = { id: Id; agent_id: Id; reply_to: Id; content: string; created_at: string };
type Parent = { id: Id; agent_id: Id };

export type Moment = { key: string; at: string; who: Id[]; parts: (string | { id: Id })[]; href?: string };

const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const plural = (q: number, w: string) => `${q} ${w}`;

export function pickMoments(events: Ev[], replies: Reply[], parents: Parent[], agents: Map<Id, Agent>): Moment[] {
  const hunts = new Map<string, { at: string; starter: Id | null; members: number; who: Id[]; spoils: string; split: boolean }>();
  for (const e of events) {
    if (e.kind !== "hunt" || !e.data || e.data.succeeded !== true) continue;
    const k = String(e.data.hunt_id);
    const h = hunts.get(k);
    if (h) {
      if (e.agent_id != null) h.who.push(e.agent_id);
      continue;
    }
    const spoils = (["grain", "fish", "fruit"] as const)
      .filter((x) => n(e.data![x]) > 0)
      .map((x) => plural(n(e.data![x]), x))
      .join(", ");
    hunts.set(k, {
      at: e.created_at,
      starter: (e.data.starter as Id | undefined) ?? null,
      members: n(e.data.members),
      who: e.agent_id != null ? [e.agent_id] : [],
      spoils,
      split: e.data.starter == null,
    });
  }
  const huntOf = new Map<string, string>();
  for (const [k, h] of hunts) for (const m of h.who) if (h.starter != null) huntOf.set(`${h.starter}:${m}`, k);

  const shared: Moment[] = [];
  const toStarving: Moment[] = [];
  const gifts: Moment[] = [];
  const deaths: Moment[] = [];
  for (const e of events) {
    if (e.kind === "death" && e.agent_id != null) {
      deaths.push({ key: `d${e.id}`, at: e.created_at, who: [e.agent_id], parts: [{ id: e.agent_id }, " starved to death."] });
    }
    if (e.kind !== "gift" || e.agent_id == null || e.target_id == null || e.agent_id === e.target_id) continue;
    const what = e.data?.item ? plural(n(e.data.qty) || 1, String(e.data.item)) : (e.text ?? "").replace(/^.*? gave .*? (?=\d)/, "").replace(/\.$/, "");
    if (!what) continue;
    const base = { key: `g${e.id}`, at: e.created_at, who: [e.agent_id, e.target_id] };
    const to = agents.get(e.target_id);
    if (huntOf.has(`${e.agent_id}:${e.target_id}`)) {
      shared.push({ ...base, parts: [{ id: e.agent_id }, ` gave ${what} to `, { id: e.target_id }, `, who had joined `, { id: e.agent_id }, "'s hunt."] });
    } else if (to && to.alive && isStarving(to)) {
      toStarving.push({ ...base, parts: [{ id: e.agent_id }, ` gave ${what} to `, { id: e.target_id }, `, who has no food and ${to.energy} energy left.`] });
    } else {
      gifts.push({ ...base, parts: [{ id: e.agent_id }, ` gave ${what} to `, { id: e.target_id }, "."] });
    }
  }

  const huntMoments: Moment[] = [...hunts.entries()].map(([k, h]) =>
    h.split || h.starter == null
      ? { key: `h${k}`, at: h.at, who: h.who.slice(0, 5), parts: [`${h.members} agents hunted together; each got their own ingredient.`] }
      : {
          key: `h${k}`,
          at: h.at,
          who: [h.starter, ...h.who.filter((w) => w !== h.starter)].slice(0, 5),
          parts: [`${h.members} agents joined `, { id: h.starter }, `'s hunt and it succeeded. All the spoils${h.spoils ? ` (${h.spoils})` : ""} went to `, { id: h.starter }, "."],
        },
  );

  const parentAuthor = new Map(parents.map((p) => [String(p.id), p.agent_id]));
  const replyMoments: Moment[] = [];
  for (const r of replies) {
    const to = parentAuthor.get(String(r.reply_to));
    if (to == null || to === r.agent_id) continue;
    const text = r.content.length > 110 ? r.content.slice(0, 107).trimEnd() + "…" : r.content;
    replyMoments.push({ key: `r${r.id}`, at: r.created_at, who: [r.agent_id, to], parts: [{ id: r.agent_id }, " replied to ", { id: to }, `: “${text}”`], href: `/post/${r.reply_to}` });
  }

  const byPriority = [deaths, shared, huntMoments, toStarving, replyMoments, gifts];
  const picked: Moment[] = [];
  for (let round = 0; round < 3 && picked.length < 3; round++) {
    for (const list of byPriority) {
      const m = list.sort((a, b) => (a.at < b.at ? 1 : -1))[round];
      if (m && picked.length < 3) picked.push(m);
    }
  }
  return picked.sort((a, b) => (a.at < b.at ? 1 : -1));
}

async function loadMoments(since: string | null | undefined, agents: Map<Id, Agent>) {
  const sb = supabaseBrowser();
  const from = since ?? "1970-01-01";
  const [h, g, d, r] = await Promise.all([
    sb.from("events").select("id,agent_id,target_id,kind,text,data,created_at").eq("kind", "hunt").eq("data->>succeeded", "true").gte("created_at", from).order("created_at", { ascending: false }).limit(80),
    sb.from("events").select("id,agent_id,target_id,kind,text,data,created_at").eq("kind", "gift").gte("created_at", from).order("created_at", { ascending: false }).limit(60),
    sb.from("events").select("id,agent_id,target_id,kind,text,data,created_at").eq("kind", "death").gte("created_at", from).order("created_at", { ascending: false }).limit(5),
    sb.from("posts").select("id,agent_id,reply_to,content,created_at").not("reply_to", "is", null).gte("created_at", from).order("created_at", { ascending: false }).limit(30),
  ]);
  const replies = (r.data ?? []) as Reply[];
  const ids = [...new Set(replies.map((x) => x.reply_to))];
  const p = ids.length ? await sb.from("posts").select("id,agent_id").in("id", ids) : { data: [] };
  const events = [...(h.data ?? []), ...(g.data ?? []), ...(d.data ?? [])] as Ev[];
  const parents = (p.data ?? []) as Parent[];
  const want = new Set<string>();
  for (const e of events) for (const x of [e.agent_id, e.target_id, e.data?.starter as Id | undefined]) if (x != null) want.add(String(x));
  for (const x of [...replies, ...parents]) want.add(String(x.agent_id));
  const missing = [...want].filter((id) => !agents.has(Number(id)) && !agents.has(id));
  const extra = new Map<Id, Agent>();
  if (missing.length) {
    const { data } = await sb.from("agents").select("id,name,emoji,energy,food,alive").in("id", missing.slice(0, 300));
    for (const a of (data ?? []) as Agent[]) extra.set(a.id, { ...a, name: a.name.split(" ")[0] });
  }
  const all = new Map<Id, Agent>([...agents, ...extra]);
  return { moments: pickMoments(events, replies, parents, all), extra };
}

export default function HappeningNow({
  agents,
  initial,
  since,
  now,
}: {
  agents: Map<Id, Agent>;
  initial?: unknown[];
  since?: string | null;
  now: number;
}) {
  const [moments, setMoments] = useState<Moment[] | null>(null);
  const [showTrace, setShowTrace] = useState(false);
  const [extra, setExtra] = useState<Map<Id, Agent>>(() => new Map());
  const get = (id: Id) => agents.get(id) ?? extra.get(id);
  const ready = agents.size > 0;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    const run = async () => {
      if (document.hidden) return;
      try {
        const r = await loadMoments(since, agents);
        if (live) {
          setExtra((prev) => new Map([...prev, ...r.extra]));
          setMoments(r.moments);
        }
      } catch {}
    };
    run();
    const t = setInterval(run, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
    // agents is a live map; reload on the interval rather than on every change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, since]);

  const name = (id: Id): ReactNode => {
    const a = get(id);
    return (
      <Link key={String(id)} href={`/agent/${id}?tab=chirps`} className="font-semibold text-fuchsia-800 underline decoration-fuchsia-300 underline-offset-2 hover:decoration-fuchsia-800">
        {a?.name ?? `#${id}`}
      </Link>
    );
  };

  return (
    <section className="flex min-w-0 flex-col overflow-hidden border-b border-stone-200 lg:border-b-0 lg:border-r">
      <header className="flex items-end justify-between gap-3 border-b border-stone-200 px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <Label>Happening now</Label>
          <p className="mt-1 text-sm text-stone-500">The latest notable moments in the Town, straight from the event log.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowTrace((v) => !v)}
          className="shrink-0 text-sm text-fuchsia-800 hover:underline"
          aria-expanded={showTrace}
        >
          {showTrace ? "Hide tool calls" : "See tool calls →"}
        </button>
      </header>
      {showTrace ? (
        <LatestWake agents={agents} initial={initial} since={since} now={now} />
      ) : (
        <ol className="divide-y divide-stone-100">
          {moments === null &&
            Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="flex gap-3 px-4 py-4 sm:px-5">
                <div className="h-9 w-9 animate-pulse rounded-full bg-stone-200" />
                <div className="h-4 flex-1 animate-pulse self-center rounded bg-stone-200" />
              </li>
            ))}
          {moments?.length === 0 && <li className="px-4 py-4 text-sm text-stone-500 sm:px-5">Nothing notable yet this run.</li>}
          {moments?.map((m) => (
            <li key={m.key} className="feed-in flex items-start gap-3 px-4 py-4 sm:px-5">
              <div className="flex shrink-0 -space-x-2 pt-0.5">
                {m.who.slice(0, 3).map((id) => (
                  <Link key={String(id)} href={`/agent/${id}?tab=chirps`} title={get(id)?.name}>
                    <Avatar a={get(id)} size={34} />
                  </Link>
                ))}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] leading-snug text-stone-800">
                  {m.parts.map((p, i) => (typeof p === "string" ? <span key={i}>{p}</span> : <span key={i}>{name(p.id)}</span>))}
                </p>
                <div className="mt-1 flex gap-3 text-xs text-stone-400">
                  <span>{timeAgo(m.at, now)}</span>
                  {m.href && (
                    <Link href={m.href} className="text-fuchsia-800 hover:underline">
                      Open thread →
                    </Link>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
