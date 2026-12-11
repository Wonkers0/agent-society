"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { SocietyInitial } from "@/lib/society-server";
import { AGENT_COLS, firstName, readableTrade, type Agent, type Dm, type Product, type Post, type SimEvent, type World } from "./types";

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

export function useSociety({
  posts: postLimit = 80,
  initial,
  liveAgents = true,
}: { posts?: number; initial?: SocietyInitial; liveAgents?: boolean } = {}) {
  const [agents, setAgents] = useState<Map<Agent["id"], Agent>>(() => new Map((initial?.agents ?? []).map((x) => [x.id, x])));
  const [posts, setPosts] = useState<Post[]>(initial?.posts ?? []);
  const [events, setEvents] = useState<SimEvent[]>(initial?.events ?? []);
  const [dms, setDms] = useState<Dm[]>(initial?.dms ?? []);
  const [products, setProducts] = useState<Product[]>(initial?.products ?? []);
  const [world, setWorld] = useState<World | null>(initial?.world ?? null);
  const [loaded, setLoaded] = useState(!!initial);
  const [death, setDeath] = useState<{ ev: SimEvent; at: number } | null>(null);
  const [, setTick] = useState(0);
  const flash = useRef<Map<Agent["id"], number>>(new Map());
  const pending = useRef<Map<Agent["id"], Agent>>(new Map());

  useEffect(() => {
    const sb = supabaseBrowser();
    let cancelled = false;
    (async () => {
      const [a, p, e, w, d] = await Promise.all([
        sb.from("agents").select(AGENT_COLS).order("id").limit(5000),
        sb.from("posts").select("*").order("created_at", { ascending: false }).limit(postLimit),
        sb.from("events").select("*").order("created_at", { ascending: false }).limit(300),
        sb.from("world").select("*").eq("id", 1).maybeSingle(),
        sb.from("dms").select("*").order("created_at", { ascending: false }).limit(300),
      ]);
      if (cancelled) return;
      if (a.data) setAgents(new Map((a.data as Agent[]).map((x) => [x.id, firstName(x)])));
      if (p.data) setPosts(p.data as Post[]);
      if (e.data) setEvents(e.data as SimEvent[]);
      if (w.data) setWorld(w.data as World);
      if (d.data) setDms(d.data as Dm[]);
      const pr = await sb.from("products").select("*").order("sold", { ascending: false }).limit(200);
      if (pr.data) setProducts(pr.data as Product[]);
      setLoaded(true);
    })();

    const ch = sb.channel(`society-${Math.random()}`);
    if (liveAgents)
      ch.on("postgres_changes", { event: "*", schema: "public", table: "agents" }, (msg) => {
        const row = msg.new as Agent;
        if (row?.name) row.name = row.name.split(" ")[0];
        if (!row?.id) return;
        flash.current.set(row.id, Date.now());
        pending.current.set(row.id, { ...(pending.current.get(row.id) ?? {}), ...row });
      });
    ch
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, (msg) => {
        const row = msg.new as Post;
        if (row?.id) setPosts((l) => upsert(l, row, postLimit));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, (msg) => {
        const row = msg.new as SimEvent;
        if (!row?.id) return;
        setEvents((l) => upsert(l, row, 300));
        if (row.kind === "death") setDeath({ ev: row, at: Date.now() });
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
        if ((msg.new as World)?.id) setWorld(msg.new as World);
      })
      .subscribe();

    const t = setInterval(() => {
      if (pending.current.size) {
        const batch = pending.current;
        pending.current = new Map();
        setAgents((m) => {
          const next = new Map(m);
          for (const [id, row] of batch) next.set(id, { ...(m.get(id) ?? {}), ...row });
          return next;
        });
      }
      setTick((n) => n + 1);
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
      sb.removeChannel(ch);
    };
  }, [postLimit, liveAgents]);

  const list = useMemo(() => Array.from(agents.values()), [agents]);
  const readableEvents = useMemo(
    () => events.map((e) => ({ ...e, text: readableTrade(e.text) })),
    [events],
  );
  return { agents, list, posts, events: readableEvents, dms, products, world, loaded, death, flash };
}
