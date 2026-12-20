import { describe, expect, it } from "vitest";
import { applyExportPreset, validateExportPresetForPlan } from "@/lib/video-export-presets";
import { buildAudioChainFilters, resolveLoudnessTarget } from "@/lib/video-edit-dialogue";

describe("video editor settings regressions", () => {
  it("keeps caption delivery independent from export preset selection", () => {
    const plan = {
      aspectRatio: "16:9" as const,
      quality: "preview" as const,
      framing: "fit" as const,
      codec: "h264" as const,
      captionDelivery: "sidecar-srt" as const,
    };
    // No preset id: validation should not force burn-in errors; delivery remains selectable.
    const result = validateExportPresetForPlan({
      presetId: null,
      aspectRatio: plan.aspectRatio,
      codec: plan.codec,
      captionDelivery: plan.captionDelivery,
      exportDurationSeconds: 30,
      sourceSizes: [{ width: 1920, height: 1080 }],
    });
    expect(result.errors).toEqual([]);
  });

  it("applies export preset loudness and caption defaults", () => {
    const applied = applyExportPreset({
      aspectRatio: "16:9",
      quality: "preview",
      framing: "fit",
      codec: "h264",
      audioChain: { gainTrimDb: 2 },
    } as any, "youtube_1080p");
    expect(applied.quality).toBe("high");
    expect((applied as any).audioChain?.loudnessTarget?.lufs).toBe(-14);
    expect((applied as any).captionDelivery).toBe("sidecar-srt");
  });

  it("resolves explicit loudness target and builds audio chain filters", () => {
    const target = resolveLoudnessTarget({ normalizeLoudness: false, audioChain: { loudnessTarget: { lufs: -16, truePeakDb: -1.5, lra: 11 } } as any });
    expect(target?.lufs).toBe(-16);
    const filters = buildAudioChainFilters({ highpassHz: 80, compressor: true, limiter: true, denoise: true, deEsser: true });
    expect(filters.join(",")).toContain("highpass");
    expect(filters.join(",")).toContain("acompressor");
    expect(filters.join(",")).toContain("alimiter");
  });
});
