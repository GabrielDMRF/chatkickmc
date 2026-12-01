import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  OAUTH_COOKIE,
  setSessionCookie,
} from "@/lib/security";
import {
  encryptToken,
  exchangeKickCode,
  getKickUser,
  requiredEnv,
} from "@/lib/kick";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OAuthCookie = { state: string; verifier: string; code: string };

function redirectWithError(reason: string) {
  const response = NextResponse.redirect(new URL(`/?error=${reason}`, requiredEnv("NEXT_PUBLIC_APP_URL")));
  response.cookies.set(OAUTH_COOKIE, "", { path: "/api/auth/kick", maxAge: 0 });
  clearSessionCookie(response);
  return response;
}

export async function GET(request: NextRequest) {
  const providerError = request.nextUrl.searchParams.get("error");
  const authorizationCode = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const cookieValue = request.cookies.get(OAUTH_COOKIE)?.value;
  if (providerError || !authorizationCode || !state || !cookieValue) {
    return redirectWithError("authorization_failed");
  }

  let oauth: OAuthCookie;
  try {
    oauth = JSON.parse(Buffer.from(cookieValue, "base64url").toString("utf8")) as OAuthCookie;
  } catch {
    return redirectWithError("invalid_state");
  }
  if (
    !oauth.state
    || !oauth.verifier
    || !oauth.code
    || oauth.state !== state
    || !/^[A-HJ-NP-Z2-9]{6}$/.test(oauth.code)
  ) {
    return redirectWithError("invalid_state");
  }

  try {
    const tokens = await exchangeKickCode(authorizationCode, oauth.verifier);
    const user = await getKickUser(tokens.access_token);
    const { data, error } = await getSupabase().rpc("complete_kick_link", {
      p_code: oauth.code,
      p_kick_user_id: String(user.user_id),
      p_kick_username: user.name,
      p_profile_picture: user.profile_picture ?? null,
      p_access_token_encrypted: encryptToken(tokens.access_token),
      p_refresh_token_encrypted: encryptToken(tokens.refresh_token),
      p_access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    });
    if (error) throw new Error(`Could not save Kick account: ${error.message}`);
    const linked = Array.isArray(data) ? data[0] : data;
    if (!linked?.mc_uuid) return redirectWithError("expired_code");

    const response = NextResponse.redirect(new URL("/?linked=1", requiredEnv("NEXT_PUBLIC_APP_URL")));
    response.cookies.set(OAUTH_COOKIE, "", { path: "/api/auth/kick", maxAge: 0 });
    setSessionCookie(response, linked.mc_uuid);
    return response;
  } catch (error) {
    console.error("Kick OAuth callback failed:", error);
    return redirectWithError("authorization_failed");
  }
}
