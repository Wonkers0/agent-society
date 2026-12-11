import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "./route.ts";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";

test("returns the public agent directory from the existing Supabase table", async (t) => {
  const agents = [{ id: 24, name: "Joaquin", emoji: "🦊" }];
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(agents));

  const response = await GET();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), agents);
  assert.equal(fetch.mock.callCount(), 1);
  const url = new URL(fetch.mock.calls[0].arguments[0]);
  assert.equal(url.pathname, "/rest/v1/agents");
  assert.equal(url.searchParams.get("select"), "id,name,emoji");
  assert.equal(url.searchParams.get("order"), "id.asc");
});

test("returns an error without leaking the upstream response", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ message: "upstream detail" }, { status: 403 }));

  const response = await GET();
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Agent search unavailable" });
});
