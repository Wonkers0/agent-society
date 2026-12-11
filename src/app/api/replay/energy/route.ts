import { parseWindow, replayDb, windowResponse } from "../window";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const window = parseWindow(req);
  if (!window) return new Response("Bad window", { status: 400 });
  const { data, error } = await replayDb().rpc("replay_energy", {
    p_from: new Date(window.from).toISOString(),
    p_to: new Date(window.to).toISOString(),
  });
  if (error) return new Response(error.message, { status: 502, headers: { "Cache-Control": "no-store" } });
  return windowResponse({ readings: data ?? [] }, window.to);
}
