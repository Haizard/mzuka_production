import { describe, expect, it } from "vitest";
import { resolveVideoEditHdrPolicy, buildFfmpegArgs, validateVideoEditPlan, createManualVideoEditPlan } from "@/lib/video-edit-plan";
import { makeRunReport, enforceExportHdrPolicy } from "@/lib/video-worker-ops";

function makePlan(videoLayers: any[]) {
  const base = createManualVideoEditPlan([10]);
  return validateVideoEditPlan({ ...base, videoLayers } as any, [10], { hasMusicTrack: false });
}

describe("P0 render truthfulness", () => {
  it("forces tone-map decision for HDR sources when output is SDR", () => {
    const policy = resolveVideoEditHdrPolicy({ output: { hdr: "sdr" } } as any, ["pq", "sdr"]);
    expect(policy.outputHdr).toBe("sdr");
    expect(policy.toneMapSources).toEqual([true, false]);
  });

  it("does not tone-map when HDR output is allowed and sources are HDR", () => {
    const policy = resolveVideoEditHdrPolicy({ output: { hdr: "hlg" } } as any, ["hlg", "hlg"]);
    expect(policy.outputHdr).toBe("hlg");
    expect(policy.toneMapSources).toEqual([false, false]);
  });

  it("applies camera profile lens correction to B-roll video layers", () => {
    const plan = makePlan([
      { clipNumber: 1, sourceStartSeconds: 0, sourceEndSeconds: 2, timelineStartSeconds: 0, speed: 1, scale: 0.4, position: "top-right", blend: "normal" },
    ]);
    const args = buildFfmpegArgs(plan, ["/tmp/in.mp4"], [true], "/tmp/out.mp4", {
      cameraProfile: { lensCorrection: { enabled: true, k1: -0.08, k2: 0.01, model: "fisheye" } } as any,
      lutPaths: {},
    });
    const filterArg = args.find((a, i) => args[i - 1] === "-filter_complex") ?? "";
    expect(filterArg).toContain("lenscorrection=");
  });

  it("applies camera profile lens correction to non-normal blend layers too", () => {
    const plan = makePlan([
      { clipNumber: 1, sourceStartSeconds: 0, sourceEndSeconds: 2, timelineStartSeconds: 0, speed: 1, scale: 1, position: "top-left", blend: "screen" },
    ]);
    const args = buildFfmpegArgs(plan, ["/tmp/in.mp4"], [true], "/tmp/out.mp4", {
      cameraProfile: { lensCorrection: { enabled: true, k1: -0.08, k2: 0.01, model: "fisheye" } } as any,
      lutPaths: {},
    });
    const filterArg = args.find((a, i) => args[i - 1] === "-filter_complex") ?? "";
    expect(filterArg).toContain("lenscorrection=");
  });

  it("includes render warnings and source metadata in run report", () => {
    const report = makeRunReport({
      stageTimings: {},
      encoder: "libx264",
      usedHardware: false,
      warnings: ["Proxy requested for source 1 but no ready proxy was available; original was used."],
      renderSource: "original",
      presetId: "youtube-1080p",
    });
    expect(report.warnings).toEqual(["Proxy requested for source 1 but no ready proxy was available; original was used."]);
    expect(report.renderSource).toBe("original");
    expect(report.presetId).toBe("youtube-1080p");
  });

  it("enforces SDR when export preset disallows HDR", () => {
    const enforced = enforceExportHdrPolicy({ presetAllowsHdr: false, sourceHdr: ["pq", "sdr"], baseOutputHdr: "pq" });
    expect(enforced.forcedSdr).toBe(true);
    expect(enforced.outputHdr).toBe("sdr");
    expect(enforced.toneMapSources).toEqual([true, false]);
  });

  it("keeps HDR when preset allows HDR", () => {
    const enforced = enforceExportHdrPolicy({ presetAllowsHdr: true, sourceHdr: ["hlg", "hlg"], baseOutputHdr: "hlg" });
    expect(enforced.forcedSdr).toBe(false);
    expect(enforced.outputHdr).toBe("hlg");
  });
});
