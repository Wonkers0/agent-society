"use client";

import Link from "next/link";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ENERGY_LEGEND, energyColor } from "@/components/mood";
import { Label } from "@/components/Shell";
import { FRAME_MS, appendReadings, eventsForFrame, eventWindow, eventWindowBounds, getFrame, streamEnergyHistory, type Replay, type ReplayEvent, type TraceReading } from "./timeline";

const PLAYBACK_SPEED = 20;

function elapsed(ms: number) {
  const seconds = Math.floor(ms / 1_000);
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return [hours, minutes, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

const AgentTile = memo(function AgentTile({ id, name, alive, energy }: ReturnType<typeof getFrame>["agents"][number]) {
  const description = !alive ? `${name} · dead` : energy === null ? `${name} · no energy reading for this frame` : `${name} · energy ${energy}/100`;
  return (
    <Link
      href={`/agent/${id}`}
      prefetch={false}
      aria-label={description}
      title={description}
      className="flex aspect-square items-center justify-center rounded-full text-[8px] leading-none text-stone-500 hover:scale-125 focus-visible:outline-2"
      style={{ background: !alive ? "#e7e5e4" : energy === null ? "#d6d3d1" : energyColor(energy) }}
    >
      {!alive && "✕"}
    </Link>
  );
});

async function getJson<T>(url: string, signal: AbortSignal, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    } catch (error) {
      if (signal.aborted || attempt >= attempts) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** (attempt - 1)));
  }
}

function useEnergyHistory(replay: Replay) {
  const [loadedUntil, setLoadedUntil] = useState(replay.start);
  const [energyFailed, setEnergyFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const byId = new Map(replay.agents.map((agent) => [agent.id, agent]));
    for (const agent of replay.agents) agent.readings = [];
    async function read(from: number, to: number) {
      const { readings } = await getJson<{ readings: TraceReading[] }>(`/api/replay/energy?from=${from}&to=${to}`, signal, 2);
      return readings;
    }
    async function load() {
      for await (const { to, readings } of streamEnergyHistory(replay.start, replay.end, read, signal)) {
        if (signal.aborted) return;
        appendReadings(replay, readings, byId);
        setLoadedUntil(to);
      }
    }
    load().catch((error) => {
      if (signal.aborted) return;
      console.error("Could not load replay energy history:", error);
      setEnergyFailed(true);
      controller.abort();
    });
    return () => controller.abort();
  }, [replay]);
  return { loadedUntil, energyFailed };
}

function useFrameEvents(replay: Replay, frame: number, last: number, initialEvents: ReplayEvent[] | null) {
  const cache = useRef(new Map<number, ReplayEvent[] | null>(initialEvents ? [[0, initialEvents]] : []));
  const [, setVersion] = useState(0);
  const index = eventWindow(frame);
  const finalWindow = eventWindow(last);
  useEffect(() => {
    const controller = new AbortController();
    function save(index: number, events: ReplayEvent[] | null) {
      if (controller.signal.aborted) return;
      cache.current.set(index, events);
      setVersion((version) => version + 1);
    }
    for (let target = index; target <= Math.min(index + 1, finalWindow); target++) {
      if (cache.current.has(target)) continue;
      const [from, to] = eventWindowBounds(replay, target);
      getJson<{ events: ReplayEvent[] }>(`/api/replay/events?from=${from}&to=${to}`, controller.signal)
        .then(({ events }) => save(target, events))
        .catch((error) => {
          if (controller.signal.aborted) return;
          console.error("Could not load replay events:", error);
          save(target, null);
        });
    }
    return () => controller.abort();
  }, [replay, index, finalWindow]);
  const events = cache.current.get(index);
  return {
    events: events ? eventsForFrame(replay, frame, events) : events,
    nextReady: cache.current.has(eventWindow(frame + 1)),
  };
}

export default function ReplayTimeline({ replay, initialEvents }: { replay: Replay; initialEvents: ReplayEvent[] | null }) {
  const last = Math.ceil((replay.end - replay.start) / FRAME_MS);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const { loadedUntil, energyFailed } = useEnergyHistory(replay);
  const { events, nextReady } = useFrameEvents(replay, frame, last, initialEvents);
  const current = useMemo(() => getFrame(replay, frame, loadedUntil), [replay, frame, loadedUntil]);
  const offset = elapsed(current.at - replay.start);
  const isPlaying = playing && frame < last;

  useEffect(() => {
    if (!isPlaying || !nextReady) return;
    const timer = window.setTimeout(() => setFrame(frame + 1), FRAME_MS / PLAYBACK_SPEED);
    return () => window.clearTimeout(timer);
  }, [frame, isPlaying, nextReady]);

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
          <span>Start{isPlaying && ` · ${PLAYBACK_SPEED}×`}</span>
          {loadedUntil < replay.end && (
            <span role="status">
              {energyFailed ? "Energy history unavailable from " : "Loading energy history · loaded through "}
              {elapsed(loadedUntil - replay.start)}
            </span>
          )}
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
            {!current.known && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
                {energyFailed ? "energy unavailable" : "energy loading"}
              </span>
            )}
          </div>
          <div className={current.agents.length > 500
            ? "grid grid-cols-[repeat(auto-fill,minmax(11px,1fr))] gap-0.5"
            : "grid grid-cols-[repeat(auto-fill,minmax(20px,1fr))] gap-1"}>
            {current.agents.map((agent) => <AgentTile key={agent.id} {...agent} />)}
          </div>
          <p className="mt-4 text-xs text-stone-500">Historical energy uses the last reading stored in a tool trace, or the starting value before the first reading. Energy changes between readings aren’t recorded.</p>
          {loadedUntil < replay.end && current.at === replay.end && (
            <p className="mt-1 text-xs text-stone-500">Latest shows the current energy snapshot, separately from recorded history.</p>
          )}
        </section>
        <section className="border-t border-stone-200 bg-stone-50/70 lg:border-l lg:border-t-0">
          <header className="border-b border-stone-200 p-6">
            <Label>02 · Timeline</Label>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">Events</h2>
            <p className="mt-1 text-xs text-stone-500">Recorded in the selected five-second window.</p>
          </header>
          {events === undefined ? (
            <p className="p-6 text-sm text-stone-500" role="status">Loading events…</p>
          ) : events === null ? (
            <p className="p-6 text-sm text-stone-500" role="status">Events couldn’t be loaded for this time.</p>
          ) : events.length ? (
            <ol key={frame} className="max-h-96 divide-y divide-stone-200 overflow-auto">
              {events.map((event) => (
                <li key={event.id} className="px-6 py-3">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-stone-500">
                    +{elapsed(event.at - replay.start)} · {event.kind.replaceAll("_", " ")}
                  </span>
                  <p className="mt-1 break-words text-sm text-stone-800">{event.text}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="p-6 text-sm text-stone-500">
              {frame === 0 && isPlaying ? "Playback is starting. Events will appear as they happen." : "No recorded events at this point."}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
