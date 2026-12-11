"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { SocietyInitial } from "@/lib/society-server";
import { firstName, readableTrade, selectAgents, type Agent, type Dm, type Product, type Post, type SimEvent, type World } from "./types";
import { pollVisible } from "./poll-visible";

export { AGENT_COLS } from "./types";

export function upsert<T extends { id: unknown }>(list: T[], row: T, max: number) {
  const i = list.findIndex((x) => x.id === row.id);
  if (i >= 0) {
    const next = list.slice();
    next[i] = { ...next[i], ...row };
    return next;
  }
  return [row, ...list].slice(0, max);
}

export function useSociety({ posts: postLimit = 80, initial }: { posts?: number; initial?: SocietyInitial } = {}) {
  const [agents, setAgents] = useState<Map<Agent["id"], Agent>>(() => new Map((initial?.agents ?? []).map((x) => [x.id, x])));
  const [posts, setPosts] = useState<Post[]>(initial?.posts ?? []);
  const [events, setEvents] = useState<SimEvent[]>(initial?.events ?? []);
  const [dms, setDms] = useState<Dm[]>(initial?.dms ?? []);
  const [products, setProducts] = useState<Product[]>(initial?.products ?? []);
  const [world, setWorld] = useState<World | null>(initial?.world ?? null);
  const [loaded, setLoaded] = useState(!!initial);
  const [, setTick] = useState(0);
  const flash = useRef<Map<Agent["id"], number>>(new Map());
  const lastSnapshot = useRef(agents);

  useEffect(() => {
    const sb = supabaseBrowser();
    return pollVisible(async (signal) => {
      const { data } = await selectAgents((cols) => sb.from("agents").select(cols).order("id").limit(5000).abortSignal(signal));
      if (!data || signal.aborted) return;
      const next = new Map((data as Agent[]).map((row) => [row.id, firstName(row)]));
      const now = Date.now();
      for (const [id, row] of next) {
        const previous = lastSnapshot.current.get(id);
        if (previous && (row.last_acted_at !== previous.last_acted_at || row.energy !== previous.energy ||
          row.food !== previous.food || row.coins !== previous.coins || row.alive !== previous.alive)) {
          flash.current.set(id, now);
        }
      }
      lastSnapshot.current = next;
      setAgents(next);
    });
  }, []);

  useEffect(() => {
    const sb = supabaseBrowser();
    let cancelled = false;
    (async () => {
      const [p, e, w, d] = await Promise.all([
        sb.from("posts").select("*,parent:reply_to(agent_id)").order("created_at", { ascending: false }).limit(postLimit),
        sb.from("events").select("*").order("created_at", { ascending: false }).limit(300),
        sb.from("world").select("*").eq("id", 1).maybeSingle(),
        sb.from("dms").select("*").order("created_at", { ascending: false }).limit(300),
      ]);
      if (cancelled) return;
      if (p.data) setPosts(p.data as Post[]);
      if (e.data) setEvents(e.data as SimEvent[]);
      if (w.data) setWorld((cur) => newerWorld(cur, w.data as World));
      if (d.data) setDms(d.data as Dm[]);
      const pr = await sb.from("products").select("*").order("sold", { ascending: false }).limit(200);
      if (pr.data) setProducts(pr.data as Product[]);
      setLoaded(true);
    })();

    const ch = sb
      .channel(`society-${Math.random()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, (msg) => {
        const row = msg.new as Post;
        if (row?.id) setPosts((l) => upsert(l, row, postLimit));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, (msg) => {
        const row = msg.new as SimEvent;
        if (!row?.id) return;
        setEvents((l) => upsert(l, row, 300));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "dms" }, (msg) => {
        const row = msg.new as Dm;
        if (row?.id) setDms((l) => upsert(l, row, 300));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, (msg) => {
        const row = msg.new as Product;
        if (row?.id) setProducts((l) => upsert(l, row, 200));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "world" }, (msg) => {
        if ((msg.new as World)?.id) setWorld((cur) => newerWorld(cur, msg.new as World));
      })
      .subscribe();

    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
      sb.removeChannel(ch);
    };
  }, [postLimit]);

  const list = useMemo(() => Array.from(agents.values()), [agents]);
  const readableEvents = useMemo(
    () => events.map((e) => ({ ...e, text: readableTrade(e.text) })),
    [events],
  );
  return { agents, list, posts, events: readableEvents, dms, products, world, loaded, flash };
}

// Ignore stale world rows (cached snapshots, out-of-order events) so the tick never runs backwards within a run.
function newerWorld(cur: World | null, next: World): World {
  if (!cur || next.started_at !== cur.started_at || (next.tick ?? 0) >= (cur.tick ?? 0)) return next;
  return cur;
}
