import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { OAUTH_COOKIE, createOAuthState } from "@/lib/security";
import { requiredEnv } from "@/lib/kick";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function loginError(reason: string) {
  return NextResponse.redirect(new URL(`/?error=${reason}`, requiredEnv("NEXT_PUBLIC_APP_URL")));
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
    return loginError("invalid_code");
  }

  const { data: linkCode, error } = await getSupabase()
    .from("mc_link_codes")
    .select("code,expires_at,used_at")
    .eq("code", code)
    .maybeSingle();

  if (error) {
    console.error("Could not validate Minecraft link code:", error.message);
    return loginError("server_error");
  }
  if (!linkCode || linkCode.used_at || new Date(linkCode.expires_at).getTime() <= Date.now()) {
    return loginError("expired_code");
  }

  const state = createOAuthState();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const cookiePayload = Buffer.from(JSON.stringify({ state, verifier, code })).toString("base64url");
  const authorizeUrl = new URL("https://id.kick.com/oauth/authorize");
  authorizeUrl.search = new URLSearchParams({
    response_type: "code",
    client_id: requiredEnv("KICK_CLIENT_ID"),
    redirect_uri: requiredEnv("KICK_REDIRECT_URI"),
    scope: "user:read chat:write",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  }).toString();

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(OAUTH_COOKIE, cookiePayload, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/kick",
    maxAge: 600,
  });
  response.cookies.set("mc_kick_session", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
