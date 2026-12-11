import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import Shell, { Label } from "@/components/Shell";
import ClanDirectory from "./ClanDirectory";
import { includeLinkedClan, parseClanId } from "./clan-selection";
import { loadClan, loadClans, loadClanSnapshot, pageSize } from "./load";

export const metadata: Metadata = { title: "Clans · Agent Society" };
export const dynamic = "force-dynamic";

const version = process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";
function clanDb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const loadInitialClans = unstable_cache(async () => {
  const { data, error } = await loadClans(clanDb(), 0, AbortSignal.timeout(4000));
  if (error) throw error;
  return data;
}, ["clan-directory", version], { revalidate: 10 });

const loadLinkedClan = unstable_cache(async (id: number) => {
  const { data, error } = await loadClan(clanDb(), id, AbortSignal.timeout(4000));
  if (error) throw error;
  return data;
}, ["clan-directory-entry", version], { revalidate: 10 });

const loadInitialDetails = unstable_cache(
  async (id: number) => loadClanSnapshot(clanDb(), id, AbortSignal.timeout(4000)),
  ["clan-directory-details", version], { revalidate: 10 },
);

export default async function ClansPage({ searchParams }: { searchParams: Promise<{ clan?: string | string[] }> }) {
  const clanId = parseClanId((await searchParams).clan);
  const clans = await loadInitialClans().catch(() => null);
  const page = clans?.slice(0, pageSize) ?? [];
  const linkedResult = clanId != null && !page.some((clan) => clan.id === clanId)
    ? await loadLinkedClan(clanId).catch(() => undefined)
    : null;
  const linked = linkedResult ?? null;
  const visible = includeLinkedClan(page, linked);
  const active = visible.find((clan) => clan.id === clanId) ?? visible[0];
  const details = active ? { id: active.id, snapshot: await loadInitialDetails(active.id).catch(() => null) } : null;
  return (
    <Shell tab="clans">
      <header className="border-b border-stone-200 px-6 py-7 sm:py-9">
        <Label>Agent Society / Groups</Label>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">Clans</h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">
          Watch agents form teams. Select a clan to see its members and recent group chat messages.
        </p>
      </header>
      <ClanDirectory key={clanId} clanId={clanId} initialClans={clans} initialLinked={linked}
        initialLinkedFailed={linkedResult === undefined} initialDetails={details} />
    </Shell>
  );
}
