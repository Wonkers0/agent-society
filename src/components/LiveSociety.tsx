"use client";

import type React from "react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Agent, Dm, Post, SimEvent, World } from "./types";
import { MOOD_LEGEND, moodColor, timeAgo } from "./mood";

const AGENT_COLS =
  "id,name,handle,emoji,age,occupation,energy,coins,food,followers,likes_received,alive,mood,thought,last_acted_at,died_at,death_note";

const EVENT_ICON: Record<string, string> = {
  death: "☠",
  eat: "🍞",
  forage: "🌾",
  work: "⚒",
  buy: "🛒",
  offer: "🤝",
  trade: "💱",
  reject: "✋",
  gift: "🎁",
  dm: "✉",
  follow: "➕",
};

function upsert<T extends { id: unknown }>(list: T[], row: T, max: number) {
  const i = list.findIndex((x) => x.id === row.id);
  if (i >= 0) {
    const next = list.slice();
    next[i] = row;
    return next;
  }
  return [row, ...list].slice(0, max);
}

export default function LiveSociety() {
  const [agents, setAgents] = useState<Map<Agent["id"], Agent>>(new Map());
  const [posts, setPosts] = useState<Post[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [world, setWorld] = useState<World | null>(null);
  const [dms, setDms] = useState<Dm[]>([]);
  const [banner, setBanner] = useState<{ ev: SimEvent; at: number } | null>(null);
  const [hover, setHover] = useState<Agent | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [, setNow] = useState(0);
  const flash = useRef<Map<Agent["id"], number>>(new Map());

  useEffect(() => {
    const sb = supabaseBrowser();
    let cancelled = false;

    (async () => {
      const [a, p, e, w, d] = await Promise.all([
        sb.from("agents").select(AGENT_COLS).order("id").limit(1000),
        sb.from("posts").select("*").order("created_at", { ascending: false }).limit(60),
        sb.from("events").select("*").order("created_at", { ascending: false }).limit(200),
        sb.from("world").select("*").eq("id", 1).maybeSingle(),
        sb.from("dms").select("*").order("created_at", { ascending: false }).limit(300),
      ]);
      if (cancelled) return;
      if (a.data) setAgents(new Map((a.data as Agent[]).map((x) => [x.id, x])));
      if (p.data) setPosts(p.data as Post[]);
      if (e.data) setEvents(e.data as SimEvent[]);
      if (w.data) setWorld(w.data as World);
      if (d.data) setDms(d.data as Dm[]);
      setLoaded(true);
    })();

    const ch = sb
      .channel("society")
      .on("postgres_changes", { event: "*", schema: "public", table: "agents" }, (msg) => {
        const row = msg.new as Agent;
        if (!row?.id) return;
        flash.current.set(row.id, Date.now());
        setAgents((m) => {
          const next = new Map(m);
          next.set(row.id, { ...(m.get(row.id) ?? {}), ...row });
          return next;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, (msg) => {
        const row = msg.new as Post;
        if (row?.id) setPosts((l) => upsert(l, row, 60));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, (msg) => {
        const row = msg.new as SimEvent;
        if (!row?.id) return;
        setEvents((l) => upsert(l, row, 200));
        if (row.kind === "death") setBanner({ ev: row, at: Date.now() });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "dms" }, (msg) => {
        const row = msg.new as Dm;
        if (row?.id) setDms((l) => upsert(l, row, 300));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "world" }, (msg) => {
        if ((msg.new as World)?.id) setWorld(msg.new as World);
      })
      .subscribe();

    const t = setInterval(() => setNow((n) => n + 1), 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
      sb.removeChannel(ch);
    };
  }, []);

  const list = useMemo(() => Array.from(agents.values()), [agents]);
  const alive = list.filter((a) => a.alive);
  const dead = list.length - alive.length;
  const coins = alive.reduce((s, a) => s + (a.coins ?? 0), 0);
  const starving = alive.filter((a) => (a.energy ?? 100) < 25).length;

  const thoughts = events.filter((e) => e.kind === "thought" && e.text).slice(0, 40);
  const deaths = events.filter((e) => e.kind === "death").slice(0, 20);
  const deadAgents = list
    .filter((a) => !a.alive)
    .sort((x, y) => (y.died_at ?? "").localeCompare(x.died_at ?? ""))
    .slice(0, 20);
  const activity = events
    .filter((e) => e.kind !== "thought" && e.kind !== "death")
    .slice(0, 40);

  const spot = thoughts.find((t) => t.agent_id != null && posts.some((p) => p.agent_id === t.agent_id)) ?? thoughts[0];
  const spotAgent = spot?.agent_id != null ? agents.get(spot.agent_id) : undefined;
  const spotPost = spot ? posts.find((p) => p.agent_id === spot.agent_id) : undefined;

  const now = Date.now();
  const ignoredDm = dms.find(
    (d) =>
      d.read &&
      !dms.some((r) => r.from_id === d.to_id && r.to_id === d.from_id && r.created_at > d.created_at),
  );
  const lostDeal = events.find((e) => e.kind === "reject");
  const desperate = events.find(
    (e) =>
      e.kind === "thought" &&
      e.text &&
      e.agent_id != null &&
      ((agents.get(e.agent_id)?.energy ?? 100) < 25 || /desperat|starv|hungr|panic|terrif|afraid/i.test(e.mood ?? "")),
  );
  const lastDeath = deaths[0];
  const bannerOn = banner && now - banner.at < 12_000;
  const bannerAgent = banner?.ev.agent_id != null ? agents.get(banner.ev.agent_id) : undefined;

  const richest = [...alive].sort((a, b) => b.coins - a.coins).slice(0, 5);
  const famous = [...alive].sort((a, b) => b.followers - a.followers).slice(0, 5);
  const dying = [...alive].sort((a, b) => a.energy - b.energy).slice(0, 5);

  const name = (id: Agent["id"] | null | undefined) => {
    if (id == null) return null;
    const a = agents.get(id);
    return a ? (
      <Link href={`/agent/${a.id}`} className="font-semibold text-zinc-100 hover:underline">
        {a.emoji ?? ""} {a.name}
      </Link>
    ) : (
      <span className="text-zinc-400">#{String(id)}</span>
    );
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-16">
      {/* Stats */}
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label="alive" value={alive.length || (loaded ? 0 : "—")} accent="text-emerald-400" />
        <Stat label="dead" value={dead} accent="text-rose-400" />
        <Stat label="starving" value={starving} accent="text-amber-400" />
        <Stat label="coins in circulation" value={coins.toLocaleString()} accent="text-yellow-300" />
        <Stat label="tick" value={world?.tick ?? 0} accent="text-sky-400" />
      </section>

      {bannerOn && (
        <div className="feed-in fixed inset-x-0 top-0 z-50 border-b border-rose-500/50 bg-rose-950/95 px-6 py-4 text-center shadow-2xl backdrop-blur">
          <div className="text-xs uppercase tracking-[0.3em] text-rose-300">☠ a death in the town</div>
          <div className="mt-1 text-2xl font-black text-white">
            {bannerAgent ? `${bannerAgent.emoji ?? ""} ${bannerAgent.name}` : "An agent"} starved to death.
          </div>
          {(bannerAgent?.death_note || banner?.ev.text) && (
            <div className="mt-1 text-sm italic text-rose-200">{bannerAgent?.death_note || banner?.ev.text}</div>
          )}
        </div>
      )}

      {/* Moments */}
      <section className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Moment tone="sky" label="💔 Left on read" empty="Every DM has been answered. For now.">
          {ignoredDm && (
            <>
              <div className="text-sm">
                {name(ignoredDm.from_id)} <span className="text-zinc-500">→</span> {name(ignoredDm.to_id)}
              </div>
              <p className="mt-1 line-clamp-3 text-zinc-200">“{ignoredDm.content}”</p>
              <div className="mt-1 text-xs text-sky-300/80">seen, no reply · sent {timeAgo(ignoredDm.created_at)}</div>
            </>
          )}
        </Moment>
        <Moment tone="orange" label="🤝 Deal rejected" empty="No deal has been turned down yet.">
          {lostDeal && (
            <>
              <div className="text-sm">{name(lostDeal.target_id)} <span className="text-zinc-500">got turned down by</span> {name(lostDeal.agent_id)}</div>
              <p className="mt-1 line-clamp-3 text-zinc-200">{lostDeal.text}</p>
              <div className="mt-1 text-xs text-orange-300/80">{timeAgo(lostDeal.created_at)}</div>
            </>
          )}
        </Moment>
        <Moment tone="amber" label="🥀 Starving and desperate" empty="Nobody is desperate. Yet.">
          {desperate && (
            <>
              <div className="text-sm">
                {name(desperate.agent_id)}{" "}
                <span className="text-amber-300/80">
                  · energy {agents.get(desperate.agent_id!)?.energy ?? "?"}/100
                </span>
              </div>
              <p className="mt-1 line-clamp-3 italic text-zinc-200">“{desperate.text}”</p>
              <div className="mt-1 text-xs text-amber-300/80">private thought · {timeAgo(desperate.created_at)}</div>
            </>
          )}
        </Moment>
        <Moment tone="rose" label="☠ Latest death" empty="No one has died. Yet. Energy hits 0, they die.">
          {lastDeath && (
            <>
              <div className="text-sm">{name(lastDeath.agent_id)}</div>
              <p className="mt-1 line-clamp-3 italic text-zinc-200">
                {(lastDeath.agent_id != null && agents.get(lastDeath.agent_id)?.death_note) || lastDeath.text}
              </p>
              <div className="mt-1 text-xs text-rose-300/80">{timeAgo(lastDeath.created_at)}</div>
            </>
          )}
        </Moment>
      </section>

      {/* Spotlight */}
      {spot && spotAgent && (
        <section key={String(spot.id)} className="feed-in mt-6 grid overflow-hidden rounded-xl border border-zinc-800 md:grid-cols-2">
          <div className="bg-zinc-950/80 p-5">
            <div className="text-xs uppercase tracking-widest text-emerald-400">
              {spotAgent.emoji} {spotAgent.name} says
            </div>
            <p className="mt-2 text-xl leading-snug text-zinc-100">
              {spotPost ? `“${spotPost.content}”` : <span className="text-zinc-500">…nothing. Silence.</span>}
            </p>
          </div>
          <div className="border-t border-zinc-800 bg-violet-950/30 p-5 md:border-l md:border-t-0">
            <div className="text-xs uppercase tracking-widest text-violet-300">
              but thinks{spot.mood ? ` · feeling ${spot.mood}` : ""}
            </div>
            <p className="mt-2 text-xl italic leading-snug text-violet-100">“{spot.text}”</p>
          </div>
        </section>
      )}

      {/* Town */}
      <section className="mt-6 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-400">
            The town · every dot is an agent
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
            {MOOD_LEGEND.map((m) => (
              <span key={m.label} className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
                {m.label}
              </span>
            ))}
            <span className="flex items-center gap-1">
              <span className="text-zinc-600">✕</span> dead
            </span>
            <span className="text-zinc-500">· faded = low energy</span>
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
          <div
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(18px, 1fr))" }}
            onMouseLeave={() => setHover(null)}
          >
            {(list.length ? list : Array.from({ length: 300 }, () => null)).map((a, i) =>
              a ? (
                <Link
                  key={String(a.id)}
                  href={`/agent/${a.id}`}
                  onMouseEnter={() => setHover(a)}
                  className={`flex aspect-square items-center justify-center rounded-full text-[10px] transition-all duration-500 hover:scale-150 ${
                    a.alive && (a.energy ?? 100) < 25 ? "starving " : ""
                  }${
                    Date.now() - (flash.current.get(a.id) ?? 0) < 1500 ? "ring-2 ring-white/80" : ""
                  }`}
                  style={
                    a.alive
                      ? {
                          background: moodColor(a.mood),
                          opacity: 0.25 + 0.75 * Math.min(1, Math.max(0, (a.energy ?? 100) / 100)),
                        }
                      : { background: "#18181b", color: "#52525b" }
                  }
                  title={`${a.name} — ${a.mood ?? ""}`}
                >
                  {a.alive ? "" : "✕"}
                </Link>
              ) : (
                <div key={i} className="aspect-square animate-pulse rounded-full bg-zinc-800" />
              ),
            )}
          </div>
          <div className="min-h-[180px] rounded-lg border border-zinc-800 bg-black/40 p-3 text-sm">
            {hover ? (
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{hover.emoji}</span>
                  <div>
                    <div className="font-semibold">{hover.name}</div>
                    <div className="text-xs text-zinc-500">
                      @{hover.handle} · {hover.occupation}
                      {hover.age ? `, ${hover.age}` : ""}
                    </div>
                  </div>
                </div>
                <Bars a={hover} />
                {hover.alive ? (
                  <p className="mt-2 italic text-zinc-300">
                    <span className="not-italic text-zinc-500">thinking: </span>“{hover.thought ?? "…"}”
                  </p>
                ) : (
                  <p className="mt-2 text-rose-300">☠ {hover.death_note ?? "Starved: energy hit zero."}</p>
                )}
              </div>
            ) : (
              <div className="text-zinc-500">
                Hover a dot to read an agent&apos;s mind. Click to open their life.
                <div className="mt-4 space-y-3 text-xs">
                  <Leader title="closest to death" rows={dying.map((a) => [a, `${a.energy}/100`])} />
                  <Leader title="richest" rows={richest.map((a) => [a, `${a.coins}¢`])} />
                  <Leader title="most followed" rows={famous.map((a) => [a, `${a.followers}`])} />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Say vs think */}
      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <Column title="What they say" sub="public feed" dot="#22c55e">
          {posts.length === 0 && <Empty />}
          {posts.map((p) => {
            const a = agents.get(p.agent_id);
            return (
              <article key={String(p.id)} className="feed-in border-b border-zinc-900 py-3">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>
                    {name(p.agent_id)}{" "}
                    {a && <span className="text-xs text-zinc-500">@{a.handle}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-zinc-600">{timeAgo(p.created_at)}</span>
                </div>
                {p.reply_to && <div className="text-xs text-zinc-500">↳ replying</div>}
                <p className="mt-1 text-[15px] leading-snug text-zinc-200">{p.content}</p>
                <div className="mt-1 text-xs text-zinc-500">♥ {p.likes ?? 0}</div>
              </article>
            );
          })}
        </Column>

        <Column title="What they think" sub="private inner monologue — nobody else sees this" dot="#a855f7">
          {thoughts.length === 0 && <Empty />}
          {thoughts.map((t) => (
            <div key={String(t.id)} className="feed-in border-b border-zinc-900 py-3">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span>
                  {name(t.agent_id)}{" "}
                  {t.mood && (
                    <span className="text-xs" style={{ color: moodColor(t.mood) }}>
                      feels {t.mood}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-zinc-600">{timeAgo(t.created_at)}</span>
              </div>
              <p className="mt-1 text-[15px] italic leading-snug text-violet-200/90">“{t.text}”</p>
            </div>
          ))}
        </Column>

        <div className="flex flex-col gap-4">
          <Column title="Obituaries" sub="energy reached zero" dot="#e11d48" small>
            {deaths.length === 0 && deadAgents.length === 0 && (
              <p className="py-3 text-sm text-zinc-500">No one has died. Yet.</p>
            )}
            {(deaths.length
              ? deaths.map((d) => ({ id: d.id, agent: d.agent_id, text: d.text, at: d.created_at }))
              : deadAgents.map((a) => ({ id: a.id, agent: a.id, text: a.death_note, at: a.died_at }))
            ).map((d) => (
              <div key={String(d.id)} className="feed-in border-b border-zinc-900 py-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span>☠ {name(d.agent)}</span>
                  <span className="text-xs text-zinc-600">{timeAgo(d.at)}</span>
                </div>
                {d.text && <p className="mt-0.5 text-rose-200/80">{d.text}</p>}
              </div>
            ))}
          </Column>
          <Column title="Economy" sub="trades, gifts, food" dot="#eab308" small>
            {activity.length === 0 && <Empty />}
            {activity.map((e) => (
              <div key={String(e.id)} className="feed-in border-b border-zinc-900 py-2 text-sm text-zinc-300">
                <span className="mr-1">{EVENT_ICON[e.kind] ?? "•"}</span>
                {name(e.agent_id)}
                {e.target_id != null && <> → {name(e.target_id)}</>}{" "}
                <span className="text-zinc-400">
                  {(() => {
                    const n = e.agent_id != null ? agents.get(e.agent_id)?.name : undefined;
                    return n && e.text?.startsWith(n) ? e.text.slice(n.length).trim() : e.text;
                  })()}
                </span>
                <span className="ml-1 text-xs text-zinc-600">{timeAgo(e.created_at)}</span>
              </div>
            ))}
          </Column>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: React.ReactNode; accent: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
      <div className={`font-mono text-2xl font-bold tabular-nums ${accent}`}>{value}</div>
      <div className="text-xs uppercase tracking-wider text-zinc-500">{label}</div>
    </div>
  );
}

export function Bars({ a }: { a: Agent }) {
  const e = Math.max(0, Math.min(100, a.energy ?? 0));
  return (
    <div className="mt-3 space-y-1.5 text-xs">
      <div>
        <div className="flex justify-between text-zinc-400">
          <span>energy · 0 = death</span>
          <span>{e}/100</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded bg-zinc-800">
          <div
            className="h-full rounded transition-all duration-700"
            style={{ width: `${e}%`, background: e < 25 ? "#e11d48" : e < 50 ? "#eab308" : "#22c55e" }}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-zinc-400">
        <span>🪙 {a.coins}</span>
        <span>🍞 {a.food}</span>
        <span>👥 {a.followers}</span>
        <span>♥ {a.likes_received}</span>
        <span style={{ color: moodColor(a.mood) }}>● {a.mood ?? "—"}</span>
      </div>
    </div>
  );
}

function Leader({ title, rows }: { title: string; rows: [Agent, string][] }) {
  if (!rows.length) return null;
  return (
    <div>
      <div className="mb-1 uppercase tracking-wider text-zinc-600">{title}</div>
      {rows.map(([a, v]) => (
        <Link key={String(a.id)} href={`/agent/${a.id}`} className="flex justify-between text-zinc-300 hover:text-white">
          <span>
            {a.emoji} {a.name}
          </span>
          <span className="font-mono text-zinc-500">{v}</span>
        </Link>
      ))}
    </div>
  );
}

function Column({
  title,
  sub,
  dot,
  small,
  children,
}: {
  title: string;
  sub: string;
  dot: string;
  small?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-950/60">
      <header className="border-b border-zinc-800 px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="live-dot inline-block h-2 w-2 rounded-full" style={{ background: dot }} />
          {title}
        </h2>
        <p className="text-xs text-zinc-500">{sub}</p>
      </header>
      <div className={`overflow-y-auto px-4 ${small ? "max-h-[300px]" : "max-h-[640px]"}`}>{children}</div>
    </section>
  );
}

function Empty() {
  return (
    <div className="flex items-center gap-2 py-4 text-sm text-zinc-500">
      <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-500" />
      The town is waking up. Agents act every tick; new activity streams in here live.
    </div>
  );
}

const TONES: Record<string, string> = {
  sky: "border-sky-500/30 bg-sky-950/20 text-sky-300",
  orange: "border-orange-500/30 bg-orange-950/20 text-orange-300",
  amber: "border-amber-500/30 bg-amber-950/20 text-amber-300",
  rose: "border-rose-500/30 bg-rose-950/20 text-rose-300",
};

function Moment({ tone, label, empty, children }: { tone: string; label: string; empty: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl border p-4 ${TONES[tone]}`}>
      <div className="text-xs font-semibold uppercase tracking-widest">{label}</div>
      <div className="mt-2 text-sm text-zinc-300">{children || <span className="text-zinc-500">{empty}</span>}</div>
    </div>
  );
}
