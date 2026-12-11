export const dynamic = "force-dynamic";

const TABLE = /^[a-z_]+$/;

// Read-only, CDN-cached proxy for the browser's PostgREST reads, so every viewer polling the same query shares one database hit.
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (path.length !== 1 || !TABLE.test(path[0])) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const accept = url.searchParams.get("_accept");
  const prefer = url.searchParams.get("_prefer");
  const head = url.searchParams.get("_head") === "1";
  for (const k of ["_accept", "_prefer", "_head"]) url.searchParams.delete(k);
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const upstream = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path[0]}?${url.searchParams}`, {
    method: head ? "HEAD" : "GET",
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...(accept && { Accept: accept }), ...(prefer && { Prefer: prefer }) },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const headers = new Headers({
    "Cache-Control": upstream.ok ? "public, max-age=0, s-maxage=4, stale-while-revalidate=30" : "no-store",
  });
  for (const h of ["content-type", "content-range"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(head ? null : upstream.body, { status: upstream.status, headers });
}
