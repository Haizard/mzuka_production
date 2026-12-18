// Server-side colour measurement for multi-camera match (Gap 2).
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { downloadS3ObjectToFile } from "@/lib/s3";
import { downloadR2ObjectToFile } from "@/lib/r2";
import { copyLocalMediaToFile } from "@/lib/video-editor-storage";
import { aggregateVideoColorStats, measureRgbFrame, type ClipColorStats } from "@/lib/video-color-match";

const FRAME_WIDTH = 320;
const FRAME_HEIGHT = 180;
const MAX_FRAMES = 12;
const FRAME_BYTES = FRAME_WIDTH * FRAME_HEIGHT * 3;

function extractRawFrames(inputPath: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error("ffmpeg is not available."));
      return;
    }
    const args = [
      "-hide_banner", "-loglevel", "error",
      "-i", inputPath,
      "-vf", `fps=1,scale=${FRAME_WIDTH}:${FRAME_HEIGHT},format=rgb24`,
      "-frames:v", String(MAX_FRAMES),
      "-f", "rawvideo", "pipe:1",
    ];
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 10_000) stderr = stderr.slice(-10_000);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr.slice(-500) || "Frame extraction failed."));
      else resolve(Buffer.concat(chunks));
    });
  });
}

export async function measureClipColorStatsFromFile(inputPath: string): Promise<ClipColorStats | null> {
  const raw = await extractRawFrames(inputPath);
  const frames = [];
  for (let offset = 0; offset + FRAME_BYTES <= raw.length; offset += FRAME_BYTES) {
    const slice = raw.subarray(offset, offset + FRAME_BYTES);
    frames.push(measureRgbFrame(slice, FRAME_WIDTH, FRAME_HEIGHT, 3));
  }
  return aggregateVideoColorStats(frames);
}

export async function measureClipColorStatsForAsset(asset: {
  storageProvider: string;
  originalKey: string;
}): Promise<ClipColorStats | null> {
  const workspace = await mkdtemp(join(tmpdir(), "mg-color-match-"));
  try {
    const sourcePath = join(workspace, "source");
    if (asset.storageProvider === "LOCAL") {
      await copyLocalMediaToFile(asset.originalKey, sourcePath, 2_000_000_000);
    } else if (asset.storageProvider === "R2") {
      await downloadR2ObjectToFile(asset.originalKey, sourcePath, 2_000_000_000);
    } else {
      await downloadS3ObjectToFile(asset.originalKey, sourcePath, 2_000_000_000);
    }
    return await measureClipColorStatsFromFile(sourcePath);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
