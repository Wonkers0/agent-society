import assert from "node:assert/strict";
import test from "node:test";
import { disambiguateNames } from "../src/components/happening-now-names.ts";

test("hunt labels distinguish different joiners with the same name without hiding either", () => {
  const imani = { id: 78, name: "Imani", handle: "imani78" };
  const labels = disambiguateNames([
    imani,
    { ...imani, id: "78" },
    { id: 75, name: "Sana", handle: "sana75" },
    { id: 182, name: "Kenji", handle: "kenji182" },
    { id: 341, name: "Elske", handle: "elske341" },
    { id: 860, name: "Sana", handle: "sana860" },
  ]);
  assert.deepEqual([...labels.values()], ["Imani", "Sana (@sana75)", "Kenji", "Elske", "Sana (@sana860)"]);
});
