"use server";

import { z } from "zod";
import { requireAdminAccess, canUploadToGalleries } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import { generateAiImageReferenceUploadUrl, generateR2DownloadUrl, getR2ObjectSize } from "@/lib/r2";
import { randomUUID } from "node:crypto";
import { createAiStudioJobContract } from "@/lib/ai-job-contract";

const ImageMimeType = z.enum(["image/jpeg", "image/png", "image/webp"]);

const QueueSchema = z.object({
  prompt: z.string().trim().min(12).max(4000),
  mode: z.enum(["GENERATE", "EDIT"]).default("GENERATE"),
  sourceMediaAssetId: z.string().cuid().optional(),
  sourceAiImageAssetId: z.string().cuid().optional(),
  sourceStorageKey: z.string().max(500).optional(),
  sourceMimeType: ImageMimeType.optional(),
  batchCount: z.number().int().min(1).max(4).default(1),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
}).superRefine((data, context) => {
  const references = [data.sourceMediaAssetId, data.sourceAiImageAssetId, data.sourceStorageKey].filter(Boolean).length;
  if (data.mode === "EDIT" && references !== 1) context.addIssue({ code: "custom", message: "Choose or upload one source image to edit." });
  if (Boolean(data.sourceStorageKey) !== Boolean(data.sourceMimeType)) context.addIssue({ code: "custom", message: "The uploaded image reference is incomplete." });
  if (data.mode === "GENERATE" && references > 0) context.addIssue({ code: "custom", message: "Choose Edit photo to use a reference image." });
});

export async function createAiImageReferenceUploadUrlAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  const parsed = z.object({ mimeType: ImageMimeType, sizeBytes: z.number().int().positive().max(20_000_000) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Choose an image up to 20 MB." };
  try {
    const upload = await generateAiImageReferenceUploadUrl(user.id, parsed.data.mimeType, parsed.data.sizeBytes);
    return { success: true as const, ...upload };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not prepare the image upload." };
  }
}

export async function listAiImageLibraryAction() {
  const user = await requireAdminAccess("/admin/ai-image");
  const [jobs, photos] = await Promise.all([
    prisma.aiImageJob.findMany({ where: { createdById: user.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, batchId: true, prompt: true, status: true, mode: true, modelId: true, sourceMediaAssetId: true, sourceAiImageAssetId: true, sourceStorageKey: true, sourceMimeType: true, error: true, createdAt: true, updatedAt: true, attempts: true, maxAttempts: true, output: { select: { id: true, filename: true, mimeType: true, storageKey: true, reviewStatus: true, reviewNote: true, reviewedAt: true, deliveryMediaAssetId: true, rightsConfirmed: true, safeForDelivery: true, watermarkPolicy: true } } } }),
    prisma.mediaAsset.findMany({ where: { kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, filename: true, mimeType: true } }),
  ]);
  const items = await Promise.all(jobs.map(async (job) => {
    const signed = job.output ? await generateR2DownloadUrl(job.output.storageKey, 1800) : null;
    const sourceJob = job.sourceAiImageAssetId ? jobs.find((candidate) => candidate.output?.id === job.sourceAiImageAssetId) : null;
    const sourceSigned = sourceJob?.output ? await generateR2DownloadUrl(sourceJob.output.storageKey, 1800) : null;
    return { ...job, previewUrl: signed?.url ?? null, sourcePreviewUrl: sourceSigned?.url ?? null, output: job.output ? { ...job.output, storageKey: undefined } : null };
  }));
  return { jobs: items, photos };
}

const ReviewSchema = z.object({
  assetId: z.string().cuid(),
  status: z.enum(["IN_REVIEW", "APPROVED", "REJECTED"]),
  note: z.string().trim().max(2000).optional(),
});

export async function reviewAiImageAssetAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  const parsed = ReviewSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the review update." };

  const asset = await prisma.aiImageAsset.findFirst({ where: { id: parsed.data.assetId, createdById: user.id }, select: { id: true, reviewStatus: true } });
  if (!asset) return { success: false as const, error: "The image is not available in your library." };

  const nextStatus = parsed.data.status;
  const validTransition =
    (asset.reviewStatus === "PRIVATE" && nextStatus === "IN_REVIEW") ||
    (asset.reviewStatus === "IN_REVIEW" && (nextStatus === "APPROVED" || nextStatus === "REJECTED")) ||
    (asset.reviewStatus === "REJECTED" && nextStatus === "IN_REVIEW");
  if (!validTransition) return { success: false as const, error: `An image cannot move from ${asset.reviewStatus.toLowerCase().replace("_", " ")} to ${nextStatus.toLowerCase().replace("_", " ")}.` };

  await prisma.$transaction([
    prisma.aiImageAsset.update({ where: { id: asset.id }, data: { reviewStatus: nextStatus, reviewNote: parsed.data.note || null, reviewedById: user.id, reviewedAt: new Date() } }),
    prisma.auditLog.create({ data: { actorId: user.id, action: nextStatus === "APPROVED" ? "AI_IMAGE_APPROVED" : nextStatus === "REJECTED" ? "AI_IMAGE_REJECTED" : "AI_IMAGE_REVIEW_REQUESTED", entity: "AiImageAsset", entityId: asset.id, metadata: { from: asset.reviewStatus, to: nextStatus, note: parsed.data.note || null } } }),
  ]);
  return { success: true as const };
}

const DeliverySafetySchema = z.object({
  assetId: z.string().cuid(),
  rightsConfirmed: z.boolean(),
  safeForDelivery: z.boolean(),
  watermarkPolicy: z.enum(["NONE", "SUBTLE", "REQUIRED"]),
});

export async function updateAiImageDeliverySafetyAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  const parsed = DeliverySafetySchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid delivery-safety checklist state." };
  const asset = await prisma.aiImageAsset.findFirst({ where: { id: parsed.data.assetId, createdById: user.id }, select: { id: true, reviewStatus: true } });
  if (!asset) return { success: false as const, error: "The image is not available in your library." };
  if (parsed.data.safeForDelivery && asset.reviewStatus !== "APPROVED") return { success: false as const, error: "Approve the image review before marking it safe for delivery." };
  const { assetId: _assetId, ...safetyData } = parsed.data;
  await prisma.$transaction([
    prisma.aiImageAsset.update({ where: { id: asset.id }, data: safetyData }),
    prisma.auditLog.create({ data: { actorId: user.id, action: "AI_IMAGE_DELIVERY_SAFETY_UPDATED", entity: "AiImageAsset", entityId: asset.id, metadata: parsed.data } }),
  ]);
  return { success: true as const };
}


export async function listAiImageDeliveryGalleriesAction() {
  const user = await requireAdminAccess("/admin/ai-image");
  if (!canUploadToGalleries(user)) return [];
  return prisma.gallery.findMany({ orderBy: { createdAt: "desc" }, take: 100, select: { id: true, title: true, booking: { select: { client: { select: { name: true } } } } } });
}

const PublishSchema = z.object({ assetId: z.string().cuid(), galleryId: z.string().cuid() });

export async function publishApprovedAiImageAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  if (!canUploadToGalleries(user)) return { success: false as const, error: "You do not have permission to deliver gallery media." };
  const parsed = PublishSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose an image and destination gallery." };
  const asset = await prisma.aiImageAsset.findFirst({ where: { id: parsed.data.assetId, createdById: user.id }, select: { id: true, storageKey: true, filename: true, mimeType: true, reviewStatus: true, rightsConfirmed: true, safeForDelivery: true, deliveryMediaAssetId: true } });
  if (!asset) return { success: false as const, error: "The image is not available in your library." };
  if (asset.reviewStatus !== "APPROVED") return { success: false as const, error: "Only approved images can be added to a customer gallery." };
  if (!asset.rightsConfirmed || !asset.safeForDelivery) return { success: false as const, error: "Complete the rights and safe-for-delivery checklist before publishing this image." };
  if (asset.deliveryMediaAssetId === "pending") return { success: false as const, error: "This image is already being delivered." };
  if (asset.deliveryMediaAssetId && asset.deliveryMediaAssetId !== "pending") return { success: true as const, mediaAssetId: asset.deliveryMediaAssetId };
  const gallery = await prisma.gallery.findUnique({ where: { id: parsed.data.galleryId }, select: { id: true } });
  if (!gallery) return { success: false as const, error: "The destination gallery was not found." };
  const mediaAssetId = await prisma.$transaction(async (tx) => {
    const claim = await tx.aiImageAsset.updateMany({ where: { id: asset.id, reviewStatus: "APPROVED", deliveryMediaAssetId: null }, data: { deliveryMediaAssetId: "pending" } });
    if (claim.count !== 1) return null;
    const mediaAsset = await tx.mediaAsset.create({ data: { galleryId: gallery.id, kind: "PHOTO", storageProvider: "R2", originalKey: asset.storageKey, filename: asset.filename, mimeType: asset.mimeType, releaseStatus: "DRAFT", uploadedByStaffId: user.id }, select: { id: true } });
    await tx.aiImageAsset.update({ where: { id: asset.id }, data: { deliveryMediaAssetId: mediaAsset.id } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "MEDIA_UPLOADED", entity: "AiImageAsset", entityId: asset.id, metadata: { mediaAssetId: mediaAsset.id, galleryId: gallery.id, deliveryStatus: "DRAFT" } } });
    return mediaAsset.id;
  });
  if (!mediaAssetId) return { success: false as const, error: "This image is already being delivered." };
  return { success: true as const, mediaAssetId };
}

const ControlSchema = z.object({
  jobId: z.string().cuid(),
  action: z.enum(["CANCEL", "RETRY"]),
});

export async function controlAiImageJobAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  const parsed = ControlSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid image job action." };
  const job = await prisma.aiImageJob.findFirst({ where: { id: parsed.data.jobId, createdById: user.id }, select: { id: true, status: true, attempts: true, maxAttempts: true } });
  if (!job) return { success: false as const, error: "The image job is not available in your workspace." };

  if (parsed.data.action === "CANCEL") {
    if (!["QUEUED", "PROCESSING"].includes(job.status)) return { success: false as const, error: "Only queued or processing image jobs can be cancelled." };
    await prisma.$transaction([
      prisma.aiImageJob.updateMany({ where: { id: job.id, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Cancelled by staff." } }),
      prisma.auditLog.create({ data: { actorId: user.id, action: "AI_IMAGE_CANCELLED", entity: "AiImageJob", entityId: job.id, metadata: { previousStatus: job.status } } }),
    ]);
    return { success: true as const };
  }

  if (!["FAILED", "CANCELLED"].includes(job.status)) return { success: false as const, error: "Only failed or cancelled image jobs can be retried." };
  if (job.attempts >= job.maxAttempts) return { success: false as const, error: "This image job has reached its retry limit." };
  await prisma.$transaction([
    prisma.aiImageJob.update({ where: { id: job.id }, data: { status: "QUEUED", error: null } }),
    prisma.auditLog.create({ data: { actorId: user.id, action: "AI_IMAGE_RETRY_REQUESTED", entity: "AiImageJob", entityId: job.id, metadata: { previousStatus: job.status, attempt: job.attempts + 1 } } }),
  ]);
  return { success: true as const };
}

export async function queueAiImageJobAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  const parsed = QueueSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the image request." };
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings to generate or edit images." };
  if (parsed.data.idempotencyKey) {
    const existing = await prisma.aiImageJob.findFirst({ where: { createdById: user.id, idempotencyKey: { startsWith: `${parsed.data.idempotencyKey}:` } }, select: { id: true } });
    if (existing) return { success: true as const, jobIds: [existing.id], deduplicated: true as const };
  }
  if (parsed.data.sourceMediaAssetId) {
    const asset = await prisma.mediaAsset.findFirst({ where: { id: parsed.data.sourceMediaAssetId, kind: "PHOTO", uploadedByStaffId: user.id }, select: { id: true } });
    if (!asset) return { success: false as const, error: "The source photo is not available in your library." };
  }
  if (parsed.data.sourceAiImageAssetId) {
    const asset = await prisma.aiImageAsset.findFirst({ where: { id: parsed.data.sourceAiImageAssetId, createdById: user.id }, select: { id: true } });
    if (!asset) return { success: false as const, error: "The source image is not available in your library." };
  }
  if (parsed.data.sourceStorageKey) {
    const expectedPrefix = `ai-images/${user.id}/references/`;
    if (!parsed.data.sourceStorageKey.startsWith(expectedPrefix) || !parsed.data.sourceMimeType) {
      return { success: false as const, error: "The uploaded reference image is not valid for this account." };
    }
    const sizeBytes = await getR2ObjectSize(parsed.data.sourceStorageKey);
    if (sizeBytes === null || sizeBytes < 1 || sizeBytes > 20_000_000) {
      return { success: false as const, error: "The uploaded reference image could not be found or exceeds 20 MB. Upload it again." };
    }
  }
  const { batchCount, ...jobData } = parsed.data;
  const batchId = batchCount > 1 ? randomUUID() : null;
  const jobs = await prisma.$transaction(Array.from({ length: batchCount }, (_, index) => prisma.aiImageJob.create({ data: { ...jobData, idempotencyKey: parsed.data.idempotencyKey ? `${parsed.data.idempotencyKey}:${index + 1}` : null, batchId, createdById: user.id, modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3" }, select: { id: true } })));
  await Promise.all(jobs.map((job) => createAiStudioJobContract({ createdById: user.id, studio: "AI_IMAGE", jobType: parsed.data.mode === "EDIT" ? "IMAGE_EDIT" : "IMAGE_GENERATION", sourceJobId: job.id, provider: "GEMINI", modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3" })));
  return { success: true as const, jobIds: jobs.map((job) => job.id) };
}
