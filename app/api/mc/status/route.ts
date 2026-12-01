import { NextRequest, NextResponse } from "next/server";
import { readSessionValue, SESSION_COOKIE } from "@/lib/security";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const mcUuid = readSessionValue(request.cookies.get(SESSION_COOKIE)?.value);
  if (!mcUuid) return NextResponse.json({ active: false }, { headers: { "Cache-Control": "no-store" } });

  const { data, error } = await getSupabase()
    .from("kick_accounts")
    .select("mc_username,kick_username,profile_picture")
    .eq("mc_uuid", mcUuid)
    .maybeSingle();

  if (error) {
    console.error("Could not read linked Kick account:", error.message);
    return NextResponse.json({ error: "Could not read account status" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ active: false }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({
    active: true,
    mcUsername: data.mc_username,
    kickUsername: data.kick_username,
    profilePicture: data.profile_picture,
  }, { headers: { "Cache-Control": "no-store" } });
}
