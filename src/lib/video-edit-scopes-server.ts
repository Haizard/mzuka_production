import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import {
  aggregateVideoScopeReport,
  analyzeVideoScopeFrame,
  VIDEO_SCOPE_SAMPLE_HEIGHT,
  VIDEO_SCOPE_SAMPLE_WIDTH,
  type VideoScopeBins,
  type VideoScopeReport,
  type VideoScopeStats,
} from "@/lib/video-scopes";

function ffmpegExecutable(): string {
  const executable = process.env.FFMPEG_PATH || ffmpegPath;
  if (!executable) throw new Error("FFmpeg is unavailable. Set FFMPEG_PATH or install ffmpeg-static.");
  return executable;
}

/** Extract one small RGB frame at the given time. Returns null when no frame is decoded. */
export function extractRgbFrameFrame(
  inputPath: string,
  timeSeconds: number,
  timeoutMs = 30_000
): Promise<Buffer | null> {
  const expectedBytes = VIDEO_SCOPE_SAMPLE_WIDTH * VIDEO_SCOPE_SAMPLE_HEIGHT * 3;
  const filters =
    `scale=${VIDEO_SCOPE_SAMPLE_WIDTH}:${VIDEO_SCOPE_SAMPLE_HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${VIDEO_SCOPE_SAMPLE_WIDTH}:${VIDEO_SCOPE_SAMPLE_HEIGHT}:(ow-iw)/2:(oh-ih)/2,format=rgb24`;
  const args = [
    "-hide_banner", "-loglevel", "error",
    "-ss", Math.max(0, timeSeconds).toFixed(3),
    "-i", inputPath,
    "-frames:v", "1",
    "-vf", filters,
    "-f", "rawvideo",
    "-pix_fmt", "rgb24",
    "pipe:1",
  ];
  return new Promise((resolve) => {
    const child = spawn(ffmpegExecutable(), args, { stdio: ["ignore", "pipe", "ignore"] });
    const chunks: Buffer[] = [];
    let collected = 0;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => {
      if (collected >= expectedBytes) return;
      const remaining = expectedBytes - collected;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      chunks.push(slice);
      collected += slice.length;
      if (collected >= expectedBytes) child.kill("SIGTERM");
    });
    child.on("error", () => {
      clearTimeout(timeout);
      resolve(null);
    });
    child.on("close", () => {
      clearTimeout(timeout);
      if (timedOut || collected < expectedBytes) {
        resolve(null);
        return;
      }
      resolve(Buffer.concat(chunks, collected));
    });
  });
}

export const MAX_RENDERED_SCOPE_FRAMES = 12;

/** How many frames to sample for a rendered file of this length. Always 2 to 12. */
export function getRenderedScopeSampleCount(durationSeconds: number): number {
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  return Math.min(MAX_RENDERED_SCOPE_FRAMES, Math.max(2, Math.floor(safeDuration * 2)));
}

/**
 * Sample frames from an encoded output file at even points and build the scope
 * report stored on the job quality report. Returns undefined when no frame can
 * be decoded; a missing scope report is a warning, never a render failure.
 */
export async function measureRenderedVideoScopes(
  outputPath: string,
  durationSeconds: number,
  options?: { timeoutMs?: number }
): Promise<VideoScopeReport | undefined> {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return undefined;
  const count = getRenderedScopeSampleCount(durationSeconds);
  const samples: Array<{ timeSeconds: number; stats: VideoScopeStats; bins: VideoScopeBins }> = [];
  for (let index = 0; index < count; index += 1) {
    const timeSeconds = (durationSeconds * (index + 0.5)) / count;
    const frame = await extractRgbFrameFrame(outputPath, timeSeconds, options?.timeoutMs ?? 30_000);
    if (!frame) continue;
    const analyzed = analyzeVideoScopeFrame(frame, VIDEO_SCOPE_SAMPLE_WIDTH, VIDEO_SCOPE_SAMPLE_HEIGHT, 3);
    samples.push({ timeSeconds, stats: analyzed.stats, bins: analyzed.bins });
  }
  if (samples.length === 0) return undefined;
  return aggregateVideoScopeReport(samples);
}
