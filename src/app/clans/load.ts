import type { SupabaseClient } from "@supabase/supabase-js";

export type Clan = { id: number; name: string; founder_id: number | null };
export type Agent = { id: number; name: string };
type Member = { agent_id: number; agent: Agent | null };
type Message = { id: number; content: string; created_at: string; agent: Agent | null };
export type ClanSnapshot = { members: Member[]; messages: Message[] };

export const pageSize = 25;
export const messageLimit = 50;

export function loadClans(db: SupabaseClient, page: number, signal: AbortSignal) {
  return db.from("clans").select("id,name,founder_id").order("id", { ascending: false })
    .range(page * pageSize, (page + 1) * pageSize).abortSignal(signal).returns<Clan[]>();
}

export function loadClan(db: SupabaseClient, id: number, signal: AbortSignal) {
  return db.from("clans").select("id,name,founder_id").eq("id", id).abortSignal(signal).maybeSingle<Clan>();
}

export async function loadClanSnapshot(db: SupabaseClient, id: number, signal: AbortSignal): Promise<ClanSnapshot> {
  const [members, messages] = await Promise.all([
    db.from("clan_members").select("agent_id,agent:agents(id,name)").eq("clan_id", id).order("agent_id").abortSignal(signal).returns<Member[]>(),
    db.from("clan_messages").select("id,content,created_at,agent:agents(id,name)").eq("clan_id", id)
      .order("id", { ascending: false }).limit(messageLimit).abortSignal(signal).returns<Message[]>(),
  ]);
  if (members.error) throw members.error;
  if (messages.error) throw messages.error;
  return { members: members.data, messages: messages.data.reverse() };
}
