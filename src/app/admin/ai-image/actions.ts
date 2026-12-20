"use server";

import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import { generateR2DownloadUrl } from "@/lib/r2";

const QueueSchema = z.object({
  prompt: z.string().trim().min(12).max(4000),
  mode: z.enum(["GENERATE", "EDIT"]).default("GENERATE"),
  sourceMediaAssetId: z.string().cuid().optional(),
  sourceAiImageAssetId: z.string().cuid().optional(),
}).superRefine((data, context) => {
  if (data.mode === "EDIT" && !data.sourceMediaAssetId && !data.sourceAiImageAssetId) context.addIssue({ code: "custom", message: "Choose a source image to edit." });
});

export async function listAiImageLibraryAction() {
  const user = await requireAdminAccess("/admin/ai-image");
  const [jobs, photos] = await Promise.all([
    prisma.aiImageJob.findMany({ where: { createdById: user.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, prompt: true, status: true, mode: true, error: true, createdAt: true, output: { select: { id: true, filename: true, mimeType: true, storageKey: true } } } }),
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
  const job = await prisma.aiImageJob.create({ data: { ...parsed.data, createdById: user.id, modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3" }, select: { id: true } });
  return { success: true as const, jobId: job.id };
}
