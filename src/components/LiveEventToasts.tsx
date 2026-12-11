"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import {
  advanceToast, createToastQueue, eventToast, soldOutToast, toastText, TOAST_INTERVAL_MS, type ToastEvent, type VisibleToast,
} from "./live-event-toast";
import type { Product } from "./types";

export default function LiveEventToasts() {
  const [visible, setVisible] = useState<VisibleToast | null>(null);

  useEffect(() => {
    const sb = supabaseBrowser();
    const queue = createToastQueue();
    const channel = sb
      .channel(`live-event-toasts-${Math.random()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events", filter: "kind=in.(death,reject,trade,gift,hunt,cook)" }, (message) => {
        queue.add(eventToast(message.new as ToastEvent));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "products", filter: "stock=eq.0" }, (message) => {
        queue.add(soldOutToast(message.new as Product, message.old));
      })
      .subscribe();
    const timer = setInterval(() => {
      const batch = queue.take();
      const now = Date.now();
      setVisible((current) => advanceToast(current, batch, now));
    }, TOAST_INTERVAL_MS);

    return () => {
      clearInterval(timer);
      void sb.removeChannel(channel);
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
