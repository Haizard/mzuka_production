import { NextRequest, NextResponse } from "next/server";
import { readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { copyFileToLocalMedia, createLocalMediaKey } from "@/lib/video-editor-storage";

export const runtime = "nodejs";

const QuerySchema = z.object({
  galleryId: z.string().cuid(),
  since: z.string().optional(),
});

const VIDEO_MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
};

function watchFolderPath(): string | null {
  const configured = process.env.VIDEO_EDIT_WATCH_FOLDER?.trim();
  return configured || null;
}

export async function GET(request: NextRequest) {
  let user;
  try {
    user = await requireAdminAccess("/admin/video-editor");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = QuerySchema.safeParse({
    galleryId: request.nextUrl.searchParams.get("galleryId"),
    since: request.nextUrl.searchParams.get("since") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid query." }, { status: 400 });
  }

  const folder = watchFolderPath();
  if (!folder) {
    return NextResponse.json({ error: "Set VIDEO_EDIT_WATCH_FOLDER to a server folder to scan." }, { status: 400 });
  }

  const gallery = await prisma.gallery.findUnique({
    where: { id: parsed.data.galleryId },
    select: { id: true },
  });
  if (!gallery) {
    return NextResponse.json({ error: "Gallery not found." }, { status: 404 });
  }

  let names: string[];
  try {
    names = await readdir(folder);
  } catch {
    return NextResponse.json({ error: "The configured watch folder cannot be read." }, { status: 400 });
  }

  const sinceMs = parsed.data.since ? new Date(parsed.data.since).getTime() : 0;
  const candidates: Array<{ name: string; path: string; mimeType: string; sizeBytes: number; modifiedAt: Date }> = [];
  for (const name of names) {
    const mimeType = VIDEO_MIME[extname(name).toLowerCase()];
    if (!mimeType) continue;
    const fullPath = join(folder, name);
    try {
      const info = await stat(fullPath);
      if (!info.isFile() || info.size <= 0) continue;
      if (Number.isFinite(sinceMs) && sinceMs > 0 && info.mtimeMs <= sinceMs) continue;
      candidates.push({ name, path: fullPath, mimeType, sizeBytes: info.size, modifiedAt: info.mtime });
    } catch {
      // Skip files that disappear while scanning.
    }
  }

  const existing = candidates.length
    ? await prisma.mediaAsset.findMany({
        where: { galleryId: parsed.data.galleryId, kind: "VIDEO", filename: { in: candidates.map((item) => item.name) } },
        select: { filename: true },
      })
    : [];
  const known = new Set(existing.map((asset) => asset.filename));

  const newFiles: Array<{ id: string; name: string; sizeBytes: number }> = [];
  const skipped: string[] = [];
  for (const candidate of candidates) {
    if (known.has(candidate.name)) {
      skipped.push(candidate.name);
      continue;
    }
    try {
      const safeName = `watch-${Date.now()}-${candidate.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
      const key = createLocalMediaKey("uploads", safeName);
      await copyFileToLocalMedia(candidate.path, key, 2_000_000_000);
      const asset = await prisma.mediaAsset.create({
        data: {
          galleryId: parsed.data.galleryId,
          kind: "VIDEO",
          storageProvider: "LOCAL",
          originalKey: key,
          filename: candidate.name,
          mimeType: candidate.mimeType,
          sizeBytes: BigInt(candidate.sizeBytes),
          releaseStatus: "DRAFT",
          uploadedByStaffId: user.id,
        },
        select: { id: true },
      });
      newFiles.push({ id: asset.id, name: candidate.name, sizeBytes: candidate.sizeBytes });
    } catch (error) {
      skipped.push(candidate.name);
      return NextResponse.json({
        imported: newFiles,
        newFiles,
        skipped,
        error: error instanceof Error ? error.message : "A watch folder file could not be imported.",
      });
    }
  }

  return NextResponse.json({
    imported: newFiles,
    newFiles,
    skipped,
    galleryId: parsed.data.galleryId,
  });
}
