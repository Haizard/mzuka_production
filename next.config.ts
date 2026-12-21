import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID
    || process.env.VERCEL_URL
    || process.env.VERCEL_GIT_COMMIT_SHA,
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  serverExternalPackages: ["sharp", "ffmpeg-static", "mammoth", "pdf-parse"],
  allowedDevOrigins: ["*.monkeycode-ai.live", "127.0.0.1"],
};

export default nextConfig;
