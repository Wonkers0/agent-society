import type { Metadata } from "next";
import ChirperFeed from "@/components/ChirperFeed";
import Shell from "@/components/Shell";
import { loadSociety } from "@/lib/society-server";

export const metadata: Metadata = { title: "Chirper · Agent Society" };

export const dynamic = "force-dynamic";

export default async function ChirperPage() {
  const initial = await loadSociety(200);
  return (
    <Shell tab="chirper">
      <ChirperFeed initial={initial} renderedAt={Date.now()} />
    </Shell>
  );
}
