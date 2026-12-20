import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { solveColourMatch } from "./video-edit-colour-match";

export type FrameStatsOptions = {
  frameCount?: number;
  width?: number;
  startSeconds?: number;
  endSeconds?: number;
};

function ffmpegExecutable(): string {
  const executable = process.env.FFMPEG_PATH || ffmpegPath;
  if (!executable) throw new Error("FFmpeg is unavailable. Set FFMPEG_PATH or install ffmpeg-static.");
  return executable;
}

function runFfmpeg(args: string[]): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegExecutable(), args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
      else resolve({ stdout: Buffer.concat(out), stderr });
    });
  });
}

export async function probeDurationSeconds(videoPath: string): Promise<number> {
  const { stderr } = await runFfmpeg(["-i", videoPath, "-f", "null", "-"]);
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) throw new Error("Could not read video duration.");
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  return h * 3600 + m * 60 + s;
}

export function computeColourStatsFromBuffer(
  buffer: Buffer,
  width: number,
  height: number,
  frameCountHint: number
): import("./video-edit-colour-match").ColourStats {
  const bytesPerPixel = 3;
  const frameSize = width * height * bytesPerPixel;
  const frames = frameCountHint > 0 ? frameCountHint : Math.floor(buffer.length / frameSize);
  const actualFrames = Math.min(frames, Math.floor(buffer.length / frameSize));

  if (buffer.length < width * height * 3) {
    return {
      meanLuma: 0, medianLuma: 0, p1: 0, p5: 0, p50: 0, p95: 0, p99: 0,
      meanR: 0, meanG: 0, meanB: 0, neutralR: 0, neutralG: 0, neutralB: 0,
      meanSaturation: 0, clippedHighlightsPct: 0, crushedBlacksPct: 0, frameCount: 0,
    };
  }
  const lumas: number[] = [];
  let sumR = 0, sumG = 0, sumB = 0, count = 0;
  let sumSat = 0;
  const neutral: number[] = [0, 0, 0];
  let neutralCount = 0;
  let clipped = 0, crushed = 0;

  for (let f = 0; f < actualFrames; f++) {
    const off = f * frameSize;
    for (let i = 0; i < height * width; i++) {
      const idx = off + i * 3;
      if (idx + 2 >= buffer.length) break;
      const r = buffer[idx];
      const g = buffer[idx + 1];
      const b = buffer[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      lumas.push(luma);
      sumR += r; sumG += g; sumB += b; count++;
      const maxc = Math.max(r, g, b);
      const minc = Math.min(r, g, b);
      const sat = maxc > 0 ? (maxc - minc) / maxc : 0;
      sumSat += sat;
      if (sat < 0.1) { neutral[0] += r; neutral[1] += g; neutral[2] += b; neutralCount++; }
      if (luma >= 250) clipped++;
      if (luma <= 5) crushed++;
    }
  }

  lumas.sort((a, b) => a - b);
  const pct = (p: number) => lumas[Math.min(lumas.length - 1, Math.floor((lumas.length - 1) * p))];
  const neutralR = neutralCount > 0 ? neutral[0] / neutralCount : sumR / count;
  const neutralG = neutralCount > 0 ? neutral[1] / neutralCount : sumG / count;
  const neutralB = neutralCount > 0 ? neutral[2] / neutralCount : sumB / count;

  return {
    meanLuma: lumas.reduce((a, b) => a + b, 0) / lumas.length,
    medianLuma: pct(0.5),
    p1: pct(0.01),
    p5: pct(0.05),
    p50: pct(0.5),
    p95: pct(0.95),
    p99: pct(0.99),
    meanR: sumR / count,
    meanG: sumG / count,
    meanB: sumB / count,
    neutralR,
    neutralG,
    neutralB,
    meanSaturation: sumSat / count,
    clippedHighlightsPct: (clipped / count) * 100,
    crushedBlacksPct: (crushed / count) * 100,
    frameCount: actualFrames,
  };
}

export async function extractClipColourStats(
  videoPath: string,
  options: FrameStatsOptions = {}
): Promise<import("./video-edit-colour-match").ColourStats> {
  const frameCount = Math.max(3, Math.min(30, options.frameCount ?? 12));
  const width = options.width ?? 320;
  const duration = await probeDurationSeconds(videoPath);
  const start = options.startSeconds ?? 0;
  const end = options.endSeconds ?? duration;
  const span = Math.max(1, end - start);
  const fps = frameCount / span;

  const vf = `fps=${fps.toFixed(4)},scale=${width}:-2`;
  const inputArgs: string[] = [];
  if (start > 0) inputArgs.push("-ss", String(start));
  inputArgs.push("-i", videoPath);
  if (end < duration) inputArgs.push("-t", String(span));
  const args = [...inputArgs, "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"];
  const { stdout, stderr } = await runFfmpeg(args);

  // Parse the actual output frame dimensions from FFmpeg stderr.
  const dimMatch = stderr.match(/Stream #0:0: rawvideo[^,]*,\s*(\d+)x(\d+)/);
  const outWidth = dimMatch ? Number(dimMatch[1]) : width;
  const outHeight = dimMatch ? Number(dimMatch[2]) : Math.max(1, Math.round((stdout.length / 3 / frameCount) / width));
  return computeColourStatsFromBuffer(stdout, outWidth, outHeight, frameCount);
}

export async function colourMatchClips(
  referencePath: string,
  targetPath: string,
  strength = 1,
  options: FrameStatsOptions = {}
) {
  const [reference, target] = await Promise.all([
    extractClipColourStats(referencePath, options),
    extractClipColourStats(targetPath, options),
  ]);
  return solveColourMatch(reference, target, strength);
}
