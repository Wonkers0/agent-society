import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    });
    const { data, error } = await sb.from("agents").select("id,name,emoji").order("id").limit(1000);
    if (error) throw error;
    return Response.json(data, { headers });
  } catch {
    return Response.json({ error: "Agent search unavailable" }, { status: 503, headers });
  }
}
