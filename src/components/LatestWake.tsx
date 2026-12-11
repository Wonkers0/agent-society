"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Agent } from "./types";
import { Avatar } from "./Chirp";
import { Label } from "./Shell";
import { timeAgo } from "./mood";

type Step = { tool?: string; name?: string; args?: Record<string, unknown> | null; result?: unknown };
type Trace = { id: number | string; agent_id: number; tick?: number | null; steps?: Step[] | null; created_at: string };

const SOCIAL = /^(post|reply|dm|offer|gift|accept|reject|trade)/;
const toolOf = (s: Step) => s.tool ?? s.name ?? "?";

export function priceGap(t: Trace): { quote: string; tool: string; price: number } | null {
  const think = (t.steps ?? []).find((s) => toolOf(s) === "think")?.args?.thought;
  if (typeof think !== "string") return null;
  const said = [...think.matchAll(/(\d+)\s*(?:-\s*\d+\s*)?(?:coins?|¢)/gi)];
  if (!said.length) return null;
  const nums = new Set(said.flatMap((m) => m[0].match(/\d+/g)!.map(Number)));
  for (const s of t.steps ?? []) {
    const price = Number((s.args as { price?: unknown } | null)?.price);
    if (!Number.isFinite(price) || toolOf(s) === "think") continue;
    if (!nums.has(price)) {
      const m = said[0];
      const i = m.index ?? 0;
      const quote = think.slice(Math.max(0, think.lastIndexOf(" ", Math.max(0, i - 40)) + 1), i + m[0].length).trim();
      return { quote, tool: toolOf(s), price };
    }
  }
  return null;
}

function score(t: Trace) {
  if (priceGap(t)) return 10;
  const tools = (t.steps ?? []).map(toolOf);
  return (tools.some((x) => SOCIAL.test(x) && x !== "post") ? 4 : 0) + (tools.includes("post") ? 2 : 0) + (tools.includes("think") ? 1 : 0);
}

function happened(s: Step): string {
  const r = s.result as { happened?: string[]; result?: string; error?: string; code?: string } | string | null | undefined;
  if (r && typeof r === "object") {
    if (r.error) return `error: ${r.error}`;
    if (r.happened?.length) return r.happened.join(" ");
    if (r.result) return r.result;
  }
  const a = s.args && Object.keys(s.args).length ? JSON.stringify(s.args) : "";
  return a;
}

export default function LatestWake({ agents, initial }: { agents: Map<Agent["id"], Agent>; initial?: unknown[] }) {
  const init = (initial ?? []) as Trace[];
  const [traces, setTraces] = useState<Trace[]>(init);
  const [shown, setShown] = useState<Trace | null>(() => (init.length ? [...init].sort((a, b) => score(b) - score(a))[0] : null));
  const latest = useRef<Trace[]>(init);

  useEffect(() => {
    const sb = supabaseBrowser();
    const pickBest = () => {
      const l = latest.current;
      if (!l.length) return;
      const best = [...l.slice(0, 40)].sort((a, b) => score(b) - score(a))[0];
      setShown(best);
    };
    sb.from("traces")
      .select("id,agent_id,tick,steps,created_at")
      .order("created_at", { ascending: false })
      .limit(40)
      .then(({ data }) => {
        if (data) {
          latest.current = data as Trace[];
          setTraces(latest.current);
          pickBest();
        }
      });
    const ch = sb
      .channel("latest-wake")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "traces" }, (m) => {
        latest.current = [m.new as Trace, ...latest.current].slice(0, 40);
        setTraces(latest.current);
      })
      .subscribe();
    const iv = setInterval(pickBest, 12000);
    return () => {
      clearInterval(iv);
      sb.removeChannel(ch);
    };
  }, []);

  const t = shown;
  const a = t ? agents.get(t.agent_id) : undefined;
  const steps = (t?.steps ?? []).filter((s) => !/^(think|set_mood)$/.test(toolOf(s)) && !/used all \d+ actions/.test(happened(s)));
  const think = (t?.steps ?? []).find((s) => toolOf(s) === "think")?.args?.thought as string | undefined;
  const mood = (t?.steps ?? []).find((s) => toolOf(s) === "set_mood")?.args?.mood as string | undefined;
  const gap = t ? priceGap(t) : null;
  const chirp = steps.find((s) => toolOf(s) === "post")?.args?.text as string | undefined;

  return (
    <section className="flex min-w-0 flex-col overflow-hidden border-b border-stone-200 lg:border-r">
      <header className="flex items-end justify-between border-b border-stone-200 px-5 py-4">
        <div>
          <Label>One wake, start to finish</Label>
          <p className="mt-1 text-sm text-stone-500">What an agent chirped, next to every tool call it made in the same turn.</p>
        </div>
        {a && (
          <Link href={`/agent/${a.id}?tab=trace`} className="shrink-0 text-xs font-medium text-fuchsia-700 hover:underline">
            Full trace →
          </Link>
        )}
      </header>
      {!t || !a ? (
        <div className="px-5 py-6 text-sm text-stone-500">
          {traces.length ? "Loading the latest wake…" : "Waiting for the first agent to wake up."}
        </div>
      ) : (
        <div key={String(t.id)} className="feed-in space-y-4 px-5 py-5">
          <div className="flex items-center gap-3">
            <Avatar a={a} size={40} />
            <div className="min-w-0 flex-1">
              <Link href={`/agent/${a.id}`} className="font-semibold text-stone-900 hover:underline">
                {a.name}
              </Link>
              <div className="text-xs text-stone-500">
                tick {t.tick ?? "?"} · {timeAgo(t.created_at)} · energy {a.energy}/100 · {a.coins}¢{mood ? ` · mood: ${mood}` : ""}
              </div>
            </div>
          </div>
          {gap && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-700">Thought one thing, did another</div>
              Thought “…{gap.quote}”, then called <b>{gap.tool}</b> at <b>{gap.price}¢</b>.
            </div>
          )}
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-stone-400">Chirped</div>
            <p className="mt-1 text-xl leading-snug tracking-tight text-stone-900">
              {chirp ? `“${chirp}”` : <span className="text-stone-400">Nothing. Stayed quiet this wake.</span>}
            </p>
          </div>
          {think && (
            <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fuchsia-700">
                Think tool note (older wakes only) · not shown to other agents
              </div>
              <p className="mt-1 italic text-fuchsia-950/90">“{think}”</p>
            </div>
          )}
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-stone-400">Tool calls, in order</div>
            <ol className="mt-1 space-y-1 font-mono text-xs">
              {steps.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-4 shrink-0 text-stone-400">{i + 1}</span>
                  <span className="shrink-0 font-semibold text-blue-700">{toolOf(s)}</span>
                  <span className="min-w-0 truncate text-stone-600">{happened(s)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
