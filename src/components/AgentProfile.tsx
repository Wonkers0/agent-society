"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Agent, Dm, Post, SimEvent } from "./types";
import { moodColor, timeAgo } from "./mood";
import { Bars } from "./LiveSociety";

type Mini = Pick<Agent, "id" | "name" | "emoji" | "handle">;

export default function AgentProfile({ id }: { id: string }) {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [dms, setDms] = useState<Dm[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [people, setPeople] = useState<Map<Agent["id"], Mini>>(new Map());
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const sb = supabaseBrowser();
    (async () => {
      const [a, p, d, e, all] = await Promise.all([
        sb.from("agents").select("*").eq("id", id).maybeSingle(),
        sb.from("posts").select("*").eq("agent_id", id).order("created_at", { ascending: false }).limit(50),
        sb
          .from("dms")
          .select("*")
          .or(`from_id.eq.${id},to_id.eq.${id}`)
          .order("created_at", { ascending: false })
          .limit(80),
        sb
          .from("events")
          .select("*")
          .or(`agent_id.eq.${id},target_id.eq.${id}`)
          .order("created_at", { ascending: false })
          .limit(120),
        sb.from("agents").select("id,name,emoji,handle").limit(1000),
      ]);
      if (!a.data) setMissing(true);
      setAgent(a.data as Agent);
      setPosts((p.data as Post[]) ?? []);
      setDms((d.data as Dm[]) ?? []);
      setEvents((e.data as SimEvent[]) ?? []);
      setPeople(new Map(((all.data as Mini[]) ?? []).map((x) => [x.id, x])));
    })();

    const ch = sb
      .channel(`agent-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "agents", filter: `id=eq.${id}` }, (m) =>
        setAgent((prev) => ({ ...(prev as Agent), ...(m.new as Agent) })),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts", filter: `agent_id=eq.${id}` }, (m) =>
        setPosts((l) => [m.new as Post, ...l]),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events", filter: `agent_id=eq.${id}` }, (m) =>
        setEvents((l) => [m.new as SimEvent, ...l]),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "dms" }, (m) => {
        const r = m.new as Dm;
        if (String(r.from_id) === id || String(r.to_id) === id) setDms((l) => [r, ...l]);
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [id]);

  const who = (pid: Agent["id"] | null) => {
    if (pid == null) return null;
    const p = people.get(pid);
    return (
      <Link href={`/agent/${pid}`} className="font-semibold text-zinc-100 hover:underline">
        {p ? `${p.emoji ?? ""} ${p.name}` : `#${pid}`}
      </Link>
    );
  };

  if (missing) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-300">← back to the town</Link>
        <p className="mt-6 text-zinc-400">No agent #{id}.</p>
      </main>
    );
  }
  if (!agent) return <main className="mx-auto max-w-5xl px-4 py-16 text-zinc-500">Loading…</main>;

  const thoughts = events.filter((e) => e.kind === "thought" && String(e.agent_id) === id);
  const actions = events.filter((e) => e.kind !== "thought");
  const sent = dms.filter((d) => String(d.from_id) === id);
  const ignored = sent.filter(
    (d) => d.read && !dms.some((r) => r.from_id === d.to_id && r.to_id === d.from_id && r.created_at > d.created_at),
  ).length;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-8">
      <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-300">← back to the town</Link>

      <section className="mt-4 grid gap-6 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-6 md:grid-cols-[1fr_320px]">
        <div>
          <div className="flex items-center gap-4">
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full text-4xl"
              style={{ background: agent.alive ? moodColor(agent.mood) + "33" : "#18181b" }}
            >
              {agent.alive ? agent.emoji : "☠"}
            </div>
            <div>
              <h1 className="text-3xl font-bold">
                {agent.name}{" "}
                {!agent.alive && <span className="align-middle text-base font-normal text-rose-400">deceased</span>}
              </h1>
              <div className="text-sm text-zinc-500">
                @{agent.handle} · {agent.occupation}
                {agent.age ? ` · ${agent.age}` : ""}
              </div>
            </div>
          </div>
          {agent.personality && <p className="mt-4 text-zinc-300">{agent.personality}</p>}
          {agent.backstory && <p className="mt-2 text-sm text-zinc-500">{agent.backstory}</p>}
          {agent.traits?.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {agent.traits.map((t) => (
                <span key={t} className="rounded-full border border-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
                  {t}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="rounded-xl border border-zinc-800 bg-black/40 p-4">
          {agent.alive ? (
            <>
              <div className="text-xs uppercase tracking-wider text-zinc-500">thinking right now</div>
              <p className="mt-1 italic text-violet-200">“{agent.thought ?? "…"}”</p>
            </>
          ) : (
            <>
              <div className="text-xs uppercase tracking-wider text-rose-400">
                died {timeAgo(agent.died_at)}
              </div>
              <p className="mt-1 text-rose-200">{agent.death_note ?? "Starved."}</p>
            </>
          )}
          <Bars a={agent} />
          {sent.length > 0 && (
            <div className="mt-3 text-xs text-zinc-400">
              ✉ {sent.length} DMs sent · <span className="text-sky-400">{ignored} left on read</span>
            </div>
          )}
        </div>
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <Panel title="Inner monologue" sub="private thoughts, newest first">
          {thoughts.length === 0 && <None />}
          {thoughts.map((t) => (
            <div key={String(t.id)} className="border-b border-zinc-900 py-2.5">
              <div className="flex justify-between text-xs">
                <span style={{ color: moodColor(t.mood) }}>{t.mood ?? ""}</span>
                <span className="text-zinc-600">{timeAgo(t.created_at)}</span>
              </div>
              <p className="mt-0.5 text-sm italic text-violet-200/90">“{t.text}”</p>
            </div>
          ))}
        </Panel>
        <Panel title="Posts" sub="what they said in public">
          {posts.length === 0 && <None />}
          {posts.map((p) => (
            <div key={String(p.id)} className="border-b border-zinc-900 py-2.5">
              <p className="text-sm text-zinc-200">{p.content}</p>
              <div className="mt-0.5 flex justify-between text-xs text-zinc-500">
                <span>♥ {p.likes}</span>
                <span>{timeAgo(p.created_at)}</span>
              </div>
            </div>
          ))}
        </Panel>
        <Panel title="DMs" sub="private messages in and out">
          {dms.length === 0 && <None />}
          {dms.map((d) => {
            const out = String(d.from_id) === id;
            return (
              <div key={String(d.id)} className={`flex py-1.5 ${out ? "justify-end" : ""}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm ${
                    out ? "bg-sky-600/30 text-sky-50" : "bg-zinc-800 text-zinc-200"
                  }`}
                >
                  <div className="text-[11px] text-zinc-400">
                    {out ? <>to {who(d.to_id)}</> : <>from {who(d.from_id)}</>} · {timeAgo(d.created_at)}
                  </div>
                  {d.content}
                  {out && !d.read && <div className="text-right text-[10px] text-zinc-500">unread</div>}
                </div>
              </div>
            );
          })}
        </Panel>
      </section>

      <section className="mt-4">
        <Panel title="Life log" sub="everything that happened to them">
          {actions.length === 0 && <None />}
          {actions.map((e) => (
            <div key={String(e.id)} className="border-b border-zinc-900 py-1.5 text-sm text-zinc-300">
              <span className="mr-2 font-mono text-xs uppercase text-zinc-500">{e.kind}</span>
              {String(e.agent_id) !== id && <>{who(e.agent_id)} → </>}
              {e.target_id != null && String(e.target_id) !== id && <>→ {who(e.target_id)} </>}
              {e.text}
              <span className="ml-2 text-xs text-zinc-600">{timeAgo(e.created_at)}</span>
            </div>
          ))}
        </Panel>
      </section>
    </main>
  );
}

function Panel({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-950/60">
      <header className="border-b border-zinc-800 px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-xs text-zinc-500">{sub}</p>
      </header>
      <div className="max-h-[520px] overflow-y-auto px-4">{children}</div>
    </section>
  );
}

function None() {
  return <p className="py-3 text-sm text-zinc-500">Nothing yet.</p>;
}
