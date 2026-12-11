import { createClient } from "@supabase/supabase-js";

export const MAX_WINDOW_MS = 60_000;

export function replayDb() {
  const signal = AbortSignal.timeout(8000);
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal }) },
  });
}

export function parseWindow(req: Request) {
  const params = new URL(req.url).searchParams;
  const from = Number(params.get("from"));
  const to = Number(params.get("to"));
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to < from || to - from > MAX_WINDOW_MS || to > Date.now() + 5_000) return null;
  return { from, to };
}

// Windows that ended a while ago never change, so the CDN keeps them; recent ones are shared for a few seconds.
export function windowResponse(body: unknown, to: number) {
  const settled = to < Date.now() - 30_000;
  return Response.json(body, {
    headers: {
      "Cache-Control": settled
        ? "public, max-age=3600, s-maxage=31536000, immutable"
        : "public, max-age=0, s-maxage=5, stale-while-revalidate=30",
    },
  });
}
