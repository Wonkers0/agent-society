import { supabaseBrowser } from "@/lib/supabase-browser";
import { aggregate, huntInteractions, type Graph, type Hunt, type Interaction } from "./graph";

export const interactionLimit = 500;
export const huntLimit = 100;
const ingredients = ["grain", "fish", "fruit"];
type Reply = { agent_id: number; parent: { agent_id: number } | null };

export async function loadNetwork(signal: AbortSignal): Promise<Graph> {
  const db = supabaseBrowser();
  const recentEvents = (kind: "trade" | "gift" | "purchase") =>
    db.from("events").select("agent_id,target_id").eq("kind", kind)
      .not("agent_id", "is", null).not("target_id", "is", null).order("id", { ascending: false })
      .limit(interactionLimit).abortSignal(signal);

  const [total, dms, replies, offers, hunts, trades, gifts, ingredientGifts, purchases] = await Promise.all([
    db.from("agents").select("id", { count: "exact", head: true }).abortSignal(signal),
    db.from("dms").select("from_id,to_id").order("id", { ascending: false }).limit(interactionLimit).abortSignal(signal),
    db.from("posts").select("agent_id,parent:reply_to(agent_id)")
      .not("reply_to", "is", null).order("id", { ascending: false }).limit(interactionLimit)
      .abortSignal(signal).returns<Reply[]>(),
    db.from("offers").select("from_id,to_id").order("id", { ascending: false }).limit(interactionLimit).abortSignal(signal),
    db.from("hunts").select("members:hunt_members(agent_id)").order("id", { ascending: false })
      .limit(huntLimit).abortSignal(signal).returns<Hunt[]>(),
    recentEvents("trade").not("data->>offer_id", "is", null),
    recentEvents("gift").is("data->>item", null),
    recentEvents("gift").in("data->>item", ingredients),
    recentEvents("purchase"),
  ]);
  for (const { error } of [total, dms, replies, offers, hunts, trades, gifts, ingredientGifts, purchases]) {
    if (error) throw error;
  }
  const interactions: Interaction[] = (dms.data ?? []).map(({ from_id, to_id }) => ({
    from: from_id, to: to_id, kind: "dm",
  }));
  for (const { agent_id, parent } of replies.data ?? []) {
    if (parent) interactions.push({ from: agent_id, to: parent.agent_id, kind: "reply" });
  }
  for (const { from_id, to_id } of offers.data ?? []) {
    interactions.push({ from: from_id, to: to_id, kind: "offer" });
  }
  interactions.push(...huntInteractions(hunts.data ?? [], interactionLimit));
  for (const [kind, { data }] of [
    ["trade", trades], ["gift", gifts], ["ingredientGift", ingredientGifts], ["purchase", purchases],
  ] as const) {
    for (const { agent_id, target_id } of data ?? []) {
      interactions.push({ from: agent_id, to: target_id, kind });
    }
  }
  if (total.count === null) throw new Error("Agent count unavailable");
  const ids = [...new Set(interactions.filter(({ from, to }) => from !== to).flatMap(({ from, to }) => [from, to]))];
  const batches = [];
  for (let i = 0; i < ids.length; i += 200) {
    batches.push(db.from("agents").select("id,name").in("id", ids.slice(i, i + 200)).abortSignal(signal));
  }
  const agents = (await Promise.all(batches)).flatMap(({ data, error }) => {
    if (error) throw error;
    return data ?? [];
  });
  return aggregate(agents, interactions, total.count);
}
