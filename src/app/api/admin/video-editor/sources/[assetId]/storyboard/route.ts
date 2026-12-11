import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateS3PreviewUrl } from "@/lib/s3";
import { generateR2PreviewUrl } from "@/lib/r2";
import { getLocalMediaPath } from "@/lib/video-editor-storage";
import { chooseStoryboardFrameTimes, parseSceneChangeTimes } from "@/lib/video-storyboard";

export const runtime = "nodejs";

function runFfmpeg(
  args: string[],
  timeoutMs: number,
  acceptFailure = false
): Promise<{ stdout: Buffer; stderr: string }> {
  const executable = process.env.FFMPEG_PATH || ffmpegPath;
  if (!executable) throw new Error("FFmpeg is unavailable.");

  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ["ignore", "pipe", "pipe"] });
    const output: Buffer[] = [];
    let outputBytes = 0;
    let stderr = "";
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > 5_000_000) {
        child.kill("SIGKILL");
        return;
      }
      output.push(chunk);
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-20_000);
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timeout);
      if (timedOut) {
        reject(new Error("Storyboard generation exceeded its time limit."));
      } else if (outputBytes > 5_000_000) {
        reject(new Error("Storyboard output exceeded its size limit."));
      } else if (exitCode !== 0 && !acceptFailure) {
        reject(new Error(stderr.trim() || `FFmpeg exited with code ${exitCode}.`));
      } else {
        resolve({ stdout: Buffer.concat(output), stderr });
      }
    });
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ assetId: string }> }
) {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assetId } = await params;
  if (!z.string().cuid().safeParse(assetId).success) {
    return NextResponse.json({ error: "Invalid source video." }, { status: 400 });
  }

  const asset = await prisma.mediaAsset.findUnique({
    where: { id: assetId },
    select: {
      kind: true,
      storageProvider: true,
      originalKey: true,
      sizeBytes: true,
    },
  });
  if (!asset || asset.kind !== "VIDEO") {
    return NextResponse.json({ error: "Source video not found." }, { status: 404 });
  }
  if (asset.sizeBytes && asset.sizeBytes > BigInt(20 * 1024 * 1024 * 1024)) {
    return NextResponse.json({ error: "Source video exceeds the 20 GB long-form indexing limit." }, { status: 413 });
  }

  let inputPath: string;
  try {
    if (asset.storageProvider === "LOCAL") {
      inputPath = getLocalMediaPath(asset.originalKey);
    } else {
      const signed = asset.storageProvider === "R2"
        ? await generateR2PreviewUrl(asset.originalKey, 900)
        : await generateS3PreviewUrl(asset.originalKey, 900);
      if (!signed.success || !signed.previewUrl) {
        return NextResponse.json(
          { error: signed.error ?? "Could not open the source video." },
          { status: 502 }
        );
      }
      inputPath = signed.previewUrl;
    }

    const probe = await runFfmpeg(
      ["-hide_banner", "-i", inputPath, "-t", "0", "-f", "null", "-"],
      30_000,
      true
    );

    const durationMatch = probe.stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/i);
    if (!durationMatch) {
      return NextResponse.json({ error: "Could not read the source video duration." }, { status: 422 });
    }
    const durationSeconds =
      Number(durationMatch[1]) * 3600 +
      Number(durationMatch[2]) * 60 +
      Number(durationMatch[3]);
    const hasAudio = /\bAudio:/i.test(probe.stderr);
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return NextResponse.json({ error: "The source video has an invalid duration." }, { status: 422 });
    }

    const sceneDetection = await runFfmpeg([
      "-hide_banner", "-loglevel", "info", "-nostdin",
      "-i", inputPath,
      "-an",
      "-vf", "select=gt(scene\\,0.3),showinfo",
      "-f", "null",
      "-",
    ], Math.min(15 * 60_000, Math.max(90_000, durationSeconds * 4_000)));
    const sceneTimes = parseSceneChangeTimes(sceneDetection.stderr, durationSeconds);
    const frameTimes = chooseStoryboardFrameTimes(durationSeconds, sceneTimes);
    const args = ["-y", "-hide_banner", "-loglevel", "error", "-nostdin"];
    for (const time of frameTimes) {
      args.push("-ss", time.toFixed(2), "-i", inputPath);
    }
    const filters = frameTimes.map((_, index) =>
      `[${index}:v:0]scale=240:134:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
      `pad=240:136:(ow-iw)/2:(oh-ih)/2,setsar=1[v${index}]`
    );
    filters.push(frameTimes.length === 1
      ? "[v0]null[out]"
      : `${frameTimes.map((_, index) => `[v${index}]`).join("")}hstack=inputs=${frameTimes.length}[out]`);
    args.push(
      "-filter_complex", filters.join(";"),
      "-map", "[out]",
      "-frames:v", "1",
      "-q:v", "4",
      "-f", "image2pipe",
      "-vcodec", "mjpeg",
      "pipe:1"
    );

    const storyboard = await runFfmpeg(args, 90_000);
    if (storyboard.stdout.length === 0) {
      return NextResponse.json({ error: "FFmpeg produced an empty storyboard." }, { status: 422 });
    }
    let waveformDataUrl: string | null = null;
    if (hasAudio) {
      const waveform = await runFfmpeg([
        "-hide_banner", "-loglevel", "error", "-nostdin",
        "-i", inputPath,
        "-filter_complex", "[0:a:0]showwavespic=s=960x120:colors=0xF59E0B:scale=sqrt[wave]",
        "-map", "[wave]",
        "-frames:v", "1",
        "-q:v", "4",
        "-f", "image2pipe",
        "-vcodec", "mjpeg",
        "pipe:1",
      ], 90_000);
      if (waveform.stdout.length > 0) {
        waveformDataUrl = `data:image/jpeg;base64,${waveform.stdout.toString("base64")}`;
      }
    }

    return NextResponse.json({
      durationSeconds,
      frameTimes,
      sceneTimes,
      imageDataUrl: `data:image/jpeg;base64,${storyboard.stdout.toString("base64")}`,
      waveformDataUrl,
    }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[video-editor] Storyboard generation failed:", error);
    return NextResponse.json({ error: "Could not generate the local storyboard." }, { status: 500 });
  }
}
