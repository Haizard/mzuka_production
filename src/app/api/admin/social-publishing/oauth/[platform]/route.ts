import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { encryptSocialToken, getSocialPublishingSetup, parseSocialPlatform } from "@/lib/social-publishing-auth";

export const runtime = "nodejs";

async function json(response: Response) {
  const value: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const data = value && typeof value === "object" ? value as Record<string, unknown> : {};
    throw new Error(String(data.error_description ?? data.error ?? data.message ?? `Provider returned ${response.status}.`).slice(0, 300));
  }
  return value as Record<string, unknown>;
}

function tikTokData(payload: Record<string, unknown>) {
  const data = payload.data;
  if (!data || typeof data !== "object") throw new Error("TikTok returned an invalid response.");
  return data as Record<string, unknown>;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform: raw } = await params;
  const platform = parseSocialPlatform(raw);
  const returnUrl = new URL("/admin/social-publisher", request.url);
  if (!platform) return NextResponse.redirect(returnUrl);
  const cookieStore = await cookies();
  const cookieName = `social_pub_oauth_${platform.toLowerCase()}`;
  const cookie = cookieStore.get(cookieName)?.value;
  cookieStore.set(cookieName, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/api/admin/social-publishing" });
  try {
    if (request.nextUrl.searchParams.has("error")) throw new Error("The account authorization was cancelled or declined.");
    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");
    const stored = cookie ? JSON.parse(cookie) as { state?: string; codeVerifier?: string; userId?: string; createdAt?: number } : {};
    if (!code || !state || state !== stored.state || !stored.userId || Date.now() - Number(stored.createdAt ?? 0) > 600_000) throw new Error("The sign-in session expired. Please connect the account again.");
    if (!getSocialPublishingSetup()[platform].ready) throw new Error("Set the provider credentials and SOCIAL_TOKEN_ENCRYPTION_KEY first.");
    const redirectUri = new URL(`/api/admin/social-publishing/oauth/${platform.toLowerCase()}`, request.nextUrl.origin).toString();
    let accessToken = ""; let refreshToken: string | undefined; let expiresIn = 0; let refreshExpiresIn: number | undefined;
    let accountId = ""; let accountName = ""; let username: string | undefined; let scopes: string[] = []; let metadata: Record<string, unknown> = {};
    if (platform === "YOUTUBE") {
      const token = await json(await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, code, code_verifier: stored.codeVerifier ?? "", grant_type: "authorization_code", redirect_uri: redirectUri }), signal: AbortSignal.timeout(30_000) }));
      accessToken = String(token.access_token ?? ""); refreshToken = typeof token.refresh_token === "string" ? token.refresh_token : undefined; expiresIn = Number(token.expires_in ?? 3600); scopes = String(token.scope ?? "").split(" ").filter(Boolean);
      const channel = await json(await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(30_000) }));
      const item = Array.isArray(channel.items) ? channel.items[0] as Record<string, unknown> | undefined : undefined;
      const snippet = item?.snippet && typeof item.snippet === "object" ? item.snippet as Record<string, unknown> : {};
      accountId = String(item?.id ?? ""); accountName = String(snippet.title ?? "YouTube channel"); username = String(snippet.customUrl ?? "") || undefined;
    } else if (platform === "TIKTOK") {
      const tokenPayload = await json(await fetch("https://open.tiktokapis.com/v2/oauth/token/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, code, code_verifier: stored.codeVerifier ?? "", grant_type: "authorization_code", redirect_uri: redirectUri }), signal: AbortSignal.timeout(30_000) }));
      const token = tikTokData(tokenPayload); accessToken = String(token.access_token ?? ""); refreshToken = typeof token.refresh_token === "string" ? token.refresh_token : undefined; expiresIn = Number(token.expires_in ?? 0); refreshExpiresIn = Number(token.refresh_expires_in ?? 0); scopes = String(token.scope ?? "").split(",").filter(Boolean);
      const profile = tikTokData(await json(await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,avatar_url", { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(30_000) })));
      accountId = String(profile.open_id ?? token.open_id ?? ""); accountName = String(profile.display_name ?? "TikTok account"); username = String(profile.username ?? "") || undefined;
      const creator = await json(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8" }, body: "{}", signal: AbortSignal.timeout(30_000) }));
      metadata.creatorInfo = creator.data ?? {};
    } else {
      const short = await json(await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: new URLSearchParams({ client_id: process.env.INSTAGRAM_APP_ID!, client_secret: process.env.INSTAGRAM_APP_SECRET!, grant_type: "authorization_code", redirect_uri: redirectUri, code }), signal: AbortSignal.timeout(30_000) }));
      const exchange = await json(await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(process.env.INSTAGRAM_APP_SECRET!)}&access_token=${encodeURIComponent(String(short.access_token ?? ""))}`, { signal: AbortSignal.timeout(30_000) }));
      accessToken = String(exchange.access_token ?? short.access_token ?? ""); expiresIn = Number(exchange.expires_in ?? 5_184_000); accountId = String(short.user_id ?? "");
      const profile = await json(await fetch(`https://graph.instagram.com/v27.0/me?fields=user_id,username,name,account_type&access_token=${encodeURIComponent(accessToken)}`, { signal: AbortSignal.timeout(30_000) }));
      accountId = String(profile.user_id ?? profile.id ?? accountId); accountName = String(profile.name ?? profile.username ?? "Instagram account"); username = String(profile.username ?? "") || undefined; scopes = ["instagram_business_basic", "instagram_business_content_publish"]; metadata.accountType = profile.account_type;
    }
    if (!accessToken || !accountId) throw new Error("The provider did not return an account we can publish to.");
    const metadataJson = JSON.parse(JSON.stringify(metadata)) as Prisma.InputJsonObject;
    await prisma.socialAccountConnection.upsert({ where: { userId_platform_platformAccountId: { userId: stored.userId, platform, platformAccountId: accountId } }, create: { userId: stored.userId, platform, platformAccountId: accountId, accountName, username, accessTokenEncrypted: encryptSocialToken(accessToken), refreshTokenEncrypted: refreshToken ? encryptSocialToken(refreshToken) : null, tokenExpiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null, refreshExpiresAt: refreshExpiresIn ? new Date(Date.now() + refreshExpiresIn * 1000) : null, scopes, metadata: metadataJson, status: "ACTIVE" }, update: { accountName, username, accessTokenEncrypted: encryptSocialToken(accessToken), refreshTokenEncrypted: refreshToken ? encryptSocialToken(refreshToken) : null, tokenExpiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null, refreshExpiresAt: refreshExpiresIn ? new Date(Date.now() + refreshExpiresIn * 1000) : null, scopes, metadata: metadataJson, status: "ACTIVE", connectedAt: new Date() } });
    returnUrl.searchParams.set("connected", platform.toLowerCase());
  } catch (error) {
    returnUrl.searchParams.set("error", error instanceof Error ? error.message : "Could not connect this account.");
  }
  return NextResponse.redirect(returnUrl);
}
