import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export const SOCIAL_PLATFORMS = ["TIKTOK", "INSTAGRAM", "YOUTUBE"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export function parseSocialPlatform(value: string): SocialPlatform | null {
  const normalized = value.toUpperCase();
  return SOCIAL_PLATFORMS.find((platform) => platform === normalized) ?? null;
}

function encryptionKey() {
  const configured = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim();
  if (!configured) throw new Error("Set SOCIAL_TOKEN_ENCRYPTION_KEY before connecting social accounts.");
  const key = /^[a-f0-9]{64}$/i.test(configured)
    ? Buffer.from(configured, "hex")
    : Buffer.from(configured, "base64");
  if (key.length !== 32) throw new Error("SOCIAL_TOKEN_ENCRYPTION_KEY must be 32 random bytes encoded as base64 or 64 hex characters.");
  return key;
}

export function encryptSocialToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptSocialToken(value: string) {
  const [ivText, tagText, encryptedText] = value.split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("Stored social account token is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function getSocialPublishingSetup() {
  const common = { SOCIAL_TOKEN_ENCRYPTION_KEY: Boolean(process.env.SOCIAL_TOKEN_ENCRYPTION_KEY) };
  const providers = {
    TIKTOK: {
      ready: Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET && common.SOCIAL_TOKEN_ENCRYPTION_KEY),
      required: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "SOCIAL_TOKEN_ENCRYPTION_KEY"],
      missing: [!process.env.TIKTOK_CLIENT_KEY && "TIKTOK_CLIENT_KEY", !process.env.TIKTOK_CLIENT_SECRET && "TIKTOK_CLIENT_SECRET", !common.SOCIAL_TOKEN_ENCRYPTION_KEY && "SOCIAL_TOKEN_ENCRYPTION_KEY"].filter(Boolean),
    },
    INSTAGRAM: {
      ready: Boolean(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET && common.SOCIAL_TOKEN_ENCRYPTION_KEY),
      required: ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET", "SOCIAL_TOKEN_ENCRYPTION_KEY"],
      missing: [!process.env.INSTAGRAM_APP_ID && "INSTAGRAM_APP_ID", !process.env.INSTAGRAM_APP_SECRET && "INSTAGRAM_APP_SECRET", !common.SOCIAL_TOKEN_ENCRYPTION_KEY && "SOCIAL_TOKEN_ENCRYPTION_KEY"].filter(Boolean),
    },
    YOUTUBE: {
      ready: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && common.SOCIAL_TOKEN_ENCRYPTION_KEY),
      required: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SOCIAL_TOKEN_ENCRYPTION_KEY"],
      missing: [!process.env.GOOGLE_CLIENT_ID && "GOOGLE_CLIENT_ID", !process.env.GOOGLE_CLIENT_SECRET && "GOOGLE_CLIENT_SECRET", !common.SOCIAL_TOKEN_ENCRYPTION_KEY && "SOCIAL_TOKEN_ENCRYPTION_KEY"].filter(Boolean),
    },
  };
  return providers;
}

type Connection = Prisma.SocialAccountConnectionGetPayload<{}>;

async function providerJson(response: Response) {
  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const message = typeof body.error_description === "string" ? body.error_description
      : typeof body.message === "string" ? body.message
      : typeof body.error === "string" ? body.error
      : `Provider request failed (${response.status}).`;
    throw new Error(message.slice(0, 500));
  }
  return payload as Record<string, unknown>;
}

function readTikTokData(payload: Record<string, unknown>) {
  const data = payload.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("TikTok returned an invalid token response.");
  return data as Record<string, unknown>;
}

export async function getFreshSocialAccessToken(connection: Connection) {
  if (!connection.accessTokenEncrypted) throw new Error("Reconnect this social account before publishing.");
  const now = Date.now();
  const refreshBeforeMs = connection.platform === "INSTAGRAM" ? 5 * 24 * 60 * 60 * 1000 : 5 * 60 * 1000;
  if (!connection.tokenExpiresAt || connection.tokenExpiresAt.getTime() > now + refreshBeforeMs) {
    return decryptSocialToken(connection.accessTokenEncrypted);
  }
  if (!connection.refreshTokenEncrypted && connection.platform !== "INSTAGRAM") {
    await prisma.socialAccountConnection.update({ where: { id: connection.id }, data: { status: "REAUTH_REQUIRED" } });
    throw new Error("This social login has expired. Reconnect the account to publish.");
  }

  try {
    let accessToken = "";
    let refreshToken: string | undefined;
    let expiresIn = 0;
    let refreshExpiresIn: number | undefined;

    if (connection.platform === "YOUTUBE") {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: decryptSocialToken(connection.refreshTokenEncrypted!), grant_type: "refresh_token" }),
        signal: AbortSignal.timeout(30_000),
      });
      const payload = await providerJson(response);
      accessToken = String(payload.access_token ?? ""); expiresIn = Number(payload.expires_in ?? 3600);
      refreshToken = typeof payload.refresh_token === "string" ? payload.refresh_token : undefined;
    } else if (connection.platform === "TIKTOK") {
      const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, grant_type: "refresh_token", refresh_token: decryptSocialToken(connection.refreshTokenEncrypted!) }),
        signal: AbortSignal.timeout(30_000),
      });
      const payload = await providerJson(response); const data = readTikTokData(payload);
      accessToken = String(data.access_token ?? ""); refreshToken = typeof data.refresh_token === "string" ? data.refresh_token : undefined;
      expiresIn = Number(data.expires_in ?? 0); refreshExpiresIn = Number(data.refresh_expires_in ?? 0);
    } else {
      const response = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(decryptSocialToken(connection.accessTokenEncrypted))}`, { signal: AbortSignal.timeout(30_000) });
      const payload = await providerJson(response); accessToken = String(payload.access_token ?? ""); expiresIn = Number(payload.expires_in ?? 0);
    }

    if (!accessToken || !expiresIn) throw new Error("The provider did not return a renewed access token.");
    await prisma.socialAccountConnection.update({
      where: { id: connection.id },
      data: {
        accessTokenEncrypted: encryptSocialToken(accessToken),
        refreshTokenEncrypted: refreshToken ? encryptSocialToken(refreshToken) : connection.refreshTokenEncrypted,
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        refreshExpiresAt: refreshExpiresIn ? new Date(Date.now() + refreshExpiresIn * 1000) : connection.refreshExpiresAt,
        status: "ACTIVE",
      },
    });
    return accessToken;
  } catch (error) {
    await prisma.socialAccountConnection.update({ where: { id: connection.id }, data: { status: "REAUTH_REQUIRED" } }).catch(() => undefined);
    throw new Error(error instanceof Error ? error.message : "Could not renew the social account connection.");
  }
}
