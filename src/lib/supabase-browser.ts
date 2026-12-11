import { createClient, SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

const REST_PATH = "/rest/v1/";

// Table reads go through /api/rest (CDN-cached for a few seconds) instead of hitting Supabase once per viewer.
function cachedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const url = new URL(raw);
  const table = url.pathname.startsWith(REST_PATH) ? url.pathname.slice(REST_PATH.length) : "";
  if (!/^[a-z_]+$/.test(table) || (method !== "GET" && method !== "HEAD")) return fetch(input, init);
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const params = url.searchParams;
  const accept = headers.get("Accept");
  if (accept && accept !== "application/json" && accept !== "*/*") params.set("_accept", accept);
  const prefer = headers.get("Prefer");
  if (prefer) params.set("_prefer", prefer);
  if (method === "HEAD") params.set("_head", "1");
  params.sort();
  return fetch(`/api/rest/${table}?${params}`, { signal: init?.signal ?? undefined });
}

export function supabaseBrowser() {
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { fetch: cachedFetch } },
    );
  }
  return client;
}
