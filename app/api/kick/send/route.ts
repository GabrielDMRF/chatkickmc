import { NextRequest, NextResponse } from "next/server";
import { decryptToken, encryptToken, refreshKickToken, sendKickChat } from "@/lib/kick";
import { isPluginAuthorized, normalizeMinecraftUuid } from "@/lib/security";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type KickAccount = {
  mc_uuid: string;
  kick_username: string;
  access_token_encrypted: string;
  refresh_token_encrypted: string;
  access_token_expires_at: string;
};

export async function POST(request: NextRequest) {
  if (!isPluginAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { mcUuid?: unknown; message?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mcUuid = normalizeMinecraftUuid(body.mcUuid);
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!mcUuid || !message || message.length > 400 || /[\r\n]/.test(message)) {
    return NextResponse.json({ error: "Invalid mcUuid or message (max 400 characters)" }, { status: 400 });
  }

  const { data: claimed, error: limitError } = await getSupabase().rpc("claim_kick_send", {
    p_mc_uuid: mcUuid,
  });
  if (limitError) {
    console.error("Could not apply chat send limit:", limitError.message);
    return NextResponse.json({ error: "Could not verify send limit" }, { status: 500 });
  }
  if (!claimed) {
    return NextResponse.json({ error: "Rate limit exceeded; wait 3 seconds" }, { status: 429 });
  }

  const { data, error } = await getSupabase()
    .from("kick_accounts")
    .select("mc_uuid,kick_username,access_token_encrypted,refresh_token_encrypted,access_token_expires_at")
    .eq("mc_uuid", mcUuid)
    .maybeSingle();
  if (error) {
    console.error("Could not find Kick account:", error.message);
    return NextResponse.json({ error: "Could not read linked account" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Kick account is not linked" }, { status: 404 });

  const account = data as KickAccount;
  let accessToken: string;
  try {
    if (new Date(account.access_token_expires_at).getTime() <= Date.now() + 60_000) {
      const refreshed = await refreshKickToken(decryptToken(account.refresh_token_encrypted));
      const { error: updateError } = await getSupabase()
        .from("kick_accounts")
        .update({
          access_token_encrypted: encryptToken(refreshed.access_token),
          refresh_token_encrypted: encryptToken(refreshed.refresh_token),
          access_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("mc_uuid", mcUuid);
      if (updateError) throw new Error(`Could not persist refreshed token: ${updateError.message}`);
      accessToken = refreshed.access_token;
    } else {
      accessToken = decryptToken(account.access_token_encrypted);
    }
  } catch (error) {
    console.error("Kick token refresh/decryption failed:", error);
    return NextResponse.json({ error: "Kick authorization expired; relink the account" }, { status: 401 });
  }

  try {
    const response = await sendKickChat(accessToken, message);
    if (!response.ok) {
      let providerMessage: string | undefined;
      try {
        const body = await response.json() as { message?: unknown };
        if (typeof body.message === "string") {
          providerMessage = body.message.slice(0, 300);
        }
      } catch {
        providerMessage = undefined;
      }
      console.error(`Kick chat request failed with status ${response.status}.`);
      return NextResponse.json({
        error: "Kick rejected the chat message",
        providerStatus: response.status,
        ...(providerMessage ? { providerMessage } : {}),
      }, { status: 502 });
    }
    return NextResponse.json({
      success: true,
      kickUsername: account.kick_username,
    }, { status: 200 });
  } catch (error) {
    console.error("Kick chat request failed:", error);
    return NextResponse.json({ error: "Could not reach Kick" }, { status: 502 });
  }
}
