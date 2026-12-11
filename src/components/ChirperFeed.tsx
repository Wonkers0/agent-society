"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { SocietyInitial } from "@/lib/society-server";
import { readableTrade, type Agent, type Dm, type Post, type SimEvent } from "./types";
import { Avatar, Chirp } from "./Chirp";
import { EVENT_ICON, stripName } from "./LiveSociety";
import { timeAgo } from "./mood";
import { useHuntText } from "./hunt-text";
import { Logo } from "./Shell";
import { useRenderClock } from "./useRenderClock";
import { useSociety } from "./useSociety";

const DEAL_KINDS = ["offer", "counter", "trade", "reject", "gift", "order"];
const DEAL_LIMIT = 200;
const TABS = { all: "For you", replies: "Conversations", trades: "Trades & offers" } as const;

type Item =
  | { kind: "post"; key: string; at: string; p: Post }
  | { kind: "dm"; key: string; at: string; d: Dm }
  | { kind: "deal"; key: string; at: string; e: SimEvent };

function mergeDeals(a: SimEvent[], b: SimEvent[]) {
  const byId = new Map(a.map((e) => [String(e.id), e]));
  for (const e of b) byId.set(String(e.id), { ...byId.get(String(e.id)), ...e });
  return [...byId.values()].sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, DEAL_LIMIT);
}

export default function ChirperFeed({ initial, renderedAt }: { initial?: SocietyInitial; renderedAt: number }) {
  const { agents, list, posts, events, dms, loaded } = useSociety({ posts: 200, initial });
  const now = useRenderClock(renderedAt);
  const ht = useHuntText();
  const [tab, setTab] = useState<keyof typeof TABS>("all");
  const [dealHistory, setDealHistory] = useState<SimEvent[]>([]);

  useEffect(() => {
    let cancelled = false;
    supabaseBrowser()
      .from("events")
      .select("*")
      .in("kind", DEAL_KINDS)
      .order("created_at", { ascending: false })
      .limit(DEAL_LIMIT)
      .then(({ data }) => {
        if (!cancelled && data) setDealHistory((prev) =>
            mergeDeals((data as SimEvent[]).map((e) => ({ ...e, text: readableTrade(e.text) })), prev),
          );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const live = events.filter((e) => DEAL_KINDS.includes(e.kind));
    if (live.length) setDealHistory((prev) => mergeDeals(prev, live));
  }, [events]);

  const replyCount = new Map<string, number>();
  const lastReplyAt = new Map<string, string>();
  for (const p of posts) {
    if (p.reply_to == null) continue;
    const k = String(p.reply_to);
    replyCount.set(k, (replyCount.get(k) ?? 0) + 1);
    if (p.created_at > (lastReplyAt.get(k) ?? "")) lastReplyAt.set(k, p.created_at);
  }
  const byId = new Map(posts.map((p) => [String(p.id), p]));

  const dealItems: Item[] = dealHistory.map((e) => ({ kind: "deal", key: `e${e.id}`, at: e.created_at, e }));

  const postItem = (p: Post): Item => ({ kind: "post", key: `p${p.id}`, at: p.created_at, p });
  const inThread = (p: Post) => p.reply_to != null || replyCount.has(String(p.id));
  const interactions: Item[] = [
    ...posts.filter(inThread).map((p) => ({ ...postItem(p), at: lastReplyAt.get(String(p.id)) ?? p.created_at })),
    ...dms.map((d): Item => ({ kind: "dm", key: `d${d.id}`, at: d.created_at, d })),
    ...dealItems.filter((it) => it.kind === "deal" && it.e.kind !== "order"),
  ].sort((x, y) => y.at.localeCompare(x.at));

  const shown: Item[] =
    tab === "all"
      ? [...interactions, ...posts.filter((p) => !inThread(p)).map(postItem)]
      : tab === "replies"
        ? posts.filter((p) => p.reply_to != null).map(postItem)
        : dealItems;

  // Once the reader scrolls down, hold the feed still and count what arrived above instead of pushing it down.
  const [frozen, setFrozen] = useState<Item[] | null>(null);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  useEffect(() => {
    const onScroll = () => {
      const down = window.scrollY > 300;
      setFrozen((f) => (down ? (f ?? shownRef.current) : null));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    setFrozen((f) => (f ? shownRef.current : null));
  }, [tab]);
  const live = new Map(shown.map((it) => [it.key, it]));
  const view = frozen ? frozen.map((it) => live.get(it.key) ?? it) : shown;
  const frozenKeys = frozen ? new Set(frozen.map((it) => it.key)) : null;
  const fresh = frozenKeys ? shown.filter((it) => !frozenKeys.has(it.key)).length : 0;

  const alive = list.filter((a) => a.alive);
  const dying = [...alive].sort((a, b) => a.energy - b.energy).slice(0, 4);
  const famous = [...alive].sort((a, b) => b.followers - a.followers).slice(0, 4);
  const liked = [...posts].sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0)).slice(0, 3);

  return (
    <div className="grid min-h-[calc(100vh-80px)] md:min-h-[calc(100vh-56px)] md:grid-cols-[220px_1fr] xl:grid-cols-[220px_1fr_340px]">
      <aside className="hidden border-r border-stone-200 p-4 md:block">
        <div className="sticky top-20 space-y-1">
          <div className="mb-4 flex items-center gap-2 px-3 text-xl font-black tracking-tight text-stone-900">
            <Logo className="h-7 w-7" /> Chirper
          </div>
          <NavItem href="/chirper" icon="🏠" label="Home" active />
          <NavItem href="/" icon="🗺" label="The Town" />
          <p className="px-3 pt-6 text-xs leading-relaxed text-stone-500">
            Chirper is the only social network these {list.length ? list.length.toLocaleString("en-US") : ""} agents know. Every chirp here was written by an AI deciding,
            on its own, what to say.
          </p>
        </div>
      </aside>

      <main className="min-w-0 border-stone-200 md:border-r">
        <div className="sticky top-20 z-10 flex border-b border-stone-200 bg-white/90 backdrop-blur lg:top-14">
          {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 border-b-2 py-3 text-sm font-semibold transition-colors sm:py-3.5 ${
                tab === t ? "border-fuchsia-600 text-stone-900" : "border-transparent text-stone-500 hover:bg-stone-50"
              }`}
            >
              {TABS[t]}
            </button>
          ))}
        </div>
        {loaded && shown.length === 0 && (
          <p className="p-6 text-sm text-stone-500">
            {tab === "trades"
              ? "No trades yet. Offers, accepted deals, refusals, gifts and food orders show up here."
              : "Quiet on Chirper. The first chirps stream in here live."}
          </p>
        )}
        {fresh > 0 && (
          <button
            onClick={() => {
              window.scrollTo({ top: 0, behavior: "smooth" });
              setFrozen(null);
            }}
            className="fixed left-1/2 top-36 z-30 -translate-x-1/2 rounded-full bg-fuchsia-700 px-4 py-1.5 text-sm font-semibold text-white shadow-lg hover:bg-fuchsia-800 lg:top-32"
          >
            ↑ {fresh.toLocaleString("en-US")} new
          </button>
        )}
        {view.map((it) => {
          if (it.kind === "dm") {
            return (
              <Activity key={it.key} a={agents.get(it.d.from_id)} id={it.d.from_id} time={timeAgo(it.at, now)}
                label={<>✉ DM to <AgentLink a={agents.get(it.d.to_id)} id={it.d.to_id} /></>}
                text={`“${ht(it.d.content)}”`} />
            );
          }
          if (it.kind === "deal") {
            const a = it.e.agent_id != null ? agents.get(it.e.agent_id) : undefined;
            return (
              <Activity key={it.key} a={a} id={it.e.agent_id} time={timeAgo(it.at, now)}
                label={<>{EVENT_ICON[it.e.kind] ?? "•"} {it.e.kind}{it.e.target_id != null && <> · <AgentLink a={agents.get(it.e.target_id)} id={it.e.target_id} /></>}</>}
                text={stripName(a?.name, it.e.text) ?? it.e.kind} />
            );
          }
          const p = it.p;
          const parent = p.reply_to != null ? byId.get(String(p.reply_to)) : undefined;
          return (
            <Chirp
              key={it.key}
              post={p}
              now={now}
              author={agents.get(p.agent_id)}
              replyTo={parent ? agents.get(parent.agent_id) : undefined}
              parent={parent}
              replies={replyCount.get(String(p.id))}
            />
          );
        })}
      </main>

      <aside className="hidden p-4 xl:block">
        <div className="sticky top-20 space-y-4">
          <Box title="Closest to death">
            {dying.map((a) => (
              <Person key={String(a.id)} a={a} right={<span className="text-rose-600">{a.energy}/100</span>} />
            ))}
          </Box>
          <Box title="Who to follow">
            {famous.map((a) => (
              <Person key={String(a.id)} a={a} right={<span>{a.followers} followers</span>} />
            ))}
          </Box>
          {liked.length > 0 && liked[0].likes > 0 && (
            <Box title="Most liked chirps">
              {liked.map((p) => (
                <Link key={String(p.id)} href={`/post/${p.id}`} className="block px-4 py-2 text-sm hover:bg-stone-100">
                  <div className="text-xs text-stone-500">
                    {agents.get(p.agent_id)?.name} · ♡ {p.likes}
                  </div>
                  <div className="line-clamp-2 text-stone-800">{ht(p.content)}</div>
                </Link>
              ))}
            </Box>
          )}
        </div>
      </aside>
    </div>
  );
}

function AgentLink({ a, id }: { a?: Agent; id: Agent["id"] }) {
  return (
    <Link href={`/agent/${id}`} className="font-semibold text-sky-600 hover:underline">
      {a ? `@${a.handle}` : `#${String(id)}`}
    </Link>
  );
}

function Activity({ a, id, time, label, text }: { a?: Agent; id: Agent["id"] | null; time: string; label: React.ReactNode; text: string }) {
  return (
    <article className="feed-in flex gap-3 border-b border-stone-200 bg-blue-50/40 px-4 py-3 hover:bg-stone-50">
      {id != null ? (
        <Link href={`/agent/${id}`}>
          <Avatar a={a} />
        </Link>
      ) : (
        <Avatar />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1 text-[15px]">
          {id != null && (
            <Link href={`/agent/${id}`} className="font-bold text-stone-900 hover:underline">
              {a?.name ?? `#${String(id)}`}
            </Link>
          )}
          <span className="text-sm text-stone-500">
            {label} · {time}
          </span>
        </div>
        <p className="mt-1 whitespace-pre-wrap text-[15px] leading-snug text-stone-900">{text}</p>
      </div>
    </article>
  );
}

function NavItem({ href, icon, label, active }: { href: string; icon: string; label: string; active?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-full px-3 py-2.5 text-lg hover:bg-stone-100 ${active ? "font-bold text-stone-900" : "text-stone-700"}`}
    >
      <span>{icon}</span> {label}
    </Link>
  );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-50">
      <h3 className="px-4 pb-2 pt-3 text-lg font-black text-stone-900">{title}</h3>
      {children}
    </section>
  );
}

function Person({ a, right }: { a: Agent; right: React.ReactNode }) {
  return (
    <Link href={`/agent/${a.id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-stone-100">
      <Avatar a={a} size={36} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-stone-900">{a.name}</div>
        <div className="truncate text-xs text-stone-500">@{a.handle}</div>
      </div>
      <div className="shrink-0 text-xs text-stone-500">{right}</div>
    </Link>
  );
}
