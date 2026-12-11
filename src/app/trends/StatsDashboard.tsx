"use client";

import { createContext, Suspense, use, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { chartPoints, type ActivityPoint, type Snapshot, type StatsCore, type StatsData } from "./metrics";
import { selectEventLabels, visibleEventBands, type WorldEvent } from "./world-events";

type Metric = Exclude<keyof Snapshot | keyof ActivityPoint, "captured_at">;
type Series<Key extends Metric> = { key: Key; label?: string; color: string; dashed?: boolean };
type EventSource = WorldEvent[] | Promise<WorldEvent[]>;
type EventTooltip = { id: number; label: string; x: number; pinned: boolean };
const WorldEvents = createContext<EventSource>([]);

const foodDescription = {
  legacy: "Food in the commons, with living agents, and in open sell orders.",
  meals: "Whole meal equivalents held by living agents: prepared meals plus one equivalent per two ingredients.",
  unknown: "Food supply recorded in snapshots for this run.",
};

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", month: "short", day: "numeric",
});
const integer = new Intl.NumberFormat("en-US");
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const format = (key: Metric, value: number) =>
  key === "top_10_share" ? percent.format(value) : key === "gini" ? value.toFixed(3) : integer.format(value);

function withPoints(data: StatsCore) {
  return { ...data, points: chartPoints(data) };
}

export default function StatsDashboard({ initial, initialActivity, initialEvents = [] }: {
  initial: StatsCore | null;
  initialActivity: Promise<ActivityPoint[]> | null;
  initialEvents?: EventSource;
}) {
  const [stats, setStats] = useState(() => initial && withPoints(initial));
  const [details, setDetails] = useState<Pick<StatsData, "activity" | "events"> | null>(null);
  const [unavailable, setUnavailable] = useState(!initial);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      try {
        const response = await fetch("/trends/data", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Stats unavailable");
        const { activity, events, ...next }: StatsData = await response.json();
        if (!controller.signal.aborted) {
          setStats((previous) => ({ ...next, points: chartPoints(next, previous ?? undefined) }));
          setDetails({ activity, events });
          setUnavailable(false);
        }
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 20_000);
      }
    }

    timer = setTimeout(refresh, initial ? 20_000 : 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [initial]);

  return (
    <main aria-label="Society statistics">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-6 py-3 font-mono text-xs text-stone-600 sm:px-8">
        <p>
          {stats?.history.length ? "Latest snapshots from this run" : stats ? "History from this visit · collecting live readings" : "Waiting for live data"}
          <span className="text-stone-400"> / </span> Updates every 20s
        </p>
        <p role="status">
          {unavailable ? (stats ? "Update unavailable · showing last readings" : "Stats unavailable · retrying")
            : stats && (
              <>Updated <time dateTime={stats.current.captured_at}>{clock.format(Date.parse(stats.current.captured_at))} UTC</time></>
            )}
        </p>
      </div>
      {stats && (
        <WorldEvents.Provider value={details?.events ?? initialEvents}>
          <div className="grid gap-px bg-stone-200 sm:grid-cols-2">
            <Chart title="Agents alive" description="Living agents at each reading." points={stats.points}
              series={[{ key: "agents_alive", color: "#047857" }]} />
            <Chart title="Total coins" description="Coins held by living agents." points={stats.points}
              series={[{ key: "total_coins", color: "#a16207" }]} />
            <Chart title="Wealth gap" description="Coin inequality among living agents. A Gini of 0 means equal balances."
              points={stats.points} series={[
                { key: "top_10_share", label: "Top 10% share", color: "#a21caf" },
                { key: "gini", label: "Gini", color: "#0369a1", dashed: true },
              ]} ratio />
            <Chart title="Food supply" description={foodDescription[stats.foodMode] ?? foodDescription.unknown}
              points={stats.points} series={[{ key: "food_supply", color: "#c2410c" }]} />
            <Suspense fallback={null}>
              <ActivityCharts source={details?.activity ?? initialActivity} />
            </Suspense>
          </div>
        </WorldEvents.Provider>
      )}
    </main>
  );
}

function ActivityCharts({ source }: { source: ActivityPoint[] | Promise<ActivityPoint[]> | null }) {
  const activity = Array.isArray(source) ? source : source ? use(source) : [];
  const totals = activity[activity.length - 1];
  if (!totals) return null;

  return (
    <>
      {totals.hunts_succeeded + totals.hunts_failed > 0 && (
        <Chart title="Hunt outcomes" description="Cumulative successful and failed hunts. Each completed hunt is counted once."
          points={activity} series={[
            { key: "hunts_succeeded", label: "Succeeded", color: "#047857" },
            { key: "hunts_failed", label: "Failed", color: "#be123c", dashed: true },
          ]} />
      )}
      {totals.meals_cooked > 0 && (
        <Chart title="Meals cooked" description="Cumulative meals cooked this run."
          points={activity} series={[{ key: "meals_cooked", color: "#c2410c" }]} />
      )}
      {totals.gifts + totals.trades > 0 && (
        <Chart title="Exchanges" description="Cumulative gifts and settled named offers this run."
          points={activity} series={[
            { key: "gifts", label: "Gifts", color: "#a21caf" },
            { key: "trades", label: "Settled offers", color: "#0369a1", dashed: true },
          ]} />
      )}
      {totals.ingredients_given > 0 && (
        <Chart title="Ingredients given" description="Cumulative units of grain, fish, and fruit given to other agents."
          points={activity} series={[{ key: "ingredients_given", color: "#a16207" }]} />
      )}
    </>
  );
}

function EventBands({ start, end, left, right, top, bottom, readings, tooltip, setTooltip }: {
  start: number; end: number; left: number; right: number; top: number; bottom: number;
  readings: Parameters<typeof selectEventLabels>[1];
  tooltip: EventTooltip | null;
  setTooltip: Dispatch<SetStateAction<EventTooltip | null>>;
}) {
  const source = use(WorldEvents);
  const events = Array.isArray(source) ? source : use(source);
  const bands = visibleEventBands(events, start, end).sort((a, b) => a.from - b.from);
  if (!bands.length) return null;
  const xAt = (time: number) => left + (time - start) / (end - start) * (right - left);
  const label = ({ title, startTick, endTick }: WorldEvent) => `${title} · ticks ${startTick}–${endTick}`;
  const labels = selectEventLabels(bands, readings, xAt, left, right);
  const centers = bands.map(({ from, to }) => xAt((from + to) / 2));

  return (
    <>
      <desc>{bands.map(label).join("; ")}</desc>
      {bands.map((band, i) => {
        const x = xAt(band.from);
        const xEnd = xAt(band.to);
        const center = centers[i];
        const hitStart = Math.max(i ? (centers[i - 1] + center) / 2 : left, Math.min(x, center - 12));
        const hitEnd = Math.min(i + 1 < bands.length ? (center + centers[i + 1]) / 2 : right, Math.max(xEnd, center + 12));
        const labelX = labels.get(band.id);
        const tip = { id: band.id, label: label(band), x: center };
        const show = () => setTooltip((current) => current?.id === band.id ? current : { ...tip, pinned: false });
        const toggle = () => setTooltip((current) => current?.id === band.id && current.pinned ? null : { ...tip, pinned: true });

        return (
          <g key={band.id} role="button" tabIndex={0} aria-label={tip.label}
            aria-pressed={tooltip?.id === band.id && tooltip.pinned}
            className="cursor-help focus-visible:outline-none [&:focus-visible>rect:last-of-type]:stroke-sky-600"
            onPointerEnter={(event) => { if (event.pointerType !== "touch") show(); }}
            onPointerLeave={() => setTooltip((current) => current?.id === band.id && !current.pinned ? null : current)}
            onFocus={show} onBlur={() => setTooltip((current) => current?.id === band.id ? null : current)}
            onClick={toggle}
            onKeyDown={(event) => {
              if (event.key === "Escape") setTooltip(null);
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggle();
              }
            }}>
            <title>{tip.label}</title>
            <rect x={x} y={top} width={xEnd - x} height={bottom - top} className="fill-sky-200/50" />
            <rect x={hitStart} y={top} width={hitEnd - hitStart} height={bottom - top} fill="transparent" />
            {labelX !== undefined && (
              <text x={labelX} y={9} textAnchor="middle" className="pointer-events-none fill-sky-950 font-mono text-[9px]">
                {band.title}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

function Chart<Key extends Metric>({ title, description, points, series, ratio }: {
  title: string;
  description: string;
  points: ({ captured_at: string } & Record<Key, number>)[];
  series: Series<Key>[];
  ratio?: boolean;
}) {
  const [tooltip, setTooltip] = useState<EventTooltip | null>(null);
  const first = points[0];
  const last = points[points.length - 1];
  const start = Date.parse(first.captured_at);
  const end = Date.parse(last.captured_at);
  const left = 53, right = 453, top = 13, bottom = 129;
  const peak = Math.max(...points.flatMap((point) => series.map(({ key }) => point[key])));
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(4, peak) / 4));
  const step = Math.ceil(Math.max(4, peak) / (4 * magnitude)) * magnitude;
  const max = ratio ? 1 : 4 * step;
  const readings = points.map((point) => ({
    at: Date.parse(point.captured_at),
    values: series.map(({ key }) => point[key] / max),
  }));
  const position = (point: (typeof points)[number], key: Key) => ({
    x: end === start ? (left + right) / 2 : left + (Date.parse(point.captured_at) - start) / (end - start) * (right - left),
    y: bottom - point[key] / max * (bottom - top),
  });
  const timeLabel = (time: number) =>
    `${date.format(start) === date.format(end) ? "" : `${date.format(time)} · `}${clock.format(time)} UTC`;

  return (
    <figure className="flex min-w-0 flex-col bg-white px-6 py-5 sm:px-8">
      <figcaption>
        <h2 className="font-mono text-xs font-medium uppercase tracking-widest text-stone-600">{title}</h2>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-6 gap-y-1">
          {series.map(({ key, label, color, dashed }) => (
            <div key={key} className="flex items-baseline gap-2">
              {label && (
                <span className="flex items-center gap-1.5 self-center text-xs font-medium text-stone-600">
                  <span aria-hidden="true" className={`w-3 border-t-2 ${dashed ? "border-dashed" : ""}`} style={{ borderColor: color }} />
                  {label}
                </span>
              )}
              <strong className="font-mono text-2xl font-semibold tabular-nums" style={{ color }}>
                {format(key, last[key])}
              </strong>
            </div>
          ))}
        </div>
        <p className="mt-1 text-sm text-stone-600">{description}</p>
      </figcaption>
      <div className="relative mt-auto pt-4">
        <svg className="w-full" viewBox="0 0 460 136" role="group"
          aria-label={`${title} over time. ${points.length} recorded readings.`}>
          {[0, 1, 2, 3, 4].map((row) => {
            const y = top + row * (bottom - top) / 4;
            const value = max * (1 - row / 4);
            return (
              <g key={row}>
                <line x1={left} x2={right} y1={y} y2={y} stroke="#e7e5e4" />
                <text x={left - 8} y={y} textAnchor="end" dominantBaseline="middle" className="fill-stone-500 font-mono text-[11px]">
                  {ratio ? percent.format(value) : integer.format(value)}
                </text>
              </g>
            );
          })}
          <Suspense fallback={null}>
            <EventBands start={start} end={end} left={left} right={right} top={top} bottom={bottom}
              readings={readings} tooltip={tooltip} setTooltip={setTooltip} />
          </Suspense>
          {series.map(({ key, label, color, dashed }) => {
            const coords = points.map((point) => position(point, key));
            const { x, y } = coords[coords.length - 1];
            return (
              <g key={key}>
                {coords.length > 1 && (
                  <polyline fill="none" stroke={color} strokeWidth="2" strokeDasharray={dashed ? "5 3" : undefined}
                    points={coords.map(({ x, y }) => `${x},${y}`).join(" ")} />
                )}
                <circle cx={x} cy={y} r={dashed ? 2.5 : 3.5} fill={dashed ? "white" : color} stroke={color}>
                  <title>{`${label ?? title}: ${format(key, last[key])} · ${timeLabel(end)}`}</title>
                </circle>
              </g>
            );
          })}
        </svg>
        {tooltip && (
          <p role="tooltip" className="pointer-events-none absolute top-8 z-10 w-48 rounded bg-stone-900 px-2 py-1 text-center font-mono text-xs text-white"
            style={{ left: `clamp(0px, calc(${tooltip.x / 460 * 100}% - 6rem), calc(100% - 12rem))` }}>
            {tooltip.label}
          </p>
        )}
        <div className={`flex gap-2 font-mono text-[11px] text-stone-500 ${start === end ? "justify-center" : "justify-between pl-[11.5%]"}`}>
          <time dateTime={first.captured_at}>{timeLabel(start)}</time>
          {start !== end && <time dateTime={last.captured_at}>{timeLabel(end)}</time>}
        </div>
      </div>
    </figure>
  );
}
