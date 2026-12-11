import { loadActivityCached, loadStatsCached, loadWorldEventsCached } from "../load-stats";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const stats = await loadStatsCached();
    const [activity, events] = await Promise.all([
      loadActivityCached(stats.runStartedAt).catch(() => []),
      loadWorldEventsCached(stats.runStartedAt).catch(() => []),
    ]);
    return Response.json({ ...stats, activity, events }, { headers });
  } catch {
    return Response.json({ error: "Stats unavailable" }, { status: 503, headers });
  }
}
