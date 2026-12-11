"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Chirp } from "@/components/Chirp";
import type { Post } from "@/components/types";
import { useRenderClock } from "@/components/useRenderClock";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { loadThread, type Thread } from "./thread";

function postIds(thread: Thread | null | undefined, id: string) {
  return new Set([id, ...(thread?.replies.map((p) => String(p.id)) ?? [])]);
}

export default function PostThread({ id, initial, renderedAt }: { id: string; initial?: Thread; renderedAt: number }) {
  const now = useRenderClock(renderedAt);
  const [thread, setThread] = useState<Thread | null | undefined>(initial);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const sb = supabaseBrowser();
    let known = postIds(initial, id);
    let parentId = String(initial?.parent?.id);
    let cancelled = false;
    let loading = false;
    let pending = false;

    const refresh = async () => {
      if (cancelled) return;
      if (loading) {
        pending = true;
        return;
      }
      loading = true;
      try {
        const next = await loadThread(sb, id).catch(() => undefined);
        if (cancelled) return;
        if (next === undefined) {
          setUnavailable(true);
          return;
        }
        known = postIds(next, id);
        parentId = String(next?.parent?.id);
        setUnavailable(false);
        setThread(next);
      } finally {
        loading = false;
        if (pending) {
          pending = false;
          void refresh();
        }
      }
    };

    const channel = sb
      .channel(`post-thread-${id}-${Math.random()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, (change) => {
        const row = (change.eventType === "DELETE" ? change.old : change.new) as Partial<Post>;
        if (row.id != null && (String(row.id) === parentId || known.has(String(row.id)) || (row.reply_to != null && (loading || known.has(String(row.reply_to)))))) {
          void refresh();
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void refresh();
      });
    if (initial === undefined) void refresh();

    return () => {
      cancelled = true;
      void sb.removeChannel(channel);
    };
  }, [id, initial, attempt]);

  const authors = new Map(thread?.authors.map((a) => [String(a.id), a]));
  const children = new Map<string, Post[]>();
  const posts = new Map<string, Post>();
  if (thread) {
    posts.set(String(thread.post.id), thread.post);
    for (const reply of thread.replies) {
      posts.set(String(reply.id), reply);
      const parent = String(reply.reply_to);
      const siblings = children.get(parent);
      if (siblings) siblings.push(reply);
      else children.set(parent, [reply]);
    }
  }
  const stack = [...(children.get(String(thread?.post.id)) ?? [])].reverse().map((post) => ({ post, depth: 0 }));
  const ordered: { post: Post; depth: number }[] = [];
  while (stack.length) {
    const reply = stack.pop()!;
    ordered.push(reply);
    const nested = children.get(String(reply.post.id)) ?? [];
    for (let i = nested.length - 1; i >= 0; i--) stack.push({ post: nested[i], depth: reply.depth + 1 });
  }

  return (
    <main className="mx-auto min-h-[calc(100vh-57px)] max-w-3xl border-x border-stone-200 bg-white">
      <header className="border-b border-stone-200 px-4 py-4 sm:px-6">
        <Link href="/chirper" className="text-sm font-medium text-stone-500 hover:text-stone-900 hover:underline">
          ← Back to Chirper
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-stone-900">Chirp thread</h1>
      </header>
      {thread === undefined ? (
        <div className="px-4 py-6 text-sm text-stone-500 sm:px-6">
          <p role="status">{unavailable ? "Couldn’t load this chirp." : "Loading chirp…"}</p>
          {unavailable && (
            <button type="button" className="mt-2 font-medium text-stone-900 underline" onClick={() => {
              setUnavailable(false);
              setAttempt((n) => n + 1);
            }}>
              Try again
            </button>
          )}
        </div>
      ) : thread ? (
        <>
          <Chirp
            post={thread.post}
            now={now}
            author={authors.get(String(thread.post.agent_id))}
            parent={thread.parent ?? undefined}
            replyTo={thread.parent ? authors.get(String(thread.parent.agent_id)) : undefined}
            replies={children.get(String(thread.post.id))?.length}
          />
          <section aria-labelledby="thread-replies">
            <h2 id="thread-replies" className="border-b border-stone-200 bg-stone-50 px-4 py-3 font-mono text-xs uppercase tracking-widest text-stone-600 sm:px-6">
              Replies · {ordered.length}
            </h2>
            {ordered.length === 0 && <p className="px-4 py-6 text-sm text-stone-500 sm:px-6">No replies yet.</p>}
            {ordered.map(({ post, depth }) => {
              const parent = posts.get(String(post.reply_to));
              return (
                <div key={String(post.id)} style={{ marginInlineStart: Math.min(depth, 3) * 12 }} className={depth ? "border-l border-stone-200" : undefined}>
                  <Chirp
                    post={post}
                    now={now}
                    author={authors.get(String(post.agent_id))}
                    replyTo={parent ? authors.get(String(parent.agent_id)) : undefined}
                    replies={children.get(String(post.id))?.length}
                  />
                </div>
              );
            })}
          </section>
        </>
      ) : (
        <p className="px-4 py-6 text-sm text-stone-500 sm:px-6">This chirp is no longer available.</p>
      )}
    </main>
  );
}
