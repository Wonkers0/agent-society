"use client";

import { useEffect, useReducer, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

type Hunt = { who: string; status: string; members: number; at: number };

const cache = new Map<number, Hunt | null>();
const subs = new Set<() => void>();
let queue = new Set<number>();
let timer: ReturnType<typeof setTimeout> | null = null;

const HUNT = /\b(?:(?:my|your|the|his|her|their|our)\s+)?hunt\s*#?(\d+)/gi;

async function flush() {
  timer = null;
  const ids = [...queue];
  queue = new Set();
  const sb = supabaseBrowser();
  const [h, m] = await Promise.all([
    sb.from("hunts").select("id,opener,status").in("id", ids),
    sb.from("hunt_members").select("hunt_id").in("hunt_id", ids),
  ]);
  const hunts = (h.data ?? []) as { id: number; opener: number; status: string }[];
  const openers = [...new Set(hunts.map((x) => x.opener))];
  const { data: names } = openers.length ? await sb.from("agents").select("id,name").in("id", openers) : { data: [] };
  const nameOf = new Map(((names ?? []) as { id: number; name: string }[]).map((a) => [a.id, a.name]));
  const count = new Map<number, number>();
  for (const r of (m.data ?? []) as { hunt_id: number }[]) count.set(r.hunt_id, (count.get(r.hunt_id) ?? 0) + 1);
  for (const x of hunts) {
    cache.set(x.id, { who: nameOf.get(x.opener) ?? "someone", status: x.status, members: count.get(x.id) ?? 0, at: Date.now() });
  }
  for (const id of ids) if (cache.get(id) === null) cache.delete(id);
  subs.forEach((f) => f());
}

function lookup(id: number): Hunt | null {
  const h = cache.get(id);
  const stale = h && h.status === "open" && Date.now() - h.at > 15000;
  if (h === undefined || stale) {
    if (!stale) cache.set(id, null);
    queue.add(id);
    if (!timer) timer = setTimeout(flush, 50);
  }
  return h ?? null;
}

export function huntLabel(h: Hunt) {
  const tail = h.status === "open" ? `${h.members} of 3 joined` : `${h.status === "succeeded" ? "succeeded" : "failed"} with ${h.members}`;
  return `${h.who}'s hunt (${tail})`;
}

// Rewrites "hunt 1865" in agent-written text as "Ronja's hunt (2 of 3 joined)".
export function useHuntText() {
  const [mounted, setMounted] = useState(false);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    subs.add(bump);
    setMounted(true);
    return () => {
      subs.delete(bump);
    };
  }, []);
  return (text: string | null | undefined) => {
    const original = text ?? "";
    if (!mounted) return original;
    return original.replace(HUNT, (m, id: string) => {
      const h = lookup(+id);
      return h ? huntLabel(h) : m;
    });
  };
}
