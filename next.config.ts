import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID
    || process.env.VERCEL_URL
    || process.env.VERCEL_GIT_COMMIT_SHA,
  serverExternalPackages: ["sharp", "ffmpeg-static"],
  allowedDevOrigins: ["*.monkeycode-ai.live", "127.0.0.1"],
};

export default nextConfig;
