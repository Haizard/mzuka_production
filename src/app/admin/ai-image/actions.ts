"use server";

import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import { generateAiImageReferenceUploadUrl, generateR2DownloadUrl, getR2ObjectSize } from "@/lib/r2";

const ImageMimeType = z.enum(["image/jpeg", "image/png", "image/webp"]);

const QueueSchema = z.object({
  prompt: z.string().trim().min(12).max(4000),
  mode: z.enum(["GENERATE", "EDIT"]).default("GENERATE"),
  sourceMediaAssetId: z.string().cuid().optional(),
  sourceAiImageAssetId: z.string().cuid().optional(),
  sourceStorageKey: z.string().max(500).optional(),
  sourceMimeType: ImageMimeType.optional(),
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
    prisma.aiImageJob.findMany({ where: { createdById: user.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, prompt: true, status: true, mode: true, error: true, createdAt: true, updatedAt: true, attempts: true, maxAttempts: true, output: { select: { id: true, filename: true, mimeType: true, storageKey: true } } } }),
    prisma.mediaAsset.findMany({ where: { kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, filename: true, mimeType: true } }),
  ]);
  const items = await Promise.all(jobs.map(async (job) => {
    const signed = job.output ? await generateR2DownloadUrl(job.output.storageKey, 1800) : null;
    return { ...job, previewUrl: signed?.url ?? null, output: job.output ? { id: job.output.id, filename: job.output.filename, mimeType: job.output.mimeType } : null };
  }));
  return { jobs: items, photos };
}

export async function queueAiImageJobAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-image");
  const parsed = QueueSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the image request." };
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings to generate or edit images." };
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
  const job = await prisma.aiImageJob.create({ data: { ...parsed.data, createdById: user.id, modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3" }, select: { id: true } });
  return { success: true as const, jobId: job.id };
}
