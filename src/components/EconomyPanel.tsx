"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { ingredientTransfer, INGREDIENTS, mealRecipe, offerGoods } from "./economy-activity";
import { timeAgo } from "./mood";
import { pollVisible } from "./poll-visible";
import type { Agent, SimEvent } from "./types";

const HUNT_LIMIT = 3;
const MEMBER_LIMIT = 8;
const ACTIVITY_LIMIT = 4;

type Hunt = {
  id: number;
  opener: number;
  closes_tick: number;
  status: "open" | "succeeded" | "failed";
  member_count: { count: number }[];
  members: { agent_id: number }[];
};
type EconomyEvent = Pick<SimEvent, "id" | "agent_id" | "target_id" | "text" | "created_at"> & {
  data: { item?: unknown; qty?: unknown } | null;
};
type Offer = {
  id: number;
  from_id: number;
  to_id: number;
  give_coins: number;
  give_food: number;
  want_coins: number;
  want_food: number;
  status: string;
  created_at: string;
};
type Economy = {
  open: Hunt[] | null;
  completed: Hunt[] | null;
  meals: EconomyEvent[] | null;
  offers: Offer[] | null;
  transfers: EconomyEvent[] | null;
};

export default function EconomyPanel({ agents }: { agents: Map<Agent["id"], Agent> }) {
  const [economy, setEconomy] = useState<Economy>();

  useEffect(() => {
    const sb = supabaseBrowser();
    return pollVisible(async (signal) => {
      const hunts = () => sb.from("hunts")
        .select("id,opener,closes_tick,status,member_count:hunt_members(count),members:hunt_members(agent_id)")
        .order("id", { ascending: false })
        .order("joined_at", { referencedTable: "members", ascending: true })
        .order("agent_id", { referencedTable: "members", ascending: true })
        .limit(MEMBER_LIMIT, { referencedTable: "members" })
        .limit(HUNT_LIMIT)
        .abortSignal(signal);
      const eventRows = () => sb.from("events")
        .select("id,agent_id,target_id,text,created_at,data")
        .order("id", { ascending: false })
        .limit(ACTIVITY_LIMIT)
        .abortSignal(signal);
      const [open, completed, meals, offers, transfers] = await Promise.all([
        hunts().eq("status", "open"),
        hunts().in("status", ["succeeded", "failed"]),
        eventRows().eq("kind", "cook"),
        sb.from("offers")
          .select("id,from_id,to_id,give_coins,give_food,want_coins,want_food,status,created_at")
          .order("id", { ascending: false }).limit(ACTIVITY_LIMIT).abortSignal(signal),
        eventRows().eq("kind", "gift").in("data->>item", INGREDIENTS).not("target_id", "is", null),
      ]);
      if (!signal.aborted) {
        setEconomy({
          open: open.data as Hunt[] | null,
          completed: completed.data as Hunt[] | null,
          meals: meals.data,
          offers: offers.data,
          transfers: transfers.data,
        });
      }
    }, 5000);
  }, []);

  const person = (id: Agent["id"] | null) => id === null ? "Unknown agent" : (
    <Link href={`/agent/${id}`} prefetch={false} className="font-medium text-stone-900 underline decoration-stone-300 underline-offset-2 hover:decoration-stone-900">
      {agents.get(id)?.name.split(" ")[0] ?? `#${id}`}
    </Link>
  );
  const huntRow = (hunt: Hunt) => {
    const members = hunt.member_count[0]?.count ?? hunt.members.length;
    const more = members - hunt.members.length;
    return (
      <li key={hunt.id} className="py-2 text-stone-700">
        <div className="flex flex-wrap justify-between gap-x-2">
          <strong className="font-semibold text-stone-900">Hunt #{hunt.id}</strong>
          <span className={hunt.status === "succeeded" ? "text-emerald-700" : hunt.status === "failed" ? "text-rose-700" : "text-stone-500"}>
            {hunt.status === "open" ? `${members} joined · 3 needed` : `${hunt.status === "succeeded" ? "Succeeded" : "Failed"} · ${members} joined`}
          </span>
        </div>
        <p className="mt-0.5">Opened by {person(hunt.opener)}{hunt.status === "open" && ` · closes at tick ${hunt.closes_tick}`}</p>
        {hunt.members.length > 0 && (
          <p className="mt-0.5">
            Members: {hunt.members.map(({ agent_id }, i) => (
              <span key={agent_id}>{i > 0 && ", "}{person(agent_id)}{agents.get(agent_id)?.skill && ` (${agents.get(agent_id)?.skill})`}</span>
            ))}{more > 0 && ` + ${more} more`}
          </p>
        )}
        {hunt.status === "failed" && <p className="mt-0.5 text-stone-500">Fewer than 3 members; no ingredients gathered.</p>}
        {hunt.status === "succeeded" && <p className="mt-0.5 text-stone-500">Yield for each living member: 2 of their skill ingredient, or 3 with a tool. Exact amounts aren’t recorded.</p>}
      </li>
    );
  };

  return (
    <section id="economy" className="mb-6 scroll-mt-24 overflow-hidden rounded-xl border border-stone-200 bg-white text-xs">
      <header className="bg-stone-50 px-3 py-2.5">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.15em] text-stone-800">Live food economy</h3>
        <p className="mt-1 text-stone-500">Hunts, cooking, named offers, and ingredient transfers</p>
      </header>
      <Activity heading="Hunts forming" rows={economy?.open} empty="No hunts are forming." row={huntRow} />
      <Activity heading="Recent hunt results" rows={economy?.completed} empty="No hunts have closed yet." row={huntRow} />
      <Activity heading="Meals cooked" description="Cooks use their own inventory. Original ingredient sources aren’t recorded." rows={economy?.meals} empty="No meals have been cooked yet." row={(event) => {
        const recipe = mealRecipe(event.text);
        return (
          <li key={event.id} className="py-2 text-stone-700">
            {person(event.agent_id)} cooked {recipe ? `${recipe.qty} food from ${recipe.ingredients.join(" and ")}` : "food"} <Age at={event.created_at} />
          </li>
        );
      }} />
      <Activity heading="Named offers" rows={economy?.offers} empty="No offers have been made yet." row={(offer) => (
        <li key={offer.id} className="py-2 text-stone-700">
          {person(offer.from_id)} offered {person(offer.to_id)} {offerGoods(offer.give_coins, offer.give_food)} for {offerGoods(offer.want_coins, offer.want_food)}.
          <div className="mt-0.5 capitalize text-stone-500">{offer.status} <Age at={offer.created_at} /></div>
        </li>
      )} />
      <Activity heading="Ingredient transfers" rows={economy?.transfers} empty="No ingredients have been given yet." row={(event) => {
        const transfer = ingredientTransfer(event.data);
        return transfer && (
          <li key={event.id} className="py-2 text-stone-700">
            {person(event.agent_id)} gave {person(event.target_id)} {transfer.qty} {transfer.item}. <Age at={event.created_at} />
          </li>
        );
      }} />
    </section>
  );
}

function Activity<T>({ heading, description, rows, empty, row }: { heading: string; description?: string; rows?: T[] | null; empty: string; row: (entry: T) => ReactNode }) {
  return (
    <section className="border-t border-stone-200 px-3 py-2.5">
      <h4 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-800">{heading}</h4>
      {description && <p className="mt-0.5 text-stone-500">{description}</p>}
      {rows?.length ? <ul className="mt-0.5 divide-y divide-stone-100">{rows.map(row)}</ul> : (
        <p className="mt-1.5 text-stone-500">{rows === null ? "Unavailable." : rows === undefined ? "Loading…" : empty}</p>
      )}
    </section>
  );
}

function Age({ at }: { at: string }) {
  return <time dateTime={at} title={at} className="whitespace-nowrap text-[10px] lowercase text-stone-500">· {timeAgo(at)}</time>;
}
