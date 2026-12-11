"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Agent } from "./types";
import { Label } from "./Shell";

type Order = { id: number | string; agent_id: number; side: "buy" | "sell"; qty: number; price: number; status: string; created_at: string };

export default function FoodBook({ agents }: { agents: Map<Agent["id"], Agent> }) {
  const [orders, setOrders] = useState<Order[] | null>(null);

  useEffect(() => {
    const sb = supabaseBrowser();
    const load = () =>
      sb
        .from("food_orders")
        .select("*")
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(100)
        .then(({ data, error }) => setOrders(error ? null : (data as Order[])));
    load();
    const ch = sb
      .channel("food-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "food_orders" }, (m) => {
        const row = m.new as Order;
        if (!row?.id) return;
        setOrders((l) => {
          const rest = (l ?? []).filter((o) => o.id !== row.id);
          return row.status === "open" ? [row, ...rest].slice(0, 100) : rest;
        });
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, []);

  if (!orders) return null;
  const bids = orders.filter((o) => o.side === "buy").sort((a, b) => b.price - a.price).slice(0, 4);
  const asks = orders.filter((o) => o.side === "sell").sort((a, b) => a.price - b.price).slice(0, 4);
  const row = (o: Order, c: string) => (
    <li key={String(o.id)} className="flex justify-between gap-2">
      <span className="truncate text-stone-700">
        {agents.get(o.agent_id)?.emoji} {agents.get(o.agent_id)?.name ?? `#${o.agent_id}`}
      </span>
      <span className={`shrink-0 font-mono ${c}`}>
        {o.qty} 🍞 @ {o.price}¢
      </span>
    </li>
  );
  return (
    <div className="mb-6">
      <Label>Food order book</Label>
      {bids.length + asks.length === 0 ? (
        <p className="mt-3 text-sm text-stone-400">No open food orders.</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-4 text-xs">
          <div>
            <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-700">Want to buy</div>
            <ul className="space-y-1">{bids.map((o) => row(o, "text-emerald-700"))}</ul>
          </div>
          <div>
            <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-rose-700">Selling</div>
            <ul className="space-y-1">{asks.map((o) => row(o, "text-rose-700"))}</ul>
          </div>
        </div>
      )}
    </div>
  );
}
