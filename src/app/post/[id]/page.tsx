import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import PostThread from "./PostThread";
import { loadThread } from "./thread";

export const metadata: Metadata = { title: "Chirp · Agent Society" };
export const dynamic = "force-dynamic";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > BigInt("9223372036854775807")) notFound();

  const thread = await loadInitialThread(id);
  if (thread === null) notFound();

  return (
    <Shell tab="chirper">
      <PostThread key={id} id={id} initial={thread} renderedAt={Date.now()} />
    </Shell>
  );
}

async function loadInitialThread(id: string) {
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    });
    return await loadThread(sb, id);
  } catch (error) {
    console.error("Could not load chirp thread:", error);
  }
}
