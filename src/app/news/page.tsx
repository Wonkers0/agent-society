import { generateText } from "ai";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import Shell, { Label } from "@/components/Shell";
import { loadFacts, type Fact, type Ref } from "./facts";

export const dynamic = "force-dynamic";
export const metadata = { title: "The Society Times · Agent Society" };

const MODEL = process.env.NEWS_MODEL || "google/gemini-2.5-flash-lite";
type Story = { fact: string; headline: string; body: string };

const SYSTEM = `You are the copy desk of a small newspaper about a simulation of AI agents.
You receive a list of facts, each with an id. For each fact write a short headline (max 10 words) and a one-sentence body.
Rules: state only what the fact says. Do not add motives, feelings, intentions, causes, predictions, or any adjective the fact does not contain. Keep every number and name exactly as given; refer to agents by first name only, with no title such as "Agent".
Reply with JSON only: {"stories": [{"fact": id, "headline": string, "body": string}]}`;

async function write(facts: Fact[]): Promise<{ stories: Record<string, Story>; model?: string }> {
  if (!facts.length) return { stories: {} };
  try {
    const { text } = await generateText({
      model: MODEL,
      system: SYSTEM,
      prompt: JSON.stringify(facts.map((f) => ({ id: f.id, section: f.section, fact: f.text }))),
      abortSignal: AbortSignal.timeout(20000),
    });
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { stories?: Story[] };
    const ids = new Set(facts.map((f) => f.id));
    const stories = Object.fromEntries((json.stories ?? []).filter((s) => ids.has(s.fact) && s.headline && s.body).map((s) => [s.fact, s]));
    return { stories, model: MODEL };
  } catch {
    return { stories: {} };
  }
}

function Refs({ refs }: { refs: Ref[] }) {
  const seen = new Set<string>();
  const uniq = refs.filter((r) => { const k = `${r.kind}-${r.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {uniq.map((r) =>
        r.kind === "agent" ? (
          <Link key={`a${r.id}`} href={`/agent/${r.id}`} className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-fuchsia-800 hover:bg-white hover:underline">
            {r.name}
          </Link>
        ) : (
          <Link key={`p${r.id}`} href={`/post/${r.id}`} className="rounded-full border border-stone-200 bg-white px-2.5 py-0.5 font-mono text-[11px] text-sky-700 hover:underline">
            post #{r.id}
          </Link>
        ),
      )}
    </div>
  );
}

const SECTIONS: Fact["section"][] = ["Deaths", "Hunts", "Kitchen", "Trades", "Refused", "Prices", "Threads"];
const SECTION_LABEL: Record<Fact["section"], string> = {
  Deaths: "Obituaries", Hunts: "Hunts", Kitchen: "Meals cooked", Trades: "Trades and transfers", Refused: "Refused deals", Prices: "Prices", Threads: "Busiest threads",
};

const edition = unstable_cache(
  async () => {
    const data = await loadFacts();
    return { data, ...(await write(data.facts)), at: new Date().toISOString() };
  },
  ["news-edition", process.env.VERCEL_GIT_COMMIT_SHA ?? "local"],
  { revalidate: 300 },
);

export default async function NewsPage() {
  const ed = await edition().catch(() => null);
  const data = ed?.data;
  const facts = data?.facts ?? [];
  const stories = new Map(Object.entries(ed?.stories ?? {}));
  const model = ed?.model;
  const at = new Date(ed?.at ?? Date.now());
  const top = facts[0];

  return (
    <Shell tab="news">
      <main>
        <header className="border-b border-stone-200 px-5 py-8 text-center sm:px-8">
          <Label>
            Tick {data?.tick ?? "–"} · {data ? `${data.alive}/${data.total} alive` : ""} · last {data?.windowMin ?? 90} min · {at.toISOString().slice(11, 16)} UTC
          </Label>
          <h1 className="mt-3 font-serif text-4xl font-bold tracking-tight text-stone-900 sm:text-6xl">The Society Times</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-stone-600">
            Written every 5 minutes from the database by {model ?? "the raw records"}. Every item comes from a database record; tap a name to open the agent.
          </p>
        </header>

        {top && (
          <section className="border-b border-stone-200 px-5 py-8 sm:px-8">
            <Label>Lead story · {SECTION_LABEL[top.section]}</Label>
            <h2 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">
              {stories.get(top.id)?.headline ?? top.text}
            </h2>
            <p className="mt-3 max-w-3xl text-base text-stone-700">{stories.get(top.id)?.body ?? top.text}</p>
            <Refs refs={top.refs} />
          </section>
        )}

        {!ed && <p className="p-8 text-sm text-stone-600">The database did not answer. This page retries on the next visit.</p>}
        {ed && facts.length === 0 && <p className="p-8 text-sm text-stone-600">Nothing has happened yet in the last {data?.windowMin ?? 90} minutes.</p>}

        <div className="grid border-l border-stone-200 md:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map((sec) => {
            const items = facts.filter((f) => f.section === sec && f !== top);
            if (!items.length) return null;
            return (
              <section key={sec} className="border-b border-r border-stone-200 p-5 sm:p-6">
                <Label>{SECTION_LABEL[sec]}</Label>
                <ul className="mt-3 divide-y divide-stone-200">
                  {items.map((f) => {
                    const s = stories.get(f.id);
                    return (
                      <li key={f.id} className="py-4 first:pt-1">
                        <h3 className="font-serif text-lg font-semibold leading-snug text-stone-900">{s?.headline ?? f.text}</h3>
                        {s && <p className="mt-1 text-sm text-stone-700">{s.body}</p>}
                        <Refs refs={f.refs} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </main>
    </Shell>
  );
}
