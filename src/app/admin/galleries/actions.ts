"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApprovedUser } from "@/lib/auth";
import { requireAdminAccess, canManageGalleries, canUploadToGalleries } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import {
  generateS3UploadUrl,
  generateS3DownloadUrl,
  generateS3PreviewUrl,
  downloadS3Object,
  uploadPreviewToS3,
  s3ObjectExists,
  validateMediaFile,
} from "@/lib/s3";
import {
  generateR2UploadUrl,
  generateR2DownloadUrl,
  generateR2PreviewUrl,
  downloadR2Object,
  uploadPreviewToR2,
  r2ObjectExists,
} from "@/lib/r2";
import { generateWatermarkedPreview } from "@/lib/watermark";
import { scorePhoto, RELEASE_THRESHOLD } from "@/lib/ai-scoring";
import { sendGalleryReadyMessage } from "@/lib/messages";
import { getUnpaidGalleryPreviewKey } from "@/lib/gallery-media-access";
import {
  createLocalMediaKey,
  getVideoEditStorageProvider,
  localMediaExists,
} from "@/lib/video-editor-storage";
import { deleteProxyObjectsForAsset } from "@/lib/video-proxy-jobs";

async function requireGalleriesUpload() {
  const user = await requireAdminAccess("/admin/galleries");
  if (!canUploadToGalleries(user)) throw new Error("FORBIDDEN");
  return user;
}

async function requireGalleriesManage() {
  const user = await requireAdminAccess("/admin/galleries");
  if (!canManageGalleries(user)) throw new Error("FORBIDDEN");
  return user;
}

// ── Gallery CRUD ──────────────────────────────────────────────────────────────

export async function createGalleryAction(bookingId: string, title: string) {
  try {
    await requireGalleriesManage();

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { gallery: true },
    });

    if (!booking) return { success: false, error: "Booking not found" };
    if (booking.gallery) return { success: false, error: "Gallery already exists for this booking" };

    const slug = `${title.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;

    const gallery = await prisma.gallery.create({
      data: {
        bookingId,
        title,
        slug,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      },
    });

    return { success: true, gallery };
  } catch (error) {
    console.error("Failed to create gallery:", error);
    return { success: false, error: "Failed to create gallery" };
  }
}

export async function getGalleryByBookingId(bookingId: string) {
  try {
    const gallery = await prisma.gallery.findUnique({
      where: { bookingId },
      include: {
        mediaAssets: { orderBy: { createdAt: "desc" } },
        booking: { include: { client: true, payments: true } },
      },
    });

    return { success: true, gallery };
  } catch (error) {
    console.error("Failed to fetch gallery:", error);
    return { success: false, error: "Failed to load gallery", gallery: null };
  }
}

// ── Media upload with watermark generation ────────────────────────────────────

/**
 * Step 1 — called by the admin uploader.
 * Creates the DB record and returns a signed S3 PUT URL.
 * The browser then PUTs the file directly to S3.
 * After the PUT succeeds, the admin calls generatePreviewAction().
 */
export async function uploadMediaAssetAction(
  galleryId: string,
  filename: string,
  filetype: string,
  mediaKind: "PHOTO" | "VIDEO",
  width?: number,
  height?: number,
  sizeBytes?: number,
  contentHash?: string
) {
  try {
    const user = await requireGalleriesUpload();

    const gallery = await prisma.gallery.findUnique({
      where: { id: galleryId },
      include: { booking: { include: { client: true } } },
    });

    if (!gallery) return { success: false, error: "Gallery not found" };

    const validation = validateMediaFile(filetype, filename, sizeBytes);
    if (!validation.valid) return { success: false, error: validation.error ?? "Invalid media file" };
    if (validation.kind !== mediaKind) {
      return { success: false, error: "File type does not match the selected media kind" };
    }

    let duplicateWarning: { id: string; filename: string } | null = null;
    if (contentHash) {
      const dup = await prisma.mediaAsset.findFirst({
        where: { galleryId, contentHash },
        select: { id: true, filename: true },
      });
      if (dup) duplicateWarning = dup;
    }

    if (mediaKind === "VIDEO" && getVideoEditStorageProvider() === "LOCAL") {
      const originalKey = createLocalMediaKey("uploads", `${randomUUID()}.source`);
      const mediaAsset = await prisma.mediaAsset.create({
        data: {
          galleryId,
          kind: "VIDEO",
          storageProvider: "LOCAL",
          originalKey,
          filename,
          mimeType: filetype,
          width,
          height,
          sizeBytes: sizeBytes !== undefined ? BigInt(sizeBytes) : null,
          contentHash: contentHash ?? null,
          releaseStatus: "DRAFT",
          uploadedByStaffId: user.id,
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "MEDIA_UPLOADED",
          entity: "MediaAsset",
          entityId: mediaAsset.id,
          metadata: { galleryId, filename, kind: mediaKind, storageProvider: "LOCAL" },
        },
      });

      return {
        success: true,
        mediaAsset,
        uploadUrl: `/api/admin/video-editor/uploads/${mediaAsset.id}`,
        duplicateWarning,
      };
    }

    const uploadProvider = mediaKind === "VIDEO" && getVideoEditStorageProvider() === "S3" ? "S3" : "R2";
    const uploadResult = uploadProvider === "S3"
      ? await generateS3UploadUrl(gallery.bookingId, filename, filetype, "raw", sizeBytes)
      : await generateR2UploadUrl(gallery.bookingId, filename, filetype, "raw", sizeBytes);
    if (!uploadResult.success || !uploadResult.s3Key) {
      return { success: false, error: uploadResult.error };
    }

    const mediaAsset = await prisma.mediaAsset.create({
      data: {
        galleryId,
        kind: mediaKind,
        storageProvider: uploadProvider,
        originalKey: uploadResult.s3Key,
        filename,
        mimeType: filetype,
        width,
        height,
        sizeBytes: sizeBytes !== undefined ? BigInt(sizeBytes) : null,
        contentHash: contentHash ?? null,
        releaseStatus: "DRAFT",
        uploadedByStaffId: user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "MEDIA_UPLOADED",
        entity: "MediaAsset",
        entityId: mediaAsset.id,
        metadata: { galleryId, filename, kind: mediaKind, storageProvider: uploadProvider },
      },
    });

    return {
      success: true,
      mediaAsset,
      uploadUrl: uploadResult.uploadUrl,
      duplicateWarning,
    };
  } catch (error) {
    console.error("Failed to upload media asset:", error);
    return { success: false, error: "Failed to upload media" };
  }
}

/**
 * Step 2 — called after the browser PUT to S3 succeeds.
 * Downloads the original from S3, generates a watermarked JPEG preview,
 * uploads the preview to the previews bucket, and saves previewKey in the DB.
 *
 * Only works for PHOTO assets. VIDEO previews are handled separately (thumbnails).
 */
export async function generatePreviewAction(mediaAssetId: string) {
  try {
    await requireGalleriesUpload();

    const asset = await prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      include: { gallery: { include: { booking: { include: { client: true } } } } },
    });

    if (!asset) return { success: false, error: "Media asset not found" };
    if (asset.kind !== "PHOTO") {
      if (asset.storageProvider === "LOCAL") {
        return { success: true, skipped: true };
      }
      // Videos don't get image watermarks — mark previewKey as the original for now
      await prisma.mediaAsset.update({
        where: { id: mediaAssetId },
        data: { previewKey: asset.originalKey },
      });
      return { success: true, skipped: true };
    }
    if (asset.previewKey) return { success: true, skipped: true }; // already done

    // Pull original bytes
    const originalBuffer = asset.storageProvider === "R2"
      ? await downloadR2Object(asset.originalKey)
      : await downloadS3Object(asset.originalKey);

    // Build watermark label from client info
    const client = asset.gallery.booking.client;
    const clientLabel = `${client.name} · ${client.email}`;

    // Generate watermarked preview
    const previewBuffer = await generateWatermarkedPreview(originalBuffer, {
      clientLabel,
      maxWidth: 1200,
    });

    // Upload preview to previews bucket
    const previewKey = asset.storageProvider === "R2"
      ? await uploadPreviewToR2(previewBuffer, asset.originalKey)
      : await uploadPreviewToS3(previewBuffer, asset.originalKey);

    // Store previewKey
    await prisma.mediaAsset.update({
      where: { id: mediaAssetId },
      data: { previewKey },
    });

    return { success: true, previewKey };
  } catch (error) {
    console.error("Failed to generate preview:", error);
    return { success: false, error: "Failed to generate watermarked preview" };
  }
}

export async function getTrailerUploadUrlAction(
  mediaAssetId: string,
  filename: string,
  filetype: string,
  sizeBytes?: number
) {
  try {
    await requireGalleriesUpload();

    const asset = await prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      include: { gallery: { include: { booking: true } } },
    });

    if (!asset) return { success: false, error: "Media asset not found" };
    if (asset.kind !== "VIDEO") {
      return { success: false, error: "Trailer uploads are only supported for video assets" };
    }

    const uploadResult = asset.storageProvider === "R2"
      ? await generateR2UploadUrl(asset.gallery.bookingId, filename, filetype, "edited", sizeBytes)
      : await generateS3UploadUrl(asset.gallery.bookingId, filename, filetype, "edited", sizeBytes);

    if (!uploadResult.success || !uploadResult.s3Key) {
      return { success: false, error: uploadResult.error ?? "Failed to prepare trailer upload" };
    }

    return {
      success: true,
      uploadUrl: uploadResult.uploadUrl,
      trailerKey: uploadResult.s3Key,
    };
  } catch (error) {
    console.error("Failed to prepare trailer upload:", error);
    return { success: false, error: "Failed to prepare trailer upload" };
  }
}

export async function saveTrailerKeyAction(mediaAssetId: string, trailerKey: string) {
  try {
    await requireGalleriesUpload();

    const asset = await prisma.mediaAsset.findUnique({ where: { id: mediaAssetId } });
    if (!asset) return { success: false, error: "Media asset not found" };
    if (asset.kind !== "VIDEO") {
      return { success: false, error: "Trailer uploads are only supported for video assets" };
    }

    await prisma.mediaAsset.update({
      where: { id: mediaAssetId },
      data: { trailerKey },
    });

    await prisma.auditLog.create({
      data: {
        action: "MEDIA_UPLOADED",
        entity: "MediaAsset",
        entityId: mediaAssetId,
        metadata: { trailerKey, kind: "VIDEO" },
      },
    });

    return { success: true };
  } catch (error) {
    console.error("Failed to save trailer key:", error);
    return { success: false, error: "Failed to save trailer" };
  }
}

// ── AI photo quality scoring ──────────────────────────────────────────────────

/**
 * Runs OpenAI Vision scoring on a PHOTO asset.
 * Downloads the original from S3, sends it as base64 to GPT-4o,
 * and saves the AiAnalysis record.
 * Returns the scores and a release recommendation.
 */
export async function analyzeMediaAssetAction(mediaAssetId: string, forceReanalyze = false) {
  try {
    await requireGalleriesUpload();

    const asset = await prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
    });

    if (!asset) return { success: false, error: "Media asset not found" };
    if (asset.kind !== "PHOTO") return { success: false, error: "AI scoring only supports photos" };

    // Return cached result unless force-reanalyze requested
    const existing = await prisma.aiAnalysis.findUnique({ where: { mediaAssetId } });
    if (existing && !forceReanalyze) return { success: true, analysis: existing, cached: true };

    // Download original for analysis
    const imageBuffer = asset.storageProvider === "R2"
      ? await downloadR2Object(asset.originalKey)
      : await downloadS3Object(asset.originalKey);
    const imageBase64 = imageBuffer.toString("base64");

    // Score with OpenAI Vision (gracefully returns placeholder if no API key)
    const scores = await scorePhoto(imageBase64, asset.mimeType);

    // Upsert — replaces existing record on re-analyze
    const analysis = await prisma.aiAnalysis.upsert({
      where: { mediaAssetId },
      create: {
        mediaAssetId,
        sharpness:    scores.sharpness,
        lighting:     scores.lighting,
        faceQuality:  scores.faceQuality,
        composition:  scores.composition,
        colorGrade:   scores.colorGrade,
        background:   scores.background,
        emotion:      scores.emotion,
        overallScore: scores.overallScore,
        notes:        scores.notes,
      },
      update: {
        sharpness:    scores.sharpness,
        lighting:     scores.lighting,
        faceQuality:  scores.faceQuality,
        composition:  scores.composition,
        colorGrade:   scores.colorGrade,
        background:   scores.background,
        emotion:      scores.emotion,
        overallScore: scores.overallScore,
        notes:        scores.notes,
      },
    });

    return {
      success: true,
      analysis,
      recommendRelease: scores.recommendRelease,
      releaseThreshold: RELEASE_THRESHOLD,
    };
  } catch (error) {
    console.error("Failed to analyze media asset:", error);
    return { success: false, error: "AI analysis failed" };
  }
}

type GalleryAnalysisItem = {
  id: string;
  filename: string;
  cached?: boolean;
  analysis?: unknown;
};

/**
 * Runs AI scoring on all unanalysed PHOTO assets in a gallery
 * and returns a summary with per-asset scores.
 */
export async function analyzeGalleryAction(galleryId: string): Promise<
  | { success: true; scored: GalleryAnalysisItem[]; failed: number }
  | { success: false; error: string }
> {
  try {
    await requireGalleriesUpload();

    const assets = await prisma.mediaAsset.findMany({
      where: { galleryId, kind: "PHOTO" },
      include: { aiAnalysis: true },
    });

    const results = await Promise.allSettled(
      assets.map(async (asset): Promise<GalleryAnalysisItem> => {
        if (asset.aiAnalysis) {
          return { id: asset.id, filename: asset.filename, analysis: asset.aiAnalysis, cached: true };
        }

        const result = await analyzeMediaAssetAction(asset.id);
        if (result.success) {
          return { id: asset.id, filename: asset.filename, analysis: result.analysis, cached: false };
        }

        return { id: asset.id, filename: asset.filename, cached: false };
      })
    );

    const scored: GalleryAnalysisItem[] = results
      .filter((r): r is PromiseFulfilledResult<GalleryAnalysisItem> => r.status === "fulfilled")
      .map((r) => r.value);

    const failed = results.filter((r) => r.status === "rejected").length;

    return { success: true, scored, failed };
  } catch (error) {
    console.error("Gallery analysis failed:", error);
    return { success: false, error: "Gallery analysis failed" };
  }
}

// ── Release ───────────────────────────────────────────────────────────────────

export async function releaseMediaAssetsAction(galleryId: string) {
  try {
    await requireGalleriesManage();

    const gallery = await prisma.gallery.findUnique({
      where: { id: galleryId },
      include: {
        booking: { include: { client: true, payments: true } },
        mediaAssets: true,
      },
    });
    if (!gallery) return { success: false, error: "Gallery not found" };

    const updated = await prisma.mediaAsset.updateMany({
      where: { galleryId, releaseStatus: "DRAFT" },
      data: { releaseStatus: "RELEASED" },
    });

    await prisma.auditLog.create({
      data: {
        action: "MEDIA_RELEASED",
        entity: "Gallery",
        entityId: galleryId,
        metadata: { count: updated.count },
      },
    });

    // Notify client that gallery is ready
    const client = gallery.booking.client;
    const isPaid = gallery.booking.payments.some((p) => p.status === "PAID");
    const releasedCount = gallery.mediaAssets.filter(
      (a) => a.releaseStatus === "DRAFT" // these are the ones we just released
    ).length;

    await sendGalleryReadyMessage({
      userId: client.id,
      userName: client.name,
      userEmail: client.email,
      userPhone: client.phone,
      galleryTitle: gallery.title,
      galleryId: gallery.id,
      isPaid,
      mediaCount: releasedCount || updated.count,
    }).catch((err) => console.error("[messages] gallery-ready send failed:", err));

    return { success: true, count: updated.count };
  } catch (error) {
    console.error("Failed to release media assets:", error);
    return { success: false, error: "Failed to release assets" };
  }
}

// ── Cleanup orphaned DB records (S3 upload failed) ───────────────────────────

/**
 * Scans all DRAFT media assets for a gallery and deletes DB records
 * where the S3 object doesn't actually exist (browser PUT failed).
 * Returns the count of records removed.
 */
export async function cleanupOrphanedAssetsAction(galleryId: string) {
  try {
    await requireGalleriesManage();

    const assets = await prisma.mediaAsset.findMany({
      where: { galleryId },
    });

    const orphaned: string[] = [];

    for (const asset of assets) {
      // An asset is orphaned if it has no previewKey (upload failed or preview never generated)
      // OR if the original S3 object doesn't actually exist
      const hasPreview = !!asset.previewKey;
      if (!hasPreview) {
        // Check if the original even made it to S3
        const exists = asset.storageProvider === "LOCAL"
          ? await localMediaExists(asset.originalKey)
          : asset.storageProvider === "R2"
            ? await r2ObjectExists(asset.originalKey)
            : await s3ObjectExists(asset.originalKey);
        if (!exists) {
          orphaned.push(asset.id);
        }
        // If original IS in S3 but no preview, leave it (admin can retry)
      }
    }

    if (orphaned.length > 0) {
      for (const assetId of orphaned) await deleteProxyObjectsForAsset(assetId).catch(() => undefined);
      await prisma.mediaAsset.deleteMany({
        where: { id: { in: orphaned } },
      });
    }

    return { success: true, removed: orphaned.length };
  } catch (error) {
    console.error("Cleanup failed:", error);
    return { success: false, error: "Cleanup failed", removed: 0 };
  }
}

// ── Client gallery access ─────────────────────────────────────────────────────

export async function getGalleryAccessUrls(
  galleryId: string,
  requestMeta?: { ip?: string | null; userAgent?: string | null }
) {
  try {
    const user = await requireApprovedUser();

    const gallery = await prisma.gallery.findUnique({
      where: { id: galleryId },
      include: {
        mediaAssets: true,
        booking: { include: { client: true, payments: true } },
      },
    });

    if (!gallery) return { success: false, error: "Gallery not found", mediaAssets: [] };

    // Ownership check — admins can view any gallery, clients only their own
    const isAdmin = ["FOUNDER", "ADMIN", "STAFF"].includes(user.role);
    if (!isAdmin && gallery.booking.clientId !== user.id) {
      return { success: false, error: "Unauthorized", mediaAssets: [] };
    }

    // Check expiry
    if (gallery.expiresAt && gallery.expiresAt < new Date()) {
      return { success: false, error: "This gallery has expired", mediaAssets: [] };
    }

    // Only show released assets to clients
    const releasedAssets = gallery.mediaAssets.filter(
      (a) => a.releaseStatus === "RELEASED"
    );

    const isPaid = gallery.booking.payments.some((p) => p.status === "PAID");

    const mediaAssets = await Promise.all(
      releasedAssets.map(async (asset) => {
        let previewUrl: string | null = null;
        let downloadUrl: string | null = null;
        let trailerUrl: string | null = null;

        if (isPaid) {
          if (asset.storageProvider === "LOCAL") {
            downloadUrl = `/api/media/local/${asset.id}`;
            previewUrl = downloadUrl;
          } else {
            const dl = asset.storageProvider === "R2"
              ? await generateR2DownloadUrl(asset.originalKey, 3600)
              : await generateS3DownloadUrl(asset.originalKey, 3600);
            downloadUrl = ("downloadUrl" in dl ? dl.downloadUrl : dl.url) ?? null;
            previewUrl = downloadUrl;
          }
        } else {
          const previewKey = getUnpaidGalleryPreviewKey(asset);
          if (previewKey) {
            const preview = asset.storageProvider === "R2"
              ? await generateR2PreviewUrl(previewKey, 7200)
              : await generateS3PreviewUrl(previewKey, 7200);
            previewUrl = preview.previewUrl ?? null;
            if (asset.kind === "VIDEO") trailerUrl = previewUrl;
          }
        }

        // Record access with IP and user-agent
        await prisma.accessLog.create({
          data: {
            galleryId,
            userId: user.id,
            ipAddress: requestMeta?.ip ?? null,
            userAgent: requestMeta?.userAgent ?? null,
            action: isPaid ? "FULL_ACCESS" : "PREVIEW_ACCESS",
          },
        });

        return {
          id: asset.id,
          filename: asset.filename,
          kind: asset.kind,
          width: asset.width,
          height: asset.height,
          previewUrl,
          downloadUrl,
          trailerUrl: trailerUrl ?? null,
          isPaid,
          hasTrailer: !!asset.trailerKey,
        };
      })
    );

    return {
      success: true,
      gallery: {
        id: gallery.id,
        title: gallery.title,
        expiresAt: gallery.expiresAt,
        isPaid,
      },
      mediaAssets,
    };
  } catch (error) {
    console.error("Failed to get gallery access URLs:", error);
    return { success: false, error: "Failed to load gallery", gallery: null, mediaAssets: [] };
  }
}

// ── Admin list ────────────────────────────────────────────────────────────────

export async function getAdminGalleries() {
  try {
    await requireAdminAccess("/admin/galleries");

    const galleries = await prisma.gallery.findMany({
      include: {
        booking: { include: { client: true, payments: true } },
        mediaAssets: true,
        accessLogs: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return { success: true, galleries };
  } catch (error) {
    console.error("Failed to fetch galleries:", error);
    return { success: false, error: "Failed to load galleries", galleries: [] };
  }
}

const RevisionUpdateSchema = z.object({
  requestId: z.string().cuid(),
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CANCELLED"]),
  staffResponse: z.string().trim().max(2000).optional(),
});

export async function updateGalleryRevisionRequestAction(formData: FormData) {
  const staff = await requireAdminAccess("/admin/galleries");
  const parsed = RevisionUpdateSchema.safeParse({
    requestId: String(formData.get("requestId") ?? ""),
    status: String(formData.get("status") ?? ""),
    staffResponse: String(formData.get("staffResponse") ?? "") || undefined,
  });
  if (!parsed.success) throw new Error("Choose a valid revision status and response.");
  const request = await prisma.galleryRevisionRequest.findUnique({ where: { id: parsed.data.requestId }, select: { id: true, galleryId: true } });
  if (!request) throw new Error("Revision request not found.");
  await prisma.galleryRevisionRequest.update({ where: { id: request.id }, data: { status: parsed.data.status, staffResponse: parsed.data.staffResponse ?? null, resolvedAt: parsed.data.status === "RESOLVED" ? new Date() : null } });
  await prisma.auditLog.create({ data: { actorId: staff.id, action: "MEDIA_RELEASED", entity: "GalleryRevisionRequest", entityId: request.id, metadata: { status: parsed.data.status } } });
  revalidatePath(`/admin/galleries/${request.galleryId}`);
  revalidatePath(`/client/galleries/${request.galleryId}`);
}
