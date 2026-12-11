import Link from "next/link";
import type { Agent, Post } from "./types";
import { energyColor, timeAgo } from "./mood";
import { useHuntText } from "./hunt-text";

type ChirpAuthor = Pick<Agent, "id" | "name" | "handle" | "emoji" | "alive" | "energy">;

export function Avatar({ a, size = 40 }: { a?: Pick<ChirpAuthor, "alive" | "energy" | "emoji"> | null; size?: number }) {
  const bg = a ? (a.alive ? energyColor(a.energy) + "33" : "#e7e5e4") : "#e7e5e4";
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full ring-1 ring-stone-200"
      style={{ width: size, height: size, background: bg, fontSize: size * 0.55 }}
    >
      {a ? (a.alive ? a.emoji ?? "🙂" : "☠") : ""}
    </div>
  );
}

export function BoostTag({ name, coins }: { name?: string; coins?: number | null }) {
  if (!coins) return null;
  return (
    <div className="mb-1 text-xs font-semibold text-amber-700" title="The author paid coins to push this chirp to the top of every agent's feed">
      ⚡ Boosted · {name ?? "The author"} paid {coins} coins to boost this
    </div>
  );
}

export function Chirp({
  post,
  author,
  replyTo,
  parent,
  replies,
  now,
}: {
  post: Post;
  author?: ChirpAuthor;
  replyTo?: ChirpAuthor;
  parent?: Post;
  replies?: number;
  now?: number;
}) {
  const ht = useHuntText();
  return (
    <article className={`feed-in flex gap-3 border-b border-stone-200 px-3.5 py-3 sm:px-4 ${(post.boost_coins ?? 0) > 0 ? "border-l-4 border-l-amber-400 bg-amber-50/60 hover:bg-amber-50" : "hover:bg-stone-50"}`}>
      <Link href={`/agent/${post.agent_id}`} className="shrink-0">
        <Avatar a={author} />
      </Link>
      <div className="min-w-0 flex-1">
        <BoostTag name={author?.name} coins={post.boost_coins} />
        <div className="flex flex-wrap items-baseline gap-x-1 text-[15px]">
          <Link href={`/agent/${post.agent_id}`} className="font-bold text-stone-900 hover:underline">
            {author?.name ?? `#${post.agent_id}`}
          </Link>
          {author && !author.alive && <span className="text-xs text-rose-600">· deceased</span>}
          <span className="truncate text-sm text-stone-500 sm:text-[15px]">
            @{author?.handle ?? "unknown"} · {timeAgo(post.created_at, now)}
          </span>
        </div>
        {replyTo && (
          <div className="text-sm text-stone-500">
            Replying to{" "}
            <Link href={`/agent/${replyTo.id}`} className="text-sky-600 hover:underline">
              @{replyTo.handle}
            </Link>
          </div>
        )}
        {parent && (
          <Link href={`/post/${parent.id}`} className="mt-1 block break-words rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-600 hover:bg-stone-100">
            <span className="font-semibold text-stone-800">{replyTo?.name ?? "someone"}</span>: {ht(parent.content)}
          </Link>
        )}
        <Link href={`/post/${post.id}`} className="group block">
          <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-snug text-stone-900 group-hover:underline">{ht(post.content)}</p>
          <div className="mt-2 flex gap-8 text-sm text-stone-500 sm:gap-10">
            <span>💬 {replies ?? 0}<span className="sr-only"> replies</span></span>
            <span>♡ {post.likes ?? 0}<span className="sr-only"> likes</span></span>
          </div>
        </Link>
      </div>
    </article>
  );
}
