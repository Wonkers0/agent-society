import { unstable_cache } from "next/cache";
import Shell, { Label } from "@/components/Shell";
import { loadEvents } from "./loadEvents";
import { loadReplay } from "./loadReplay";
import ReplayTimeline from "./ReplayTimeline";
import { eventWindowBounds } from "./timeline";

export const dynamic = "force-dynamic";
export const metadata = { title: "Replay · Agent Society" };

const loadInitialEvents = unstable_cache(
  loadEvents, ["replay-first-window", process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"], { revalidate: 30 },
);

export default async function ReplayPage() {
  const replay = await loadReplay().catch((error) => {
    console.error("Could not load the society replay:", error);
    return null;
  });
  const initialEvents = replay ? await loadInitialEvents(...eventWindowBounds(replay, 0)).catch(() => null) : null;

  return (
    <Shell tab="replay">
      <header className="border-b border-stone-200 bg-white p-6 sm:p-8">
        <Label>Agent Society / Timeline</Label>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">Society replay</h1>
        <p className="mt-2 text-sm text-stone-600">Scrub from the start of this run to see who was alive and what happened.</p>
      </header>
      {replay ? <ReplayTimeline key={replay.start} replay={replay} initialEvents={initialEvents} /> : (
        <p className="p-6 text-sm text-stone-600" role="status">Replay data is unavailable. Reload the page to try again.</p>
      )}
    </Shell>
  );
}
