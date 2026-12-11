import { supabaseBrowser } from "@/lib/supabase-browser";
import { aggregate, type Graph, type Interaction } from "./graph";

export const interactionLimit = 500;
const eventKinds = ["trade", "gift", "purchase"] as const;
type Reply = { agent_id: number; parent: { agent_id: number } | null };

export async function loadNetwork(signal: AbortSignal): Promise<Graph> {
  const db = supabaseBrowser();
  const [agents, dms, replies, ...events] = await Promise.all([
    db.from("agents").select("id,name").order("id").limit(5000).abortSignal(signal),
    db.from("dms").select("from_id,to_id").order("id", { ascending: false }).limit(interactionLimit).abortSignal(signal),
    db.from("posts").select("agent_id,parent:reply_to(agent_id)")
      .not("reply_to", "is", null).order("id", { ascending: false }).limit(interactionLimit)
      .abortSignal(signal).returns<Reply[]>(),
    ...eventKinds.map((kind) => db.from("events").select("agent_id,target_id").eq("kind", kind)
      .not("agent_id", "is", null).not("target_id", "is", null).order("id", { ascending: false })
      .limit(interactionLimit).abortSignal(signal)),
  ]);
  for (const { error } of [agents, dms, replies, ...events]) {
    if (error) throw error;
  }
  const interactions: Interaction[] = (dms.data ?? []).map(({ from_id, to_id }) => ({
    from: from_id, to: to_id, kind: "dm",
  }));
  for (const { agent_id, parent } of replies.data ?? []) {
    if (parent) interactions.push({ from: agent_id, to: parent.agent_id, kind: "reply" });
  }
  events.forEach(({ data }, index) => {
    for (const { agent_id, target_id } of data ?? []) {
      interactions.push({ from: agent_id, to: target_id, kind: eventKinds[index] });
    }
  });
  return aggregate(agents.data ?? [], interactions);
}
