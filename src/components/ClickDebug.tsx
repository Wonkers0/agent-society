"use client";

import { useEffect, useState } from "react";

// With ?debug in the URL, lists the last pointer events the page received: what they hit and how long the main thread made them wait.
export default function ClickDebug() {
  const [log, setLog] = useState<string[] | null>(null);
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("debug")) return;
    setLog([]);
    const describe = (el: EventTarget | null) => {
      if (!(el instanceof Element)) return String(el);
      const text = (el.textContent ?? "").trim().slice(0, 24);
      return `${el.tagName.toLowerCase()}${el.closest("a") ? " in <a " + el.closest("a")!.getAttribute("href") + ">" : ""} "${text}"`;
    };
    const record = (e: Event) => {
      const p = e as PointerEvent;
      const wait = Math.round(performance.now() - e.timeStamp);
      const line = `${new Date().toISOString().slice(14, 23)} ${e.type}${p.pointerType ? "/" + p.pointerType : ""} waited ${wait}ms at ${Math.round(p.clientX)},${Math.round(p.clientY)} → ${describe(e.target)}`;
      setLog((l) => [line, ...(l ?? [])].slice(0, 8));
    };
    const types = ["pointerdown", "pointerup", "click"];
    for (const t of types) document.addEventListener(t, record, { capture: true });
    return () => { for (const t of types) document.removeEventListener(t, record, { capture: true }); };
  }, []);
  if (!log) return null;
  return (
    <pre className="pointer-events-none fixed bottom-2 left-2 z-50 max-w-[90vw] whitespace-pre-wrap bg-black/80 p-2 font-mono text-[11px] leading-tight text-lime-300">
      {log.length ? log.join("\n") : "debug: waiting for clicks"}
    </pre>
  );
}
