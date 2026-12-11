import assert from "node:assert/strict";
import test from "node:test";
import { CLAN_TOOLS, RULES } from "./prompt.ts";

test("each clan tool has one neutral line in the system prompt", () => {
  assert.deepEqual(Object.keys(CLAN_TOOLS), [
    "create_clan", "join_clan", "leave_clan", "post_clan_message", "read_clan_chat", "read_clans",
  ]);
  for (const [name, { description }] of Object.entries(CLAN_TOOLS)) {
    assert.deepEqual(RULES.split("\n").filter((line) => line.includes(name)), [`- ${name}: ${description}`]);
  }
});
