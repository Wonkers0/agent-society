import type { Product, SimEvent } from "@/components/types";

export type Trace = {
  id: number;
  agent_id: number;
  created_at: string;
  steps: {
    tool: string;
    args?: { product_id?: number | string; qty?: number };
    result?: { ok?: boolean; error?: string } | null;
  }[];
};

type Entry = {
  key: string;
  kind: "build" | "restock" | "buy" | "failed";
  at: string;
  agentId: SimEvent["agent_id"];
  actor?: string;
  qty: number;
  price?: number;
  reason?: string;
  sinceLast?: number;
  soldOut?: { sinceBuild: number; units: number; buyers: number };
};

function milliseconds(at: string) {
  const fraction = at.match(/\.(\d+)/)?.[1] ?? "";
  return Date.parse(at) + Number(`0.${fraction.slice(3)}`);
}

export function productTimeline(product: Product, events: SimEvent[], traces: Trace[]) {
  const name = product.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const build = new RegExp(`^(.+?) built (\\d+) × "${name}" \\(.+\\) to sell at (\\d+) coins\\.$`);
  const buy = new RegExp(`^(.+?) bought (\\d+) × "${name}" from .+ for (\\d+) coins\\.$`);
  const entries: Entry[] = [];
  let stock = 0;
  let lastBuild: string | undefined;
  let units = 0;
  const buyers = new Set<SimEvent["agent_id"]>();

  for (const event of events) {
    const isBuild = event.kind === "build" && String(event.agent_id) === String(product.maker_id);
    const isBuy = event.kind === "purchase" && String(event.target_id) === String(product.maker_id);
    const match = isBuild ? event.text?.match(build) : isBuy ? event.text?.match(buy) : null;
    if (!match) continue;
    const [, actor, quantity, price] = match;
    const qty = Number(quantity);
    const entry: Entry = {
      key: `event-${event.id}`, kind: isBuild ? (lastBuild ? "restock" : "build") : "buy",
      at: event.created_at, agentId: event.agent_id, actor, qty, price: Number(price),
    };
    entries.push(entry);
    if (isBuild) {
      stock += qty;
      lastBuild = entry.at;
      units = 0;
      buyers.clear();
    } else {
      stock -= qty;
      units += qty;
      buyers.add(event.agent_id);
      if (stock === 0 && lastBuild) {
        entry.soldOut = { sinceBuild: milliseconds(entry.at) - milliseconds(lastBuild), units, buyers: buyers.size };
      }
    }
  }

  for (const trace of traces) {
    trace.steps.forEach((step, index) => {
      if (step.tool !== "buy" || String(step.args?.product_id) !== String(product.id) || step.result?.ok !== false) return;
      entries.push({
        key: `trace-${trace.id}-${index}`, kind: "failed", at: trace.created_at, agentId: trace.agent_id,
        qty: Math.min(3, Math.max(1, step.args?.qty ?? 1)), reason: step.result.error ?? "unknown reason",
      });
    });
  }

  entries.sort((a, b) => milliseconds(a.at) - milliseconds(b.at));
  let previous: Entry | undefined;
  for (const entry of entries) {
    if (entry.kind === "failed") continue;
    if (previous) entry.sinceLast = milliseconds(entry.at) - milliseconds(previous.at);
    previous = entry;
  }
  return entries;
}
