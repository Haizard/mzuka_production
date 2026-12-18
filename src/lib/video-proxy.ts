// Proxy workflow helpers for the video editor (docs/editor-production-gaps.md, Gap 1).
// Pure functions only. Worker and database code live elsewhere.

export type ProxyProfile = "360p_vertical" | "540p" | "720p";

export type SourceProxyInput = {
  width?: number | null;
  height?: number | null;
  bitrateKbps?: number | null;
  durationSeconds?: number | null;
  codec?: string | null;
  bitDepth?: number | null;
};

export type ProxyDecision = {
  build: boolean;
  reasons: string[];
  profile: ProxyProfile;
};

const HARD_CODECS = ["hevc", "h265", "prores", "dnxhr", "dvcpro", "mxf", "r3d"];

export function pickProxyProfile(source: SourceProxyInput): ProxyProfile {
  const w = source.width ?? 0;
  const h = source.height ?? 0;
  if (h > w) return "360p_vertical";
  if (w >= 2560) return "720p";
  return "540p";
}

export function shouldBuildProxy(source: SourceProxyInput): ProxyDecision {
  const reasons: string[] = [];
  const w = source.width ?? 0;
  const bitrate = source.bitrateKbps ?? 0;
  const duration = source.durationSeconds ?? 0;
  const codec = (source.codec ?? "").toLowerCase();
  const depth = source.bitDepth ?? 8;

  if (w > 1920) reasons.push("width_gt_1920");
  if (bitrate > 40000) reasons.push("bitrate_gt_40mbps");
  if (duration > 600) reasons.push("duration_gt_10min");
  if (HARD_CODECS.some((c) => codec.includes(c))) reasons.push("hard_to_decode_codec");
  if (depth >= 10 && w >= 1920) reasons.push("high_bitdepth_hd");

  return { build: reasons.length > 0, reasons, profile: pickProxyProfile(source) };
}

export function buildSourceFingerprint(input: {
  key: string;
  sizeBytes: number | bigint;
  mtimeMs?: number;
}): string {
  const size = typeof input.sizeBytes === "bigint" ? input.sizeBytes.toString() : String(input.sizeBytes);
  const mtime = input.mtimeMs ? String(Math.trunc(input.mtimeMs)) : "0";
  return `${input.key}|${size}|${mtime}`;
}

export function isProxyStale(proxyFingerprint: string, sourceFingerprint: string): boolean {
  return proxyFingerprint !== sourceFingerprint;
}

export function buildProxyFfmpegArgs(sourcePath: string, outputPath: string): string[] {
  return [
    "-y",
    "-i",
    sourcePath,
    "-vf",
    "scale=-2:540",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-movflags",
    "+faststart",
    outputPath,
  ];
}

export function getProxyGenerationTimeoutSeconds(durationSeconds: number): number {
  const base = Math.max(600, Math.ceil(durationSeconds * 1.5));
  return Math.min(base, 3600);
}

export function canGenerateProxy(durationSeconds: number): boolean {
  return durationSeconds > 0 && durationSeconds <= 3600;
}

export type RenderProxyChoice = {
  storageProvider: string;
  storageKey: string;
};

/**
 * Preview-render source policy: preview renders may decode proxies, high/4k always decode originals.
 * Returns the proxy to decode when allowed, otherwise null (use the original source).
 */
export function resolveRenderProxyChoice(
  plan: { quality: string; renderSource: string },
  proxy:
    | { status: string; storageProvider: string; storageKey: string; sourceFingerprint: string }
    | null,
  currentFingerprint: string,
): RenderProxyChoice | null {
  if (!proxy) return null;
  if (plan.quality !== "preview") return null;
  if (plan.renderSource !== "proxy") return null;
  if (proxy.status !== "READY") return null;
  if (!proxy.storageKey || proxy.storageKey === "pending") return null;
  if (isProxyStale(proxy.sourceFingerprint, currentFingerprint)) return null;
  return { storageProvider: proxy.storageProvider, storageKey: proxy.storageKey };
}

export const PROXY_DECISION_RULES = [
  "width > 1920",
  "bitrate > 40 Mbps",
  "duration > 10 minutes",
  "codec is hard to decode (HEVC 10-bit, ProRes, DNxHR, MXF)",
  "10-bit source at HD or above",
] as const;