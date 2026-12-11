import type { Dm } from "./types";

export function getDmConversations(dms: Dm[], agentId: string, peer: string | null) {
  const convos = new Map<string, Dm[]>();
  for (const dm of dms) {
    const other = String(String(dm.from_id) === agentId ? dm.to_id : dm.from_id);
    const messages = convos.get(other);
    if (messages) messages.push(dm);
    else convos.set(other, [dm]);
  }
  return { convos, activePeer: peer ?? convos.keys().next().value ?? null };
}
