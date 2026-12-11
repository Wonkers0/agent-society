import Shell, { Label } from "@/components/Shell";
import { loadReplay } from "./loadReplay";
import ReplayTimeline from "./ReplayTimeline";

// Rendered at most once per 30s and served from the CDN: the loader scans the whole run (too big for the data cache).
export const revalidate = 30;
export const metadata = { title: "Replay · Agent Society" };

export default async function ReplayPage() {
  const replay = await loadReplay().catch((error) => {
    console.error("Could not load the society replay:", error);
    return null;
  });

  return (
    <Shell tab="replay">
      <header className="border-b border-stone-200 bg-white p-6 sm:p-8">
        <Label>Agent Society / Timeline</Label>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">Society replay</h1>
        <p className="mt-2 text-sm text-stone-600">Scrub from the start of this run to see who was alive and what happened.</p>
      </header>
      {replay ? <ReplayTimeline replay={replay} /> : (
        <p className="p-6 text-sm text-stone-600" role="status">Replay data is unavailable. Reload the page to try again.</p>
      )}
    </Shell>
  );
}
