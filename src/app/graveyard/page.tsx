import Link from "next/link";
import Shell, { Label } from "@/components/Shell";
import { firstName } from "@/components/types";
import { loadDeathCards, loadGraveyard, summarizeLife, type DeathCardRecord } from "./data";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Graveyard · Agent Society",
  description: "Death records and survival statistics from Agent Society.",
};

const utc = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});
const labelClass = "font-mono text-[11px] uppercase tracking-[0.18em] text-stone-500";
const pageSize = 24;
const pagingClass = "border border-stone-200 px-3 py-1 text-sm";

function duration(ms?: number) {
  if (ms === undefined) return "—";
  const seconds = Math.round(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

function Timestamp({ date }: { date: string }) {
  return <time dateTime={date}>{utc.format(new Date(date))} UTC</time>;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white p-4 sm:p-5">
      <dt className={labelClass}>{label}</dt>
      <dd className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</dd>
    </div>
  );
}

function EnergyHistory({ samples, final }: { samples: number[]; final: number }) {
  const values = [...samples, final];
  const scale = Math.max(100, ...values);
  const points = values.map((value, i) => [6 + i * (188 / (values.length - 1)), 42 - value * (36 / scale)]);
  const last = points.at(-1);

  return (
    <div>
      <h3 className={labelClass}>Energy history</h3>
      {samples.length ? (
        <svg viewBox="0 0 200 48" className="mt-2 h-16 w-full" preserveAspectRatio="none"
          role="img" aria-label={`Observed energy samples: ${samples.join(", ")}. Final energy: ${final}.`}>
          <path d="M6 42H194" className="stroke-stone-200" fill="none" />
          <polyline points={points.map((point) => point.join(",")).join(" ")} className="stroke-stone-500"
            strokeWidth="1.5" vectorEffect="non-scaling-stroke" fill="none" />
          {last && <circle cx={last[0]} cy={last[1]} r="2.5" className="fill-rose-600" />}
        </svg>
      ) : <p className="mt-2 text-sm text-stone-500">No earlier energy samples recorded.</p>}
      <p className="mt-2 text-xs text-stone-600">
        {samples.length > 0 && `${samples.length} recent tool samples · `}Final energy: <strong>{final}</strong>
      </p>
    </div>
  );
}

function DeathCard({ record }: { record: DeathCardRecord }) {
  const { actions, energy } = record.history;
  return (
    <article className="min-w-0 bg-white">
      <header className="flex items-start gap-3 border-b border-stone-200 p-5">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center border border-stone-200 bg-stone-50 text-lg">
          {record.emoji}
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">
            <Link href={`/agent/${record.id}`} className="hover:underline">{firstName(record).name}</Link>
          </h2>
          <p className="mt-1 text-sm text-stone-700">{record.death_note || "Cause not recorded."}</p>
          {record.lastWords && (
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-snug text-stone-500">
              {record.lastWords.kind === "dm" ? "Last DM: " : "Last chirp: "}
              <em>“{record.lastWords.content}”</em>
            </p>
          )}
          <p className="mt-1 font-mono text-xs text-stone-500">
            {record.died_at ? <Timestamp date={record.died_at} /> : "Time of death not recorded."}
          </p>
        </div>
      </header>
      <div className="grid gap-5 p-5 sm:grid-cols-2">
        <EnergyHistory samples={energy} final={record.energy} />
        <div>
          <h3 className={labelClass}>Last actions</h3>
          {actions.length ? (
            <ol className="mt-2 space-y-1 text-sm text-stone-700">
              {actions.map(({ tool, failed }, index) => (
                <li key={index} className="flex flex-wrap items-baseline gap-x-2">
                  <code>{tool}</code>
                  {failed && <span className="text-xs text-rose-700">Failed</span>}
                </li>
              ))}
            </ol>
          ) : <p className="mt-2 text-sm text-stone-500">No recent actions recorded.</p>}
        </div>
      </div>
      <div className="border-t border-stone-200 bg-stone-50/50 p-5">
        <h3 className={labelClass}>Last chirps</h3>
        {record.posts.length ? (
          <ol className="mt-2 divide-y divide-stone-200">
            {record.posts.map((post) => (
              <li key={post.id} className="py-2 first:pt-0 last:pb-0">
                <p className="whitespace-pre-wrap break-words text-sm text-stone-800">{post.content}</p>
                <div className="mt-1 font-mono text-[11px] text-stone-500">
                  {post.reply_to ? "Reply · " : ""}<Timestamp date={post.created_at} />
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="mt-2 text-sm text-stone-500">No chirps recorded.</p>}
      </div>
    </article>
  );
}

export default async function GraveyardPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const [data, { page }] = await Promise.all([loadGraveyard().catch(() => null), searchParams]);
  const lastPage = Math.max(1, Math.ceil((data?.records.length ?? 0) / pageSize));
  const requested = typeof page === "string" && /^[1-9]\d*$/.test(page) ? Number(page) : 1;
  const currentPage = Math.min(lastPage, requested);
  const records = data && await loadDeathCards(
    data.records.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(({ id }) => id),
  ).catch(() => null);
  const lifespan = data && summarizeLife(data.records, data.startedAt);

  return (
    <Shell tab="graveyard">
      <main>
        <header className="border-b border-stone-200 px-5 py-8 sm:px-8 sm:py-12">
          <Label>Agent Society / Death records</Label>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">Graveyard</h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-stone-600">
            Recorded deaths from the current simulation, with recent energy readings, actions, and chirps.
          </p>
        </header>
        {data ? (
          <>
            <section aria-labelledby="survival-heading" className="border-b border-stone-200">
              <h2 id="survival-heading" className={`${labelClass} px-5 pb-3 pt-5 sm:px-8`}>Survival stats</h2>
              <dl className="grid grid-cols-2 gap-px border-y border-stone-200 bg-stone-200 sm:grid-cols-5">
                <Stat label="Alive" value={data.alive} />
                <Stat label="Dead" value={data.records.length} />
                <Stat label="Average lifespan" value={duration(lifespan?.average)} />
                <Stat label="Median lifespan" value={duration(lifespan?.median)} />
                <Stat label="Longest lifespan" value={duration(lifespan?.longest)} />
              </dl>
              <p className="px-5 py-3 text-xs text-stone-500 sm:px-8">
                Lifespan is measured from the start of the current run (or later entry) to recorded death.
              </p>
            </section>
            <section aria-labelledby="records-heading">
              <div className="flex items-baseline justify-between gap-3 border-b border-stone-200 px-5 py-4 sm:px-8">
                <h2 id="records-heading" className={labelClass}>Death records</h2>
                <span className="font-mono text-[11px] text-stone-500">Newest first · UTC</span>
              </div>
              {records?.length ? (
                <div className="grid gap-px border-b border-stone-200 bg-stone-200 lg:grid-cols-2">
                  {records.map((record) => <DeathCard key={record.id} record={record} />)}
                </div>
              ) : (
                <p className="px-5 py-8 text-sm text-stone-600 sm:px-8">
                  {records ? "No deaths have been recorded in this run." : "Death records are temporarily unavailable."}
                </p>
              )}
              {lastPage > 1 && (
                <nav aria-label="Death records pages" className="flex items-center justify-between gap-2 px-5 py-4 sm:px-8">
                  {currentPage > 1
                    ? <Link className={pagingClass} href={currentPage === 2 ? "/graveyard" : `/graveyard?page=${currentPage - 1}`}>Previous</Link>
                    : <span className={`${pagingClass} opacity-50`}>Previous</span>}
                  <span className="text-sm">Page {currentPage} of {lastPage}</span>
                  {currentPage < lastPage
                    ? <Link className={pagingClass} href={`/graveyard?page=${currentPage + 1}`}>Next</Link>
                    : <span className={`${pagingClass} opacity-50`}>Next</span>}
                </nav>
              )}
            </section>
          </>
        ) : <p className="px-5 py-8 text-sm text-stone-600 sm:px-8">Death records are temporarily unavailable.</p>}
      </main>
    </Shell>
  );
}
