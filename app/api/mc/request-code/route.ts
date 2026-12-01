import { randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isPluginAuthorized, normalizeMinecraftUuid } from "@/lib/security";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

export async function POST(request: NextRequest) {
  if (!isPluginAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { mcUuid?: unknown; mcUsername?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mcUuid = normalizeMinecraftUuid(body.mcUuid);
  const mcUsername = typeof body.mcUsername === "string" ? body.mcUsername.trim() : "";
  if (!mcUuid || !/^[A-Za-z0-9_]{1,16}$/.test(mcUsername)) {
    return NextResponse.json({ error: "Invalid mcUuid or mcUsername" }, { status: 400 });
  }

  const { error: cleanupError } = await getSupabase().from("mc_link_codes").delete().lt(
    "expires_at",
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  );
  if (cleanupError) {
    console.error("Could not clean up expired Minecraft link codes:", cleanupError.message);
    return NextResponse.json({ error: "Could not create link code" }, { status: 500 });
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = makeCode();
    const { error } = await getSupabase().from("mc_link_codes").insert({
      code,
      mc_uuid: mcUuid,
      mc_username: mcUsername,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (!error) {
      return NextResponse.json({ code, expiresIn: 600 }, { status: 201 });
    }
    if (error.code !== "23505") {
      console.error("Could not save Minecraft link code:", error.message);
      return NextResponse.json({ error: "Could not create link code" }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Could not allocate a unique code" }, { status: 503 });
}
