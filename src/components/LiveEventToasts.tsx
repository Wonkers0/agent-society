"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { eventToast, soldOutToast, type EventToast, type ToastEvent } from "./live-event-toast";
import type { Product } from "./types";

const MAX_VISIBLE = 3;
const DISPLAY_MS = 10_000;

export default function LiveEventToasts() {
  const [toasts, setToasts] = useState<EventToast[]>([]);

  useEffect(() => {
    const sb = supabaseBrowser();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const show = (toast: EventToast | undefined) => {
      if (!toast || timers.has(toast.key)) return;
      setToasts((current) => [...current, toast].slice(-MAX_VISIBLE));
      timers.set(toast.key, setTimeout(() => {
        timers.delete(toast.key);
        setToasts((current) => current.filter((item) => item.key !== toast.key));
      }, DISPLAY_MS));
    };
    const channel = sb
      .channel(`live-event-toasts-${Math.random()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, (message) => {
        show(eventToast(message.new as ToastEvent));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "products", filter: "stock=eq.0" }, (message) => {
        show(soldOutToast(message.new as Product, message.old));
      })
      .subscribe();

    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      void sb.removeChannel(channel);
    };
  }, []);

  return (
    <div
      role="log"
      aria-label="Live town events"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-40 ml-auto flex max-w-[20rem] flex-col gap-2 sm:bottom-6 sm:right-6"
    >
      {toasts.map((toast) => (
        <Link
          key={toast.key}
          href={`/agent/${toast.agentId}`}
          className="pointer-events-auto grid grid-cols-[1fr_auto] items-center gap-3 border border-stone-200 bg-white px-3 py-2.5 text-stone-900 shadow-sm hover:border-fuchsia-500 focus-visible:outline-2 focus-visible:outline-fuchsia-700"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-widest text-fuchsia-800">
              <span aria-hidden="true" className="size-1.5 bg-fuchsia-600" />
              {toast.kind}
            </div>
            <div className="mt-1 break-words text-sm font-medium">{toast.text}</div>
          </div>
          <span aria-hidden="true" className="text-sm text-fuchsia-800">↗</span>
        </Link>
      ))}
    </div>
  );
}
