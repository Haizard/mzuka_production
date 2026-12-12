import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { getSocialPublishingSetup, parseSocialPlatform } from "@/lib/social-publishing-auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform: platformValue } = await params;
  const platform = parseSocialPlatform(platformValue);
  if (!platform) return NextResponse.json({ error: "Unknown publishing platform." }, { status: 404 });
  const user = await requireAdminAccess("/admin/social-publisher");
  if (!getSocialPublishingSetup()[platform].ready) {
    return NextResponse.redirect(new URL("/admin/social-publisher?setup=missing", request.url));
  }

  const state = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  const redirectUri = new URL(`/api/admin/social-publishing/oauth/${platform.toLowerCase()}`, request.nextUrl.origin).toString();
  const store = await cookies();
  store.set(`social_pub_oauth_${platform.toLowerCase()}`, JSON.stringify({ state, codeVerifier, userId: user.id, createdAt: Date.now() }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/admin/social-publishing",
  });

  const authorization = platform === "TIKTOK"
    ? new URL("https://www.tiktok.com/v2/auth/authorize/")
    : platform === "INSTAGRAM"
      ? new URL("https://www.instagram.com/oauth/authorize")
      : new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorization.searchParams.set("client_id", platform === "TIKTOK" ? process.env.TIKTOK_CLIENT_KEY! : platform === "INSTAGRAM" ? process.env.INSTAGRAM_APP_ID! : process.env.GOOGLE_CLIENT_ID!);
  authorization.searchParams.set("response_type", "code");
  authorization.searchParams.set("redirect_uri", redirectUri);
  authorization.searchParams.set("state", state);

  if (platform === "TIKTOK") {
    authorization.searchParams.set("scope", "user.info.basic,video.publish");
    authorization.searchParams.set("code_challenge", codeChallenge);
    authorization.searchParams.set("code_challenge_method", "S256");
  } else if (platform === "INSTAGRAM") {
    authorization.searchParams.set("scope", "instagram_business_basic,instagram_business_content_publish");
    authorization.searchParams.set("enable_fb_login", "false");
    authorization.searchParams.set("force_reauth", "true");
  } else {
    authorization.searchParams.set("scope", ["openid", "email", "profile", "https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"].join(" "));
    authorization.searchParams.set("access_type", "offline");
    authorization.searchParams.set("include_granted_scopes", "true");
    authorization.searchParams.set("prompt", "consent");
    authorization.searchParams.set("code_challenge", codeChallenge);
    authorization.searchParams.set("code_challenge_method", "S256");
  }

  return NextResponse.redirect(authorization);
}
