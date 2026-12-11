import { NextRequest, NextResponse } from "next/server";
import { simDb } from "@/lib/sim/db";
import { loadShared, runTurn } from "@/lib/sim/turn";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function tick(req: NextRequest) {
  const secret = process.env.TICK_SECRET!;
  const given = req.nextUrl.searchParams.get("secret") ?? req.headers.get("x-tick-secret");
  if (given !== secret) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const n = Math.min(60, Number(req.nextUrl.searchParams.get("n") ?? 20));
  const db = simDb();
  const { data: agents, error } = await db.rpc("claim_agents", { p_n: n, p_secret: secret });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const shared = await loadShared(db);
  const results = await Promise.allSettled(
    (agents ?? []).map((a: Parameters<typeof runTurn>[1]) =>
      runTurn(db, a, shared, secret).catch(async (e) => {
        await db.rpc("refund_turn", { p_agent: a.id, p_secret: secret });
        throw e;
      }),
    ),
  );
  return NextResponse.json({
    claimed: agents?.length ?? 0,
    ok: results.filter((r) => r.status === "fulfilled").length,
    errors: results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason).slice(0, 200)),
    sample: results.filter((r) => r.status === "fulfilled").slice(0, 3).map((r) => (r as PromiseFulfilledResult<unknown>).value),
  });
}

export const GET = tick;
export const POST = tick;
