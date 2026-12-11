import type { SupabaseClient } from "@supabase/supabase-js";
import type { Agent, Post } from "@/components/types";

export type ThreadAuthor = Pick<Agent, "id" | "name" | "handle" | "emoji" | "alive" | "energy">;

export type Thread = {
  post: Post;
  parent: Post | null;
  replies: Post[];
  authors: ThreadAuthor[];
};

const batchSize = 100;

export async function loadThread(sb: SupabaseClient, id: string): Promise<Thread | null> {
  const { data, error } = await sb.from("posts").select("*").eq("id", id).maybeSingle<Post>();
  if (error) throw error;
  if (!data) return null;
  const post = data;

  const parentQuery = post.reply_to == null
    ? Promise.resolve(null)
    : sb.from("posts").select("*").eq("id", post.reply_to).maybeSingle<Post>().then(({ data, error }) => {
        if (error) throw error;
        return data;
      });
  const [parent, replies] = await Promise.all([parentQuery, loadReplies(sb, post)]);
  const ids = [...new Set([post, ...replies, ...(parent ? [parent] : [])].map((p) => p.agent_id))];
  const authors: ThreadAuthor[] = [];
  for (let i = 0; i < ids.length; i += batchSize) {
    const { data, error } = await sb
      .from("agents")
      .select("id,name,handle,emoji,alive,energy")
      .in("id", ids.slice(i, i + batchSize));
    if (error) throw error;
    authors.push(...data.map((a) => ({ ...a, name: a.name.split(" ")[0] })));
  }
  return { post, parent, replies, authors };
}

async function loadReplyPage(sb: SupabaseClient, ids: Post["id"][], after: Post["id"] | null): Promise<Post[]> {
  const query = sb.from("posts").select("*").in("reply_to", ids).order("id").limit(batchSize);
  const { data, error } = await (after === null ? query : query.gt("id", after)).returns<Post[]>();
  if (error) throw error;
  return data;
}

async function loadReplies(sb: SupabaseClient, post: Post) {
  const replies: Post[] = [];
  const seen = new Set([String(post.id)]);
  let frontier = [post];
  while (frontier.length) {
    const next: Post[] = [];
    for (let i = 0; i < frontier.length; i += batchSize) {
      const ids = frontier.slice(i, i + batchSize).map((p) => p.id);
      let after: Post["id"] | null = null;
      while (true) {
        const page: Post[] = await loadReplyPage(sb, ids, after);
        for (const reply of page) {
          if (seen.has(String(reply.id))) continue;
          seen.add(String(reply.id));
          next.push(reply);
        }
        if (page.length < batchSize) break;
        after = page[page.length - 1].id;
      }
    }
    replies.push(...next);
    frontier = next;
  }
  return replies;
}
