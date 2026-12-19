import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { scanWatchFolder } from "@/lib/video-edit-watch-folders";

export const runtime = "nodejs";

const QuerySchema = z.object({
  galleryId: z.string().cuid(),
  since: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAdminAccess("/admin/video-editor");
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

  const gallery = await prisma.gallery.findUnique({
    where: { id: parsed.data.galleryId },
    select: { id: true },
  });
  if (!gallery) {
    return NextResponse.json({ error: "Gallery not found." }, { status: 404 });
  }

  const assets = await prisma.mediaAsset.findMany({
    where: { galleryId: parsed.data.galleryId, kind: "VIDEO" },
    select: { id: true, filename: true, sizeBytes: true, createdAt: true, mimeType: true },
    orderBy: { createdAt: "asc" },
  });

  const entries = assets.map((asset) => ({
    name: asset.filename,
    sizeBytes: Number(asset.sizeBytes ?? 0),
    modifiedAt: asset.createdAt.toISOString(),
    mediaType: asset.mimeType || "video/mp4",
  }));

  const since = parsed.data.since ?? new Date(0).toISOString();
  const knownNames: string[] = [];
  const result = scanWatchFolder(entries, since, knownNames);

  return NextResponse.json({
    newFiles: result.newFiles,
    skipped: result.skipped,
    galleryId: parsed.data.galleryId,
  });
}
