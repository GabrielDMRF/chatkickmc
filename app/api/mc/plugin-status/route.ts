import { NextRequest, NextResponse } from "next/server";
import { isPluginAuthorized, normalizeMinecraftUuid } from "@/lib/security";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isPluginAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { mcUuid?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mcUuid = normalizeMinecraftUuid(body.mcUuid);
  if (!mcUuid) {
    return NextResponse.json({ error: "Invalid mcUuid" }, { status: 400 });
  }

  const { data, error } = await getSupabase()
    .from("kick_accounts")
    .select("kick_username")
    .eq("mc_uuid", mcUuid)
    .maybeSingle();

  if (error) {
    console.error("Could not read plugin link status:", error.message);
    return NextResponse.json({ error: "Could not read account status" }, { status: 500 });
  }

  return NextResponse.json({
    linked: Boolean(data),
    kickUsername: data?.kick_username ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}
