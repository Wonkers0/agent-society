"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { interactionTypes, layout, width, type Graph, type Kind } from "./graph";
import { huntLimit, interactionLimit, loadNetwork } from "./load";

const kinds = Object.keys(interactionTypes) as Kind[];
const number = new Intl.NumberFormat("en-US");
const refreshMs = 10_000;

export default function NetworkGraph({ initial }: { initial: Graph | null }) {
  const [snapshot, setSnapshot] = useState(() => initial ? { graph: initial, map: layout(initial) } : null);
  const { graph, map } = snapshot ?? {};
  const [failed, setFailed] = useState(!initial);
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const highlighted = focused ?? hovered;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    async function refresh() {
      controller = new AbortController();
      const deadline = setTimeout(() => controller?.abort(), 8_000);
      try {
        const next = await loadNetwork(supabaseBrowser(), controller.signal);
        if (cancelled) return;
        setSnapshot((current) => JSON.stringify(current?.graph) === JSON.stringify(next)
          ? current
          : { graph: next, map: layout(next, current?.map) });
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        clearTimeout(deadline);
        if (!cancelled) timer = setTimeout(refresh, refreshMs);
      }
    }
    if (initial) timer = setTimeout(refresh, refreshMs);
    else void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [initial]);

  const counts = useMemo(() => {
    const totals = Object.fromEntries(kinds.map((kind) => [kind, 0])) as Record<Kind, number>;
    let all = 0;
    for (const { kind, count } of graph?.edges ?? []) {
      totals[kind] += count;
      all += count;
    }
    return { ...totals, all };
  }, [graph]);
  const point = highlighted === null ? undefined : map?.positions.get(highlighted);
  const dense = (graph?.agents.length ?? 0) > 100;
  const edgeOpacity = (graph?.edges.length ?? 0) > 300 ? 0.25 : 0.48;

  return (
    <section aria-label="Interaction map" className="px-4 py-5 sm:px-6 sm:py-6">
      <div className="border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
          <h2 className="font-mono text-xs tracking-wider text-stone-700 uppercase">
            {graph ? `${number.format(graph.agentCount)} agents · ${number.format(counts[filter])} sampled interactions` : "Interaction map"}
          </h2>
          <p role="status" className="flex items-center gap-2 text-xs text-stone-600">
            <span className={`h-1.5 w-1.5 rounded-full ${failed ? "bg-amber-600" : graph ? "bg-emerald-600" : "bg-stone-400"}`} />
            {failed ? (graph ? "Refresh paused · retrying" : "Could not load · retrying") : graph ? "Live · refreshes every 10s" : "Loading"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 border-b border-stone-200 p-3" role="group" aria-label="Connection type">
          {(["all", ...kinds] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={filter === kind}
              onClick={() => setFilter(kind)}
              className={`flex items-center gap-2 border px-2.5 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 ${filter === kind
                ? "border-stone-800 bg-stone-100 text-stone-900"
                : "border-stone-200 text-stone-600 hover:border-stone-500"}`}
            >
              {kind !== "all" && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: interactionTypes[kind].color }} />}
              {kind === "all" ? "All connections" : interactionTypes[kind].label}
              {graph && <span className="font-mono text-stone-500">{number.format(counts[kind])}</span>}
            </button>
          ))}
        </div>
        {graph && map && graph.agents.length > 0 ? (
          <>
            {counts[filter] === 0 && <p className="border-b border-stone-200 px-4 py-2 text-sm text-stone-600">No connections for this selection.</p>}
            <div className="overflow-x-auto bg-[#fafaf9] [background-image:radial-gradient(#e7e5e4_1px,transparent_1px)] [background-size:16px_16px]">
              <svg viewBox={`0 0 ${width} ${map.height}`} className="block w-full min-w-[720px]" aria-label="Agent connections">
                <g>
                  {graph.edges.map(({ from, to, count, kind }) => {
                    if (filter !== "all" && filter !== kind) return null;
                    const a = map.positions.get(from)!;
                    const b = map.positions.get(to)!;
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const bend = (kinds.indexOf(kind) - (kinds.length - 1) / 2) * 7 / Math.max(1, Math.hypot(dx, dy));
                    return (
                      <path
                        key={`${from}:${to}:${kind}`}
                        d={`M ${a.x} ${a.y} Q ${(a.x + b.x) / 2 - dy * bend} ${(a.y + b.y) / 2 + dx * bend} ${b.x} ${b.y}`}
                        fill="none" stroke={interactionTypes[kind].color}
                        strokeWidth={1 + Math.min(7, Math.log2(count))}
                        opacity={highlighted === null ? edgeOpacity : highlighted === from || highlighted === to ? 0.9 : 0.08}
                      >
                        <title>{`${a.name} ↔ ${b.name} · ${count} · ${interactionTypes[kind].label}`}</title>
                      </path>
                    );
                  })}
                </g>
                {[...map.positions.values()].map(({ id, name, x, y }) => {
                  const activity = map.activity.get(id) ?? 0;
                  const radius = Math.min(dense ? 7 : 13, (dense ? 2 : 5) + Math.log2(activity + 1));
                  const active = highlighted === id;
                  return (
                    <Link key={id} href={`/agent/${id}`} prefetch={false} aria-label={name} className="outline-none"
                      onMouseEnter={() => setHovered(id)} onMouseLeave={() => setHovered(null)}
                      onFocus={() => setFocused(id)} onBlur={() => setFocused(null)}>
                      <circle cx={x} cy={y} r={Math.max(dense ? 7 : 11, radius)} fill="transparent" />
                      <circle cx={x} cy={y} r={radius} fill="#292524"
                        stroke={active ? "#2563eb" : "white"} strokeWidth={active ? 3 : 1.5} />
                      {!active && map.labeled.has(id) && (
                        <text x={x} y={y - radius - 4} textAnchor="middle" fill="#292524" stroke="#fafaf9"
                          strokeWidth="3" paintOrder="stroke" className="pointer-events-none text-[10px] font-medium">
                          {name}
                        </text>
                      )}
                    </Link>
                  );
                })}
                {point && (
                  <text x={point.x} y={point.y - 17} textAnchor="middle"
                    fill="#1c1917" stroke="#fafaf9" strokeWidth="4" paintOrder="stroke"
                    className="pointer-events-none text-xs font-semibold">
                    {point.name}
                  </text>
                )}
              </svg>
            </div>
          </>
        ) : (
          <div className="grid min-h-64 place-items-center px-4 text-center text-sm text-stone-600">
            {graph ? "No connections in this sample." : failed ? "The interaction map is temporarily unavailable." : "Loading agent connections…"}
          </div>
        )}
        <footer className="border-t border-stone-200 px-4 py-3 text-xs leading-5 text-stone-600">
          {graph && (
            <p className="font-medium">{number.format(graph.agents.length)} connected · {number.format(graph.agentCount - graph.agents.length)} without connections in this sample</p>
          )}
          <p>Thicker lines indicate more interactions. The map uses up to the latest {interactionLimit} records per type, with up to {interactionLimit} partner pairs from the latest {huntLimit} hunts.</p>
        </footer>
      </div>
    </section>
  );
}
