"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import {
  advanceToast, createToastQueue, eventToast, soldOutToast, toastText, TOAST_INTERVAL_MS, type ToastEvent, type VisibleToast,
} from "./live-event-toast";
import { pollVisible } from "./poll-visible";
import type { Product } from "./types";

export default function LiveEventToasts() {
  const [visible, setVisible] = useState<VisibleToast | null>(null);

  useEffect(() => {
    const sb = supabaseBrowser();
    const queue = createToastQueue();
    const seen = new Set<string>();
    let seeded = false;
    const stopPolling = pollVisible(async (signal) => {
      const [e, p] = await Promise.all([
        sb.from("events").select("*").in("kind", ["death", "reject", "trade", "gift", "hunt", "cook"]).order("id", { ascending: false }).limit(40).abortSignal(signal),
        sb.from("products").select("*").eq("stock", 0).order("id", { ascending: false }).limit(50).abortSignal(signal),
      ]);
      if (signal.aborted || e.error || p.error) return;
      for (const row of [...(e.data as ToastEvent[])].reverse()) {
        const key = `e${row.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (seeded) queue.add(eventToast(row));
      }
      for (const row of p.data as Product[]) {
        const key = `p${row.id}-${row.sold}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (seeded) queue.add(soldOutToast(row, {}));
      }
      seeded = true;
    }, 5000);
    const timer = setInterval(() => {
      const batch = queue.take();
      const now = Date.now();
      setVisible((current) => advanceToast(current, batch, now));
    }, TOAST_INTERVAL_MS);

    return () => {
      clearInterval(timer);
      stopPolling();
    };
  }, []);

  return (
    <div className="flex h-9 items-center gap-2 border-b border-stone-200 px-4 sm:gap-3 sm:px-6">
      <span aria-hidden="true" className="shrink-0 border-r border-stone-200 pr-2 font-mono text-[10px] uppercase tracking-wider text-stone-500 sm:pr-3">
        Live events
      </span>
      <div role="log" aria-label="Live town events" className="min-w-0 flex-1">
        {visible && (
          <Link
            key={visible.toast.key}
            href={`/agent/${visible.toast.agentId}`}
            className="flex max-w-full items-center gap-2 text-xs font-medium text-stone-900 hover:text-fuchsia-800 focus-visible:outline-2 focus-visible:outline-fuchsia-700 sm:w-fit sm:text-sm"
          >
            <span className="hidden shrink-0 font-mono text-[10px] uppercase tracking-wider text-fuchsia-800 sm:inline">{visible.toast.kind}</span>
            <span className="truncate">{toastText(visible)}</span>
            <span aria-hidden="true" className="shrink-0 text-fuchsia-800">↗</span>
          </Link>
        )}
      </div>
    </div>
  );
}
