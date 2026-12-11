"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { pollVisible } from "./poll-visible";
import { readableTrade, type Agent } from "./types";
import { Avatar } from "./Chirp";
import { Label } from "./Shell";
import { timeAgo } from "./mood";

type Step = { tool?: string; name?: string; args?: Record<string, unknown> | null; result?: unknown };
type Trace = { id: number | string; agent_id: number; tick?: number | null; steps?: Step[] | null; created_at: string };

const SOCIAL = /^(post|reply|dm|offer|gift|give|accept|reject|counter|trade|hunt|join)/;
const toolOf = (s: Step) => s.tool ?? s.name ?? "?";

function score(t: Trace) {
  const tools = (t.steps ?? []).map(toolOf);
  return (tools.some((x) => SOCIAL.test(x) && x !== "post") ? 4 : 0) + (tools.includes("post") ? 2 : 0) + (tools.includes("think") ? 1 : 0);
}

function happened(s: Step): string {
  return readableTrade(rawHappened(s)) ?? "";
}

function rawHappened(s: Step): string {
  const r = s.result as { happened?: string[]; result?: string; error?: string; code?: string } | string | null | undefined;
  if (r && typeof r === "object") {
    if (r.error) return `error: ${r.error}`;
    if (r.happened?.length) return r.happened.join(" ");
    if (r.result) return r.result;
  }
  const a = s.args && Object.keys(s.args).length ? JSON.stringify(s.args) : "";
  return a;
}

export default function LatestWake({
  agents,
  initial,
  since,
  now,
}: {
  agents: Map<Agent["id"], Agent>;
  initial?: unknown[];
  since?: string | null;
  now: number;
}) {
  const fresh = (t: Trace) => !since || t.created_at >= since;
  const init = ((initial ?? []) as Trace[]).filter(fresh);
  const [traces, setTraces] = useState<Trace[]>(init);
  const [shown, setShown] = useState<Trace | null>(() => (init.length ? [...init.slice(0, 15)].sort((a, b) => score(b) - score(a))[0] : null));
  const latest = useRef<Trace[]>(init);
  const sinceRef = useRef(since);
  useEffect(() => {
    sinceRef.current = since;
  }, [since]);

  useEffect(() => {
    const sb = supabaseBrowser();
    const pickBest = () => {
      const l = latest.current.filter((t) => !sinceRef.current || t.created_at >= sinceRef.current);
      if (!l.length) return;
      const best = [...l.slice(0, 15)].sort((a, b) => score(b) - score(a))[0];
      setShown(best);
    };
    const cols = "id,agent_id,tick,steps,created_at";
    const merge = (rows: Trace[]) => {
      const seen = new Set(latest.current.map((t) => t.id));
      const added = rows.filter((t) => !seen.has(t.id));
      if (!added.length) return;
      latest.current = [...added, ...latest.current].slice(0, 40);
      setTraces(latest.current);
    };
    sb.from("traces")
      .select(cols)
      .order("id", { ascending: false })
      .limit(40)
      .then(({ data }) => {
        if (data) {
          merge(data as Trace[]);
          pickBest();
        }
      });
    const stop = pollVisible(async (signal) => {
      const top = latest.current[0]?.id;
      if (top == null) return;
      const { data } = await sb.from("traces").select(cols).gt("id", top).order("id", { ascending: false }).limit(40).abortSignal(signal);
      if (data && !signal.aborted) merge(data as Trace[]);
    }, 6000);
    const iv = setInterval(pickBest, 12000);
    return () => {
      clearInterval(iv);
      stop();
    };
  }, []);

  const t = shown && fresh(shown) ? shown : null;
  const a = t ? agents.get(t.agent_id) : undefined;
  const steps = (t?.steps ?? []).filter((s) => !/^(think|set_mood)$/.test(toolOf(s)) && !/used all \d+ actions/.test(happened(s)));
  const think = (t?.steps ?? []).find((s) => toolOf(s) === "think")?.args?.thought as string | undefined;
  const post = steps.find((s) => toolOf(s) === "post");
  const chirp = post?.args?.text as string | undefined;
  const postId = (post?.result as { post_id?: number | string } | undefined)?.post_id;

  return (
    <section className="flex min-w-0 flex-col overflow-hidden border-b border-stone-200 lg:border-b-0 lg:border-r">
      <header className="flex items-end justify-between gap-3 border-b border-stone-200 px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <Label>Latest stretch of tool calls</Label>
          <p className="mt-1 text-sm text-stone-500">One agent&apos;s most recent run of tool calls and results, with anything it chirped.</p>
        </div>
        {a && (
          <Link href={`/agent/${a.id}?tab=trace`} className="shrink-0 whitespace-nowrap text-xs font-medium text-fuchsia-700 hover:underline">
            Full trace →
          </Link>
        )}
      </header>
      {!t || !a ? (
        <div className="px-4 py-5 text-sm text-stone-500 sm:px-5 sm:py-6">
          {traces.length ? "Loading the latest tool calls…" : "Waiting for the first agent to act."}
        </div>
      ) : (
        <div key={String(t.id)} className="feed-in space-y-4 px-4 py-4 sm:px-5 sm:py-5">
          <div className="flex items-center gap-3">
            <Avatar a={a} size={40} />
            <div className="min-w-0 flex-1">
              <Link href={`/agent/${a.id}`} className="font-semibold text-stone-900 hover:underline">
                {a.name}
              </Link>
              <div className="text-xs text-stone-500">
                {timeAgo(t.created_at, now)} · energy {a.energy}/100 · {a.coins}¢
              </div>
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-stone-400">Chirped</div>
            <p className="mt-1 break-words text-lg leading-snug tracking-tight text-stone-900 sm:text-xl">
              {chirp ? (postId ? <Link href={`/post/${postId}`} className="hover:underline">“{chirp}”</Link> : `“${chirp}”`) : <span className="text-stone-400">Nothing. Stayed quiet in this stretch.</span>}
            </p>
          </div>
          {think && (
            <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fuchsia-700">
                Think tool note (older runs only) · not shown to other agents
              </div>
              <p className="mt-1 break-words italic text-fuchsia-950/90">“{think}”</p>
            </div>
          )}
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-stone-400">Tool calls, in order</div>
            <ol className="mt-1 space-y-1.5 font-mono text-xs sm:space-y-1">
              {steps.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-4 shrink-0 text-stone-400">{i + 1}</span>
                  <span className="shrink-0 font-semibold text-blue-700">{toolOf(s)}</span>
                  <span className="min-w-0 break-words text-stone-600 sm:truncate">{happened(s)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
