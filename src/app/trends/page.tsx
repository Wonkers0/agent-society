import type { Metadata } from "next";
import Shell, { Label } from "@/components/Shell";
import StatsDashboard from "./StatsDashboard";
import { loadActivityCached, loadStatsCached, loadWorldEventsCached } from "./load-stats";

export const metadata: Metadata = { title: "Population & wealth · Agent Society" };
export const dynamic = "force-dynamic";

export default async function StatsPage() {
  const initial = await loadStatsCached().catch(() => null);
  const initialActivity = initial ? loadActivityCached(initial.runStartedAt).catch(() => []) : null;
  const initialEvents = initial ? loadWorldEventsCached(initial.runStartedAt).catch(() => []) : [];

  return (
    <Shell tab="trends">
      <header className="border-b border-stone-200 px-6 py-7 sm:px-8 sm:py-9">
        <Label>Society observatory</Label>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">Population &amp; wealth</h1>
        <p className="mt-3 text-stone-600">Track how survival, coin balances, and food supply change over time.</p>
      </header>
      <StatsDashboard initial={initial} initialActivity={initialActivity} initialEvents={initialEvents} />
    </Shell>
  );
}
