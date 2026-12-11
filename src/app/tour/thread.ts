import type { Post } from "@/components/types";

export function busiestThread(recent: Post[], known: Map<Post["id"], Post>) {
  const threads = new Map<Post["id"], { root: Post; replies: Post[] }>();
  for (const post of recent) {
    let root = post;
    while (root.reply_to != null) {
      const parent = known.get(root.reply_to);
      if (!parent) break;
      root = parent;
    }
    const thread = threads.get(root.id) ?? { root, replies: [] };
    if (post.id !== root.id) thread.replies.push(post);
    threads.set(root.id, thread);
  }

  return [...threads.values()].sort((a, b) =>
    b.replies.length - a.replies.length ||
    Date.parse((b.replies[0] ?? b.root).created_at) - Date.parse((a.replies[0] ?? a.root).created_at) ||
    b.root.likes - a.root.likes,
  )[0] ?? null;
}

export function summarizeThread(recent: Post[], known: Map<Post["id"], Post>) {
  const thread = busiestThread(recent, known);
  return thread && { root: thread.root, replyCount: thread.replies.length, replies: thread.replies.slice(0, 6) };
}
