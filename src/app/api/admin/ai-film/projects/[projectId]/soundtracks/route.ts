import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { buildS3Key, deleteS3Object, uploadFileToS3 } from "@/lib/s3";
import { deleteR2Object, uploadFileToR2 } from "@/lib/r2";
import { copyFileToLocalMedia, getVideoEditStorageProvider, removeLocalMediaFile, writeStreamToFile } from "@/lib/video-editor-storage";

export const runtime = "nodejs";
const MAX_AUDIO_BYTES = 100_000_000;
const AUDIO_TYPES: Record<string, string> = {
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/wave": "wav", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac",
  "audio/ogg": "ogg", "application/ogg": "ogg",
};

export async function POST(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  let user;
  try { user = await requireAdminAccess("/admin/ai-film"); }
  catch { return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }
  const { projectId } = await context.params;
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId, createdById: user.id }, select: { id: true } });
  if (!project) return NextResponse.json({ error: "Film project not found." }, { status: 404 });
  const contentType = request.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
  const extension = AUDIO_TYPES[contentType];
  if (!extension) return NextResponse.json({ error: "Use MP3, WAV, M4A, AAC, or OGG audio." }, { status: 415 });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) return NextResponse.json({ error: "Soundtracks are limited to 100 MB." }, { status: 413 });
  if (!request.body) return NextResponse.json({ error: "The soundtrack upload is empty." }, { status: 400 });

  const filenameInput = request.nextUrl.searchParams.get("filename") ?? "soundtrack";
  const displayName = filenameInput.replace(/[\\/\u0000-\u001f]/g, " ").trim().slice(0, 120) || "soundtrack";
  const storageProvider = getVideoEditStorageProvider();
  const audioId = randomUUID();
  const storedName = `${audioId}.${extension}`;
  const storageKey = storageProvider === "S3"
    ? buildS3Key(project.id, "edited", `ai-film-audio-${storedName}`)
    : `ai-films/${project.id}/soundtracks/${storedName}`;
  let workspace: string | undefined;
  let stored = false;
  try {
    workspace = await mkdtemp(join(tmpdir(), "mg-ai-film-audio-"));
    const temporaryPath = join(workspace, "soundtrack-upload.audio");
    const bytesWritten = await writeStreamToFile(temporaryPath, Readable.from((async function* () {
      const reader = request.body!.getReader();
      try { while (true) { const { done, value } = await reader.read(); if (done) return; yield value; } }
      finally { reader.releaseLock(); }
    })()), MAX_AUDIO_BYTES);
    if (bytesWritten <= 0 || (Number.isFinite(contentLength) && contentLength > 0 && contentLength !== bytesWritten)) throw new Error("Soundtrack upload size was empty or did not match its content length.");
    if (storageProvider === "LOCAL") await copyFileToLocalMedia(temporaryPath, storageKey, MAX_AUDIO_BYTES);
    else if (storageProvider === "R2") await uploadFileToR2(storageKey, temporaryPath, contentType);
    else await uploadFileToS3(storageKey, temporaryPath, contentType);
    stored = true;
    const soundtrack = await prisma.aiFilmSoundtrack.create({ data: { projectId: project.id, createdById: user.id, name: displayName, storageKey, storageProvider, mimeType: contentType, sizeBytes: BigInt(bytesWritten) }, select: { id: true, name: true, mimeType: true, sizeBytes: true } });
    return NextResponse.json({ success: true, soundtrack: { ...soundtrack, sizeBytes: soundtrack.sizeBytes.toString() } });
  } catch (error) {
    if (stored) {
      if (storageProvider === "LOCAL") await removeLocalMediaFile(storageKey).catch(() => undefined);
      else if (storageProvider === "R2") await deleteR2Object(storageKey).catch(() => undefined);
      else await deleteS3Object(storageKey).catch(() => undefined);
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Soundtrack upload failed." }, { status: 500 });
  } finally {
    if (workspace) await rm(workspace, { recursive: true, force: true });
  }
}
