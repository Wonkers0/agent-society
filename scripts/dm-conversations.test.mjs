import assert from "node:assert/strict";
import test from "node:test";
import { getDmConversations } from "../src/components/dm-conversations.ts";

test("new DMs reorder the sidebar without replacing the open counterpart", () => {
  const maeve = { id: 1, from_id: 1, to_id: 2 };
  const mariam = { id: 2, from_id: 3, to_id: 1 };
  const initial = getDmConversations([maeve], "1", null);
  assert.equal(initial.activePeer, "2");

  const refreshed = getDmConversations([mariam, maeve], "1", initial.activePeer);
  assert.deepEqual([...refreshed.convos.keys()], ["3", "2"]);
  assert.equal(refreshed.activePeer, "2");
  assert.deepEqual(refreshed.convos.get(refreshed.activePeer), [maeve]);

  const picked = getDmConversations([mariam, maeve], "1", "3");
  assert.equal(picked.activePeer, "3");
  assert.deepEqual(picked.convos.get(picked.activePeer), [mariam]);
});
