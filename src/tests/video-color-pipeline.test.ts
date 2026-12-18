import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import {
  buildSegmentLookFilterChain,
  buildSegmentLookFilters,
  parseVideoColorProbe,
  validateVideoEditPlan,
  buildFfmpegArgs,
} from "@/lib/video-edit-plan";
import { getCameraLutPaths, loadCameraLutLibrary } from "@/lib/camera-luts";
import { measureRenderedVideoScopes } from "@/lib/video-edit-scopes-server";
import {
  aggregateVideoScopeReport,
  analyzeVideoScopeFrame,
  histogramDistance,
  VIDEO_SCOPE_HISTOGRAM_BINS,
  VIDEO_SCOPE_SAMPLE_HEIGHT,
  VIDEO_SCOPE_SAMPLE_WIDTH,
} from "@/lib/video-scopes";
import {
  createVideoEditQualityReport,
  describeVideoColorSpace,
  VideoEditQualityReportSchema,
} from "@/lib/video-edit-quality";

function solidFrame(red: number, green: number, blue: number) {
  const data = new Uint8ClampedArray(VIDEO_SCOPE_SAMPLE_WIDTH * VIDEO_SCOPE_SAMPLE_HEIGHT * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = red;
    data[index + 1] = green;
    data[index + 2] = blue;
    data[index + 3] = 255;
  }
  return analyzeVideoScopeFrame(data, VIDEO_SCOPE_SAMPLE_WIDTH, VIDEO_SCOPE_SAMPLE_HEIGHT);
}

function scopesReport(red: number, green: number, blue: number) {
  return aggregateVideoScopeReport([{ timeSeconds: 0.5, ...solidFrame(red, green, blue) }]);
}

describe("video colour management", () => {
  it("reads transfer, primaries, matrix and range for SDR, HLG and PQ inputs", () => {
    const sdr = parseVideoColorProbe(
      "Stream #0:0: Video: h264, yuv420p(tv, bt709), 1920x1080, 30 fps, 30 tbr"
    );
    expect(sdr).toMatchObject({
      pixelFormat: "yuv420p",
      bitDepth: 8,
      colorTransfer: "bt709",
      colorPrimaries: "bt709",
      colorRange: "tv",
      hdrMode: "sdr",
    });

    const hlg = parseVideoColorProbe(
      "Stream #0:0: Video: hevc, yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67), 3840x2160, 30 fps"
    );
    expect(hlg.hdrMode).toBe("hlg");
    expect(hlg.colorTransfer).toBe("arib-std-b67");
    expect(hlg.colorPrimaries).toBe("bt2020");
    expect(hlg.bitDepth).toBe(10);

    const pq = parseVideoColorProbe(
      "Stream #0:0: Video: hevc, yuv420p10le(pc, bt2020nc/bt2020/smpte2084), 3840x2160, 24 fps"
    );
    expect(pq.hdrMode).toBe("pq");
    expect(pq.colorRange).toBe("pc");
    expect(describeVideoColorSpace(pq)).toContain("PQ");
  });

  it("verifies manifest checksums and blocks only the bad LUT", () => {
    const sourceDir = join(process.cwd(), "assets", "luts");
    const manifest = JSON.parse(readFileSync(join(sourceDir, "manifest.json"), "utf8")) as {
      luts: Array<{ id: string; file: string }>;
    };
    const library = loadCameraLutLibrary(sourceDir);
    expect(library.issues).toEqual([]);
    expect(library.paths["sony-slog3-to-rec709"]).toBe(join(sourceDir, "sony-slog3-to-rec709.cube"));

    const tempDir = mkdtempSync(join(tmpdir(), "mg-lut-test-"));
    try {
      copyFileSync(join(sourceDir, "manifest.json"), join(tempDir, "manifest.json"));
      for (const entry of manifest.luts) {
        copyFileSync(join(sourceDir, entry.file), join(tempDir, entry.file));
      }
      // Corrupt one LUT file; the other LUTs must still resolve.
      const corrupted = manifest.luts[0]!;
      writeFileSync(join(tempDir, corrupted.file), "LUT_3D_SIZE 2\n0 0 0\n1 1 1\n");
      const broken = loadCameraLutLibrary(tempDir);
      expect(broken.issues).toHaveLength(1);
      expect(broken.issues[0]).toMatchObject({ id: corrupted.id });
      expect(broken.issues[0]?.reason).toContain("checksum");
      expect(broken.paths[corrupted.id]).toBeUndefined();
      expect(broken.paths["phone-natural-look"]).toBe(join(tempDir, "phone-natural-look.cube"));
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
    expect(getCameraLutPaths(sourceDir)["dji-hlg-to-rec709"]).toContain("dji-hlg-to-rec709.cube");
  });

  it("renders a look LUT with lut3d and blends intensity below 1", () => {
    const grade = {
      exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0,
      highlights: 0, shadows: 0, vignette: 0,
      lut: { id: "warm-look", intensity: 0.5 },
      detail: { sharpen: { amount: 0.4, radius: 3, threshold: 1 } },
    };
    const lutPaths = { "warm-look": "/tmp/luts/warm-look.cube" };
    const warnings: string[] = [];
    const filters = buildSegmentLookFilterChain(
      { grade, effect: "none" },
      {
        lutPaths,
        beforeFilters: "trim=start=0:end=1",
        afterFilters: "format=yuv420p",
        inputLabel: "0:v",
        outputLabel: "v0",
        warnings,
      }
    );
    const graph = filters.join(";");
    expect(graph).toContain("split=2[v0_base][v0_lutin]");
    expect(graph).toContain("lut3d=file='/tmp/luts/warm-look.cube':interp=tetrahedral");
    expect(graph).toContain("blend=all_mode=normal:all_opacity=0.500");
    expect(graph).toContain("unsharp=7:7:0.400");
    expect(graph).toContain("format=yuv420p[v0]");
    expect(warnings).toEqual([]);

    const full = buildSegmentLookFilterChain(
      { grade: { ...grade, lut: { id: "warm-look", intensity: 1 } }, effect: "none" },
      {
        lutPaths,
        beforeFilters: "trim=start=0:end=1",
        afterFilters: "format=yuv420p",
        inputLabel: "0:v",
        outputLabel: "v0",
      }
    );
    expect(full.join(";")).toContain("lut3d=file='/tmp/luts/warm-look.cube':interp=tetrahedral");
    expect(full.join(";")).not.toContain("blend=all_mode=normal");
  });

  it("warns and skips a missing LUT, and buildFfmpegArgs reports the warning", () => {
    const missingWarnings: string[] = [];
    const chain = buildSegmentLookFilterChain(
      {
        grade: {
          exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0,
          highlights: 0, shadows: 0, vignette: 0,
          lut: { id: "missing-look", intensity: 0.5 },
        },
        effect: "none",
      },
      {
        lutPaths: {},
        beforeFilters: "trim=start=0:end=1",
        afterFilters: "format=yuv420p",
        inputLabel: "0:v",
        outputLabel: "v0",
        warnings: missingWarnings,
      }
    );
    expect(chain.join(";")).not.toContain("lut3d");
    expect(missingWarnings.join(" ")).toContain("missing-look");

    const plan = validateVideoEditPlan({
      title: "LUT test",
      aspectRatio: "16:9",
      quality: "preview",
      framing: "fit",
      frameRate: 30,
      style: "natural",
      audio: "mute",
      musicVolume: 0.25,
      transition: "cut",
      transitionDurationSeconds: 0.3,
      videoLayers: [],
      overlays: [],
      markers: [],
      segments: [{
        clipNumber: 1,
        startSeconds: 0,
        endSeconds: 2,
        speed: 1,
        volume: 1,
        grade: {
          exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0,
          highlights: 0, shadows: 0, vignette: 0,
          lut: { id: "phone-natural-look", intensity: 0.5 },
        },
      }],
    }, [8]);
    const warnings: string[] = [];
    const args = buildFfmpegArgs(
      plan,
      ["/tmp/clip.mp4"],
      [false],
      "/tmp/out.mp4",
      { lutPaths: { "phone-natural-look": "/tmp/luts/phone-natural-look.cube" }, warnings }
    );
    const filterGraph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(filterGraph).toContain("lut3d=file='/tmp/luts/phone-natural-look.cube'");
    expect(filterGraph).toContain("blend=all_mode=normal:all_opacity=0.500");
  });

  it("computes matching scope stats and clipping warnings", () => {
    const white = solidFrame(255, 255, 255);
    expect(white.stats.clippedHighlightsPct).toBeCloseTo(100);
    expect(white.stats.crushedBlacksPct).toBeCloseTo(0);
    expect(white.stats.meanLuma).toBeCloseTo(1, 2);

    const black = solidFrame(0, 0, 0);
    expect(black.stats.crushedBlacksPct).toBeCloseTo(100);
    expect(black.stats.clippedHighlightsPct).toBeCloseTo(0);

    const report = scopesReport(128, 128, 128);
    expect(report.sampledFrames).toBe(1);
    expect(report.perFrame).toHaveLength(1);
    expect(report.summary.bins.luma).toHaveLength(64 * 64);
    expect(report.summary.histogram).toHaveLength(VIDEO_SCOPE_HISTOGRAM_BINS);

    const baseProbe = {
      duration: 2,
      hasAudio: false,
      width: 1280,
      height: 720,
      frameRate: 30,
      colorTransfer: "bt709",
      colorPrimaries: "bt709",
      hdrMode: "sdr" as const,
    };
    const clipped = createVideoEditQualityReport({
      probe: baseProbe,
      expectedDuration: 2,
      expectedSize: [1280, 720],
      expectedFrameRate: 30,
      audioExpected: false,
      outputBytes: 1000,
      scopes: scopesReport(255, 255, 255),
      colorPolicy: {
        outputHdr: "sdr",
        toneMapSources: [true],
        warnings: [],
        sourceSpaces: ["BT.2020 HLG HDR, 10-bit"],
      },
    });
    const clippedCheck = clipped.checks.find((check) => check.label === "Colour levels (rendered file)");
    expect(clippedCheck?.status).toBe("WARN");
    expect(clippedCheck?.detail).toContain("clipped highlights");
    expect(clipped.colorPipeline?.label).toBe("HDR source, SDR output — tone mapped");
    expect(clipped.colorPipeline?.sourceSpaces).toEqual(["BT.2020 HLG HDR, 10-bit"]);
    expect(clipped.colorPipeline?.toneMapped).toBe(true);
    expect(VideoEditQualityReportSchema.safeParse(clipped).success).toBe(true);

    const clean = createVideoEditQualityReport({
      probe: baseProbe,
      expectedDuration: 2,
      expectedSize: [1280, 720],
      expectedFrameRate: 30,
      audioExpected: false,
      outputBytes: 1000,
      scopes: report,
    });
    expect(clean.checks.find((check) => check.label === "Colour levels (rendered file)")?.status).toBe("PASS");

    const compared = createVideoEditQualityReport({
      probe: baseProbe,
      expectedDuration: 2,
      expectedSize: [1280, 720],
      expectedFrameRate: 30,
      audioExpected: false,
      outputBytes: 1000,
      scopes: report,
      approvedHistogram: scopesReport(255, 255, 255).summary.histogram,
    });
    const compareCheck = compared.checks.find((check) => check.label === "Colour levels (rendered file)");
    expect(compareCheck?.status).toBe("WARN");
    expect(compareCheck?.detail).toContain("approved render");
    expect(histogramDistance([1, 0], [1, 0])).toBe(0);
    expect(histogramDistance([1, 0], [0, 1])).toBe(1);
  });

  it("measures rendered-file scopes from an encoded SDR output", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = mkdtempSync(join(tmpdir(), "mg-scope-render-"));
    try {
      const output = join(workspace, "white.mp4");
      const result = spawnSync(ffmpegPath, [
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=white:s=160x90:r=30:d=2",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", output,
      ]);
      expect(result.status).toBe(0);
      const report = await measureRenderedVideoScopes(output, 2);
      expect(report).toBeDefined();
      expect(report?.sampledFrames).toBe(4);
      expect(report?.perFrame).toHaveLength(4);
      expect(report?.summary.meanLuma).toBeGreaterThan(0.6);
      expect(report?.summary.crushedBlacksPct).toBeLessThan(1);
      expect(report?.summary.bins.luma).toHaveLength(64 * 64);
      expect(report?.perFrame[0]?.histogram).toHaveLength(VIDEO_SCOPE_HISTOGRAM_BINS);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("keeps the old linear look filter output for non-blended grades", () => {
    const filters = buildSegmentLookFilters({
      grade: {
        exposure: 0.2, contrast: 1, saturation: 1, temperature: 0, tint: 0,
        highlights: 0, shadows: 0, vignette: 0,
        lut: { id: "warm-look", intensity: 0.5 },
      },
    }, { lutPaths: { "warm-look": "/tmp/luts/warm-look.cube" } });
    expect(filters).toContain("lut3d=file='/tmp/luts/warm-look.cube':interp=tetrahedral");
  });
});
