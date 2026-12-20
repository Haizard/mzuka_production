import { describe, expect, it } from "vitest";
import { buildFfmpegArgs, getVideoEditExportDuration, validateVideoEditPlan, type VideoEditPlan } from "@/lib/video-edit-plan";
import {
  EXPORT_PRESET_LIST,
  EXPORT_PRESETS,
  buildDeliveryManifest,
  buildDeliveryReadme,
  createDeliveryQc,
  getCaptionDeliveryFile,
  getExportPreset,
  getPresetListedFiles,
  resolvePresetEncodeArgs,
  validateExportPresetForPlan,
  type ExportPreset,
} from "@/lib/video-export-presets";

function makePlan(overrides: Record<string, unknown> = {}, sourceDuration = 120) {
  return validateVideoEditPlan({
    title: "Preset test",
    aspectRatio: "16:9",
    frameRate: 30,
    quality: "preview",
    framing: "fit",
    style: "natural",
    audio: "original",
    musicVolume: 0.25,
    transition: "cut",
    transitionDurationSeconds: 0.3,
    segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: Math.min(sourceDuration, 2), speed: 1, volume: 1, hardCutAfter: false }],
    videoLayers: [],
    overlays: [],
    markers: [],
    ...overrides,
  }, [sourceDuration], { hasMusicTrack: true });
}

function applyPresetFields(plan: VideoEditPlan, presetId: string, extra: Record<string, unknown> = {}): VideoEditPlan {
  const preset = getExportPreset(presetId)!;
  const audioChain = preset.loudnessTarget
    ? { ...(plan.audioChain ?? {}), loudnessTarget: { ...preset.loudnessTarget } }
    : plan.audioChain;
  return {
    ...plan,
    ...(preset.quality ? { quality: preset.quality } : {}),
    ...(preset.aspectRatio ? { aspectRatio: preset.aspectRatio } : {}),
    framing: preset.scaleMode,
    codec: preset.codec,
    ...(audioChain ? { audioChain } : {}),
    exportPresetId: preset.id,
    captionDelivery: preset.captionMode,
    ...extra,
  } as VideoEditPlan;
}

const CLEAN_QC = {
  durationSeconds: 30,
  expectedDurationSeconds: 30,
  hasAudio: true,
  expectsAudio: true,
  loudness: { integratedLufs: -14.2, truePeakDbfs: -1.4 },
  loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 },
  visualDefects: { blackSegments: [], freezeSegments: [] },
  captions: [{ startSeconds: 0, endSeconds: 3, text: "Hello" }],
  captionMode: "burn-in" as const,
};

describe("Gap 10 — platform export presets", () => {
  it("lists the built-in presets with sizes, codecs, loudness, captions and limits", () => {
    const ids = EXPORT_PRESET_LIST.map((preset) => preset.id);
    expect(ids).toEqual([
      "youtube_1080p",
      "youtube_4k",
      "instagram_reel",
      "tiktok",
      "web_1080p",
      "master_archive",
      "broadcast_1080p",
    ]);
    for (const preset of EXPORT_PRESET_LIST) {
      expect(preset.checkedDate).toBe("2026-12-19");
      expect(preset.sourceUrl.startsWith("https://")).toBe(true);
      expect(preset.maxDurationSeconds).toBeGreaterThan(0);
      expect(preset.allowedAspect.length).toBeGreaterThan(0);
      expect(preset.captionOptions).toContain(preset.captionMode);
      expect(preset.notes.length).toBeGreaterThan(10);
    }
    expect(EXPORT_PRESETS.youtube_1080p).toMatchObject({ width: 1920, height: 1080, codec: "h264" });
    expect(EXPORT_PRESETS.youtube_1080p.loudnessTarget).toMatchObject({ lufs: -14, truePeakDb: -1 });
    expect(EXPORT_PRESETS.broadcast_1080p).toMatchObject({ codec: "prores", captionMode: "sidecar-scc" });
    expect(EXPORT_PRESETS.broadcast_1080p.loudnessTarget).toMatchObject({ lufs: -23, truePeakDb: -1 });
    expect(EXPORT_PRESETS.instagram_reel.maxDurationSeconds).toBe(90);
    expect(EXPORT_PRESETS.tiktok.maxDurationSeconds).toBe(600);
    expect(EXPORT_PRESETS.youtube_4k.requires4kSource).toBe(true);
  });

  it("fills a 16:9 plan into a 1080×1920 burn-in Instagram Reel", () => {
    const base = makePlan({ aspectRatio: "16:9", quality: "preview", codec: "hevc" });
    const applied = validateVideoEditPlan(applyPresetFields(base, "instagram_reel"), [120]);
    expect(applied.aspectRatio).toBe("9:16");
    expect(applied.quality).toBe("high");
    expect(applied.codec).toBe("h264");
    expect(applied.framing).toBe("fill");
    expect(applied.captionDelivery).toBe("burn-in");
    expect(applied.audioChain?.loudnessTarget).toMatchObject({ lufs: -14, truePeakDb: -1 });
    expect(applied.exportPresetId).toBe("instagram_reel");
  });

  it("rejects a 2-minute source for the 90 s Reel limit before render", () => {
    const base = makePlan({
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 120, speed: 1, volume: 1, hardCutAfter: false }],
    }, 121);
    const applied = applyPresetFields(base, "instagram_reel");
    expect(getVideoEditExportDuration(applied)).toBeCloseTo(120, 1);
    expect(() => validateVideoEditPlan(applied, [121])).toThrow(/allows at most 90 seconds.*120\.0 s/i);
    const check = validateExportPresetForPlan({
      presetId: "instagram_reel",
      aspectRatio: applied.aspectRatio,
      codec: applied.codec,
      captionDelivery: applied.captionDelivery,
      exportDurationSeconds: 120,
    });
    expect(check.errors[0]).toMatch(/at most 90 seconds/i);
  });

  it("enforces 4K source, aspect, caption mode and cover frame rules", () => {
    const needFourK = validateExportPresetForPlan({
      presetId: "youtube_4k",
      aspectRatio: "16:9",
      codec: "hevc",
      exportDurationSeconds: 60,
      sourceSizes: [{ width: 1920, height: 1080 }],
    });
    expect(needFourK.errors[0]).toMatch(/needs a 4K source/i);
    expect(validateExportPresetForPlan({
      presetId: "youtube_4k",
      aspectRatio: "16:9",
      codec: "hevc",
      exportDurationSeconds: 60,
      sourceSizes: [{ width: 3840, height: 2160 }],
    }).errors).toEqual([]);

    expect(validateExportPresetForPlan({
      presetId: "youtube_1080p",
      aspectRatio: "9:16",
      codec: "h264",
      exportDurationSeconds: 30,
    }).errors[0]).toMatch(/needs a 16:9 frame/i);

    expect(validateExportPresetForPlan({
      presetId: "youtube_1080p",
      aspectRatio: "16:9",
      codec: "h264",
      captionDelivery: "sidecar-scc",
      exportDurationSeconds: 30,
    }).errors[0]).toMatch(/does not allow caption mode/i);

    expect(validateExportPresetForPlan({
      presetId: "web_1080p",
      aspectRatio: "16:9",
      codec: "h264",
      captionDelivery: "embed-mov-text",
      exportDurationSeconds: 30,
    }).errors).toEqual([]);
    expect(validateExportPresetForPlan({
      presetId: "web_1080p",
      aspectRatio: "16:9",
      codec: "prores",
      captionDelivery: "embed-mov-text",
      exportDurationSeconds: 30,
    }).errors[0]).toMatch(/MP4 file/i);

    expect(validateExportPresetForPlan({
      presetId: "youtube_1080p",
      aspectRatio: "16:9",
      codec: "h264",
      posterFrame: { source: "frame", timeSeconds: 45 },
      exportDurationSeconds: 30,
    }).errors[0]).toMatch(/must be inside the exported video/i);
    expect(validateExportPresetForPlan({
      presetId: "youtube_1080p",
      aspectRatio: "16:9",
      codec: "h264",
      posterFrame: { source: "frame", timeSeconds: 12 },
      exportDurationSeconds: 30,
    }).errors).toEqual([]);

    const smallSource = validateExportPresetForPlan({
      presetId: "youtube_1080p",
      aspectRatio: "16:9",
      codec: "h264",
      exportDurationSeconds: 30,
      sourceSizes: [{ width: 1280, height: 720 }],
    });
    expect(smallSource.errors).toEqual([]);
    expect(smallSource.warnings[0]).toMatch(/smaller than 1920×1080/i);
  });

  it("applies preset bitrate, CRF, pixel format and audio args to codec args", () => {
    const x264Base = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p"];
    const yt = resolvePresetEncodeArgs({
      preset: EXPORT_PRESETS.youtube_1080p,
      videoArgs: x264Base,
      audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    });
    expect(yt.videoArgs).toContain("-b:v");
    expect(yt.videoArgs[yt.videoArgs.indexOf("-b:v") + 1]).toBe("12M");
    expect(yt.videoArgs).not.toContain("-crf");
    expect(yt.videoArgs[yt.videoArgs.indexOf("-preset") + 1]).toBe("medium");
    expect(yt.audioArgs).toEqual(["-c:a", "aac", "-b:a", "192k"]);

    const web = resolvePresetEncodeArgs({
      preset: EXPORT_PRESETS.web_1080p,
      videoArgs: x264Base,
      audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    });
    expect(web.videoArgs[web.videoArgs.indexOf("-crf") + 1]).toBe("22");
    expect(web.videoArgs).not.toContain("-b:v");
    expect(web.audioArgs).toEqual(["-c:a", "aac", "-b:a", "128k"]);

    const yt4k = resolvePresetEncodeArgs({
      preset: EXPORT_PRESETS.youtube_4k,
      videoArgs: ["-c:v", "libx265", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"],
      audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    });
    expect(yt4k.videoArgs[yt4k.videoArgs.indexOf("-b:v") + 1]).toBe("45M");
    expect(yt4k.videoArgs[yt4k.videoArgs.indexOf("-pix_fmt") + 1]).toBe("yuv420p10le");
    expect(yt4k.audioArgs).toEqual(["-c:a", "aac", "-b:a", "256k"]);

    const archive = resolvePresetEncodeArgs({
      preset: EXPORT_PRESETS.master_archive,
      videoArgs: ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"],
      audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    });
    expect(archive.videoArgs).toEqual(["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"]);
    expect(archive.audioArgs).toEqual(["-c:a", "pcm_s16le"]);
  });

  it("omits burned-in caption inputs when captions use a sidecar or embed mode", () => {
    const plan = makePlan({
      captions: [{ startSeconds: 0, endSeconds: 1, text: "Hello" }],
    });
    const burnPlan = applyPresetFields(plan, "instagram_reel");
    const burnArgs = buildFfmpegArgs(burnPlan, ["input.mp4"], [true], "out.mp4", {
      captionPaths: ["caption-0.png"],
      burnCaptions: true,
    });
    expect(burnArgs.filter((arg) => arg === "caption-0.png")).toHaveLength(1);

    const sidecarPlan = applyPresetFields(plan, "youtube_1080p", { captionDelivery: "sidecar-srt" });
    const sidecarArgs = buildFfmpegArgs(sidecarPlan, ["input.mp4"], [true], "out.mp4", {
      burnCaptions: false,
    });
    expect(sidecarArgs).not.toContain("caption-0.png");
    expect(() => buildFfmpegArgs(sidecarPlan, ["input.mp4"], [true], "out.mp4", {
      captionPaths: ["caption-0.png"],
      burnCaptions: true,
    })).not.toThrow();
  });

  it("names caption sidecars and lists the package contents", () => {
    expect(getCaptionDeliveryFile("sidecar-srt")).toEqual({ name: "captions.srt", mimeType: "application/x-subrip" });
    expect(getCaptionDeliveryFile("sidecar-vtt")).toEqual({ name: "captions.vtt", mimeType: "text/vtt" });
    expect(getCaptionDeliveryFile("sidecar-scc")).toEqual({ name: "captions.scc", mimeType: "text/plain" });
    expect(getCaptionDeliveryFile("burn-in")).toBeNull();
    expect(getCaptionDeliveryFile("embed-mov-text")).toBeNull();
    expect(getPresetListedFiles(EXPORT_PRESETS.youtube_1080p, "sidecar-srt")).toEqual([
      "video.mp4",
      "captions.srt",
      "thumbnail.jpg",
      "manifest.json",
      "readme.txt",
    ]);
    expect(getPresetListedFiles(EXPORT_PRESETS.broadcast_1080p, "sidecar-scc")).toEqual([
      "video.mov",
      "captions.scc",
      "thumbnail.jpg",
      "manifest.json",
      "readme.txt",
    ]);
    expect(getPresetListedFiles(EXPORT_PRESETS.instagram_reel, "burn-in")).toEqual([
      "video.mp4",
      "captions burned into video",
      "thumbnail.jpg",
      "manifest.json",
      "readme.txt",
    ]);
  });

  it("passes clean delivery QC and blocks hard failures with listed reasons", () => {
    const preset = EXPORT_PRESETS.instagram_reel;
    const clean = createDeliveryQc({ preset, ...CLEAN_QC });
    expect(clean.pass).toBe(true);
    expect(clean.blocking).toEqual([]);

    const offLoudness = createDeliveryQc({
      preset,
      ...CLEAN_QC,
      loudness: { integratedLufs: -16.5, truePeakDbfs: -1.4 },
    });
    expect(offLoudness.pass).toBe(false);
    expect(offLoudness.blocking[0]).toMatch(/target is -14 LUFS ±1/i);

    const peak = createDeliveryQc({
      preset,
      ...CLEAN_QC,
      loudness: { integratedLufs: -14.1, truePeakDbfs: 0.3 },
    });
    expect(peak.pass).toBe(false);
    expect(peak.blocking[0]).toMatch(/at or below -1 dBFS/i);

    const missingAudio = createDeliveryQc({ preset, ...CLEAN_QC, hasAudio: false });
    expect(missingAudio.pass).toBe(false);
    expect(missingAudio.blocking.join(" ")).toMatch(/no audio stream/i);

    const black = createDeliveryQc({
      preset,
      ...CLEAN_QC,
      visualDefects: { blackSegments: [{ start: 4, end: 7 }], freezeSegments: [] },
    });
    expect(black.pass).toBe(false);
    expect(black.blocking.join(" ")).toMatch(/Black interval detected: 4\.0–7\.0 s/i);

    const shortBlack = createDeliveryQc({
      preset,
      ...CLEAN_QC,
      visualDefects: { blackSegments: [{ start: 4, end: 4.8 }], freezeSegments: [] },
    });
    expect(shortBlack.pass).toBe(true);

    const badCaption = createDeliveryQc({
      preset,
      ...CLEAN_QC,
      captions: [{ startSeconds: 25, endSeconds: 33, text: "Too late" }],
    });
    expect(badCaption.pass).toBe(false);
    expect(badCaption.blocking.join(" ")).toMatch(/caption cue.*fall outside the video/i);

    const tooLong = createDeliveryQc({
      preset,
      ...CLEAN_QC,
      durationSeconds: 95,
      expectedDurationSeconds: 95,
    });
    expect(tooLong.pass).toBe(false);
    expect(tooLong.blocking.join(" ")).toMatch(/limit is 90 s/i);

    const noCaptions = createDeliveryQc({ preset, ...CLEAN_QC, captions: [] });
    expect(noCaptions.pass).toBe(true);
    expect(noCaptions.warnings[0]).toMatch(/no caption cues/i);
  });

  it("builds a manifest with video SHA-256, preset details and QC summary, plus a readme", () => {
    const preset = EXPORT_PRESETS.youtube_1080p;
    const qc = createDeliveryQc({ preset, ...CLEAN_QC });
    const manifest = buildDeliveryManifest({
      jobId: "job-123",
      title: "Client cut",
      preset,
      captionMode: "sidecar-srt",
      createdAt: "2026-12-19T12:00:00.000Z",
      video: {
        filename: "video.mp4",
        codec: "h264",
        extension: "mp4",
        width: 1920,
        height: 1080,
        durationSeconds: 30,
        sizeBytes: 123456,
        sha256: "a".repeat(64),
      },
      loudness: { targetLufs: -14, measuredLufs: -14.2, truePeakDb: -1.4, pass: true },
      captionCueCount: 1,
      qc,
      files: [
        { name: "video.mp4", mimeType: "video/mp4", sizeBytes: 123456, sha256: "a".repeat(64) },
        { name: "captions.srt", mimeType: "application/x-subrip", sizeBytes: 56, sha256: "b".repeat(64) },
        { name: "thumbnail.jpg", mimeType: "image/jpeg", sizeBytes: 2345, sha256: "c".repeat(64) },
      ],
    });
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.sourceJobId).toBe("job-123");
    expect(manifest.preset).toMatchObject({ id: "youtube_1080p", checkedDate: "2026-12-19" });
    expect(manifest.output.sha256).toBe("a".repeat(64));
    expect(manifest.captions).toEqual({ mode: "sidecar-srt", cueCount: 1, files: ["captions.srt"] });
    expect(manifest.qc.pass).toBe(true);
    expect(manifest.qc.checks.length).toBeGreaterThan(3);
    expect(manifest.files.map((file) => file.name)).toContain("video.mp4");

    const readme = buildDeliveryReadme({ manifest, preset: preset as ExportPreset });
    expect(readme).toContain("Delivery package: Client cut");
    expect(readme).toContain("a".repeat(64));
    expect(readme).toContain("YouTube 1080p");
    expect(readme).toContain("[PASS]");
    expect(readme).toContain("does not guarantee platform acceptance");
  });
});
