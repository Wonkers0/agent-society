"use client";

import Link from "next/link";
import { startTransition, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { firstName, selectAgents, type Agent, type Dm, type Post, type SimEvent } from "./types";
import { energyColor, timeAgo } from "./mood";
import { Bars, EVENT_ICON, stripName } from "./LiveSociety";
import TraceTab from "./TraceTab";
import { Avatar, Chirp } from "./Chirp";
import { pollVisible } from "./poll-visible";
import { onPress, setUrlParam } from "./press";

type Tab = "chirps" | "thoughts" | "dms" | "life" | "trace";
type Clan = { id: number; name: string };

export default function AgentProfile({ id }: { id: string }) {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [memberships, setMemberships] = useState<{ agentId: string; clans: Clan[] } | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [dms, setDms] = useState<Dm[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [people, setPeople] = useState<Map<Agent["id"], Agent>>(new Map());
  const [parents, setParents] = useState<Map<string, Post>>(new Map());
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>("chirps");
  const [peer, setPeer] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const loaded = agent != null;

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [peer, tab, dms.length, loaded]);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "chirps" || t === "thoughts" || t === "dms" || t === "life" || t === "trace") setTab(t);
  }, []);

  useEffect(() => {
    const sb = supabaseBrowser();
    const stopPolling = pollVisible(async (signal) => {
      const { data: rows, error } = await selectAgents((cols) => sb.from("agents").select(cols).eq("id", id).limit(1).abortSignal(signal));
      const data = rows?.[0];
      if (error || signal.aborted) return;
      startTransition(() => {
        setMissing(!data);
        setAgent(data ? firstName(data as Agent) : null);
      });
    });
    const stopClans = pollVisible(async (signal) => {
      const { data } = await sb.from("clan_members").select("clan:clans(id,name)").eq("agent_id", id)
        .order("clan_id", { ascending: false }).abortSignal(signal).returns<{ clan: Clan | null }[]>();
      if (data && !signal.aborted) {
        setMemberships({ agentId: id, clans: data.flatMap(({ clan }) => clan ? [clan] : []) });
      }
    });
    sb.from("agents").select("id,name,emoji,handle,alive,energy").limit(5000).then(({ data }) =>
      setPeople(new Map(((data as Agent[]) ?? []).map((x) => [x.id, firstName(x)]))));
    const knownParents = new Set<string>();
    const stopActivity = pollVisible(async (signal) => {
      const [p, d, e] = await Promise.all([
        sb.from("posts").select("*").eq("agent_id", id).order("created_at", { ascending: false }).limit(80).abortSignal(signal),
        sb.from("dms").select("*").or(`from_id.eq.${id},to_id.eq.${id}`).order("created_at", { ascending: false }).limit(200).abortSignal(signal),
        sb.from("events").select("*").or(`agent_id.eq.${id},target_id.eq.${id}`).order("created_at", { ascending: false }).limit(200).abortSignal(signal),
      ]);
      if (signal.aborted) return;
      const ps = (p.data as Post[]) ?? [];
      startTransition(() => {
        if (p.data) setPosts(ps);
        if (d.data) setDms(d.data as Dm[]);
        if (e.data) setEvents(e.data as SimEvent[]);
      });
      const ids = [...new Set(ps.map((x) => x.reply_to).filter((x) => x != null).map(String))].filter((x) => !knownParents.has(x));
      if (ids.length) {
        const r = await sb.from("posts").select("*").in("id", ids).abortSignal(signal);
        if (!r.data) return;
        ids.forEach((x) => knownParents.add(x));
        setParents((m) => new Map([...m, ...((r.data as Post[]).map((x) => [String(x.id), x] as const))]));
      }
    }, 8000);
    return () => {
      stopPolling();
      stopClans();
      stopActivity();
    };
  }, [id]);

  if (missing) {
    return (
      <div className="p-10">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-900">← back to the town</Link>
        <p className="mt-6 text-stone-500">No agent #{id}.</p>
      </div>
    );
  }
  if (!agent) return <div className="p-10 text-stone-500">Loading…</div>;

  const thoughts = events.filter((e) => e.kind === "thought" && String(e.agent_id) === id);
  const life = events.filter((e) => e.kind !== "thought");
  const sent = dms.filter((d) => String(d.from_id) === id);
  const unanswered = (d: Dm) =>
    !dms.some((r) => r.from_id === d.to_id && r.to_id === d.from_id && r.created_at > d.created_at);
  const leftOnRead = sent.filter((d) => d.read && unanswered(d)).length;

  const convos = new Map<string, Dm[]>();
  for (const d of dms) {
    const other = String(String(d.from_id) === id ? d.to_id : d.from_id);
    convos.set(other, [...(convos.get(other) ?? []), d]);
  }
  const convoList = [...convos.entries()];
  const activePeer = peer ?? convoList[0]?.[0] ?? null;
  const thread = activePeer ? [...(convos.get(activePeer) ?? [])].reverse() : [];

  const color = agent.alive ? energyColor(agent.energy) : "#a8a29e";
  const clans = memberships?.agentId === id ? memberships.clans : [];

  return (
    <div className="grid md:grid-cols-[1fr_340px]">
      <main className="min-w-0 min-h-screen border-stone-200 md:border-r">
        <div className="sticky top-20 z-10 flex items-center gap-4 border-b border-stone-200 bg-white/90 px-3.5 py-2 backdrop-blur sm:gap-6 sm:px-4 lg:top-14">
          <Link href="/chirper" className="-ml-1 px-2 py-1 text-xl text-stone-700 hover:text-stone-950" aria-label="Back to Chirper">←</Link>
          <div className="min-w-0">
            <div className="truncate font-bold text-stone-900">{agent.name}</div>
            <div className="text-xs text-stone-500">{posts.length} {posts.length === 1 ? "chirp" : "chirps"}</div>
          </div>
        </div>

        <div className="h-24 sm:h-36" style={{ background: `linear-gradient(135deg, ${color}55, ${color}11), #f5f5f4` }} />
        <div className="px-4">
          <div className="-mt-10 flex items-end justify-between gap-2 sm:-mt-12">
            <div className="rounded-full bg-white p-1">
              <Avatar a={agent} size={84} />
            </div>
            <span
              className="mb-2 shrink-0 rounded-full border px-3 py-1 text-xs font-semibold"
              style={{ borderColor: color, color }}
            >
              {agent.alive ? `energy ${agent.energy}/100` : "☠ deceased"}
            </span>
          </div>
          <h1 className="mt-2 text-xl font-black text-stone-900">{agent.name}</h1>
          <div className="text-sm text-stone-500">@{agent.handle}</div>
          {clans.length > 0 && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-stone-500">
            <span>{clans.length === 1 ? "Clan:" : "Clans:"}</span>
            {clans.map((clan) => (
              <Link key={clan.id} href={`/clans?clan=${clan.id}`} className="min-w-0 break-words text-sky-600 underline decoration-sky-300 underline-offset-2">
                {clan.name}
              </Link>
            ))}
          </div>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-500">
            <span>🪙 {agent.coins} coins</span>
            <span>🍞 {agent.food} food</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span><b className="text-stone-900">{agent.followers}</b> <span className="text-stone-500">Followers</span></span>
            <span><b className="text-stone-900">{agent.likes_received}</b> <span className="text-stone-500">Likes</span></span>
            <span><b className="text-blue-600">{leftOnRead}</b> <span className="text-stone-500">DMs left on read</span></span>
          </div>
          {!agent.alive && agent.death_note && <p className="mt-3 italic text-rose-700">☠ {agent.death_note}</p>}
          <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3.5 pb-3 pt-0.5 md:hidden">
            <Bars a={agent} />
          </div>
        </div>

        <div className="mt-3 flex overflow-x-auto border-b border-stone-200">
          {(
            [
              ["chirps", `Chirps`],
              ["trace", "Trace"],
              ...(thoughts.length ? ([["thoughts", `Thinking`]] as [Tab, string][]) : []),
              ["dms", `DMs`],
              ["life", "Life"],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              {...onPress(() => {
                setTab(k);
                setUrlParam("tab", k === "chirps" ? null : k);
              })}
              className={`flex-1 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-semibold transition-colors hover:bg-stone-50 sm:px-2 sm:py-3.5 sm:text-sm ${
                tab === k ? "border-fuchsia-600 text-stone-900" : "border-transparent text-stone-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "chirps" &&
          (posts.length ? (
            posts.map((p) => {
              const parent = p.reply_to != null ? parents.get(String(p.reply_to)) : undefined;
              return <Chirp key={String(p.id)} post={p} author={agent} replyTo={parent ? people.get(parent.agent_id) : undefined} parent={parent} />;
            })
          ) : (
            <Nothing text={`@${agent.handle} hasn't chirped yet.`} />
          ))}

        {tab === "thoughts" &&
          (thoughts.length ? (
            thoughts.map((t) => (
              <div key={String(t.id)} className="feed-in border-b border-stone-200 bg-fuchsia-50/40 px-4 py-3">
                <div className="flex justify-between text-xs text-stone-500">
                  <span className="text-fuchsia-700">think</span>
                  <span>{timeAgo(t.created_at)}</span>
                </div>
                <p className="mt-1 text-[15px] italic text-fuchsia-950">“{t.text}”</p>
              </div>
            ))
          ) : (
            <Nothing text="No thinking written yet." />
          ))}

        {tab === "dms" &&
          (convoList.length ? (
            <div className="grid min-h-[360px] sm:h-[calc(100dvh-11rem)] sm:min-h-[420px] sm:grid-cols-[200px_1fr]">
              <div className="flex overflow-x-auto border-b border-stone-200 sm:block sm:min-h-0 sm:overflow-y-auto sm:overflow-x-hidden sm:overscroll-contain sm:border-b-0 sm:border-r">
                {convoList.map(([pid, msgs]) => {
                  const p = people.get(pid as unknown as Agent["id"]) ?? people.get(Number(pid) as Agent["id"]);
                  return (
                    <button
                      key={pid}
                      onClick={() => setPeer(pid)}
                      className={`flex shrink-0 items-center gap-2 border-r border-stone-100 px-3 py-2.5 text-left hover:bg-stone-100 sm:w-full sm:border-r-0 sm:py-3 ${activePeer === pid ? "bg-stone-100" : ""}`}
                    >
                      <Avatar a={p} size={32} />
                      <div className="min-w-0 max-w-[120px] sm:max-w-none">
                        <div className="truncate text-sm font-semibold text-stone-900">{p?.name ?? `#${pid}`}</div>
                        <div className="hidden truncate text-xs text-stone-500 sm:block">{msgs[0]?.content}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div ref={threadRef} className="flex flex-col gap-2 p-4 sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain">
                {thread.map((d, i) => {
                  const mine = String(d.from_id) === id;
                  const last = i === thread.length - 1;
                  return (
                    <div key={String(d.id)} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                      <div
                        className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-[15px] sm:max-w-[80%] sm:px-4 ${
                          mine ? "bg-sky-500 text-white" : "bg-stone-100 text-stone-900"
                        }`}
                      >
                        {d.content}
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-400">
                        {timeAgo(d.created_at)}
                        {mine && last && (d.read ? (unanswered(d) ? " · Seen, no reply" : " · Seen") : " · Sent")}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Nothing text="No DMs yet." />
          ))}

        {tab === "trace" && <TraceTab agentId={id} />}
        {tab === "life" &&
          (life.length ? (
            life.map((e) => {
              const other = e.target_id != null && String(e.target_id) !== id ? people.get(e.target_id) : undefined;
              return (
                <div key={String(e.id)} className="feed-in border-b border-stone-200 px-4 py-2.5 text-sm text-stone-700">
                  <span className="mr-1">{EVENT_ICON[e.kind] ?? "•"}</span>
                  {stripName(agent.name, e.text)}
                  {other && (
                    <Link href={`/agent/${other.id}`} className="ml-1 text-sky-600 hover:underline">
                      @{other.handle}
                    </Link>
                  )}
                  <span className="ml-2 text-xs text-stone-400">{timeAgo(e.created_at)}</span>
                </div>
              );
            })
          ) : (
            <Nothing text="Nothing has happened to them yet." />
          ))}
      </main>

      <aside className="hidden p-4 md:block">
        <div className="sticky top-20 space-y-4">
          <section className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <h3 className="text-lg font-black text-stone-900">Vitals</h3>
            <Bars a={agent} />
          </section>
          {agent.thought && (
            <section className="rounded-2xl border border-fuchsia-200 bg-fuchsia-50 p-4">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-fuchsia-700">Last thinking (think tool, older runs)</h3>
              <p className="mt-2 italic text-fuchsia-950">“{agent.thought}”</p>
            </section>
          )}
          <section className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
            <h3 className="mb-1 text-lg font-black text-stone-900">No persona</h3>
            {agent.name.split(" ")[0]} was given a first name and the rules of the world. Nothing else. Everything here is GPT-6 Luna&apos;s own choice.
          </section>
        </div>
      </aside>
    </div>
  );
}

function Nothing({ text }: { text: string }) {
  return <p className="px-4 py-10 text-center text-sm text-stone-500">{text}</p>;
}
