"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

const listeners = new Set<(n: number) => void>();
let timer: ReturnType<typeof setInterval> | null = null;

async function poll() {
  if (document.hidden) return;
  const { count } = await supabaseBrowser().from("agents").select("id", { count: "exact", head: true });
  if (count) listeners.forEach((f) => f(count));
}

// Total agent count, refreshed every 10s so copy follows the engine as it adds or removes agents.
export default function LiveCount({ initial, fallback = "" }: { initial: number | null; fallback?: string }) {
  const [n, setN] = useState(initial);
  useEffect(() => {
    listeners.add(setN);
    if (!timer) {
      poll();
      timer = setInterval(poll, 10000);
    }
    return () => {
      listeners.delete(setN);
      if (!listeners.size && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  return <>{n ? n.toLocaleString("en-US") : fallback}</>;
}
