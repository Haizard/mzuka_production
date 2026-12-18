import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { canUploadToGalleries, requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { MAX_VIDEO_BYTES, validateMediaFile } from "@/lib/s3";
import {
  getVideoEditStorageProvider,
  removeLocalMediaFile,
  writeLocalMediaStream,
} from "@/lib/video-editor-storage";
import { enqueueProxyIfNeeded, markProxiesStaleForAsset } from "@/lib/video-proxy-jobs";

export const runtime = "nodejs";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ assetId: string }> }
) {
  let user;
  try {
    user = await requireAdminAccess("/admin/galleries");
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canUploadToGalleries(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (getVideoEditStorageProvider() !== "LOCAL") {
    return NextResponse.json({ error: "Local video uploads are disabled." }, { status: 404 });
  }

  const { assetId } = await params;
  if (!z.string().cuid().safeParse(assetId).success) {
    return NextResponse.json({ error: "Invalid media asset." }, { status: 400 });
  }

  const asset = await prisma.mediaAsset.findUnique({
    where: { id: assetId },
    select: {
      id: true,
      kind: true,
      storageProvider: true,
      originalKey: true,
      filename: true,
      mimeType: true,
      sizeBytes: true,
      releaseStatus: true,
    },
  });
  if (!asset || asset.storageProvider !== "LOCAL" || asset.kind !== "VIDEO") {
    return NextResponse.json({ error: "Local video asset not found." }, { status: 404 });
  }
  if (asset.releaseStatus !== "DRAFT") {
    return NextResponse.json({ error: "Only draft video assets can be uploaded." }, { status: 409 });
  }

  const validation = validateMediaFile(asset.mimeType, asset.filename);
  if (!validation.valid || validation.kind !== "VIDEO") {
    return NextResponse.json({ error: validation.error ?? "Invalid video file." }, { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: "Video exceeds the 500 MB upload limit." }, { status: 413 });
  }
  const contentType = request.headers.get("content-type")?.split(";")[0];
  if (contentType && contentType !== asset.mimeType) {
    return NextResponse.json({ error: "Uploaded file type does not match the prepared asset." }, { status: 415 });
  }
  const body = request.body;
  if (!body) {
    return NextResponse.json({ error: "Upload body is empty." }, { status: 400 });
  }

  try {
    const bytesWritten = await writeLocalMediaStream(
      asset.originalKey,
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
      MAX_VIDEO_BYTES
    );
    if (bytesWritten <= 0) {
      await removeLocalMediaFile(asset.originalKey);
      return NextResponse.json({ error: "Uploaded video is empty." }, { status: 400 });
    }

    try {
      await prisma.mediaAsset.update({
        where: { id: asset.id },
        data: { sizeBytes: BigInt(bytesWritten) },
      });
    } catch (error) {
      await removeLocalMediaFile(asset.originalKey);
      throw error;
    }

    // The source changed: mark old proxies stale and queue a fresh one when needed.
    await markProxiesStaleForAsset(asset.id).catch(() => undefined);
    await enqueueProxyIfNeeded(asset.id).catch(() => undefined);

    return NextResponse.json({ success: true, sizeBytes: bytesWritten });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      return NextResponse.json({ error: "This video has already been uploaded." }, { status: 409 });
    }
    console.error("[video-editor/local-upload] Failed to save video:", error);
    return NextResponse.json({ error: "Failed to save video to local storage." }, { status: 500 });
  }
}
