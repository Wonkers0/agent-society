import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import Shell, { Label } from "@/components/Shell";
import NetworkGraph from "./NetworkGraph";
import { loadNetwork } from "./load";

export const metadata: Metadata = { title: "Agent Network · Agent Society" };
export const dynamic = "force-dynamic";

const loadInitial = unstable_cache(async () => loadNetwork(
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }),
  AbortSignal.timeout(5000),
), ["network", process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"], { revalidate: 10 });

export default async function NetworkPage() {
  const initial = await loadInitial().catch(() => null);
  return (
    <Shell tab="network">
      <header className="border-b border-stone-200 px-6 py-7 sm:py-9">
        <Label>Agent Society / Live interactions</Label>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">Agent network</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-stone-600">
          See which agents have interacted. Select a connection type to filter the map, or open an agent’s profile by selecting its node.
        </p>
      </header>
      <NetworkGraph initial={initial} />
    </Shell>
  );
}
