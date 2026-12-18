import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateS3PreviewUrl } from "@/lib/s3";
import { generateR2PreviewUrl } from "@/lib/r2";
import { streamLocalMedia } from "@/lib/video-editor-storage";
import { getReadyProxyKey } from "@/lib/video-proxy-jobs";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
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
    select: { id: true, kind: true, storageProvider: true, originalKey: true, filename: true, mimeType: true },
  });
  if (!asset || asset.kind !== "VIDEO") {
    return NextResponse.json({ error: "Source video not found." }, { status: 404 });
  }

  // Playback switching: use a READY proxy by default when one exists.
  // Pass ?source=original to force the full-resolution original.
  const forceOriginal = request.nextUrl.searchParams.get("source") === "original";
  let storageProvider: "LOCAL" | "R2" | "S3" = asset.storageProvider;
  let storageKey: string = asset.originalKey;
  let mimeType = asset.mimeType;
  if (!forceOriginal) {
    const proxy = await getReadyProxyKey(asset.id).catch(() => null);
    if (proxy) {
      storageProvider = proxy.storageProvider as "LOCAL" | "R2" | "S3";
      storageKey = proxy.storageKey;
      mimeType = "video/mp4";
    }
  }

  if (storageProvider === "LOCAL") {
    return streamLocalMedia(
      storageKey,
      mimeType,
      request.headers.get("range"),
      asset.filename
    );
  }

  const preview = storageProvider === "R2"
    ? await generateR2PreviewUrl(storageKey, 900)
    : await generateS3PreviewUrl(storageKey, 900);
  if (!preview.success || !preview.previewUrl) {
    return NextResponse.json(
      { error: preview.error ?? "Could not open the source video." },
      { status: 502 }
    );
  }
  return NextResponse.redirect(preview.previewUrl);
}
