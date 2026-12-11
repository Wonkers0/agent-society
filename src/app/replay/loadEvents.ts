import { replayDb } from "@/app/api/replay/window";
import { PAGE_SIZE, readPages } from "./readPages";
import type { ReplayEvent } from "./timeline";

export async function loadEvents(from: number, to: number) {
  const db = replayDb();
  const afterTime = new Date(from).toISOString();
  const throughTime = new Date(to).toISOString();
  const events: ReplayEvent[] = [];
  await readPages(
    (after) => db.from("events").select("id,kind,text,created_at")
      .gt("created_at", afterTime).lte("created_at", throughTime).gt("id", after).order("id").limit(PAGE_SIZE),
    ({ id, kind, text, created_at }) => events.push({ id, kind, text, at: Date.parse(created_at) }),
  );
  return events.sort((a, b) => a.at - b.at || a.id - b.id);
}
