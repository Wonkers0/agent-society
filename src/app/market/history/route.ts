import { loadMarketHistory } from "../load-market";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await loadMarketHistory(), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" },
    });
  } catch {
    return new Response("Market history unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
