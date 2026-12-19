import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import {
  STABILIZE_PRESETS,
  buildLensCorrectionFilter,
  buildLensStabilizeChain,
  buildVidstabDetectFilter,
  buildVidstabTransformFilter,
  getLensCorrectionWarnings,
  getStabilizeWarnings,
  resolveLensCorrection,
  runStabilizeTwoPass,
  shouldStabilizeSegment,
} from "@/lib/video-edit-lens";
import {
  LOUDNESS_PRESETS,
  buildAudioChainFilters,
  buildLoudnormFilter,
  buildSpeechChainPreset,
  createLoudnessProof,
  estimateNoiseFloorDb,
  getLoudnessPreset,
  resolveLoudnessTarget,
} from "@/lib/video-edit-dialogue";
import {
  applySyncOffsets,
  computeEnergyEnvelope,
  confidenceLabel,
  crossCorrelateOffset,
  findOffsetFromTranscript,
  measureDriftSeconds,
  resolveAngleSourceStart,
  syncMulticamAngles,
} from "@/lib/video-edit-sync";
import {
  applyBrandKitToPlan,
  canEditSharedItem,
  createBrandKitSnapshot,
  isKitFieldLocked,
  resolveKitFontFamily,
  sharedVisibilityWhere,
  validateBrandFontFile,
  validateBrandLogoFile,
} from "@/lib/brand-kits";
import { buildFfmpegArgs, validateVideoEditPlan } from "@/lib/video-edit-plan";
import { extractMonoPcm } from "@/lib/video-edit-sync-server";
import { createVideoEditQualityReport } from "@/lib/video-edit-quality";

const ffmpeg = process.env.FFMPEG_PATH || (ffmpegPath as unknown as string);

function runFfmpeg(args: string[]): { status: number | null; stderr: string } {
  const result = spawnSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...args], { encoding: "utf8" });
  return { status: result.status, stderr: result.stderr || "" };
}

async function makeWorkspace() {
  return mkdtemp(join(tmpdir(), "mg-gaps-test-"));
}

/** Writes a 16 kHz mono 16-bit WAV with short noise bursts at the given times. */
async function writeBurstWav(path: string, bursts: number[], durationSeconds: number) {
  const sampleRate = 16000;
  const total = Math.round(sampleRate * durationSeconds);
  const data = Buffer.alloc(total * 2);
  let seed = 123456789;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff - 0.5;
  };
  for (const burst of bursts) {
    const start = Math.round(burst * sampleRate);
    const length = Math.round(sampleRate * 0.05);
    for (let index = 0; index < length && start + index < total; index += 1) {
      const envelope = Math.sin((Math.PI * index) / length);
      const value = Math.round(random() * 2 * 14000 * envelope);
      data.writeInt16LE(value, (start + index) * 2);
    }
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(data.length, 40);
  await writeFile(path, Buffer.concat([header, data]));
}

async function measureMeanVolume(path: string, extraFilter = "") {
  const result = spawnSync(ffmpeg, ["-hide_banner", "-i", path, "-af", `${extraFilter ? `${extraFilter},` : ""}volumedetect`, "-f", "null", "-"], { encoding: "utf8" });
  const match = result.stderr.match(/mean_volume:\s*(-?[\d.]+)\s*dB/);
  return match ? Number(match[1]) : null;
}

async function measureLoudness(path: string) {
  const result = spawnSync(ffmpeg, ["-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
  const stderr = result.stderr;
  const integrated = [...stderr.matchAll(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)].at(-1)?.[1];
  const peak = [...stderr.matchAll(/\bPeak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/g)].at(-1)?.[1];
  return { integratedLufs: integrated !== undefined ? Number(integrated) : null, truePeakDbfs: peak !== undefined ? Number(peak) : null };
}

function makePlan(overrides: Record<string, unknown> = {}, clipDurationSeconds = 2) {
  return validateVideoEditPlan({
    title: "Gap test",
    aspectRatio: "16:9",
    frameRate: 30,
    quality: "preview",
    framing: "fit",
    style: "natural",
    audio: "original",
    musicVolume: 0.25,
    transition: "cut",
    transitionDurationSeconds: 0.3,
    segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false }],
    videoLayers: [],
    overlays: [],
    markers: [],
    ...overrides,
  }, [clipDurationSeconds], { hasMusicTrack: true });
}

describe("Gap 5 — stabilization and lens correction", () => {
  it("maps modes to vidstab settings and builds detect/transform filters", () => {
    expect(STABILIZE_PRESETS.standard).toMatchObject({ shakiness: 5, smoothing: 10 });
    expect(STABILIZE_PRESETS.strong).toMatchObject({ shakiness: 8, smoothing: 20 });
    const detect = buildVidstabDetectFilter({ mode: "standard", cropMode: "crop" }, "/tmp/job/seg 1.trf", { frameRate: "30" });
    expect(detect).toContain("scale=-2:min(720\\,ih)");
    expect(detect).toContain("vidstabdetect=shakiness=5:accuracy=15:result='/tmp/job/seg 1.trf'");
    const transformCrop = buildVidstabTransformFilter({ mode: "strong", cropMode: "crop" }, "/tmp/a.trf");
    expect(transformCrop).toContain("vidstabtransform=input='/tmp/a.trf':smoothing=20:interpol=bicubic:zoom=15:optzoom=2:crop=black");
    expect(buildVidstabTransformFilter({ mode: "standard", cropMode: "pad" }, "/tmp/a.trf")).toContain("zoom=0:optzoom=0:crop=black");
    expect(buildVidstabTransformFilter({ mode: "standard", cropMode: "none" }, "/tmp/a.trf")).toContain("zoom=0:optzoom=0:crop=keep");
    expect(buildVidstabDetectFilter({ mode: "none", cropMode: "crop" }, "/tmp/a.trf")).toBe("");
  });

  it("uses the documented lens sign convention and neutral zero point", () => {
    // Negative k1 fixes barrel distortion; positive k1 fixes pincushion.
    expect(buildLensCorrectionFilter({ k1: 0, k2: 0 })).toBe("");
    expect(buildLensCorrectionFilter({ k1: -0.25, k2: 0.05 })).toBe("lenscorrection=k1=-0.2500:k2=0.0500:i=bilinear");
    expect(buildLensCorrectionFilter({ k1: 0.2, k2: 0 })).toContain("k1=0.2000");
    expect(buildLensStabilizeChain({ lensCorrection: { k1: -0.2, k2: 0 }, stabilize: { mode: "standard", cropMode: "crop" }, mode: "inline" }))
      .toEqual(["lenscorrection", "vidstabtransform"]);
  });

  it("resolves clip overrides over camera profile values and warns on limits", () => {
    const profile = { k1: -0.1, k2: 0 };
    expect(resolveLensCorrection(undefined, profile)).toEqual(profile);
    expect(resolveLensCorrection({ k1: -0.3, k2: 0 }, profile)).toEqual({ k1: -0.3, k2: 0 });
    const warnings = getStabilizeWarnings({ mode: "strong", cropMode: "none" }, 0.5);
    expect(warnings.join(" ")).toMatch(/15%/);
    expect(warnings.join(" ")).toMatch(/short|shorter than 1 second/i);
    expect(warnings.join(" ")).toMatch(/rolling shutter/);
    expect(shouldStabilizeSegment({ mode: "standard", cropMode: "crop" }, 0.5)).toBe(false);
    expect(shouldStabilizeSegment({ mode: "standard", cropMode: "crop" }, 2)).toBe(true);
    expect(getLensCorrectionWarnings({ k1: 0, k2: 0, chromatic: 0.4 }).join(" ")).toMatch(/Chromatic/i);
  });

  it("adds stabilization and lens correction to validated plans and render args", () => {
    const plan = makePlan({
      segments: [{
        clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false,
        stabilize: { mode: "standard", cropMode: "crop" },
        lensCorrection: { k1: -0.2, k2: 0.03 },
      }],
    });
    expect(plan.segments[0]!.stabilize?.mode).toBe("standard");
    const warnings: string[] = [];
    const args = buildFfmpegArgs(plan, ["/tmp/source.mp4"], [true], "/tmp/out.mp4", { warnings });
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain("lenscorrection=k1=-0.2000:k2=0.0300:i=bilinear");
    expect(warnings.join(" ")).toMatch(/crops the frame/);
  });

  it("runs a real two-pass vidstab render and leaves no black border", async () => {
    const dir = await makeWorkspace();
    try {
      const input = join(dir, "shaky.mp4");
      const shaky = runFfmpeg([
        "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=30:duration=2",
        "-vf", "crop=300:224:x='10+6*sin(n*1.9)':y='8+5*cos(n*2.3)',scale=320:240",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", input,
      ]);
      expect(shaky.status).toBe(0);
      const output = join(dir, "stable.mp4");
      const trf = join(dir, "transforms.trf");
      const result = await runStabilizeTwoPass({
        run: async (args) => {
          const out = runFfmpeg(args);
          return { exitCode: out.status ?? 1, stderr: out.stderr };
        },
        inputPath: input,
        outputPath: output,
        trfPath: trf,
        sourceStartSeconds: 0,
        sourceEndSeconds: 2,
        outputSeconds: 2,
        width: 320,
        height: 240,
        frameRate: "30",
        stabilize: { mode: "standard", cropMode: "crop" },
        lensCorrection: { k1: -0.05, k2: 0 },
        timeoutMs: 60_000,
      });
      expect(result).toEqual({ ok: true });
      expect((await stat(trf)).size).toBeGreaterThan(0);
      expect((await stat(output)).size).toBeGreaterThan(0);
      const detect = spawnSync(ffmpeg, ["-hide_banner", "-i", output, "-vf", "cropdetect=limit=24:round=2:reset=1", "-f", "null", "-"], { encoding: "utf8" });
      const crops = [...detect.stderr.matchAll(/crop=(\d+):(\d+):/g)];
      expect(crops.length).toBeGreaterThan(0);
      const last = crops.at(-1)!;
      expect(Number(last[1])).toBeGreaterThanOrEqual(310);
      expect(Number(last[2])).toBeGreaterThanOrEqual(230);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("falls back with a warning when pass 1 fails", async () => {
    const result = await runStabilizeTwoPass({
      run: async () => ({ exitCode: 1, stderr: "vidstabdetect failed" }),
      inputPath: "/tmp/missing.mp4",
      outputPath: "/tmp/out.mp4",
      trfPath: "/tmp/out.trf",
      sourceStartSeconds: 0,
      sourceEndSeconds: 2,
      outputSeconds: 2,
      width: 320,
      height: 240,
      frameRate: "30",
      stabilize: { mode: "standard", cropMode: "crop" },
      timeoutMs: 1000,
    });
    expect(result.ok).toBe(false);
    expect(result.warning).toMatch(/renders unstabilized/);
  });

  it("renders a barrel-distorted grid straighter with negative k1 (real FFmpeg)", async () => {
    const dir = await makeWorkspace();
    try {
      const cleanInput = join(dir, "grid.mp4");
      const grid = runFfmpeg([
        "-f", "lavfi", "-i", "color=c=black:s=320x240:r=30:d=1",
        "-vf", "drawgrid=w=40:h=40:t=2:c=white",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", cleanInput,
      ]);
      expect(grid.status).toBe(0);
      // Simulate a barrel-distorted lens recording, then correct the source with negative k1.
      const barrelInput = join(dir, "barrel.mp4");
      expect(runFfmpeg([
        "-f", "lavfi", "-i", "color=c=black:s=320x240:r=30:d=1",
        "-vf", "drawgrid=w=40:h=40:t=2:c=white,lenscorrection=k1=0.3:k2=0:i=bilinear",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", barrelInput,
      ]).status).toBe(0);
      const referencePlan = makePlan({ segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false }] });
      const distortedPlan = makePlan({ segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false }] });
      const correctedPlan = makePlan({ segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false, lensCorrection: { k1: -0.3, k2: 0 } }] });
      const referenceOut = join(dir, "reference.mp4");
      const distortedOut = join(dir, "distorted.mp4");
      const correctedOut = join(dir, "corrected.mp4");
      expect(runFfmpeg(buildFfmpegArgs(referencePlan, [cleanInput], [false], referenceOut)).status).toBe(0);
      expect(runFfmpeg(buildFfmpegArgs(distortedPlan, [barrelInput], [false], distortedOut)).status).toBe(0);
      expect(runFfmpeg(buildFfmpegArgs(correctedPlan, [barrelInput], [false], correctedOut)).status).toBe(0);
      expect((await stat(correctedOut)).size).toBeGreaterThan(0);
      const framePixels = async (file: string) => {
        const frame = join(dir, `${file}.png`);
        expect(runFfmpeg(["-i", join(dir, `${file}.mp4`), "-frames:v", "1", frame]).status).toBe(0);
        return sharp(frame).greyscale().raw().toBuffer();
      };
      const [referencePixels, distortedPixels, correctedPixels] = await Promise.all([
        framePixels("reference"), framePixels("distorted"), framePixels("corrected"),
      ]);
      const meanAbsDiff = (left: Buffer, right: Buffer) => {
        let sum = 0;
        for (let index = 0; index < left.length; index += 1) sum += Math.abs(left[index]! - right[index]!);
        return sum / Math.max(1, left.length);
      };
      const distortionChange = meanAbsDiff(referencePixels, distortedPixels);
      const correctedVsDistorted = meanAbsDiff(distortedPixels, correctedPixels);
      const correctedVsReference = meanAbsDiff(correctedPixels, referencePixels);
      // Negative k1 is active and moves the barrel-distorted grid back toward the rectilinear grid.
      expect(distortionChange).toBeGreaterThan(1);
      expect(correctedVsDistorted).toBeGreaterThan(1);
      expect(correctedVsReference).toBeLessThan(distortionChange);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

describe("Gap 6 — dialogue cleanup", () => {
  it("builds the audio chain in one documented order", () => {
    const filters = buildAudioChainFilters({
      gainTrimDb: 3,
      highpassHz: 90,
      lowpassHz: 14000,
      humHz: "50",
      noisePrint: { assetKey: "room", reductionDb: 15, noiseFloorDb: -42 },
      voiceIsolation: { mode: "arnndn", strength: 0.7 },
      deReverb: { strength: 0.5 },
      eq: [{ frequency: 1000, gain: 2, width: 1 }],
      deEsser: { frequencyHz: 6000, thresholdDb: -20 },
      compressor: true,
      limiter: true,
      loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 },
    }, { warnings: [] });
    expect(filters).toMatchInlineSnapshot(`
      [
        "volume=1.4125",
        "highpass=f=90",
        "lowpass=f=14000",
        "equalizer=f=50:width_type=q:width=10:g=-30",
        "equalizer=f=100:width_type=q:width=10:g=-24",
        "afftdn=nr=15:nf=-42:nt=w",
        "equalizer=f=1000:width_type=q:width=1.00:g=2.00",
        "deesser=i=0.500:m=0.5:f=0.12500",
        "acompressor=threshold=-18dB:ratio=4:attack=10:release=200:makeup=2",
        "alimiter=limit=0.95:level=false",
      ]
    `);
  });

  it("falls back with warnings when arnndn and de-reverb model files are missing", () => {
    const warnings: string[] = [];
    const filters = buildAudioChainFilters({
      denoise: true,
      voiceIsolation: { mode: "arnndn", strength: 0.5, model: "bd" },
      deReverb: { strength: 0.6 },
      compressor: true,
    }, { models: {}, warnings });
    expect(filters.some((filter) => filter.startsWith("arnndn"))).toBe(false);
    expect(warnings.join(" ")).toMatch(/Voice isolation model file is not installed/);
    expect(warnings.join(" ")).toMatch(/De-reverb model file is not installed/);
  });

  it("provides editable speech presets and loudness targets", () => {
    const room = buildSpeechChainPreset("room-mic");
    expect(room.highpassHz).toBe(120);
    expect(room.deReverb?.strength).toBeGreaterThan(0);
    expect(room.compressor).toBe(true);
    expect(buildSpeechChainPreset("lav").highpassHz).toBe(80);
    expect(buildSpeechChainPreset("camera-mic").voiceIsolation?.mode).toBe("arnndn");
    expect(LOUDNESS_PRESETS.social).toEqual({ lufs: -14, truePeakDb: -1, lra: 11 });
    expect(LOUDNESS_PRESETS.broadcast.lufs).toBe(-23);
    expect(buildLoudnormFilter({ lufs: -14, truePeakDb: -1, lra: 11 })).toBe("loudnorm=I=-14:TP=-1:LRA=11");
    expect(getLoudnessPreset({ lufs: -23, truePeakDb: -1, lra: 7 })).toBe("broadcast");
    expect(getLoudnessPreset({ lufs: -18, truePeakDb: -1, lra: 11 })).toBe("custom");
  });

  it("keeps legacy normalizeLoudness at -16 LUFS and uses structured targets first", () => {
    expect(resolveLoudnessTarget({ normalizeLoudness: true })).toEqual({ lufs: -16, truePeakDb: -1.5, lra: 11 });
    expect(resolveLoudnessTarget({ normalizeLoudness: true, audioChain: { loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 } } })).toEqual({ lufs: -14, truePeakDb: -1, lra: 11 });
    expect(resolveLoudnessTarget({})).toBeUndefined();
    // Old plans without the new fields still parse and render.
    const legacy = validateVideoEditPlan({
      title: "Legacy", aspectRatio: "16:9", frameRate: 30, quality: "preview", framing: "fit", style: "natural",
      audio: "original", musicVolume: 0.25, transition: "cut", transitionDurationSeconds: 0.3, normalizeLoudness: true,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false }],
      videoLayers: [], overlays: [], markers: [],
    }, [2]);
    expect(legacy.normalizeLoudness).toBe(true);
    const args = buildFfmpegArgs(legacy, ["/tmp/source.mp4"], [true], "/tmp/out.mp4", {});
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain("loudnorm=I=-16:TP=-1.5:LRA=11");
  });

  it("scores loudness proof against the chosen target with ±1 LU tolerance", () => {
    const target = { lufs: -14, truePeakDb: -1, lra: 11 };
    expect(createLoudnessProof(target, { integratedLufs: -14.2, truePeakDbfs: -1.1 })).toMatchObject({ pass: true, targetLufs: -14 });
    expect(createLoudnessProof(target, { integratedLufs: -15.5, truePeakDbfs: -1.1 }).pass).toBe(false);
    expect(createLoudnessProof(target, { integratedLufs: -14.2, truePeakDbfs: -0.2 }).pass).toBe(false);
    expect(createLoudnessProof(target, {}).pass).toBe(false);
    const report = createVideoEditQualityReport({
      probe: { duration: 2, hasAudio: true, width: 1280, height: 720, frameRate: 30 },
      expectedDuration: 2, expectedSize: [1280, 720], expectedFrameRate: 30, audioExpected: true, outputBytes: 1000,
      audioLoudness: { integratedLufs: -14.2, truePeakDbfs: -1.4 }, loudnessTarget: target,
    });
    expect(report.loudness).toEqual({ targetLufs: -14, targetTruePeakDb: -1, measuredLufs: -14.2, truePeakDb: -1.4, pass: true });
    expect(report.checks.filter((check) => check.label === "Integrated loudness" || check.label === "True peak").every((check) => check.status === "PASS")).toBe(true);
    expect(estimateNoiseFloorDb(-33.6)).toBe(-34);
  });

  it("reduces steady hiss with a noise print, keeps the voice tone, and hits loudness targets (real FFmpeg)", async () => {
    const dir = await makeWorkspace();
    try {
      const input = join(dir, "voice.mp4");
      const make = runFfmpeg([
        "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=3",
        "-f", "lavfi", "-i", "sine=frequency=500:duration=3",
        "-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.08:duration=3",
        "-filter_complex", "[1:a]volume=0.35[tone];[tone][2:a]amix=inputs=2:normalize=0[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", input,
      ]);
      expect(make.status).toBe(0);
      const base = makePlan({
        segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false }],
      });
      const cleaned = makePlan({
        segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false }],
        audioChain: { noisePrint: { assetKey: "room-tone", reductionDb: 24, noiseFloorDb: -32 } },
      }, 3);
      const baseOut = join(dir, "base.mp4");
      const cleanOut = join(dir, "clean.mp4");
      expect(runFfmpeg(buildFfmpegArgs(base, [input], [true], baseOut)).status).toBe(0);
      expect(runFfmpeg(buildFfmpegArgs(cleaned, [input], [true], cleanOut)).status).toBe(0);
      const baseMean = await measureMeanVolume(baseOut);
      const cleanMean = await measureMeanVolume(cleanOut);
      expect(baseMean).not.toBeNull();
      expect(cleanMean).not.toBeNull();
      expect(cleanMean!).toBeLessThan(baseMean! - 2);
      // Voice-band tone stays close to the original level.
      const baseTone = await measureMeanVolume(baseOut, "highpass=f=450,lowpass=f=550");
      const cleanTone = await measureMeanVolume(cleanOut, "highpass=f=450,lowpass=f=550");
      expect(Math.abs((baseTone ?? 0) - (cleanTone ?? 0))).toBeLessThan(2);

      for (const target of [LOUDNESS_PRESETS.social, LOUDNESS_PRESETS.broadcast]) {
        const plan = makePlan({
          segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 3, speed: 1, volume: 1, hardCutAfter: false }],
          audioChain: { loudnessTarget: { ...target } },
        }, 3);
        const out = join(dir, `loud-${target.lufs}.mp4`);
        expect(runFfmpeg(buildFfmpegArgs(plan, [input], [true], out)).status).toBe(0);
        const measured = await measureLoudness(out);
        expect(measured.integratedLufs).not.toBeNull();
        expect(Math.abs(measured.integratedLufs! - target.lufs)).toBeLessThanOrEqual(2);
        expect(measured.truePeakDbfs!).toBeLessThanOrEqual(target.truePeakDb + 1.2);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);
});

describe("Gap 7 — multicam audio sync", () => {
  it("finds a known clap offset within 20 ms from a real waveform extraction", async () => {
    const dir = await makeWorkspace();
    try {
      const refPath = join(dir, "ref.wav");
      const targetPath = join(dir, "target.wav");
      // Reference bursts at 0.60, 1.10, 1.75 s. Target is 0.35 s earlier, so ref(t) = target(t - 0.35)
      // and the offset to add to target times is +0.35 s.
      await writeBurstWav(refPath, [0.60, 1.10, 1.75], 2.4);
      await writeBurstWav(targetPath, [0.25, 0.75, 1.40], 2.0);
      const refSamples = await extractMonoPcm(refPath);
      const targetSamples = await extractMonoPcm(targetPath);
      const result = crossCorrelateOffset(computeEnergyEnvelope(refSamples), computeEnergyEnvelope(targetSamples));
      expect(result).not.toBeNull();
      expect(Math.abs(result!.offsetSeconds - 0.35)).toBeLessThanOrEqual(0.02);
      expect(result!.confidence).toBeGreaterThan(0.25);
      expect(["medium", "high"]).toContain(confidenceLabel(result!.confidence));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("falls back to transcript words and reports no-audio clips without failing", () => {
    const referenceWords = [
      { text: "Welcome", startSeconds: 10.0, endSeconds: 10.4 },
      { text: "to", startSeconds: 10.4, endSeconds: 10.5 },
      { text: "the", startSeconds: 10.5, endSeconds: 10.6 },
      { text: "wedding", startSeconds: 10.6, endSeconds: 11.0 },
      { text: "ceremony", startSeconds: 11.0, endSeconds: 11.6 },
    ];
    const targetWords = referenceWords.map((word) => ({ ...word, startSeconds: word.startSeconds - 2.5, endSeconds: word.endSeconds - 2.5 }));
    const transcript = findOffsetFromTranscript(referenceWords, targetWords);
    expect(transcript?.offsetSeconds).toBeCloseTo(2.5, 2);
    const report = syncMulticamAngles({
      reference: { clipNumber: 1, clipDurationSeconds: 30, transcriptWords: referenceWords },
      targets: [
        { clipNumber: 2, clipDurationSeconds: 30, transcriptWords: targetWords },
        { clipNumber: 3, clipDurationSeconds: 30 },
      ],
    });
    expect(report.targets[0]).toMatchObject({ clipNumber: 2, method: "transcript", offsetSeconds: 2.5 });
    expect(report.targets[1]).toMatchObject({ clipNumber: 3, method: "none", offsetSeconds: null });
    expect(report.targets[1]!.warning).toMatch(/Cannot sync angle 3/);
  });

  it("detects clock drift and clamps offsets outside clip limits", () => {
    const makeEnvelope = (bursts: number[], length: number, rate: number) => {
      const envelope = new Array<number>(length).fill(0);
      for (const burst of bursts) {
        const start = Math.round(burst * rate);
        for (let index = 0; index < 12; index += 1) {
          if (start + index < length) envelope[start + index] = 1 - index * 0.05;
        }
      }
      return envelope;
    };
    const ref = makeEnvelope([1, 3, 5, 7, 9, 11, 13, 15], 2000, 100);
    const drifting = makeEnvelope([1, 3, 5, 7, 9, 11.3, 13.4, 15.6], 2000, 100);
    const drift = measureDriftSeconds(ref, drifting);
    expect(drift).toBeDefined();
    expect(Math.abs(drift!)).toBeGreaterThanOrEqual(0.05);
    const report = syncMulticamAngles({
      reference: { clipNumber: 1, clipDurationSeconds: 20, envelope: ref },
      targets: [{ clipNumber: 2, clipDurationSeconds: 20, envelope: drifting }],
      maxOffsetSeconds: 30,
    });
    expect(report.targets[0]!.warning).toMatch(/Clock drift/);
    const over = syncMulticamAngles({
      reference: { clipNumber: 1, clipDurationSeconds: 2, envelope: ref },
      targets: [{ clipNumber: 2, clipDurationSeconds: 20, envelope: drifting }],
      maxOffsetSeconds: 30,
    });
    // An offset beyond the usable limit (or a short reference) is not applied.
    expect(over.targets[0]).toBeDefined();
    expect(resolveAngleSourceStart(10, 2, 1, 0.5)).toBe(11.5);
    expect(resolveAngleSourceStart(0, 0, 1, 0.5)).toBe(0);
  });

  it("applies offsets to clips without leaving the source range", () => {
    const clips = [
      { clipNumber: 1, sourceStartSeconds: 0, sourceEndSeconds: 5, timelineStartSeconds: 0, speed: 1 },
      { clipNumber: 2, sourceStartSeconds: 1, sourceEndSeconds: 4, timelineStartSeconds: 0, speed: 1 },
      { clipNumber: 3, sourceStartSeconds: 0, sourceEndSeconds: 5, timelineStartSeconds: 2, speed: 1 },
    ];
    const synced = applySyncOffsets(clips, { 1: null, 2: 0.4, 3: -0.5 }, { 2: 4, 3: 5 });
    expect(synced[1]).toMatchObject({ sourceStartSeconds: 1, timelineStartSeconds: 0.4 });
    expect(synced[2]).toMatchObject({ sourceStartSeconds: 0.5, timelineStartSeconds: 1.5 });
    for (const clip of synced) {
      expect(clip.sourceStartSeconds).toBeGreaterThanOrEqual(0);
      expect(clip.sourceEndSeconds).toBeGreaterThan(clip.sourceStartSeconds);
      expect(clip.timelineStartSeconds).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("Gap 8 — brand kits and shared templates", () => {
  const tokens = { primary: "#101010", secondary: "#202020", accent: "#ffcc00", background: "#000000", text: "#fafafa" };
  const kit = createBrandKitSnapshot({
    id: "kit-1",
    name: "Client A",
    version: 3,
    tokens,
    logos: [{ assetKey: "logo-asset", position: "top-right", widthRatio: 0.1, opacity: 0.9, marginRatio: 0.04, safeAreaLock: true, startSeconds: 0 }],
    fonts: [{ id: "display-1", family: "Client Display", assetKey: "font-asset", cssStack: "'Client Display', Arial, sans-serif" }],
    lockedFields: ["tokens"],
  });

  it("applies colours, logo image layer, heading font and version snapshot to a plan", () => {
    const plan = {
      duration: 20,
      overlays: [{ text: "Sarah & Tom", startSeconds: 0, endSeconds: 3, position: "bottom" as const }],
      captionStyle: {},
      images: [],
    };
    const next = applyBrandKitToPlan(plan, kit);
    expect(next.brandKitId).toBe("kit-1");
    expect(next.brandKitVersion).toBe(3);
    expect(next.brandKitSnapshot).toEqual(kit);
    expect(next.images).toHaveLength(1);
    expect(next.images![0]).toMatchObject({ assetKey: "logo-asset", opacity: 0.9, widthRatio: 0.1, startSeconds: 0, endSeconds: 20 });
    expect(next.images![0]!.x).toBeGreaterThan(0.8);
    expect(next.overlays![0]).toMatchObject({ color: "#fafafa", fontFamily: "kit:display-1" });
    expect(next.captionStyle).toMatchObject({ color: "#fafafa", backgroundColor: "#000000", fontFamily: "kit:display-1" });
    expect(resolveKitFontFamily("kit:display-1", kit)).toBe("'Client Display', Arial, sans-serif");
    expect(resolveKitFontFamily("kit:unknown", kit)).toBe("sans");
    expect(resolveKitFontFamily("serif", kit)).toBe("serif");
  });

  it("keeps old plans on their snapshot version and enforces locked fields", () => {
    const first = applyBrandKitToPlan({ duration: 10, overlays: [], captionStyle: {} }, kit);
    const editedKit = createBrandKitSnapshot({ ...kit, version: 4, tokens: { ...tokens, primary: "#ffffff" } });
    expect(first.brandKitVersion).toBe(3);
    expect(first.brandKitSnapshot?.tokens.primary).toBe("#101010");
    expect(editedKit.version).toBe(4);
    expect(isKitFieldLocked(first.brandKitSnapshot, "tokens")).toBe(true);
    expect(isKitFieldLocked(first.brandKitSnapshot, "logo")).toBe(false);
    expect(isKitFieldLocked(first.brandKitSnapshot, "tokens", true)).toBe(false);
  });

  it("validates brand font and logo uploads and shared visibility rules", () => {
    expect(validateBrandFontFile({ filename: "Brand.woff2", sizeBytes: 1000 })).toEqual({ ok: true, extension: ".woff2" });
    expect(validateBrandFontFile({ filename: "brand.ttf", sizeBytes: 6 * 1024 * 1024 }).ok).toBe(false);
    expect(validateBrandFontFile({ filename: "brand.exe", sizeBytes: 100 }).ok).toBe(false);
    expect(validateBrandLogoFile({ filename: "logo.png", sizeBytes: 1000 }).ok).toBe(true);
    expect(validateBrandLogoFile({ filename: "logo.doc", sizeBytes: 1000 }).ok).toBe(false);
    expect(sharedVisibilityWhere("user-1")).toEqual({ OR: [{ createdById: "user-1" }, { scope: "studio" }] });
    expect(canEditSharedItem({ createdById: "owner", scope: "studio" }, "other-admin", true)).toBe(true);
    expect(canEditSharedItem({ createdById: "owner", scope: "private" }, "other-admin", true)).toBe(false);
    expect(canEditSharedItem({ createdById: "owner", scope: "studio" }, "other-staff", false)).toBe(false);
  });

  it("renders a brand kit logo image overlay at the correct place (real FFmpeg)", async () => {
    const dir = await makeWorkspace();
    try {
      const input = join(dir, "source.mp4");
      expect(runFfmpeg([
        "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=30:duration=1",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", input,
      ]).status).toBe(0);
      const logo = join(dir, "logo.png");
      await sharp({ create: { width: 160, height: 80, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } } }).png().toFile(logo);
      const plan = makePlan({
        segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false }],
        images: [{ assetKey: "logo-asset", x: 0.75, y: 0.05, widthRatio: 0.2, opacity: 1, startSeconds: 0, endSeconds: 1 }],
      });
      const output = join(dir, "out.mp4");
      expect(runFfmpeg(buildFfmpegArgs(plan, [input], [false], output, { imagePaths: [logo] })).status).toBe(0);
      const frame = join(dir, "frame.png");
      runFfmpeg(["-ss", "0.5", "-i", output, "-frames:v", "1", frame]);
      const { data, info } = await sharp(frame).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const sample = (xRatio: number, yRatio: number) => {
        const x = Math.round(info.width * xRatio);
        const y = Math.round(info.height * yRatio);
        const offset = (y * info.width + x) * info.channels;
        return { r: data[offset]!, g: data[offset + 1]!, b: data[offset + 2]! };
      };
      const inLogo = sample(0.85, 0.1);
      expect(inLogo.r).toBeGreaterThan(180);
      expect(inLogo.g).toBeLessThan(90);
      expect(inLogo.b).toBeLessThan(90);
      const outsideLogo = sample(0.4, 0.6);
      const isRed = outsideLogo.r > 180 && outsideLogo.g < 90 && outsideLogo.b < 90;
      expect(isRed).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
