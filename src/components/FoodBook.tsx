"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { timeAgo } from "./mood";
import type { Agent, SimEvent } from "./types";

type Order = { id: number; agent_id: number; qty: number; price: number };
type Fill = Pick<SimEvent, "id" | "agent_id" | "target_id" | "text" | "created_at">;
type Book = { bids: Order[] | null; asks: Order[] | null; fills: Fill[] | null };

const ORDER_LIMIT = 4;
const FILL_LIMIT = 5;
const REFRESH_MS = 5000;
const FILL_TEXT = /'s order (\d+): (\d+) food for (\d+) coins\.$/;

export default function FoodBook({ agents }: { agents: Map<Agent["id"], Agent> }) {
  const [book, setBook] = useState<Book>();

  useEffect(() => {
    const sb = supabaseBrowser();
    let stopped = false;
    let timeout: ReturnType<typeof setTimeout>;

    const openOrders = (side: "buy" | "sell") =>
      sb
        .from("food_orders")
        .select("id,agent_id,qty,price")
        .eq("status", "open")
        .eq("side", side)
        .order("price", { ascending: side === "sell" })
        .order("id", { ascending: true })
        .limit(ORDER_LIMIT);

    const load = async () => {
      const [bids, asks, fills] = await Promise.all([
        openOrders("buy"),
        openOrders("sell"),
        sb
          .from("events")
          .select("id,agent_id,target_id,text,created_at")
          .eq("kind", "trade")
          .like("text", "% filled %'s order %: % food for % coins.")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(FILL_LIMIT),
      ]);
      if (stopped) return;
      setBook({ bids: bids.data, asks: asks.data, fills: fills.data });
      timeout = setTimeout(load, REFRESH_MS);
    };

    void load();
    return () => {
      stopped = true;
      clearTimeout(timeout);
    };
  }, []);

  const agentLink = (id: SimEvent["agent_id"]) =>
    id == null ? (
      "Unknown agent"
    ) : (
      <Link href={`/agent/${id}`} className="font-medium text-stone-900 underline decoration-stone-300 underline-offset-2 hover:decoration-stone-900">
        {agents.get(id)?.name.split(" ")[0] ?? `#${id}`}
      </Link>
    );

  const orders = (heading: string, sort: string, color: string, rows: Order[] | null | undefined, empty: string) => (
    <div className="min-w-0 bg-white p-2.5">
      <h4 className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${color}`}>{heading}</h4>
      <p className="mt-0.5 text-[10px] text-stone-500">{sort}</p>
      <ul className="mt-2 space-y-1.5">
        {rows?.length ? rows.map((o) => (
          <li key={o.id} className="flex justify-between gap-1.5">
            <span className="truncate">{agentLink(o.agent_id)}</span>
            <span className={`shrink-0 font-mono ${color}`}>{o.qty} @ {o.price}</span>
          </li>
        )) : <li className="text-stone-500">{rows === null ? "Unavailable." : rows === undefined ? "Loading…" : empty}</li>}
      </ul>
    </div>
  );

  return (
    <section className="mb-6 overflow-hidden rounded-xl border border-stone-200 bg-white text-xs">
      <header className="border-b border-stone-200 bg-stone-50 px-3 py-2.5">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.15em] text-stone-800">Food order book</h3>
        <p className="mt-1 text-stone-500">Top {ORDER_LIMIT} per side · food @ coins per unit</p>
      </header>
      <div className="grid grid-cols-2 gap-px bg-stone-200">
        {orders("Open bids", "High to low", "text-emerald-700", book?.bids, "No open bids.")}
        {orders("Open asks", "Low to high", "text-rose-700", book?.asks, "No open asks.")}
      </div>
      <div className="border-t border-stone-200 px-3 py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h4 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-800">Recent fills</h4>
          <span className="text-[10px] text-stone-500">Last {FILL_LIMIT} · newest first</span>
        </div>
        <ul className="mt-1 divide-y divide-stone-100">
          {book?.fills?.length ? book.fills.map((fill) => {
            const [, order, qty, coins] = fill.text?.match(FILL_TEXT) ?? [];
            return (
              <li key={fill.id} className="py-1.5 text-stone-700">
                <div>{agentLink(fill.agent_id)} filled {agentLink(fill.target_id)}’s order{order && ` #${order}`}</div>
                <div className="mt-0.5 flex flex-wrap justify-between gap-x-2 text-[10px] text-stone-500">
                  {qty && <span className="font-mono">{qty} food · {coins} {coins === "1" ? "coin" : "coins"}</span>}
                  <time dateTime={fill.created_at}>{timeAgo(fill.created_at)}</time>
                </div>
              </li>
            );
          }) : (
            <li className="pt-1.5 text-stone-500">
              {book?.fills === null ? "Unavailable." : book ? "No food orders filled yet." : "Loading…"}
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
