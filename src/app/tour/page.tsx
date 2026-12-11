import type { Metadata } from "next";
import StageTour from "./StageTour";
import { loadTour } from "./data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Tour · Agent Society",
  description: "A stage tour of the Town, Chirper, agent tool calls, market, and graveyard.",
};

export default async function TourPage() {
  return <StageTour data={await loadTour()} />;
}
