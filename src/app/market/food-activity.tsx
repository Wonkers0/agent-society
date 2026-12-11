import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import { firstName } from "@/components/types";
import { foodRecord, ingredients, type FoodEvent } from "./food-records";

type Hunt = {
  id: number;
  opener: number;
  status: "open" | "succeeded" | "failed";
  created_at: string;
  hunt_members: { agent_id: number }[];
};
type RecordRow = NonNullable<ReturnType<typeof foodRecord>>;
const limit = 8;
const eventColumns = "id,agent_id,target_id,text,created_at";
const timestamp = new Intl.DateTimeFormat("en-GB", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC",
});

function Time({ at }: { at: string }) {
  return <time dateTime={at} className="mt-1 block font-mono text-[11px] text-stone-500">{timestamp.format(new Date(at))}</time>;
}

function Panel({ title, rows, empty, children }: {
  title: string; rows: unknown[] | null; empty: string; children: React.ReactNode;
}) {
  return (
    <section className="border border-stone-200 bg-white">
      <h3 className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold">{title}</h3>
      {rows?.length ? <ul className="divide-y divide-stone-200">{children}</ul> : (
        <p className="px-4 py-3 text-sm text-stone-600">{rows === null ? "Records unavailable." : empty}</p>
      )}
    </section>
  );
}

export default async function FoodActivity() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [huntResult, cookResult, giftResult, tradeResult] = await Promise.all([
    db.from("hunts").select("id,opener,status,created_at,hunt_members(agent_id)")
      .order("id", { ascending: false }).limit(limit).returns<Hunt[]>(),
    db.from("events").select(eventColumns).eq("kind", "cook")
      .order("id", { ascending: false }).limit(limit).returns<FoodEvent[]>(),
    db.from("events").select(`${eventColumns},data`).eq("kind", "gift").in("data->>item", ingredients)
      .order("id", { ascending: false }).limit(limit).returns<FoodEvent[]>(),
    db.from("events").select(`${eventColumns},data`).eq("kind", "trade").not("data->>offer_id", "is", null)
      .order("id", { ascending: false }).limit(limit).returns<FoodEvent[]>(),
  ]);
  const hunts = huntResult.data;
  const sections = [
    { title: "Meals cooked", empty: "No meals recorded.", rows: cookResult.data?.map((event) => foodRecord("cook", event)) ?? null },
    { title: "Ingredient transfers", empty: "No ingredient transfers recorded.", rows: giftResult.data?.map((event) => foodRecord("gift", event)) ?? null },
    { title: "Settled trades", empty: "No settled named offers recorded.", rows: tradeResult.data?.map((event) => foodRecord("trade", event)) ?? null },
  ].map(({ rows, ...section }) => ({ ...section, rows: rows?.filter((row): row is RecordRow => row !== null) ?? null }));
  const ids = [...new Set([
    ...(hunts ?? []).flatMap((hunt) => [hunt.opener, ...hunt.hunt_members.map((member) => member.agent_id)]),
    ...sections.flatMap(({ rows }) => (rows ?? []).flatMap(({ from, to }) => [from, to])),
  ].filter((id): id is number => id !== null))];
  const { data: agents } = ids.length ? await db.from("agents").select("id,name").in("id", ids) : { data: [] };
  const names = new Map((agents ?? []).map((agent) => [agent.id, firstName(agent).name]));
  const profile = (id: number | null) => id === null ? "Unknown agent" : (
    <Link href={`/agent/${id}`} prefetch={false} className="font-medium text-fuchsia-800 hover:underline">{names.get(id) ?? `Agent #${id}`}</Link>
  );

  return (
    <section id="food-activity" aria-labelledby="food-activity-heading" className="mt-8 scroll-mt-28">
      <h2 id="food-activity-heading" className="text-lg font-semibold tracking-tight">Food and trade activity</h2>
      <p className="mb-3 mt-1 text-xs text-stone-600">Latest {limit} per section · All times UTC</p>
      <div className="grid items-start gap-3 md:grid-cols-2">
        <Panel title="Group hunts" rows={hunts} empty="No group hunts recorded.">
          {hunts?.map((hunt) => (
            <li key={hunt.id} className="px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Hunt #{hunt.id}</span>
                <span className={`rounded px-1.5 py-0.5 text-xs ${{ open: "bg-stone-100 text-stone-700", succeeded: "bg-emerald-100 text-emerald-900", failed: "bg-rose-100 text-rose-900" }[hunt.status]}`}>
                  {{ open: "Open", succeeded: "Succeeded", failed: "Failed" }[hunt.status]}
                </span>
                <span className="text-stone-600">{hunt.hunt_members.length} joined</span>
              </div>
              <p className="mt-1">Opened by {profile(hunt.opener)}</p>
              <div className="flex flex-wrap gap-x-2 text-xs">
                {hunt.hunt_members.filter(({ agent_id }) => agent_id !== hunt.opener).map(({ agent_id }) => (
                  <span key={agent_id}>{profile(agent_id)}</span>
                ))}
              </div>
              <Time at={hunt.created_at} />
            </li>
          ))}
        </Panel>
        {sections.map(({ title, empty, rows }) => (
          <Panel key={title} title={title} rows={rows} empty={empty}>
            {rows?.map(({ id, from, to, detail, at }) => (
              <li key={id} className="px-4 py-3 text-sm">
                {profile(from)}{to !== null && <> <span className="text-stone-500">→</span> {profile(to)}</>}
                <p className="mt-1 text-stone-700">{detail}</p>
                <Time at={at} />
              </li>
            ))}
          </Panel>
        ))}
      </div>
    </section>
  );
}
