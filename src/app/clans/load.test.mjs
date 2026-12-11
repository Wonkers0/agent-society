import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadClan, loadClans, pageSize } from "./load.ts";

test("directory requests one ranked page and fetches a linked clan with the same counts", async (t) => {
  const clan = { id: 2, name: "River Team", founder_id: 1, member_count: 5, message_count: 3 };
  const fetch = t.mock.fn(async () => Response.json([clan]));
  const db = createClient("https://example.test", "test-key", { global: { fetch } });
  const signal = new AbortController().signal;

  assert.deepEqual((await loadClans(db, 1, signal)).data, [clan]);
  assert.deepEqual((await loadClan(db, 2, signal)).data, clan);
  assert.equal(fetch.mock.callCount(), 2);
  const [page, linked] = fetch.mock.calls.map(({ arguments: [url] }) => new URL(url));
  for (const request of [page, linked]) {
    assert.equal(request.pathname, "/rest/v1/clan_directory");
    assert.equal(request.searchParams.get("select"), "id,name,founder_id,member_count,message_count");
  }
  assert.equal(page.searchParams.get("order"), "member_count.desc,last_message_at.desc.nullslast,id.asc");
  assert.equal(page.searchParams.get("offset"), String(pageSize));
  assert.equal(page.searchParams.get("limit"), String(pageSize + 1));
  assert.equal(linked.searchParams.get("id"), "eq.2");
});
