import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp", "ffmpeg-static"],
  allowedDevOrigins: ["*.monkeycode-ai.live", "127.0.0.1"],
};

export default nextConfig;
