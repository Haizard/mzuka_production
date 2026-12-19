import { z } from "zod";

/**
 * Gap 5 — stabilization and lens correction.
 *
 * Lens correction sign convention (FFmpeg `lenscorrection`): a positive k1
 * bends straight lines outward (barrel look). To FIX barrel distortion, use a
 * NEGATIVE k1. To FIX pincushion distortion, use a POSITIVE k1. k2 is the
 * fourth-order term with the same sign convention.
 *
 * Chain order is fixed: lens correction -> stabilization (vidstabtransform)
 * -> log conversion -> grade -> effect -> motion. Lens correction runs first
 * because distortion changes the apparent motion that vidstab measures.
 */

export const VIDEO_STABILIZE_MODES = ["none", "standard", "strong"] as const;
export type VideoStabilizeMode = (typeof VIDEO_STABILIZE_MODES)[number];

export const VideoStabilizeSchema = z.object({
  mode: z.enum(VIDEO_STABILIZE_MODES).default("standard"),
  /** crop = scale up to hide borders, pad = fill borders with black, none = leave borders (preview only). */
  cropMode: z.enum(["crop", "pad", "none"]).default("crop"),
}).strict();
export type VideoStabilize = z.infer<typeof VideoStabilizeSchema>;

export const VideoLensCorrectionSchema = z.object({
  /** Negative k1 fixes barrel distortion; positive k1 fixes pincushion distortion. */
  k1: z.number().finite().min(-1).max(1),
  k2: z.number().finite().min(-1).max(1),
  /** Reserved for a future FFmpeg build; this FFmpeg lenscorrection has no k3 option. */
  k3: z.number().finite().min(-1).max(1).optional(),
  /** Pixel aspect ratio to write with setsar when an anamorphic clip needs squeeze. */
  aspect: z.number().finite().min(0.25).max(4).optional(),
  /** Reserved; automatic chroma aberration correction is not applied in v1. */
  chromatic: z.number().finite().min(-1).max(1).optional(),
}).strict();
export type VideoLensCorrection = z.infer<typeof VideoLensCorrectionSchema>;

export interface VideoStabilizePreset {
  shakiness: number;
  smoothing: number;
  /** Spare pixels used to hide black borders when cropMode is "crop". */
  cropPercent: number;
}

export const STABILIZE_PRESETS: Record<Exclude<VideoStabilizeMode, "none">, VideoStabilizePreset> = {
  standard: { shakiness: 5, smoothing: 10, cropPercent: 5 },
  strong: { shakiness: 8, smoothing: 20, cropPercent: 15 },
};

export function isStabilizeActive(stabilize?: VideoStabilize): boolean {
  return Boolean(stabilize && stabilize.mode !== "none");
}

function escapeFilterPath(path: string): string {
  return path.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

/** Pass 1: analyze the trimmed segment, downsampled to 720p, and write transforms.trf. */
export function buildVidstabDetectFilter(
  stabilize: VideoStabilize,
  trfPath: string,
  options: { frameRate?: string } = {}
): string {
  if (stabilize.mode === "none") return "";
  const preset = STABILIZE_PRESETS[stabilize.mode];
  const fps = options.frameRate ? `fps=${options.frameRate},` : "";
  return (
    `scale=-2:min(720\\,ih):force_original_aspect_ratio=decrease,${fps}` +
    `vidstabdetect=shakiness=${preset.shakiness}:accuracy=15:result='${escapeFilterPath(trfPath)}'`
  );
}

/** Pass 2: apply the transforms file and hide or fill the border. */
export function buildVidstabTransformFilter(
  stabilize: VideoStabilize,
  trfPath: string
): string {
  if (stabilize.mode === "none") return "";
  const preset = STABILIZE_PRESETS[stabilize.mode];
  const input = `input='${escapeFilterPath(trfPath)}'`;
  if (stabilize.cropMode === "none") {
    return `vidstabtransform=${input}:smoothing=${preset.smoothing}:interpol=bicubic:zoom=0:optzoom=0:crop=keep`;
  }
  if (stabilize.cropMode === "pad") {
    return `vidstabtransform=${input}:smoothing=${preset.smoothing}:interpol=bicubic:zoom=0:optzoom=0:crop=black`;
  }
  // crop: zoom in and let optzoom=2 choose the minimum dynamic zoom for no black border.
  return `vidstabtransform=${input}:smoothing=${preset.smoothing}:interpol=bicubic:zoom=${preset.cropPercent}:optzoom=2:crop=black`;
}

/** Inline lens correction filter. Returns an empty string for a neutral correction. */
export function buildLensCorrectionFilter(correction?: VideoLensCorrection): string {
  if (!correction) return "";
  const k1 = Math.abs(correction.k1) < 1e-6 ? 0 : correction.k1;
  const k2 = Math.abs(correction.k2) < 1e-6 ? 0 : correction.k2;
  const parts: string[] = [];
  if (k1 !== 0 || k2 !== 0) {
    parts.push(`lenscorrection=k1=${k1.toFixed(4)}:k2=${k2.toFixed(4)}:i=bilinear`);
  }
  // Chromatic aberration: approximate with a per-channel radial shift. FFmpeg has
  // no dedicated CA filter, so rgbashift gives a coarse, adjustable correction.
  // Positive chromatic shifts the red/blue channels outward; negative shrinks them.
  if (correction.chromatic && Math.abs(correction.chromatic) >= 1e-6) {
    const shift = Math.round(Math.abs(correction.chromatic) * 4);
    if (correction.chromatic >= 0) {
      parts.push(`rgbashift=rh=${shift}:bh=-${shift}`);
    } else {
      parts.push(`rgbashift=rh=-${shift}:bh=${shift}`);
    }
  }
  return parts.join(",");
}

/** Optional anamorphic pixel-aspect write. Kept separate from the distortion filter. */
export function buildLensAspectFilter(correction?: VideoLensCorrection): string {
  if (!correction?.aspect) return "";
  return `setsar=${correction.aspect.toFixed(4)}`;
}

/** Per-clip correction overrides the camera profile correction when present. */
export function resolveLensCorrection(
  clipCorrection?: VideoLensCorrection,
  profileCorrection?: VideoLensCorrection
): VideoLensCorrection | undefined {
  return clipCorrection ?? profileCorrection;
}

/**
 * The documented order of the optical stages, used by the renderer and tests.
 * Only active stages are listed.
 */
export function buildLensStabilizeChain(options: {
  lensCorrection?: VideoLensCorrection;
  stabilize?: VideoStabilize;
  mode?: "inline" | "pre-render";
}): string[] {
  const stages: string[] = [];
  if (buildLensCorrectionFilter(options.lensCorrection)) stages.push("lenscorrection");
  if (options.mode === "inline" && buildLensAspectFilter(options.lensCorrection)) stages.push("setsar");
  if (isStabilizeActive(options.stabilize)) stages.push("vidstabtransform");
  return stages;
}

export function getStabilizeWarnings(
  stabilize: VideoStabilize | undefined,
  segmentDurationSeconds: number
): string[] {
  if (!isStabilizeActive(stabilize)) return [];
  const warnings: string[] = [];
  const preset = STABILIZE_PRESETS[stabilize!.mode as Exclude<VideoStabilizeMode, "none">];
  warnings.push(
    `Stabilization (${stabilize!.mode}) crops the frame by about ${preset.cropPercent}% to hide moving borders; the picture can get slightly softer.`
  );
  if (stabilize!.cropMode === "none") {
    warnings.push("Stabilization crop mode is set to none; moving black borders stay visible. Use this for preview only.");
  }
  if (stabilize!.cropMode === "pad") {
    warnings.push("Stabilization crop mode is set to pad; borders are filled with black.");
  }
  if (segmentDurationSeconds < 1) {
    warnings.push("The clip is shorter than 1 second; motion estimates are poor, so stabilization is skipped.");
  }
  warnings.push("Stabilization does not fix rolling shutter, motion blur or focus misses.");
  return warnings;
}

export function getLensCorrectionWarnings(correction?: VideoLensCorrection): string[] {
  if (!correction) return [];
  const warnings: string[] = [];
  if (correction.chromatic) {
    warnings.push("Chromatic aberration correction uses a per-channel shift (rgbashift) as an approximation; it is not a full radial lens model.");
  }
  if (correction.k3) {
    warnings.push("The k3 lens term is stored but this FFmpeg build supports only k1 and k2; k3 is not applied.");
  }
  return warnings;
}

/** Stabilization is skipped for clips shorter than one second (poor motion estimates). */
export function shouldStabilizeSegment(
  stabilize: VideoStabilize | undefined,
  segmentDurationSeconds: number
): boolean {
  return isStabilizeActive(stabilize) && segmentDurationSeconds >= 1;
}

export interface StabilizeRunResult {
  ok: boolean;
  warning?: string;
}

/**
 * Runs the two-pass vidstab render for one trimmed segment into `outputPath`.
 * Pass 1 analyzes ungraded frames (downsampled to 720p) into `trfPath`. Pass 2
 * applies lens correction, then vidstabtransform, then scales to the output
 * size. The callback runs FFmpeg with server-built arguments only.
 */
export async function runStabilizeTwoPass(options: {
  run: (args: string[], timeoutMs: number) => Promise<{ exitCode: number; stderr: string }>;
  inputPath: string;
  outputPath: string;
  trfPath: string;
  sourceStartSeconds: number;
  sourceEndSeconds: number;
  outputSeconds: number;
  width: number;
  height: number;
  frameRate: string;
  stabilize: VideoStabilize;
  lensCorrection?: VideoLensCorrection;
  timeoutMs: number;
}): Promise<StabilizeRunResult> {
  const span = Math.max(0.001, options.sourceEndSeconds - options.sourceStartSeconds);
  const start = options.sourceStartSeconds.toFixed(6);
  const baseInput = ["-y", "-hide_banner", "-loglevel", "error", "-nostdin", "-ss", start, "-t", span.toFixed(6), "-i", options.inputPath, "-an"];
  const detect = buildVidstabDetectFilter(options.stabilize, options.trfPath, { frameRate: options.frameRate });
  const pass1 = await options.run(
    [...baseInput, "-vf", detect, "-f", "null", "-"],
    options.timeoutMs
  ).catch((error: unknown) => ({ exitCode: 1, stderr: error instanceof Error ? error.message : String(error) }));
  if (pass1.exitCode !== 0) {
    return {
      ok: false,
      warning: `Stabilization pass 1 failed; the segment renders unstabilized. ${pass1.stderr.slice(-200)}`.trim(),
    };
  }
  const lens = buildLensCorrectionFilter(options.lensCorrection);
  const aspect = buildLensAspectFilter(options.lensCorrection);
  const transform = buildVidstabTransformFilter(options.stabilize, options.trfPath);
  const tail =
    `scale=${options.width}:${options.height}:force_original_aspect_ratio=decrease,` +
    `pad=${options.width}:${options.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${options.frameRate},format=yuv420p`;
  const vf = [lens, aspect, transform, tail].filter(Boolean).join(",");
  // Apply speed so the pre-rendered file is already `outputSeconds` long.
  const pts = span > 0 ? options.outputSeconds / span : 1;
  const pass2Vf = `${vf},setpts=(PTS-STARTPTS)/${pts.toFixed(6)}`;
  const pass2 = await options.run(
    [
      ...baseInput,
      "-vf", pass2Vf,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
      "-t", options.outputSeconds.toFixed(6),
      options.outputPath,
    ],
    options.timeoutMs
  ).catch((error: unknown) => ({ exitCode: 1, stderr: error instanceof Error ? error.message : String(error) }));
  if (pass2.exitCode !== 0) {
    return {
      ok: false,
      warning: `Stabilization pass 2 failed; the segment renders unstabilized. ${pass2.stderr.slice(-200)}`.trim(),
    };
  }
  return { ok: true };
}
