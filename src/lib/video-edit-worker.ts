import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { buildS3Key, deleteS3Object, downloadS3ObjectToFile, uploadFileToS3 } from "@/lib/s3";
import { prisma } from "@/lib/db";
import { generateGeminiText, generateText } from "@/lib/ai-client";
import {
  buildFfmpegArgs,
  buildTextOverlaySvg,
  createManualVideoEditPlan,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";
import {
  copyFileToLocalMedia,
  copyLocalMediaToFile,
  createLocalMediaKey,
  removeLocalMediaFile,
  type VideoEditAiProvider,
} from "@/lib/video-editor-storage";

const MAX_SOURCE_BYTES = BigInt(2_000_000_000);
const MAX_MUSIC_BYTES = 100_000_000;
const MAX_OUTPUT_BYTES = 1_000_000_000;
const MAX_CLIPS = 5;

interface CommandResult {
  stderr: string;
  exitCode: number | null;
}

class VideoEditJobInterrupted extends Error {
  constructor(readonly status: string) {
    super(`Video edit job entered ${status.toLowerCase()} state.`);
    this.name = "VideoEditJobInterrupted";
  }
}

async function assertJobProcessing(jobId: string) {
  const job = await prisma.videoEditJob.findUnique({
    where: { id: jobId },
    select: { status: true },
  });
  if (!job) throw new Error("Video edit job no longer exists.");
  if (job.status !== "PROCESSING") throw new VideoEditJobInterrupted(job.status);
}

async function updateProcessingJob(
  jobId: string,
  data: Parameters<typeof prisma.videoEditJob.updateMany>[0]["data"]
) {
  const result = await prisma.videoEditJob.updateMany({
    where: { id: jobId, status: "PROCESSING" },
    data,
  });
  if (result.count !== 1) await assertJobProcessing(jobId);
}

function ffmpegExecutable() {
  const executable = process.env.FFMPEG_PATH || ffmpegPath;
  if (!executable) throw new Error("FFmpeg is unavailable. Set FFMPEG_PATH or install ffmpeg-static.");
  return executable;
}

function runFfmpeg(
  args: string[],
  options: { timeoutMs: number; acceptFailure?: boolean; jobId?: string }
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegExecutable(), args, {
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    let timedOut = false;
    let interruption: Error | null = null;
    let checkingStatus = false;
    let forceKill: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);
    const stopChild = () => {
      child.kill("SIGTERM");
      forceKill = setTimeout(() => child.kill("SIGKILL"), 5000);
    };
    const checkJobStatus = async () => {
      if (!options.jobId || checkingStatus || interruption) return;
      checkingStatus = true;
      try {
        const job = await prisma.videoEditJob.findUnique({
          where: { id: options.jobId },
          select: { status: true },
        });
        if (!job) throw new Error("Video edit job no longer exists.");
        if (job.status !== "PROCESSING") {
          interruption = new VideoEditJobInterrupted(job.status);
          stopChild();
        }
      } catch (error) {
        interruption = error instanceof Error ? error : new Error("Could not check the video edit job state.");
        stopChild();
      } finally {
        checkingStatus = false;
      }
    };
    const statusPoll = setInterval(() => void checkJobStatus(), 1000);
    const clearControlTimers = () => {
      clearTimeout(timeout);
      clearInterval(statusPoll);
      if (forceKill) clearTimeout(forceKill);
    };

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-12_000);
    });
    child.on("error", (error) => {
      clearControlTimers();
      reject(interruption ?? error);
    });
    child.on("close", (exitCode) => {
      clearControlTimers();
      if (interruption) {
        reject(interruption);
      } else if (timedOut) {
        reject(new Error("FFmpeg exceeded its processing time limit."));
      } else if (exitCode !== 0 && !options.acceptFailure) {
        reject(new Error(stderr.trim() || `FFmpeg exited with code ${exitCode}.`));
      } else {
        resolve({ stderr, exitCode });
      }
    });
  });
}

async function probeVideo(inputPath: string, jobId?: string) {
  const result = await runFfmpeg(
    ["-hide_banner", "-i", inputPath, "-t", "0", "-f", "null", "-"],
    { timeoutMs: 30_000, acceptFailure: true, jobId }
  );
  const duration = result.stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/i);
  if (!duration) throw new Error("FFmpeg could not determine the video duration.");

  const seconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error("The selected video has an invalid duration.");
  }

  return { duration: seconds, hasAudio: /\bAudio:/i.test(result.stderr) };
}

function readAssetIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CLIPS) {
    throw new Error(`A video edit must use between 1 and ${MAX_CLIPS} source clips.`);
  }
  if (!value.every((id): id is string => typeof id === "string" && id.length > 0)) {
    throw new Error("The video edit contains invalid source asset identifiers.");
  }
  return value;
}

async function generatePlan(
  provider: VideoEditAiProvider,
  prompt: string,
  durations: number[],
  hasMusicTrack: boolean,
  previousPlan?: VideoEditPlan
) {
  const systemPrompt = [
      "You create a concise, executable video edit plan.",
      "Return only a JSON object with title, aspectRatio, quality, framing, style, audio, transition, transitionDurationSeconds, segments, and overlays.",
      'aspectRatio must be "16:9", "9:16", or "1:1".',
      'quality must be "preview", "high", or "4k".',
      'framing must be "fit" to show the full image with bars or "fill" to crop to the frame.',
      'style must be "natural", "warm", or "cinematic".',
      `audio must be "original" or "mute"${hasMusicTrack ? ' or "music" or "mix"' : ""}.`,
      'transition must be "cut", "fade", or "dissolve"; transitionDurationSeconds must be between 0.1 and 1.5.',
      "segments must be an array of objects with clipNumber (1-based), startSeconds, endSeconds, speed (0.25 to 2), and volume (0 to 2).",
      "overlays must be an array of objects with text, startSeconds, endSeconds, and position (top, center, or bottom); use an empty array when no text was requested.",
      "Choose only ranges inside the supplied clip durations, keep the final edit at or below 120 seconds, make each source range at least 0.5 seconds, and keep overlays inside the finished edit.",
      ...(previousPlan ? ["Revise the supplied existing plan according to the new instruction; preserve valid choices that the instruction does not ask to change."] : []),
      "Do not include arbitrary filters, commands, URLs, or extra fields.",
      "You receive text instructions and clip durations only. Do not claim to have viewed the media.",
    ].join(" ");
  const userPrompt = JSON.stringify({
      editRequest: prompt,
      sourceClips: durations.map((duration, index) => ({
        clipNumber: index + 1,
        durationSeconds: Number(duration.toFixed(3)),
      })),
      hasMusicTrack,
      ...(previousPlan ? { currentPlan: previousPlan } : {}),
    });
  const response = provider === "GEMINI"
    ? await generateGeminiText(systemPrompt, userPrompt, { maxTokens: 1800, temperature: 0.2 })
    : await generateText(systemPrompt, userPrompt, { maxTokens: 1800, temperature: 0.2 });

  let parsed: unknown;
  try {
    parsed = JSON.parse(response);
  } catch {
    throw new Error("The AI service returned an invalid edit plan. Try a more specific prompt.");
  }

  return validateVideoEditPlan(parsed, durations, { hasMusicTrack });
}

async function probeAudio(inputPath: string, jobId?: string) {
  const result = await runFfmpeg(
    ["-hide_banner", "-i", inputPath, "-t", "0", "-f", "null", "-"],
    { timeoutMs: 30_000, acceptFailure: true, jobId }
  );
  if (!/\bAudio:/i.test(result.stderr)) {
    throw new Error("The uploaded soundtrack does not contain a readable audio stream.");
  }
}

async function processClaimedJob(jobId: string) {
  await assertJobProcessing(jobId);
  const job = await prisma.videoEditJob.findUnique({
    where: { id: jobId },
    include: { gallery: { select: { bookingId: true } } },
  });
  if (!job) throw new Error("Claimed video edit job no longer exists.");

  const sourceAssetIds = readAssetIds(job.sourceAssetIds);
  const foundAssets = await prisma.mediaAsset.findMany({
    where: {
      id: { in: sourceAssetIds },
      galleryId: job.galleryId,
      kind: "VIDEO",
    },
    select: { id: true, storageProvider: true, originalKey: true, sizeBytes: true },
  });
  const assetsById = new Map(foundAssets.map((asset) => [asset.id, asset]));
  const assets = sourceAssetIds.map((id) => assetsById.get(id));
  if (assets.some((asset) => !asset)) {
    throw new Error("One or more selected video assets are no longer available in this gallery.");
  }
  const orderedAssets = assets.filter((asset) => asset !== undefined);

  const sourceBytes = orderedAssets.reduce(
    (sum, asset) => sum + (asset.sizeBytes ?? BigInt(0)),
    BigInt(0)
  );
  if (sourceBytes > MAX_SOURCE_BYTES) {
    throw new Error("Selected source videos exceed the 2 GB worker limit.");
  }

  const workspace = await mkdtemp(join(tmpdir(), "mg-video-edit-"));
  try {
    const inputPaths: string[] = [];
    let downloadedBytes = BigInt(0);
    for (let index = 0; index < orderedAssets.length; index += 1) {
      const inputPath = join(workspace, `source-${index}`);
      const remainingBytes = Number(MAX_SOURCE_BYTES - downloadedBytes);
      const asset = orderedAssets[index];
      await assertJobProcessing(job.id);
      const bytes = asset.storageProvider === "LOCAL"
        ? await copyLocalMediaToFile(asset.originalKey, inputPath, remainingBytes)
        : await downloadS3ObjectToFile(asset.originalKey, inputPath, remainingBytes);
      await assertJobProcessing(job.id);
      downloadedBytes += BigInt(bytes);
      inputPaths.push(inputPath);
    }

    await updateProcessingJob(job.id, { progress: 35 });

    const mediaInfo = await Promise.all(inputPaths.map((path) => probeVideo(path, job.id)));
    const clipDurations = mediaInfo.map((item) => item.duration);
    const hasMusicTrack = Boolean(job.musicKey && job.musicStorageProvider);
    let plan;
    if (job.plan) {
      plan = validateVideoEditPlan(job.plan, clipDurations, { hasMusicTrack });
    } else if (job.planningMode === "MANUAL") {
      plan = createManualVideoEditPlan(clipDurations);
      await updateProcessingJob(job.id, {
        status: "AWAITING_PLAN_REVIEW",
        progress: 45,
        plan,
        sourceDurations: clipDurations,
      });
      return;
    } else {
      if (!job.aiProvider) throw new Error("This AI edit has no configured planner.");
      const previousPlan = job.revisionContext
        ? validateVideoEditPlan(job.revisionContext, clipDurations, { hasMusicTrack })
        : undefined;
      plan = await generatePlan(
        job.aiProvider,
        job.prompt,
        clipDurations,
        hasMusicTrack,
        previousPlan
      );
      await updateProcessingJob(job.id, {
        progress: 45,
        plan,
        sourceDurations: clipDurations,
      });
    }

    const outputPath = join(workspace, "render.mp4");
    let musicPath: string | undefined;
    if (plan.audio === "music" || plan.audio === "mix") {
      if (!job.musicKey || !job.musicStorageProvider) {
        throw new Error("The edit requires a soundtrack, but none is attached to the job.");
      }
      musicPath = join(workspace, "soundtrack");
      await assertJobProcessing(job.id);
      const musicBytes = job.musicStorageProvider === "LOCAL"
        ? await copyLocalMediaToFile(job.musicKey, musicPath, MAX_MUSIC_BYTES)
        : await downloadS3ObjectToFile(job.musicKey, musicPath, MAX_MUSIC_BYTES);
      await assertJobProcessing(job.id);
      if (musicBytes <= 0) throw new Error("The uploaded soundtrack is empty.");
      await probeAudio(musicPath, job.id);
    }

    const overlayPaths: string[] = [];
    for (let index = 0; index < plan.overlays.length; index += 1) {
      const overlay = plan.overlays[index];
      const overlayPath = join(workspace, `overlay-${index}.png`);
      await sharp(Buffer.from(
        buildTextOverlaySvg(overlay.text, overlay.position, plan.aspectRatio, plan.quality)
      )).png().toFile(overlayPath);
      overlayPaths.push(overlayPath);
    }

    await updateProcessingJob(job.id, { progress: 55, plan, sourceDurations: clipDurations });

    await runFfmpeg(
      buildFfmpegArgs(
        plan,
        inputPaths,
        mediaInfo.map((item) => item.hasAudio),
        outputPath,
        { musicPath, overlayPaths }
      ),
      { timeoutMs: 30 * 60 * 1000, jobId: job.id }
    );
    await assertJobProcessing(job.id);

    const outputStats = await stat(outputPath);
    if (outputStats.size <= 0 || outputStats.size > MAX_OUTPUT_BYTES) {
      throw new Error("The rendered preview is empty or exceeds the 1 GB output limit.");
    }

    await updateProcessingJob(job.id, { progress: 90 });

    const filename = `ai-edit-${job.id}.mp4`;
    const outputKey = job.outputStorageProvider === "LOCAL"
      ? createLocalMediaKey("outputs", filename)
      : buildS3Key(job.gallery.bookingId, "edited", filename);
    if (job.outputStorageProvider === "LOCAL") {
      await copyFileToLocalMedia(outputPath, outputKey, MAX_OUTPUT_BYTES);
    } else {
      await uploadFileToS3(outputKey, outputPath, "video/mp4");
    }

    const finalized = await prisma.videoEditJob.updateMany({
      where: { id: job.id, status: "PROCESSING" },
      data: {
        status: "AWAITING_REVIEW",
        progress: 100,
        plan,
        outputKey,
        outputFilename: filename,
        error: null,
      },
    });
    if (finalized.count !== 1) {
      try {
        if (job.outputStorageProvider === "LOCAL") await removeLocalMediaFile(outputKey);
        else await deleteS3Object(outputKey);
      } catch (cleanupError) {
        console.error(
          `[video-edit-worker] Could not remove interrupted output for job ${job.id}:`,
          cleanupError
        );
      }
      await assertJobProcessing(job.id);
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

export async function processNextVideoEditJob(): Promise<boolean> {
  const candidate = await prisma.videoEditJob.findFirst({
    where: { status: "QUEUED" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!candidate) return false;

  const claim = await prisma.videoEditJob.updateMany({
    where: { id: candidate.id, status: "QUEUED" },
    data: { status: "PROCESSING", progress: 5, startedAt: new Date(), error: null },
  });
  if (claim.count === 0) return false;

  try {
    await processClaimedJob(candidate.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown video edit failure.";
    const failed = await prisma.videoEditJob.updateMany({
      where: { id: candidate.id, status: "PROCESSING" },
      data: { status: "FAILED", error: message.slice(0, 2000) },
    });
    if (failed.count === 1) {
      console.error(`[video-edit-worker] Job ${candidate.id} failed: ${message}`);
    } else {
      const current = await prisma.videoEditJob.findUnique({
        where: { id: candidate.id },
        select: { status: true },
      });
      if (!current) {
        console.error(`[video-edit-worker] Job ${candidate.id} disappeared after processing failed: ${message}`);
      } else if (current.status === "PAUSED" || current.status === "CANCELLED") {
        console.info(`[video-edit-worker] Job ${candidate.id} stopped in ${current.status} state.`);
      } else {
        console.error(
          `[video-edit-worker] Job ${candidate.id} entered ${current.status} before its error could be recorded: ${message}`
        );
      }
    }
  }

  return true;
}

export async function runVideoEditWorker() {
  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  try {
    while (!stopping) {
      const processed = await processNextVideoEditJob();
      if (!processed && !stopping) await delay(5_000);
    }
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    await prisma.$disconnect();
  }
}
