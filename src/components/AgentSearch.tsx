"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { firstName, type Agent } from "./types";

type SearchAgent = Pick<Agent, "id" | "name" | "emoji">;

export default function AgentSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const fetching = useRef(false);
  const [agents, setAgents] = useState<SearchAgent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const open = useCallback(async () => {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    setQuery("");
    setIndex(0);
    panel.showModal();
    input.current?.focus();

    if (agents || fetching.current) return;
    fetching.current = true;
    setFailed(false);
    try {
      const { data, error } = await supabaseBrowser()
        .from("agents").select("id,name,emoji").order("id").limit(1000);
      if (error) throw error;
      setAgents(data.map(firstName));
    } catch {
      setFailed(true);
    } finally {
      fetching.current = false;
    }
  }, [agents]);

  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      void open();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [open]);

  const term = query.trim().toLowerCase();
  const idTerm = term.replace(/^#/, "");
  const matches = (agents ?? [])
    .filter(({ id, name }) => name.toLowerCase().includes(term) || (idTerm && String(id).startsWith(idTerm)))
    .sort((a, b) => Number(String(b.id) === idTerm) - Number(String(a.id) === idTerm));

  function jump(agent: SearchAgent) {
    dialog.current?.close();
    router.push(`/agent/${encodeURIComponent(agent.id)}`);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !matches.length) return;
    if (event.key === "Enter") {
      event.preventDefault();
      jump(matches[index]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      const next = (index + offset + matches.length) % matches.length;
      setIndex(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Search agents"
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={open}
        className="flex cursor-pointer items-center gap-2 border-l border-stone-200 px-3 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 sm:px-4"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden border border-stone-200 px-1 font-mono text-[11px] lg:inline">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="agent-search-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="fixed inset-x-0 top-[12vh] mx-auto w-[calc(100%-2rem)] max-w-lg border border-stone-300 bg-white text-stone-900 shadow-xl backdrop:bg-stone-950/35"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <h2 id="agent-search-title" className="font-mono text-xs font-medium uppercase tracking-widest text-stone-600">Search agents</h2>
          <button type="button" onClick={() => dialog.current?.close()} className="cursor-pointer border border-stone-200 px-2 py-1 text-xs text-stone-600 hover:bg-stone-100">
            Close
          </button>
        </div>
        <input
          ref={input}
          role="combobox"
          aria-label="Agent name or ID"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0}
          aria-controls="agent-search-results"
          aria-activedescendant={matches[index] ? `agent-search-option-${matches[index].id}` : undefined}
          placeholder="Name or ID"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
            if (list.current) list.current.scrollTop = 0;
          }}
          onKeyDown={navigate}
          className="w-full border-b border-stone-200 px-4 py-3 text-base outline-none focus:border-stone-500"
        />
        {!matches.length && (
          <p role="status" className="px-4 py-4 text-sm text-stone-600">
            {failed ? "Couldn’t load agents. Close and reopen search to retry." : agents ? "No agents found." : "Loading agents…"}
          </p>
        )}
        <ul ref={list} id="agent-search-results" role="listbox" aria-label="Matching agents" className="max-h-[45dvh] divide-y divide-stone-100 overflow-y-auto">
          {matches.map((agent, position) => (
            <li key={agent.id} role="presentation">
              <button
                type="button"
                role="option"
                tabIndex={-1}
                id={`agent-search-option-${agent.id}`}
                aria-selected={position === index}
                onClick={() => jump(agent)}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm hover:bg-stone-100 aria-selected:bg-stone-100"
              >
                {agent.emoji && <span aria-hidden="true">{agent.emoji}</span>}
                <span className="font-medium">{agent.name}</span>
                <span className="ml-auto font-mono text-xs text-stone-500">#{agent.id}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="border-t border-stone-200 px-4 py-2 font-mono text-[11px] text-stone-500">
          ↑ ↓ Select · Enter Open · Esc Close
        </p>
      </dialog>
    </>
  );
}
