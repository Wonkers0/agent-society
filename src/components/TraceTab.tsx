"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { pollVisible } from "./poll-visible";
import { timeAgo } from "./mood";
import { readableTrade } from "./types";

type Step = {
  tool?: string;
  name?: string;
  args?: unknown;
  input?: unknown;
  result?: unknown;
  output?: unknown;
};
type Trace = {
  id: number | string;
  agent_id: number;
  tick?: number | null;
  model?: string | null;
  prompt?: string | null;
  reasoning?: string | null;
  steps?: Step[] | null;
  final_text?: string | null;
  error?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  created_at: string;
};

const show = (v: unknown) =>
  v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);

export default function TraceTab({ agentId }: { agentId: string }) {
  const [traces, setTraces] = useState<Trace[] | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const sb = supabaseBrowser();
    let top: Trace["id"] | null = null;
    sb.from("traces")
      .select("*")
      .eq("agent_id", agentId)
      .order("id", { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (error) setMissing(true);
        const rows = (data as Trace[]) ?? [];
        top = rows[0]?.id ?? 0;
        setTraces(rows);
      });
    return pollVisible(async (signal) => {
      if (top == null) return;
      const { data } = await sb.from("traces").select("*").eq("agent_id", agentId).gt("id", top).order("id", { ascending: false }).limit(30).abortSignal(signal);
      if (!data?.length || signal.aborted) return;
      const rows = data as Trace[];
      top = rows[0].id;
      setTraces((l) => [...rows, ...(l ?? [])].slice(0, 30));
    }, 8000);
  }, [agentId]);

  if (!traces)
    return (
      <p className="px-4 py-10 text-center text-sm text-stone-500">
        Loading trace…
      </p>
    );
  if (traces.length === 0)
    return (
      <p className="px-4 py-10 text-center text-sm text-stone-500">
        {missing
          ? "Trace recording is being switched on."
          : "No recorded tool calls yet."}
      </p>
    );

  return (
    <div>
      {traces.map((t, i) => (
        <article
          key={String(t.id)}
          className="border-b border-stone-200 px-4 py-4 text-sm"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-stone-400 sm:tracking-[0.18em]">
            <span className="min-w-0 break-words">
              Tool calls
              {t.model ? ` · ${t.model}` : ""}
              {t.input_tokens != null
                ? ` · ${t.input_tokens}→${t.output_tokens ?? 0} tok`
                : ""}
            </span>
            <span className="shrink-0 whitespace-nowrap normal-case tracking-normal">
              {timeAgo(t.created_at)}
            </span>
          </div>
          {t.prompt && (
            <details className="mt-2" open={false}>
              <summary className="cursor-pointer text-xs text-stone-500">
                What it saw (prompt)
              </summary>
              <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-stone-100 p-3 text-xs text-stone-700">
                {t.prompt}
              </pre>
            </details>
          )}
          {t.reasoning && (
            <div className="mt-3 rounded-lg border border-fuchsia-200 bg-fuchsia-50/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fuchsia-700">
                Reasoning
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words italic text-fuchsia-950/90">
                {t.reasoning}
              </p>
            </div>
          )}
          <ol className="mt-3 space-y-2">
            {(t.steps ?? []).map((s, j) => {
              const tool = s.tool ?? s.name;
              const args = (s.args ?? s.input) as
                Record<string, unknown> | undefined;
              if (tool === "think" && args?.thought)
                return (
                  <li
                    key={j}
                    className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/60 p-3"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fuchsia-700">
                      {j + 1}. think
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words italic text-fuchsia-950/90">
                      {show(args.thought)}
                    </p>
                  </li>
                );
              if (tool === "set_mood")
                return (
                  <li key={j} className="font-mono text-xs text-stone-500">
                    {j + 1}. set_mood →{" "}
                    <span className="rounded-full border border-stone-300 px-2 py-0.5">
                      {show(args?.mood ?? args)}
                    </span>
                  </li>
                );
              return (
                <li
                  key={j}
                  className="overflow-hidden rounded-lg border border-stone-200 bg-white p-3 font-mono text-xs [overflow-wrap:anywhere]"
                >
                  <div className="text-stone-900">
                    <span className="text-stone-400">{j + 1}.</span>{" "}
                    <span className="font-semibold text-blue-700">
                      {tool ?? "call"}
                    </span>
                    <span className="text-stone-500">
                      ({show(s.args ?? s.input)})
                    </span>
                  </div>
                  {(s.result ?? s.output) != null && (
                    <div className="mt-1 text-emerald-700">
                      → {readableTrade(show(s.result ?? s.output))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {t.error && (
            <p className="mt-2 rounded-lg bg-rose-50 p-2 font-mono text-xs text-rose-700">
              error: {t.error}
            </p>
          )}
          {t.final_text && (
            <p className="mt-3 text-stone-700">{t.final_text}</p>
          )}
          {i === 0 && <span className="sr-only">latest</span>}
        </article>
      ))}
    </div>
  );
}
