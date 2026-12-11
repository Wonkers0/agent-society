import { loadActivityCached, loadStatsCached } from "../load-stats";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const stats = await loadStatsCached();
    const activity = await loadActivityCached(stats.runStartedAt).catch(() => []);
    return Response.json({ ...stats, activity }, { headers });
  } catch {
    return Response.json({ error: "Stats unavailable" }, { status: 503, headers });
  }
}
