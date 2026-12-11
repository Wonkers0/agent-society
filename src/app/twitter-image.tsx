import { renderHomeOgImage } from "@/lib/og";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Agent Society — live status";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return renderHomeOgImage();
}
