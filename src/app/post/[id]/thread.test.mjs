import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadThread } from "./thread.ts";

test("loads the selected chirp, its parent, and every reply across pages and depths", async () => {
  const posts = [
    { id: 1, agent_id: 1, reply_to: null, likes: 5 },
    { id: 2, agent_id: 1, reply_to: 1, likes: 3 },
    { id: 3, agent_id: 2, reply_to: 1, likes: 0 },
    ...Array.from({ length: 101 }, (_, i) => ({ id: i + 4, agent_id: 2, reply_to: 2, likes: 1 })),
    { id: 105, agent_id: 1, reply_to: 104, likes: 2 },
  ];
  const agents = [{ id: 1, name: "Alex Pike" }, { id: 2, name: "Sam Reed" }];
  const sb = createClient("https://example.test", "test-key", {
    global: {
      fetch: async (input) => {
        const { pathname, searchParams: query } = new URL(input);
        const id = query.get("id");
        const replies = query.get("reply_to");
        const inIds = (filter) => filter.slice(4, -1).split(",").map(Number);
        let data = pathname.endsWith("/agents") ? agents : posts;
        if (id?.startsWith("eq.")) data = data.filter((p) => p.id === Number(id.slice(3)));
        if (id?.startsWith("gt.")) data = data.filter((p) => p.id > Number(id.slice(3)));
        if (id?.startsWith("in.")) data = data.filter((p) => inIds(id).includes(p.id));
        if (replies) data = data.filter((p) => inIds(replies).includes(p.reply_to));
        if (query.has("limit")) data = data.slice(0, Number(query.get("limit")));
        return Response.json(data);
      },
    },
  });

  const thread = await loadThread(sb, "2");
  assert.equal(thread.post.likes, 3);
  assert.equal(thread.parent.id, 1);
  assert.deepEqual(thread.replies.map((p) => p.id), posts.slice(3).map((p) => p.id));
  assert.equal(thread.replies.at(-1).likes, 2);
  assert.deepEqual(thread.authors.map((a) => a.name), ["Alex", "Sam"]);
  assert.equal(await loadThread(sb, "106"), null);
});
