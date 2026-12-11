import { createClient } from "@supabase/supabase-js";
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
  buyers: Participant[];
  failures: Participant[];
  failedBuys: number;
  history: { at: string; price: number }[];
};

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

export async function loadMarket(): Promise<MarketRow[]> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const products = await allRows<Product>((after) =>
    db.from("products").select("*").gt("id", after).order("id").limit(500).returns<Product[]>(),
  );
  if (!products.length) return [];

  const [events, traces, agents] = await Promise.all([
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

  return products.map((product) => {
    const id = String(product.id);
    const makerId = String(product.maker_id);
    const entries = productTimeline(product, eventsByMaker.get(makerId) ?? [], tracesByProduct.get(id) ?? []);
    const buyerCounts = new Map<string, number>();
    const failureCounts = new Map<string, number>();
    const history: MarketRow["history"] = [];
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
    return {
      id, name: product.name, kind: product.kind, quality: product.quality, price: product.price, stock: product.stock,
      maker: participant(makerId, 0), buyers: participants(buyerCounts), failures: participants(failureCounts),
      failedBuys, history,
    };
  });
}
