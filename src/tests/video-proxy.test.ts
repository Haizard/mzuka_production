import { describe, expect, it } from "vitest";
import {
  buildProxyFfmpegArgs,
  buildSourceFingerprint,
  canGenerateProxy,
  getProxyGenerationTimeoutSeconds,
  isProxyStale,
  pickProxyProfile,
  resolveRenderProxyChoice,
  shouldBuildProxy,
} from "@/lib/video-proxy";

describe("video proxy decision", () => {
  it("does not build a proxy for small SDR sources", () => {
    const d = shouldBuildProxy({ width: 1920, height: 1080, bitrateKbps: 12000, durationSeconds: 120, codec: "h264", bitDepth: 8 });
    expect(d.build).toBe(false);
    expect(d.reasons).toEqual([]);
  });

  it("builds a proxy when width exceeds 1920", () => {
    const d = shouldBuildProxy({ width: 3840, height: 2160, bitrateKbps: 12000, durationSeconds: 120, codec: "h264", bitDepth: 8 });
    expect(d.build).toBe(true);
    expect(d.reasons).toContain("width_gt_1920");
  });

  it("builds a proxy when bitrate exceeds 40 Mbps", () => {
    const d = shouldBuildProxy({ width: 1920, height: 1080, bitrateKbps: 50000, durationSeconds: 120, codec: "h264", bitDepth: 8 });
    expect(d.build).toBe(true);
    expect(d.reasons).toContain("bitrate_gt_40mbps");
  });

  it("builds a proxy when duration exceeds 10 minutes", () => {
    const d = shouldBuildProxy({ width: 1920, height: 1080, bitrateKbps: 12000, durationSeconds: 700, codec: "h264", bitDepth: 8 });
    expect(d.build).toBe(true);
    expect(d.reasons).toContain("duration_gt_10min");
  });

  it("builds a proxy for hard-to-decode codecs", () => {
    const d = shouldBuildProxy({ width: 1920, height: 1080, bitrateKbps: 12000, durationSeconds: 120, codec: "hevc", bitDepth: 10 });
    expect(d.build).toBe(true);
    expect(d.reasons).toContain("hard_to_decode_codec");
  });

  it("picks a vertical profile for portrait sources", () => {
    expect(pickProxyProfile({ width: 1080, height: 1920 })).toBe("360p_vertical");
  });

  it("picks 720p for 4K sources", () => {
    expect(pickProxyProfile({ width: 3840, height: 2160 })).toBe("720p");
  });

  it("detects stale proxies by fingerprint", () => {
    const fp = buildSourceFingerprint({ key: "a", sizeBytes: 100, mtimeMs: 1000 });
    expect(isProxyStale(fp, fp)).toBe(false);
    expect(isProxyStale(fp, buildSourceFingerprint({ key: "a", sizeBytes: 101, mtimeMs: 1000 }))).toBe(true);
  });

  it("builds ffmpeg args with the documented flags", () => {
    const args = buildProxyFfmpegArgs("/in.mp4", "/out.mp4");
    expect(args).toContain("scale=-2:540");
    expect(args).toContain("libx264");
    expect(args).toContain("+faststart");
    expect(args[args.length - 1]).toBe("/out.mp4");
  });

  it("caps generation timeout at one hour", () => {
    expect(getProxyGenerationTimeoutSeconds(10000)).toBe(3600);
    expect(getProxyGenerationTimeoutSeconds(100)).toBe(600);
  });

  it("refuses to generate proxies for empty or too-long sources", () => {
    expect(canGenerateProxy(0)).toBe(false);
    expect(canGenerateProxy(4000)).toBe(false);
    expect(canGenerateProxy(300)).toBe(true);
  });

  it("uses a proxy only for preview renders that ask for it", () => {
    const proxy = { status: "READY", storageProvider: "R2", storageKey: "proxy/key.mp4", sourceFingerprint: "fp" };
    expect(resolveRenderProxyChoice({ quality: "preview", renderSource: "proxy" }, proxy, "fp")).toEqual({ storageProvider: "R2", storageKey: "proxy/key.mp4" });
    expect(resolveRenderProxyChoice({ quality: "preview", renderSource: "original" }, proxy, "fp")).toBeNull();
    expect(resolveRenderProxyChoice({ quality: "high", renderSource: "proxy" }, proxy, "fp")).toBeNull();
    expect(resolveRenderProxyChoice({ quality: "4k", renderSource: "proxy" }, proxy, "fp")).toBeNull();
    expect(resolveRenderProxyChoice({ quality: "preview", renderSource: "proxy" }, null, "fp")).toBeNull();
    expect(resolveRenderProxyChoice({ quality: "preview", renderSource: "proxy" }, proxy, "other")).toBeNull();
    expect(resolveRenderProxyChoice({ quality: "preview", renderSource: "proxy" }, { ...proxy, status: "STALE" }, "fp")).toBeNull();
  });
});