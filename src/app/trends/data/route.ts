import { loadStatsCached } from "../load-stats";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await loadStatsCached(), { headers });
  } catch {
    return Response.json({ error: "Stats unavailable" }, { status: 503, headers });
  }
}
