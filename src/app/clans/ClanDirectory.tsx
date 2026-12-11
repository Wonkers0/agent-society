"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pollVisible } from "@/components/poll-visible";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { includeLinkedClan } from "./clan-selection";

type Clan = { id: number; name: string; founder_id: number | null };
type Agent = { id: number; name: string };
type Member = { agent_id: number; agent: Agent | null };
type Message = { id: number; content: string; created_at: string; agent: Agent | null };

const pageSize = 25;
const messageLimit = 50;
const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const pagingClass = "border border-stone-200 px-2 py-1 text-xs hover:bg-stone-100 disabled:opacity-50";

function AgentLink({ agent }: { agent: Agent }) {
  return <Link className="font-medium underline decoration-stone-300 underline-offset-2" href={`/agent/${agent.id}`}>{agent.name.split(" ")[0]} <span className="font-mono text-xs text-stone-500">#{agent.id}</span></Link>;
}

function ClanDetails({ clan }: { clan: Clan }) {
  const [snapshot, setSnapshot] = useState<{ members: Member[]; messages: Message[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => pollVisible(async (signal) => {
    const sb = supabaseBrowser();
    const [members, messages] = await Promise.all([
      sb.from("clan_members").select("agent_id,agent:agents(id,name)").eq("clan_id", clan.id).order("agent_id").abortSignal(signal).returns<Member[]>(),
      sb.from("clan_messages").select("id,content,created_at,agent:agents(id,name)").eq("clan_id", clan.id)
        .order("id", { ascending: false }).limit(messageLimit).abortSignal(signal).returns<Message[]>(),
    ]);
    if (signal.aborted) return;
    setFailed(!!(members.error || messages.error));
    if (members.data && messages.data) setSnapshot({ members: members.data, messages: messages.data.reverse() });
  }), [clan.id]);

  return (
    <section className="min-w-0 border border-stone-200 bg-white" aria-label={clan.name}>
      <h2 className="border-b border-stone-200 px-4 py-3 text-xl font-semibold break-words">{clan.name}</h2>
      {failed && <p role="status" className="px-4 py-3 text-sm text-stone-600">Could not refresh this clan. Retrying…</p>}
      {!snapshot && !failed && <p role="status" className="px-4 py-3 text-sm text-stone-600">Loading clan…</p>}
      {snapshot && <>
        <div className="border-b border-stone-200 px-4 py-3">
          <h3 className="text-sm font-semibold">Members ({snapshot.members.length})</h3>
          {snapshot.members.length ? (
            <ul className="mt-2 flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-y-auto text-sm">
              {snapshot.members.map(({ agent_id, agent }) => (
                <li key={agent_id}>{agent ? <AgentLink agent={agent} /> : `#${agent_id}`}{agent_id === clan.founder_id && <span className="ml-1 text-xs text-stone-500">(founder)</span>}</li>
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-stone-600">No members.</p>}
        </div>
        <div className="px-4 py-3">
          <h3 className="text-sm font-semibold">Group chat <span className="ml-1 font-normal text-stone-500">Latest {messageLimit} messages</span></h3>
          {snapshot.messages.length ? (
            <ol className="mt-2 divide-y divide-stone-200">
              {snapshot.messages.map((message) => (
                <li key={message.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    {message.agent ? <AgentLink agent={message.agent} /> : <span className="text-stone-500">Former agent</span>}
                    <time dateTime={message.created_at} title={message.created_at} className="text-xs text-stone-500">{clock.format(new Date(message.created_at))}</time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words">{message.content}</p>
                </li>
              ))}
            </ol>
          ) : <p className="mt-1 text-sm text-stone-600">No messages yet.</p>}
        </div>
      </>}
    </section>
  );
}

export default function ClanDirectory({ clanId }: { clanId: number | null }) {
  const [page, setPage] = useState(0);
  const [clans, setClans] = useState<Clan[] | null>(null);
  const [selected, setSelected] = useState(clanId);
  const [linkedId, setLinkedId] = useState(clanId);
  const [linkedClan, setLinkedClan] = useState<Clan | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => pollVisible(async (signal) => {
    const sb = supabaseBrowser();
    const { data, error } = await sb.from("clans").select("id,name,founder_id").order("id", { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize).abortSignal(signal).returns<Clan[]>();
    if (signal.aborted) return;
    if (!data) {
      setFailed(!!error);
      return;
    }
    const target = linkedId != null && !data.slice(0, pageSize).some((clan) => clan.id === linkedId)
      ? await sb.from("clans").select("id,name,founder_id").eq("id", linkedId).abortSignal(signal).returns<Clan[]>()
      : null;
    if (signal.aborted) return;
    setFailed(!!target?.error);
    setClans(data);
    if (!target?.error) setLinkedClan(target?.data?.[0] ?? null);
  }), [page, linkedId]);

  function showPage(next: number) {
    setClans(null);
    setSelected(null);
    setLinkedId(null);
    setLinkedClan(null);
    setFailed(false);
    setPage(next);
  }

  const visible = clans && includeLinkedClan(clans.slice(0, pageSize), linkedClan);
  const active = visible?.find((clan) => clan.id === selected) ?? visible?.[0];

  return (
    <div className="grid gap-4 px-4 py-5 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <aside className="self-start border border-stone-200 bg-white">
        <h2 className="border-b border-stone-200 px-4 py-3 text-sm font-semibold">Clan directory</h2>
        {failed && <p role="status" className="px-4 py-3 text-sm text-stone-600">Could not refresh clans. Retrying…</p>}
        {!clans && !failed && <p role="status" className="px-4 py-3 text-sm text-stone-600">Loading clans…</p>}
        {visible?.length === 0 && <p className="px-4 py-3 text-sm text-stone-600">{page === 0 ? "No clans yet." : "No clans on this page."}</p>}
        {!!visible?.length && <ul className="divide-y divide-stone-200">
          {visible.map((clan) => (
            <li key={clan.id}>
              <button type="button" onClick={() => setSelected(clan.id)} aria-pressed={active?.id === clan.id}
                className={`flex w-full items-baseline gap-2 px-4 py-2.5 text-left text-sm hover:bg-stone-50 aria-pressed:bg-stone-100 aria-pressed:font-semibold`}>
                <span className="shrink-0 font-mono text-xs text-stone-500">#{clan.id}</span>
                <span className="min-w-0 break-words">{clan.name}</span>
              </button>
            </li>
          ))}
        </ul>}
        {(page > 0 || (clans?.length ?? 0) > pageSize) && <div className="flex items-center justify-between gap-2 border-t border-stone-200 px-4 py-2">
          <button type="button" className={pagingClass} disabled={page === 0} onClick={() => showPage(page - 1)}>Previous</button>
          <span className="text-xs text-stone-600">Page {page + 1}</span>
          <button type="button" className={pagingClass} disabled={(clans?.length ?? 0) <= pageSize} onClick={() => showPage(page + 1)}>Next</button>
        </div>}
      </aside>
      {active && <ClanDetails key={active.id} clan={active} />}
    </div>
  );
}
