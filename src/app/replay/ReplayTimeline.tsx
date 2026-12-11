"use client";

import Link from "next/link";
import { memo, useEffect, useMemo, useState } from "react";
import { ENERGY_LEGEND, energyColor } from "@/components/mood";
import { Label } from "@/components/Shell";
import { FRAME_MS, getFrame, type Replay } from "./timeline";

function elapsed(ms: number) {
  const seconds = Math.floor(ms / 1_000);
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return [hours, minutes, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

const AgentTile = memo(function AgentTile({ id, name, alive, energy }: ReturnType<typeof getFrame>["agents"][number]) {
  const description = alive ? `${name} · energy ${energy}/100` : `${name} · dead`;
  return (
    <Link
      href={`/agent/${id}`}
      prefetch={false}
      aria-label={description}
      title={description}
      className="flex aspect-square items-center justify-center rounded-full text-[8px] leading-none text-stone-500 hover:scale-125 focus-visible:outline-2"
      style={{ background: alive ? energyColor(energy) : "#e7e5e4" }}
    >
      {!alive && "✕"}
    </Link>
  );
});

export default function ReplayTimeline({ replay }: { replay: Replay }) {
  const last = Math.ceil((replay.end - replay.start) / FRAME_MS);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const current = useMemo(() => getFrame(replay, frame), [replay, frame]);
  const offset = elapsed(current.at - replay.start);
  const isPlaying = playing && frame < last;

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => setFrame((frame) => Math.min(frame + 1, last)), 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, last]);

  return (
    <>
      <section className="border-b border-stone-200 bg-stone-50/80 p-6 sm:px-8" aria-label="Replay controls">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Label>Elapsed time</Label>
            <time dateTime={new Date(current.at).toISOString()} className="mt-1 block font-mono text-2xl font-semibold">{offset}</time>
          </div>
          <div className="text-right">
            <Label>Alive</Label>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {current.alive} <span className="text-sm font-normal text-stone-500">/ {current.agents.length}</span>
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-4">
          <button
            className="w-20 shrink-0 border border-stone-900 bg-stone-900 px-2 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
            disabled={last === 0}
            onClick={() => {
              if (frame === last) setFrame(0);
              setPlaying(!isPlaying);
            }}
          >
            {isPlaying ? "Pause" : "Play"}
          </button>
          <input
            aria-label="Replay time"
            aria-valuetext={offset}
            className="min-w-0 flex-1 accent-stone-900"
            type="range"
            min={0}
            max={last}
            value={frame}
            disabled={last === 0}
            onChange={(event) => {
              setFrame(Number(event.target.value));
              setPlaying(false);
            }}
          />
        </div>
        <div className="mt-2 flex justify-between pl-24 font-mono text-xs text-stone-500">
          <span>Start</span>
          <span>{elapsed(replay.end - replay.start)} · Latest</span>
        </div>
      </section>
      <div className="grid border-b border-stone-200 lg:grid-cols-[1fr_360px]">
        <section className="p-6 sm:p-8">
          <Label>01 · Energy</Label>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">The Town</h2>
          <div className="my-4 flex flex-wrap items-center gap-3 text-xs text-stone-600">
            {ENERGY_LEGEND.map(({ color, label }) => (
              <span key={label} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
                {label}
              </span>
            ))}
            <span>✕ dead</span>
          </div>
          <div className={current.agents.length > 500
            ? "grid grid-cols-[repeat(auto-fill,minmax(11px,1fr))] gap-0.5"
            : "grid grid-cols-[repeat(auto-fill,minmax(20px,1fr))] gap-1"}>
            {current.agents.map((agent) => <AgentTile key={agent.id} {...agent} />)}
          </div>
          <p className="mt-4 text-xs text-stone-500">Historical energy uses the last reading stored in a tool trace, or the starting value before the first reading. Energy changes between readings aren’t recorded.</p>
        </section>
        <section className="border-t border-stone-200 bg-stone-50/70 lg:border-l lg:border-t-0">
          <header className="border-b border-stone-200 p-6">
            <Label>02 · Timeline</Label>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">Events</h2>
            <p className="mt-1 text-xs text-stone-500">Recorded in the selected five-second window.</p>
          </header>
          {current.events.length ? (
            <ol key={frame} className="max-h-96 divide-y divide-stone-200 overflow-auto">
              {current.events.map((event) => (
                <li key={event.id} className="px-6 py-3">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-stone-500">
                    +{elapsed(event.at - replay.start)} · {event.kind.replaceAll("_", " ")}
                  </span>
                  <p className="mt-1 break-words text-sm text-stone-800">{event.text}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="p-6 text-sm text-stone-500">No recorded events at this point.</p>
          )}
        </section>
      </div>
    </>
  );
}
