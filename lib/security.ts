import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const SESSION_COOKIE = "mc_kick_session";
export const OAUTH_COOKIE = "kick_oauth";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export function normalizeMinecraftUuid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const compact = value.replace(/-/g, "");
  if (!/^[a-fA-F0-9]{32}$/.test(compact)) return null;
  return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`.toLowerCase();
}

export function isPluginAuthorized(request: NextRequest): boolean {
  const expected = process.env.API_SECRET_KEY;
  const provided = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!expected || !provided) return false;
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length
    && timingSafeEqual(expectedBuffer, providedBuffer);
}

export function sameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(
      process.env.NEXT_PUBLIC_APP_URL ?? request.url,
    ).origin;
  } catch {
    return false;
  }
}

function sessionSignature(payload: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes.");
  }
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionValue(mcUuid: string): string {
  const payload = `${mcUuid}.${Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS}`;
  return `${payload}.${sessionSignature(payload)}`;
}

export function readSessionValue(value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [mcUuid, expiresText, signature] = parts;
  const normalizedUuid = normalizeMinecraftUuid(mcUuid);
  const expiresAt = Number(expiresText);
  if (!normalizedUuid || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() / 1000) {
    return null;
  }

  const payload = `${mcUuid}.${expiresText}`;
  const expected = Buffer.from(sessionSignature(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return normalizedUuid;
}

export function setSessionCookie(response: NextResponse, mcUuid: string): void {
  response.cookies.set(SESSION_COOKIE, createSessionValue(mcUuid), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function createOAuthState(): string {
  return randomBytes(32).toString("base64url");
}
