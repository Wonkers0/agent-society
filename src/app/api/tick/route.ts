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
  const started = Date.now();
  let shared = await loadShared(db);
  let sharedAt = Date.now();
  const fresh = async () => {
    if (Date.now() - sharedAt > 10_000) { sharedAt = Date.now(); shared = await loadShared(db); }
    return shared;
  };
  type A = Parameters<typeof runTurn>[1];
  const loop = async (a: A) => {
    let last: Awaited<ReturnType<typeof runTurn>> | null = null;
    let me: A | undefined = a;
    while (me) {
      const cur: A = me;
      last = await runTurn(db, cur, await fresh(), secret).catch(async (e) => {
        await db.rpc("refund_turn", { p_agent: cur.id, p_secret: secret });
        throw e;
      });
      if (Date.now() - started > 20_000) break;
      const { data } = await db.rpc("touch_agent", { p_agent: cur.id, p_secret: secret });
      me = (data as A[] | null)?.[0];
    }
    return last;
  };
  const results = await Promise.allSettled((agents ?? []).map((a: A) => loop(a)));
  return NextResponse.json({
    claimed: agents?.length ?? 0,
    ok: results.filter((r) => r.status === "fulfilled").length,
    errors: results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason).slice(0, 200)),
    sample: results.filter((r) => r.status === "fulfilled").slice(0, 3).map((r) => (r as PromiseFulfilledResult<unknown>).value),
  });
}

export const GET = tick;
export const POST = tick;
