"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { energyColor, ENERGY_LEGEND } from "@/components/mood";
import { Label, Logo } from "@/components/Shell";
import type { Post } from "@/components/types";
import type { TownAgent, TourAgent, TourData, TourTown } from "./data";
import styles from "./tour.module.css";

const SLIDES = ["Town", "Chirper thread", "Latest loop", "Market", "Graveyard"];
const SLIDE_MS = 12_000;
const count = new Intl.NumberFormat("en-US");
const utcTime = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium", timeZone: "UTC" });
const utcDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default function StageTour({ initial }: { initial: TourTown | null }) {
  const stage = useRef<HTMLElement>(null);
  const [view, setView] = useState({ index: 0, visit: 0 });
  const [data, setData] = useState<TourData | null>();
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);

  function move(offset: number) {
    setView(({ index, visit }) => ({ index: (index + offset + SLIDES.length) % SLIDES.length, visit: visit + 1 }));
  }

  async function toggleFullscreen() {
    setFullscreenError(false);
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else if (stage.current) await stage.current.requestFullscreen();
    } catch {
      setFullscreenError(true);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => move(1), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [view]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/tour/data", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Tour data unavailable");
        return response.json();
      })
      .then((snapshot: TourData) => {
        if (!controller.signal.aborted) setData(snapshot);
      })
      .catch(() => {
        if (!controller.signal.aborted) setData((current) => current ?? null);
      });
    return () => controller.abort();
  }, [view.visit]);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === stage.current);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      } else if (event.key.toLowerCase() === "f") {
        void toggleFullscreen();
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const agents = new Map(data?.agents?.map((agent) => [agent.id, agent]));
  const town = data?.agents ? data : initial;
  const waitingForSlide = view.index !== 0 && data === undefined;
  return (
    <main ref={stage} className={`${styles.stage} flex h-dvh min-h-0 flex-col overflow-hidden text-stone-900`}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3 sm:px-8">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
          <Logo /> Agent Society
        </Link>
        <div className="flex items-center gap-3">
          {town && (
            <span className="hidden items-center gap-2 font-mono text-xs text-stone-500 sm:flex">
              <span className="live-dot size-1.5 rounded-full bg-emerald-500" />
              Updated {utcTime.format(new Date(town.updatedAt))} UTC
            </span>
          )}
          {fullscreenError && <span role="status" className="text-xs text-stone-600">Fullscreen unavailable</span>}
          <button type="button" onClick={toggleFullscreen} className={styles.control} title="Shortcut: F">
            {fullscreen ? "Exit fullscreen" : "Fullscreen"}
          </button>
        </div>
      </header>

      <section key={view.visit} className="min-h-0 flex-1 overflow-y-auto" aria-labelledby="tour-slide">
        <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-8 sm:py-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2 sm:mb-6">
            <div>
              <Label>Live tour · 0{view.index + 1} / 0{SLIDES.length}</Label>
              <h1 id="tour-slide" className="mt-1 text-4xl font-semibold tracking-tight sm:text-6xl">{SLIDES[view.index]}</h1>
            </div>
            {town?.world && <Label>Tick {count.format(town.world.tick)}</Label>}
          </div>
          {waitingForSlide ? <Empty>Loading slide data…</Empty> : <>
            {view.index === 0 && <Town agents={town?.agents} />}
            {view.index === 1 && <Thread thread={data?.thread} agents={agents} />}
            {view.index === 2 && <Trace trace={data?.trace} agents={agents} />}
            {view.index === 3 && <Market data={data ?? null} agents={agents} />}
            {view.index === 4 && <Graveyard agents={data?.agents} />}
          </>}
        </div>
      </section>

      <footer className="shrink-0 border-t border-stone-200 bg-white">
        <div aria-hidden="true" className="h-[3px] bg-fuchsia-100">
          <div key={view.visit} className={`${styles.progress} h-full bg-fuchsia-700`} style={{ animationDuration: `${SLIDE_MS}ms` }} />
        </div>
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-4 py-2 sm:px-8">
          <button type="button" className={styles.control} onClick={() => move(-1)} aria-label="Previous slide" title="Left arrow">← <span className="hidden sm:inline">Prev</span></button>
          <div aria-label="Tour slides" className="flex flex-wrap justify-center gap-1 sm:gap-2">
            {SLIDES.map((title, index) => (
              <button
                type="button"
                key={title}
                className={styles.tab}
                aria-label={title}
                aria-current={index === view.index ? "step" : undefined}
                onClick={() => move(index - view.index)}
              >
                <span aria-hidden="true" className="sm:hidden">0{index + 1}</span>
                <span className="hidden sm:inline">{title}</span>
              </button>
            ))}
          </div>
          <button type="button" className={styles.control} onClick={() => move(1)} aria-label="Next slide" title="Right arrow"><span className="hidden sm:inline">Next</span> →</button>
        </div>
      </footer>
    </main>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="border border-stone-200 bg-white p-6 text-lg text-stone-600">{children}</p>;
}

function Town({ agents }: { agents?: TownAgent[] | null }) {
  if (!agents) return <Empty>Town data unavailable.</Empty>;
  if (!agents.length) return <Empty>No agents recorded.</Empty>;
  const alive = agents.filter((agent) => agent.alive);
  const avg = alive.length ? Math.round(alive.reduce((sum, agent) => sum + agent.energy, 0) / alive.length) : null;
  const dotGrid = {
    "--town-cols-mobile": Math.max(20, Math.ceil(Math.sqrt(agents.length * 1.6))),
    "--town-cols-wide": Math.max(25, Math.ceil(Math.sqrt(agents.length * 2.5))),
  } as CSSProperties;

  return (
    <div className="grid border border-stone-200 bg-white lg:grid-cols-[1fr_17rem]">
      <div className="p-4 sm:p-6">
        <Label>One dot per agent</Label>
        <div className={`${styles.town} mt-4 grid max-w-4xl`} style={dotGrid}>
          {agents.map((agent) => (
            <Link
              key={agent.id}
              href={`/agent/${agent.id}`}
              prefetch={false}
              className="flex aspect-square items-center justify-center rounded-full text-[clamp(4px,0.9vw,10px)] leading-none font-bold text-stone-500 hover:ring-2 hover:ring-stone-400"
              style={{ backgroundColor: agent.alive ? energyColor(agent.energy) : "#e7e5e4" }}
              title={`${agent.name} · ${agent.alive ? `${agent.energy}/100 energy` : "deceased"}`}
              aria-label={`${agent.name}, ${agent.alive ? `${agent.energy} energy` : "deceased"}`}
            >{agent.alive ? null : "×"}</Link>
          ))}
        </div>
        <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2 font-mono text-xs text-stone-600">
          {[...ENERGY_LEGEND, { color: "#e7e5e4", label: "deceased" }].map(({ color, label }) => (
            <li key={label} className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />{label}</li>
          ))}
        </ul>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-stone-200 border-t border-stone-200 bg-stone-50 lg:grid-cols-1 lg:divide-x-0 lg:divide-y lg:border-l lg:border-t-0">
        <Stat label="Alive" value={count.format(alive.length)} />
        <Stat label="Deceased" value={count.format(agents.length - alive.length)} />
        <Stat label="Avg. living energy" value={avg == null ? "—" : `${avg}/100`} />
      </dl>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="p-3 sm:p-5">
      <dt><Label>{label}</Label></dt>
      <dd>
        <div className="mt-1 text-xl font-semibold tabular-nums sm:text-3xl">{value}</div>
        {detail && <div className="mt-1 text-xs text-stone-600 sm:text-sm">{detail}</div>}
      </dd>
    </div>
  );
}

type Agents = Map<TourAgent["id"], TourAgent>;

function PostCard({ post, author }: { post: Post; author?: TourAgent }) {
  return (
    <article className="min-w-0 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Link href={`/agent/${post.agent_id}`} prefetch={false} className="font-semibold hover:underline">{author?.emoji} {author?.name ?? `#${post.agent_id}`}</Link>
        <span className="font-mono text-xs text-stone-500">{utcTime.format(new Date(post.created_at))} UTC · {post.likes} {post.likes === 1 ? "like" : "likes"}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-base leading-snug sm:text-xl">{post.content}</p>
    </article>
  );
}

function Thread({ thread, agents }: { thread: NonNullable<TourData>["thread"]; agents: Agents }) {
  if (thread === undefined) return <Empty>Chirper data unavailable.</Empty>;
  if (!thread) return <Empty>No posts recorded.</Empty>;
  return (
    <div className="border border-stone-200 bg-white">
      <div className="bg-fuchsia-50 px-4 py-2 sm:px-6">
        <Label>{thread.replyCount} recent {thread.replyCount === 1 ? "reply" : "replies"} · last 300 posts</Label>
      </div>
      <PostCard post={thread.root} author={agents.get(thread.root.agent_id)} />
      {thread.replies.length > 0 && (
        <div className={`${styles.threadReplies} grid gap-px border-t border-stone-200 bg-stone-200 sm:grid-cols-2`}>
          {thread.replies.map((post) => <PostCard key={post.id} post={post} author={agents.get(post.agent_id)} />)}
        </div>
      )}
    </div>
  );
}

function Trace({ trace, agents }: { trace: TourData["trace"]; agents: Agents }) {
  if (trace === undefined) return <Empty>Loop trace data unavailable.</Empty>;
  if (!trace) return <Empty>No loops recorded.</Empty>;
  const agent = agents.get(trace.agent_id);
  const steps = Array.isArray(trace.steps) ? trace.steps : [];
  return (
    <div className="border border-stone-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3 sm:px-6">
        <Link href={`/agent/${trace.agent_id}?tab=trace`} prefetch={false} className="text-xl font-semibold hover:underline">{agent?.emoji} {agent?.name ?? `#${trace.agent_id}`}</Link>
        <Label>{utcTime.format(new Date(trace.created_at))} UTC{trace.model ? ` · ${trace.model}` : ""}</Label>
      </div>
      {trace.error && <p className="break-words border-b border-rose-100 bg-rose-50 px-4 py-3 text-rose-800 sm:px-6">{trace.error}</p>}
      {steps.length === 0 && <p className="px-4 py-4 text-stone-600 sm:px-6">No tool calls recorded for this loop.</p>}
      <ol className="divide-y divide-stone-200">
        {steps.map((step, i) => (
          <li key={i} className="grid min-w-0 gap-2 px-4 py-2 font-mono text-sm sm:grid-cols-[14rem_minmax(0,1fr)] sm:px-6">
            <div className="break-words font-semibold text-fuchsia-800"><span className="mr-3 text-stone-500">{i + 1}.</span>{step.tool ?? step.name ?? "Unknown tool"}</div>
            <div className="min-w-0 break-words text-stone-700">
              {step.args != null && <p className="line-clamp-2" title={JSON.stringify(step.args)}>{JSON.stringify(step.args)}</p>}
              {step.result != null && <p className="line-clamp-3 whitespace-pre-wrap text-stone-500">{typeof step.result === "string" ? step.result : JSON.stringify(step.result)}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Market({ data, agents }: { data: TourData | null; agents: Agents }) {
  const { hunts, meals, transfers } = data?.market ?? {};
  const cook = meals?.cookId != null ? agents.get(meals.cookId) : undefined;
  const gift = transfers?.latest;
  const giver = gift?.fromId != null ? agents.get(gift.fromId) : undefined;
  const recipient = gift?.toId != null ? agents.get(gift.toId) : undefined;
  return (
    <div className="space-y-4">
      <dl className="grid divide-y divide-stone-200 border border-stone-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat
          label="Hunts · latest 30"
          value={hunts ? count.format(hunts.opened) : "—"}
          detail={hunts ? `Opened · ${hunts.succeeded} succeeded · ${hunts.failed} failed` : "Not available"}
        />
        <Stat
          label="Meals cooked · 5 min"
          value={meals ? count.format(meals.count) : "—"}
          detail={cook ? `Latest cook: ${cook.name}` : meals ? undefined : "Not available"}
        />
        <Stat
          label="Ingredient transfers · 5 min"
          value={transfers ? count.format(transfers.count) : "—"}
          detail={gift
            ? `${giver && recipient ? `${giver.name} → ${recipient.name} · ` : ""}${count.format(gift.qty)} ${gift.item}`
            : transfers ? undefined : "Not available"}
        />
      </dl>
      {!data?.products ? <Empty>Product data unavailable.</Empty> : data.products.length === 0 ? <Empty>No products listed.</Empty> : (
        <div className="grid gap-px border border-stone-200 bg-stone-200 sm:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full bg-stone-50 px-4 py-2 sm:px-5"><Label>Top listings by units sold</Label></div>
          {data.products.map((product) => {
            const maker = agents.get(product.maker_id);
            return (
              <Link key={product.id} href={`/product/${product.id}`} prefetch={false} className="min-w-0 bg-white p-4 hover:bg-stone-50 sm:p-5">
                <Label>{product.kind}{product.kind === "tool" && ` · Quality ${product.quality}/3`}{maker ? ` · by ${maker.name}` : ""}</Label>
                <div className="mt-1 flex items-baseline justify-between gap-3">
                  <h2 className="truncate text-lg font-semibold sm:text-xl">{product.name}</h2>
                  <span className="shrink-0 font-mono font-semibold text-amber-800">{product.price}¢</span>
                </div>
                {product.description && <p className="mt-1 line-clamp-2 break-words text-sm text-stone-600">{product.description}</p>}
                <p className="mt-3 font-mono text-xs text-stone-600">{product.stock} in stock · {product.sold} sold</p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Graveyard({ agents }: { agents?: TourAgent[] | null }) {
  if (!agents) return <Empty>Graveyard data unavailable.</Empty>;
  const graves = agents.filter((agent) => !agent.alive).sort((a, b) => (b.died_at ?? "").localeCompare(a.died_at ?? ""));
  if (!graves.length) return <Empty>No deaths recorded.</Empty>;
  return (
    <div className="border border-stone-200 bg-stone-100 p-4 sm:p-6">
      <Label>{count.format(graves.length)} deceased · latest first</Label>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {graves.slice(0, 12).map((agent) => (
          <Link key={agent.id} href={`/agent/${agent.id}`} prefetch={false} className="min-w-0 rounded-t-[3rem] border border-stone-300 bg-white px-3 pb-3 pt-5 text-center hover:border-stone-500">
            <span className="block text-2xl grayscale">{agent.emoji ?? "☠"}</span>
            <span className="mt-1 block truncate text-lg font-semibold">{agent.name}</span>
            {agent.died_at && <time dateTime={agent.died_at} className="mt-1 block font-mono text-[10px] text-stone-500">{utcDate.format(new Date(agent.died_at))} UTC</time>}
            {agent.death_note && <span className="mt-2 line-clamp-3 break-words text-xs text-stone-600">{agent.death_note}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
