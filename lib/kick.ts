import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const KICK_API = "https://api.kick.com/public/v1";
const KICK_TOKEN_URL = "https://id.kick.com/oauth/token";

function encryptionKey(): Buffer {
  const encoded = process.env.TOKEN_ENCRYPTION_KEY;
  if (!encoded) throw new Error("TOKEN_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  return key;
}

export function encryptToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptToken(value: string): string {
  const [ivText, tagText, ciphertextText, ...extra] = value.split(".");
  if (!ivText || !tagText || !ciphertextText || extra.length) {
    throw new Error("Stored token has an invalid encrypted format.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivText, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export type KickTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
};

export type KickUser = {
  user_id: number | string;
  name: string;
  profile_picture?: string | null;
};

export async function exchangeKickCode(
  code: string,
  verifier: string,
): Promise<KickTokenResponse> {
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: requiredEnv("KICK_CLIENT_ID"),
    client_secret: requiredEnv("KICK_CLIENT_SECRET"),
    redirect_uri: requiredEnv("KICK_REDIRECT_URI"),
    code,
    code_verifier: verifier,
  });
  const response = await fetch(KICK_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Kick token exchange failed (${response.status}).`);
  const tokens = (await response.json()) as Partial<KickTokenResponse>;
  if (!tokens.access_token || !tokens.refresh_token || !Number.isFinite(tokens.expires_in)) {
    throw new Error("Kick returned an incomplete token response.");
  }
  return tokens as KickTokenResponse;
}

export async function getKickUser(accessToken: string): Promise<KickUser> {
  const response = await fetch(`${KICK_API}/users`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Kick user lookup failed (${response.status}).`);
  const result = (await response.json()) as { data?: KickUser[] };
  const user = result.data?.[0];
  if (!user || !user.user_id || !user.name) {
    throw new Error("Kick did not return a user profile.");
  }
  return user;
}

export async function refreshKickToken(refreshToken: string): Promise<KickTokenResponse> {
  const form = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: requiredEnv("KICK_CLIENT_ID"),
    client_secret: requiredEnv("KICK_CLIENT_SECRET"),
    refresh_token: refreshToken,
  });
  const response = await fetch(KICK_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Kick token refresh failed (${response.status}).`);
  const tokens = (await response.json()) as Partial<KickTokenResponse>;
  if (!tokens.access_token || !Number.isFinite(tokens.expires_in)) {
    throw new Error("Kick returned an incomplete refresh response.");
  }
  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token ?? refreshToken,
    expires_in: tokens.expires_in!,
    token_type: tokens.token_type ?? "Bearer",
  };
}

export async function revokeKickToken(
  token: string,
  tokenHintType: "access_token" | "refresh_token",
): Promise<boolean> {
  const url = new URL("https://id.kick.com/oauth/revoke");
  url.searchParams.set("token", token);
  url.searchParams.set("token_hint_type", tokenHintType);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    cache: "no-store",
  });
  return response.ok;
}

export async function sendKickChat(accessToken: string, content: string): Promise<Response> {
  const broadcasterId = requiredEnv("KICK_BROADCASTER_USER_ID").trim();
  if (!/^\d+$/.test(broadcasterId) || !Number.isSafeInteger(Number(broadcasterId))) {
    throw new Error("KICK_BROADCASTER_USER_ID must be a numeric Kick user ID.");
  }

  return fetch(`${KICK_API}/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      broadcaster_user_id: Number(broadcasterId),
      content,
      type: "user",
    }),
    cache: "no-store",
  });
}

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}
