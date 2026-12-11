import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import { notFound } from "next/navigation";
import Shell, { Label } from "@/components/Shell";
import type { Product, SimEvent } from "@/components/types";
import { productStory, productTimeline, type Trace } from "./timeline";

export const dynamic = "force-dynamic";

type PageResult<T> = { data: T[] | null; error: { message: string } | null; status: number };

function unavailable(status: number) {
  return status === 0 || status >= 500;
}

function TimelineUnavailable() {
  return (
    <Shell tab="town">
      <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <Link href="/market" className="text-sm text-fuchsia-800 hover:underline">← Back to the Market</Link>
        <h1 className="mt-6 text-2xl font-semibold text-stone-900">Product timeline temporarily unavailable</h1>
        <p className="mt-2 text-sm text-stone-600">Live market data is unavailable. Try refreshing in a moment.</p>
      </main>
    </Shell>
  );
}

async function allRows<T extends { id: number | string }>(
  read: (after: T["id"]) => PromiseLike<PageResult<T>>,
) {
  const rows: T[] = [];
  let after: T["id"] = 0;
  for (;;) {
    const { data, error, status } = await read(after);
    if (error && unavailable(status)) return null;
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < 500) return rows;
    after = data[data.length - 1].id;
  }
}

const labels = { build: "Built", restock: "Restocked", buy: "Bought", failed: "Failed buy" };
const colors = {
  build: "bg-fuchsia-100 text-fuchsia-900",
  restock: "bg-fuchsia-100 text-fuchsia-900",
  buy: "bg-emerald-100 text-emerald-900",
  failed: "bg-rose-100 text-rose-900",
};

function elapsed(ms: number) {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(3)} s`;
}

function failureReason(reason: string) {
  const [code, detail] = reason.split(": ");
  const label = {
    not_enough_stock: detail === "0 left" ? "Sold out" : "Not enough stock",
    not_enough_coins: "Not enough coins",
    cannot_buy_own_product: "Cannot buy your own product",
    wake_over: "Action limit reached",
  }[code];
  return label ? [label, detail === "0 left" ? null : detail].filter(Boolean).join(" · ") : reason.replaceAll("_", " ");
}

function EventTime({ at, sinceLast, recorded }: { at: string; sinceLast?: number; recorded?: boolean }) {
  return (
    <span className="flex gap-2 font-mono text-[11px] tabular-nums text-stone-600">
      <time dateTime={at}>{new Date(at).toISOString().slice(11, 23)}</time>
      {recorded && <span>recorded</span>}
      {sinceLast != null && <span className="text-fuchsia-800">+{elapsed(sinceLast)}</span>}
    </span>
  );
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error, status } = await db.from("products").select("*").eq("id", id).maybeSingle<Product>();
  if (error && unavailable(status)) return <TimelineUnavailable />;
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const product = data;

  const [events, traces, agents, soldOut] = await Promise.all([
    allRows<SimEvent>((after) => db.from("events").select("id,agent_id,target_id,kind,text,mood,created_at")
      .or(`and(kind.eq.build,agent_id.eq.${product.maker_id}),and(kind.eq.purchase,target_id.eq.${product.maker_id})`)
      .gte("created_at", product.created_at).gt("id", after).order("id").limit(500).returns<SimEvent[]>()),
    allRows<Trace>((after) => db.from("traces").select("id,agent_id,created_at,steps")
      .contains("steps", JSON.stringify([{ tool: "buy", args: { product_id: Number(id) }, result: { ok: false } }]))
      .gte("created_at", product.created_at).gt("id", after).order("id").limit(500).returns<Trace[]>()),
    db.from("agents").select("id,name").limit(5000),
    db.from("products").select("id,name,sold").eq("stock", 0).neq("id", id).order("sold", { ascending: false }).order("id").limit(8),
  ]);
  if (!events || !traces) return <TimelineUnavailable />;
  const names = new Map((agents.data ?? []).map((agent) => [String(agent.id), agent.name]));
  const agentName = (agentId: SimEvent["agent_id"]) => names.get(String(agentId)) ?? `Agent #${agentId}`;
  const entries = productTimeline(product, events, traces);
  const participants = [...new Set([product.maker_id, ...entries.map((entry) => entry.agentId)].filter((id) => id != null))].join(",");
  const trades = await allRows<SimEvent>((after) => db.from("events").select("id,agent_id,target_id,kind,text,mood,created_at")
    .eq("kind", "trade").like("text", "% filled %'s order %: % food for % coins.")
    .or(`agent_id.in.(${participants}),target_id.in.(${participants})`)
    .gte("created_at", product.created_at).gt("id", after).order("id").limit(500).returns<SimEvent[]>());
  if (!trades) return <TimelineUnavailable />;
  const story = productStory(entries, trades);

  function FailedBuy({ entry }: { entry: (typeof entries)[number] }) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${colors.failed}`}>{labels.failed}</span>
          <span className="font-semibold text-stone-900">{agentName(entry.agentId)}</span>
          <span className="text-stone-600">tried to buy {entry.qty} · {failureReason(entry.reason ?? "")}</span>
        </div>
        <EventTime at={entry.at} recorded />
      </div>
    );
  }

  return (
    <Shell tab="town">
      <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <Link href="/" className="text-sm text-fuchsia-800 hover:underline">← Back to the Town</Link>
        <header className="mt-6 rounded-2xl border border-stone-200 bg-stone-50 p-6 sm:p-8">
          <Label>Market / Product timeline</Label>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">{product.name}</h1>
          <p className="mt-2 text-sm text-stone-600">
            Made by <Link href={`/agent/${product.maker_id}`} className="font-semibold text-fuchsia-800 hover:underline">
              {agentName(product.maker_id)}
            </Link>
            {` · ${product.kind} · ${product.price}¢ each`}
            {product.kind === "tool" && ` · Quality ${product.quality}/3`}
          </p>
          {product.description && <p className="mt-3 text-sm text-stone-700">{product.description}</p>}
          <div className="mt-4 flex gap-2 text-xs font-semibold">
            <span className="rounded-full bg-white px-3 py-1 ring-1 ring-stone-200">{product.sold} sold</span>
            <span className={`rounded-full px-3 py-1 ${product.stock ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
              {product.stock ? `${product.stock} in stock` : "Sold out"}
            </span>
          </div>
        </header>

        <div className="mt-7 grid gap-7 md:grid-cols-[minmax(0,1fr)_180px]">
          <section aria-labelledby="story">
            <h2 id="story" className="text-xl font-semibold tracking-tight">The story</h2>
            <p className="mb-4 mt-1 text-xs text-stone-600">
              UTC · Gaps are between listing events. Food fills involved the maker, a buyer, or an agent who tried to buy.
              Failed buys use the tool trace’s recorded time; stock failures are grouped with the related sellout when possible.
            </p>
            {story.length === 0 && <p className="text-sm text-stone-600">No history has been recorded for this product yet.</p>}
            <ol className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {story.map(({ entry, stockFailures }) => entry.kind === "fill" ? (
                <li key={entry.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-900">Food order fill</span>
                    <span className="text-stone-700">{entry.text}</span>
                  </div>
                  <EventTime at={entry.at} />
                </li>
              ) : entry.kind === "failed" ? (
                <li key={entry.key} className="px-4 py-3"><FailedBuy entry={entry} /></li>
              ) : (
                <li key={entry.key} className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${colors[entry.kind]}`}>{labels[entry.kind]}</span>
                      <span className="font-semibold text-stone-900">{entry.actor ?? agentName(entry.agentId)}</span>
                      <span className="text-stone-600">
                        {entry.qty} {entry.qty === 1 ? "unit" : "units"} · {entry.price}¢{entry.kind === "buy" ? " paid" : " each"}
                      </span>
                    </div>
                    <EventTime at={entry.at} sinceLast={entry.sinceLast} />
                  </div>
                  {entry.soldOut && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950">
                      <strong>Sold out</strong> · {entry.soldOut.buyers} {entry.soldOut.buyers === 1 ? "buyer" : "buyers"} bought {entry.soldOut.units} {entry.soldOut.units === 1 ? "unit" : "units"}
                      {entry.soldOut.sinceBuild >= 0 && ` in ${elapsed(entry.soldOut.sinceBuild)}`} after the latest build
                    </p>
                  )}
                  {stockFailures.length > 0 && (
                    <ul aria-label="Related failed buys" className="mt-2 divide-y divide-rose-100 rounded-lg border border-rose-100 bg-rose-50/50 px-3">
                      {stockFailures.map((failure) => <li key={failure.key} className="py-2"><FailedBuy entry={failure} /></li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </section>
          {!!soldOut.data?.length && (
            <aside>
              <Label>Sold-out stories</Label>
              <ul className="mt-2 space-y-2 text-sm">
                {soldOut.data.map((item) => (
                  <li key={item.id}>
                    <Link href={`/product/${item.id}`} prefetch={false} className="text-fuchsia-800 hover:underline">{item.name}</Link>
                    <span className="block text-xs text-stone-500">{item.sold} sold</span>
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
      </main>
    </Shell>
  );
}
