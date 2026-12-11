import { PAGE_SIZE, readPages } from "@/app/replay/readPages";
import type { ReplayEvent } from "@/app/replay/timeline";
import { parseWindow, replayDb, windowResponse } from "../window";

export const dynamic = "force-dynamic";

// Events recorded in (from, to].
export async function GET(req: Request) {
  const window = parseWindow(req);
  if (!window) return new Response("Bad window", { status: 400 });
  const db = replayDb();
  const from = new Date(window.from).toISOString();
  const to = new Date(window.to).toISOString();
  const events: ReplayEvent[] = [];
  try {
    await readPages(
      (after) => db.from("events").select("id,kind,text,created_at")
        .gt("created_at", from).lte("created_at", to).gt("id", after).order("id").limit(PAGE_SIZE),
      ({ id, kind, text, created_at }) => events.push({ id, kind, text, at: Date.parse(created_at) }),
    );
  } catch (error) {
    return new Response((error as Error).message, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  events.sort((a, b) => a.at - b.at || a.id - b.id);
  return windowResponse({ events }, window.to);
}
