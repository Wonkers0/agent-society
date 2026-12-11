import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { firstName, type Agent, type Product, type SimEvent } from "@/components/types";
import { productTimeline, type Trace } from "../product/[id]/timeline";

type Participant = { id: string; name: string; count: number };

export type MarketRow = {
  id: string;
  name: string;
  kind: string;
  quality: number;
  price: number;
  stock: number;
  maker: Participant;
  buyerCount: number;
};

export type MarketHistory = {
  buyers: Participant[];
  failures: Participant[];
  failedBuys: number;
  history: { at: string; price: number }[];
};

type CatalogProduct = Pick<Product, "id" | "name" | "kind" | "quality" | "price" | "stock" | "maker_id"> & {
  maker: { name: string } | null;
  buyers: { count: number }[];
};

const version = process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";

function marketDb(timeout: number) {
  const signal = AbortSignal.timeout(timeout);
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal }) },
  });
}

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function allRows<T extends { id: string | number }>(
  read: (after: T["id"]) => PromiseLike<PageResult<T>>,
) {
  const rows: T[] = [];
  let after: T["id"] = 0;
  for (;;) {
    const { data, error } = await read(after);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < 500) return rows;
    after = data[data.length - 1].id;
  }
}

function group<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const bucket = groups.get(id);
    if (bucket) bucket.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

const loadProducts = unstable_cache(async () => {
  const db = marketDb(5000);
  return allRows<CatalogProduct>((after) =>
    db.from("products")
      .select("id,name,kind,quality,price,stock,maker_id,maker:agents!products_maker_id_fkey(name),buyers:holdings!holdings_product_id_fkey(count)")
      .gt("id", after).order("id").limit(500).returns<CatalogProduct[]>(),
  );
}, ["market-catalog", version], { revalidate: 30 });

export async function loadMarket(): Promise<MarketRow[]> {
  return (await loadProducts()).map(({ id, name, kind, quality, price, stock, maker_id, maker, buyers }) => ({
    id: String(id), name, kind, quality, price, stock,
    maker: { id: String(maker_id), name: maker ? firstName(maker).name : `Agent #${maker_id}`, count: 0 },
    buyerCount: buyers[0]?.count ?? 0,
  }));
}

async function loadHistory(): Promise<Record<string, MarketHistory>> {
  const db = marketDb(12_000);
  const [products, events, traces, agents] = await Promise.all([
    loadProducts(),
    allRows<SimEvent>((after) => db.from("events").select("id,agent_id,target_id,kind,text,created_at")
      .in("kind", ["build", "purchase"]).gt("id", after).order("id").limit(500).returns<SimEvent[]>()),
    allRows<Trace>((after) => db.from("traces").select("id,agent_id,created_at,steps")
      .contains("steps", JSON.stringify([{ tool: "buy", result: { ok: false } }]))
      .gt("id", after).order("id").limit(500).returns<Trace[]>()),
    allRows<Pick<Agent, "id" | "name">>((after) =>
      db.from("agents").select("id,name").gt("id", after).order("id").limit(500),
    ),
  ]);
  const names = new Map(agents.map((agent) => [String(agent.id), firstName(agent).name]));
  const eventsByMaker = group(events, (event) => String(event.kind === "build" ? event.agent_id : event.target_id));
  const tracesByProduct = new Map<string, Trace[]>();
  for (const trace of traces) {
    const ids = new Set(trace.steps.flatMap((step) => {
      const id = step.args?.product_id;
      return step.tool === "buy" && step.result?.ok === false && id != null ? [String(id)] : [];
    }));
    for (const id of ids) {
      const bucket = tracesByProduct.get(id);
      if (bucket) bucket.push(trace);
      else tracesByProduct.set(id, [trace]);
    }
  }

  const participant = (id: string, count: number) => ({ id, name: names.get(id) ?? `Agent #${id}`, count });
  const participants = (counts: Map<string, number>) => [...counts].map(([id, count]) => participant(id, count))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return Object.fromEntries(products.map((product) => {
    const id = String(product.id);
    const makerId = String(product.maker_id);
    const entries = productTimeline(product, eventsByMaker.get(makerId) ?? [], tracesByProduct.get(id) ?? []);
    const buyerCounts = new Map<string, number>();
    const failureCounts = new Map<string, number>();
    const history: MarketHistory["history"] = [];
    let failedBuys = 0;
    for (const entry of entries) {
      if ((entry.kind === "build" || entry.kind === "restock") && entry.price != null) {
        history.push({ at: entry.at, price: entry.price });
      } else if (entry.kind === "buy" && entry.agentId != null) {
        const buyer = String(entry.agentId);
        buyerCounts.set(buyer, (buyerCounts.get(buyer) ?? 0) + entry.qty);
      } else if (entry.kind === "failed") {
        const buyer = String(entry.agentId);
        failureCounts.set(buyer, (failureCounts.get(buyer) ?? 0) + 1);
        failedBuys++;
      }
    }
    return [id, {
      buyers: participants(buyerCounts), failures: participants(failureCounts),
      failedBuys, history,
    }];
  }));
}

export const loadMarketHistory = unstable_cache(loadHistory, ["market-history", version], { revalidate: 30 });
