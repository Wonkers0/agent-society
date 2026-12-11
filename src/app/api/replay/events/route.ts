import { loadEvents } from "@/app/replay/loadEvents";
import { parseWindow, windowResponse } from "../window";

export const dynamic = "force-dynamic";

// Events recorded in (from, to].
export async function GET(req: Request) {
  const window = parseWindow(req);
  if (!window) return new Response("Bad window", { status: 400 });
  try {
    return windowResponse({ events: await loadEvents(window.from, window.to) }, window.to);
  } catch (error) {
    return new Response((error as Error).message, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
