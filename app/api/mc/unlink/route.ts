import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  readSessionValue,
  sameOriginRequest,
  SESSION_COOKIE,
} from "@/lib/security";
import { decryptToken, revokeKickToken } from "@/lib/kick";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const mcUuid = readSessionValue(request.cookies.get(SESSION_COOKIE)?.value);
  if (!mcUuid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: account, error: accountError } = await getSupabase()
    .from("kick_accounts")
    .select("access_token_encrypted,refresh_token_encrypted")
    .eq("mc_uuid", mcUuid)
    .maybeSingle();
  if (accountError) {
    console.error("Could not read tokens for Kick revocation:", accountError.message);
    return NextResponse.json({ error: "Could not read linked account" }, { status: 500 });
  }

  let revoked = true;
  if (account) {
    const tryRevoke = async (
      encryptedToken: string,
      hint: "access_token" | "refresh_token",
    ) => {
      try {
        return await revokeKickToken(decryptToken(encryptedToken), hint);
      } catch (error) {
        console.error(`Kick ${hint} revocation failed:`, error);
        return false;
      }
    };
    const [accessRevoked, refreshRevoked] = await Promise.all([
      tryRevoke(account.access_token_encrypted, "access_token"),
      tryRevoke(account.refresh_token_encrypted, "refresh_token"),
    ]);
    revoked = accessRevoked && refreshRevoked;
  }

  const { error } = await getSupabase().rpc("unlink_kick_account", { p_mc_uuid: mcUuid });
  if (error) {
    console.error("Could not unlink Kick account:", error.message);
    return NextResponse.json({ error: "Could not unlink account" }, { status: 500 });
  }

  if (!revoked) {
    console.error("Kick did not confirm revocation; local account data was deleted.");
  }
  const response = NextResponse.json({ success: true, revoked });
  clearSessionCookie(response);
  return response;
}
