import { loadTour } from "../data";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await loadTour());
  } catch {
    return new Response("Tour data unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
