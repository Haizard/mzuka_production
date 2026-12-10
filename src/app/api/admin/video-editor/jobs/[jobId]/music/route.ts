import { Readable } from "node:stream";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { buildS3Key, deleteS3Object, uploadFileToS3 } from "@/lib/s3";
import { deleteR2Object, uploadFileToR2 } from "@/lib/r2";
import {
  copyFileToLocalMedia,
  createLocalMediaKey,
  removeLocalMediaFile,
  writeStreamToFile,
} from "@/lib/video-editor-storage";

export const runtime = "nodejs";

const MAX_MUSIC_BYTES = 100_000_000;
const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "application/ogg": "ogg",
};

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await params;
  if (!z.string().cuid().safeParse(jobId).success) {
    return NextResponse.json({ error: "Invalid edit job." }, { status: 400 });
  }

  const job = await prisma.videoEditJob.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      status: true,
      outputStorageProvider: true,
      gallery: { select: { bookingId: true } },
    },
  });
  if (!job) return NextResponse.json({ error: "Edit job not found." }, { status: 404 });
  if (job.status !== "AWAITING_UPLOAD") {
    return NextResponse.json({ error: "This job is not waiting for a soundtrack upload." }, { status: 409 });
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
  const extension = AUDIO_EXTENSIONS[contentType];
  if (!extension) {
    await prisma.videoEditJob.updateMany({
      where: { id: job.id, status: "AWAITING_UPLOAD" },
      data: { status: "FAILED", error: "Unsupported soundtrack format." },
    });
    return NextResponse.json({ error: "Use an MP3, WAV, M4A, AAC, or OGG soundtrack." }, { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MUSIC_BYTES) {
    await prisma.videoEditJob.updateMany({
      where: { id: job.id, status: "AWAITING_UPLOAD" },
      data: { status: "FAILED", error: "Soundtrack exceeds the 100 MB upload limit." },
    });
    return NextResponse.json({ error: "Soundtrack exceeds the 100 MB upload limit." }, { status: 413 });
  }

  const body = request.body;
  if (!body) {
    await prisma.videoEditJob.updateMany({
      where: { id: job.id, status: "AWAITING_UPLOAD" },
      data: { status: "FAILED", error: "Soundtrack upload body is empty." },
    });
    return NextResponse.json({ error: "Soundtrack upload body is empty." }, { status: 400 });
  }

  let workspace: string | null = null;
  let storedKey: string | null = null;
  try {
    workspace = await mkdtemp(join(tmpdir(), "mg-video-music-upload-"));
    const temporaryPath = join(workspace, "soundtrack");
    const bytesWritten = await writeStreamToFile(
      temporaryPath,
      Readable.from((async function* () {
        const reader = body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) return;
            yield value;
          }
        } finally {
          reader.releaseLock();
        }
      })()),
      MAX_MUSIC_BYTES
    );
    if (bytesWritten <= 0) throw new Error("Soundtrack upload is empty.");
    if (Number.isFinite(contentLength) && contentLength > 0 && contentLength !== bytesWritten) {
      throw new Error("Soundtrack upload size did not match its content length.");
    }

    const filename = `music-${job.id}.${extension}`;
    const key = job.outputStorageProvider === "LOCAL"
      ? createLocalMediaKey("uploads", filename)
      : buildS3Key(job.gallery.bookingId, "edited", filename);

    if (job.outputStorageProvider === "LOCAL") {
      await copyFileToLocalMedia(temporaryPath, key, MAX_MUSIC_BYTES);
    } else if (job.outputStorageProvider === "R2") {
      await uploadFileToR2(key, temporaryPath, contentType);
    } else {
      await uploadFileToS3(key, temporaryPath, contentType);
    }
    storedKey = key;

    const updated = await prisma.videoEditJob.updateMany({
      where: { id: job.id, status: "AWAITING_UPLOAD" },
      data: {
        musicStorageProvider: job.outputStorageProvider,
        musicKey: key,
        musicFilename: filename,
        musicMimeType: contentType,
        musicSizeBytes: BigInt(bytesWritten),
        status: "QUEUED",
        error: null,
      },
    });
    if (updated.count !== 1) {
      if (job.outputStorageProvider === "LOCAL") await removeLocalMediaFile(key);
      else if (job.outputStorageProvider === "R2") await deleteR2Object(key);
      else await deleteS3Object(key);
      storedKey = null;
      return NextResponse.json({ error: "The edit job is no longer waiting for an upload." }, { status: 409 });
    }

    return NextResponse.json({ success: true, sizeBytes: bytesWritten });
  } catch (error) {
    if (storedKey) {
      try {
        if (job.outputStorageProvider === "LOCAL") await removeLocalMediaFile(storedKey);
        else if (job.outputStorageProvider === "R2") await deleteR2Object(storedKey);
        else await deleteS3Object(storedKey);
      } catch (cleanupError) {
        console.error("[video-editor/music-upload] Could not clean up failed soundtrack:", cleanupError);
      }
    }

    const message = error instanceof Error ? error.message : "Soundtrack upload failed.";
    await prisma.videoEditJob.updateMany({
      where: { id: job.id, status: "AWAITING_UPLOAD" },
      data: { status: "FAILED", error: message.slice(0, 2000) },
    });
    console.error(`[video-editor/music-upload] Job ${job.id} failed: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (workspace) await rm(workspace, { recursive: true, force: true });
  }
}
