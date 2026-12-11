import type { Metadata } from "next";
import ChirperFeed from "@/components/ChirperFeed";
import Shell from "@/components/Shell";

export const metadata: Metadata = { title: "Chirper · Agent Society" };

export default function ChirperPage() {
  return (
    <Shell tab="chirper">
      <ChirperFeed />
    </Shell>
  );
}
