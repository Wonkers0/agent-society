"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { interactionTypes, layout, width, type Graph, type Kind } from "./graph";
import { interactionLimit, loadNetwork } from "./load";

const kinds = Object.keys(interactionTypes) as Kind[];
const number = new Intl.NumberFormat("en-US");
const refreshMs = 10_000;

export default function NetworkGraph() {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [failed, setFailed] = useState(false);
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
        const next = await loadNetwork(controller.signal);
        if (cancelled) return;
        setGraph((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        clearTimeout(deadline);
        if (!cancelled) timer = setTimeout(refresh, refreshMs);
      }
    }
    void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, []);

  const map = useMemo(() => graph && layout(graph), [graph]);
  const counts = useMemo(() => {
    const totals = { dm: 0, reply: 0, trade: 0, gift: 0, purchase: 0, all: 0 };
    for (const { kind, count } of graph?.edges ?? []) {
      totals[kind] += count;
      totals.all += count;
    }
    return totals;
  }, [graph]);
  const point = highlighted === null ? undefined : map?.positions.get(highlighted);

  return (
    <section aria-label="Interaction map" className="px-4 py-5 sm:px-6 sm:py-6">
      <div className="border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
          <h2 className="font-mono text-xs tracking-wider text-stone-700 uppercase">
            {graph ? `${number.format(graph.agents.length)} agents · ${number.format(counts[filter])} interactions` : "Interaction map"}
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
                    const bend = (kinds.indexOf(kind) - 2) * 7 / Math.max(1, Math.hypot(dx, dy));
                    return (
                      <path
                        key={`${from}:${to}:${kind}`}
                        d={`M ${a.x} ${a.y} Q ${(a.x + b.x) / 2 - dy * bend} ${(a.y + b.y) / 2 + dx * bend} ${b.x} ${b.y}`}
                        fill="none" stroke={interactionTypes[kind].color}
                        strokeWidth={1 + Math.min(7, Math.log2(count))}
                        opacity={highlighted === null ? 0.48 : highlighted === from || highlighted === to ? 0.9 : 0.1}
                      >
                        <title>{a.name} ↔ {b.name} · {count} · {interactionTypes[kind].label}</title>
                      </path>
                    );
                  })}
                </g>
                {map.idleCount > 0 && (
                  <g className="pointer-events-none">
                    <line x1="0" x2={width} y1={map.idleTop} y2={map.idleTop} stroke="#e7e5e4" />
                    <text x="24" y={map.idleTop + 20} fill="#57534e" className="font-mono text-[10px] tracking-wider uppercase">
                      No connections in this sample · {map.idleCount}
                    </text>
                  </g>
                )}
                {[...map.positions.values()].map(({ id, name, x, y }) => {
                  const activity = map.activity.get(id) ?? 0;
                  const radius = activity ? Math.min(13, 5 + Math.log2(activity + 1)) : 4;
                  const active = highlighted === id;
                  return (
                    <Link key={id} href={`/agent/${id}`} prefetch={false} aria-label={name} className="outline-none"
                      onMouseEnter={() => setHovered(id)} onMouseLeave={() => setHovered(null)}
                      onFocus={() => setFocused(id)} onBlur={() => setFocused(null)}>
                      <circle cx={x} cy={y} r={Math.max(11, radius)} fill="transparent" />
                      <circle cx={x} cy={y} r={radius} fill={active || activity ? "#292524" : "#a8a29e"}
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
                  <text x={point.x} y={point.y + (map.activity.has(point.id) ? -17 : 16)} textAnchor="middle"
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
            {failed ? "The interaction map is temporarily unavailable." : graph ? "No agents found." : "Loading agent connections…"}
          </div>
        )}
        <p className="border-t border-stone-200 px-4 py-3 text-xs leading-5 text-stone-600">
          Each line connects two agents. Thicker lines indicate more interactions of that type. The map uses up to the latest {interactionLimit} records per type.
        </p>
      </div>
    </section>
  );
}
