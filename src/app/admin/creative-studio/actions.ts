"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import { generateGeminiText } from "@/lib/ai-client";
import { getVideoEditStorageProvider } from "@/lib/video-editor-storage";
import { approveVideoEditAction } from "@/app/admin/video-editor/actions";
import { createR2MultipartUpload, signR2MultipartUploadPart, completeR2MultipartUpload, abortR2MultipartUpload } from "@/lib/r2";
import { createS3MultipartUpload, signS3MultipartUploadPart, completeS3MultipartUpload, abortS3MultipartUpload, validateMediaFile, isS3StorageConfigured } from "@/lib/s3";
import { isR2StorageConfigured } from "@/lib/r2";
import { buildLongFormSectionRanges } from "@/lib/creative-studio-workflows";
import { SOCIAL_VIDEO_PRODUCTION_SKILL } from "@/lib/ai-studio-production-skills";

const LongFormInput = z.object({
  galleryId: z.string().cuid(), sourceAssetId: z.string().cuid(), title: z.string().trim().min(2).max(120),
  durationMinutes: z.coerce.number().int().min(10).max(240), sectionMinutes: z.coerce.number().int().min(2).max(30),
  sceneTimes: z.array(z.number().finite().positive()).max(5000).optional(),
});
const SocialInput = z.object({
  galleryId: z.string().cuid(), title: z.string().trim().min(2).max(120), brief: z.string().trim().min(20).max(4000),
  audience: z.string().trim().max(500).optional(), callToAction: z.string().trim().max(300).optional(),
  platforms: z.array(z.enum(["TikTok", "Instagram Reels", "YouTube Shorts"])).min(1).max(3),
  targetDurationSeconds: z.coerce.number().int().min(15).max(60), approvalRequired: z.boolean(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#E7BD62"), logoAssetId: z.string().cuid().optional(),
});
const SocialCreativeSchema = z.object({
  hook: z.string().trim().min(3).max(240),
  script: z.string().trim().min(10).max(4000),
  narration: z.string().trim().min(10).max(4000),
  callToAction: z.string().trim().min(2).max(300),
  shots: z.array(z.object({
    number: z.number().int().positive(),
    durationSeconds: z.number().int().min(5).max(15),
    visualPrompt: z.string().trim().min(20).max(1200),
    onScreenText: z.string().trim().max(120),
  })).min(3).max(4),
  caption: z.string().trim().min(3).max(1000),
  hashtags: z.array(z.string().trim().min(2).max(60)).max(20),
});
const LONGFORM_MAX_UPLOAD_BYTES = 20 * 1024 * 1024 * 1024;

function getSocialShotDurations(targetDurationSeconds: number) {
  const shotCount = Math.max(3, Math.ceil(targetDurationSeconds / 15));
  const base = Math.floor(targetDurationSeconds / shotCount);
  const remainder = targetDurationSeconds % shotCount;
  return Array.from({ length: shotCount }, (_, index) => base + (index < remainder ? 1 : 0));
}

export async function createLongFormUploadAction(input: { galleryId: string; filename: string; mimeType: string; sizeBytes: number }) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const parsed = z.object({ galleryId: z.string().cuid(), filename: z.string().trim().min(1).max(240), mimeType: z.string().max(120), sizeBytes: z.number().int().positive().max(LONGFORM_MAX_UPLOAD_BYTES) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "The source file is too large or invalid." };
  const validMedia = validateMediaFile(parsed.data.mimeType, parsed.data.filename);
  if (!validMedia.valid || validMedia.kind !== "VIDEO") return { success: false as const, error: validMedia.error ?? "Choose a supported video file." };
  const gallery = await prisma.gallery.findUnique({ where: { id: parsed.data.galleryId }, select: { id: true, bookingId: true } });
  if (!gallery) return { success: false as const, error: "Gallery not found." };
  const provider = getVideoEditStorageProvider();
  if (provider === "LOCAL") return { success: false as const, error: "Long-form uploads above the local-storage limit require Cloudflare R2 or S3 storage." };
  if (provider === "R2" && !isR2StorageConfigured()) return { success: false as const, error: "Configure the R2 endpoint, bucket, access key, and secret before uploading." };
  if (provider === "S3" && !isS3StorageConfigured()) return { success: false as const, error: "Configure the S3 bucket and credentials before uploading." };
  try {
    const started = provider === "R2"
      ? await createR2MultipartUpload(gallery.bookingId, parsed.data.filename, parsed.data.mimeType)
      : await createS3MultipartUpload(gallery.bookingId, parsed.data.filename, parsed.data.mimeType);
    const upload = await prisma.longFormUpload.create({ data: {
      galleryId: gallery.id, createdById: user.id, storageProvider: provider, storageKey: started.key,
      multipartUploadId: started.uploadId, filename: parsed.data.filename, mimeType: parsed.data.mimeType,
      sizeBytes: BigInt(parsed.data.sizeBytes), partSize: started.partSize, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    }, select: { id: true } });
    return { success: true as const, uploadId: upload.id, partSize: started.partSize, partCount: Math.ceil(parsed.data.sizeBytes / started.partSize) };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not start the multipart upload." };
  }
}

export async function signLongFormUploadPartAction(uploadId: string, partNumber: number) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const parsed = z.object({ uploadId: z.string().cuid(), partNumber: z.number().int().positive().max(10_000) }).safeParse({ uploadId, partNumber });
  if (!parsed.success) return { success: false as const, error: "Invalid multipart upload part." };
  const upload = await prisma.longFormUpload.findUnique({ where: { id: parsed.data.uploadId } });
  if (!upload || upload.createdById !== user.id || upload.status !== "UPLOADING") return { success: false as const, error: "Upload session not found." };
  if (upload.expiresAt < new Date()) return { success: false as const, error: "Upload session expired; start the upload again." };
  const partCount = Math.ceil(Number(upload.sizeBytes) / upload.partSize);
  if (parsed.data.partNumber > partCount) return { success: false as const, error: "Part number exceeds the upload size." };
  try {
    const url = upload.storageProvider === "R2"
      ? await signR2MultipartUploadPart(upload.storageKey, upload.multipartUploadId, parsed.data.partNumber)
      : await signS3MultipartUploadPart(upload.storageKey, upload.multipartUploadId, parsed.data.partNumber);
    return { success: true as const, url };
  } catch (error) { return { success: false as const, error: error instanceof Error ? error.message : "Could not sign this upload part." }; }
}

export async function signLongFormUploadPartsAction(uploadId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const upload = await prisma.longFormUpload.findUnique({ where: { id: uploadId } });
  if (!upload || upload.createdById !== user.id || upload.status !== "UPLOADING") return { success: false as const, error: "Upload session not found." };
  if (upload.expiresAt < new Date()) return { success: false as const, error: "Upload session expired; start the upload again." };
  const partCount = Math.ceil(Number(upload.sizeBytes) / upload.partSize);
  try {
    const parts = await Promise.all(Array.from({ length: partCount }, async (_, index) => {
      const partNumber = index + 1;
      const url = upload.storageProvider === "R2"
        ? await signR2MultipartUploadPart(upload.storageKey, upload.multipartUploadId, partNumber)
        : await signS3MultipartUploadPart(upload.storageKey, upload.multipartUploadId, partNumber);
      return { partNumber, url };
    }));
    return { success: true as const, parts };
  } catch (error) { return { success: false as const, error: error instanceof Error ? error.message : "Could not sign all upload parts." }; }
}

export async function completeLongFormUploadAction(uploadId: string, parts: Array<{ PartNumber: number; ETag: string }>) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const parsed = z.object({ uploadId: z.string().cuid(), parts: z.array(z.object({ PartNumber: z.number().int().positive(), ETag: z.string().min(1).max(200) })).min(1).max(10_000) }).safeParse({ uploadId, parts });
  if (!parsed.success) return { success: false as const, error: "The upload parts are incomplete or invalid." };
  const upload = await prisma.longFormUpload.findUnique({ where: { id: parsed.data.uploadId } });
  if (!upload || upload.createdById !== user.id || upload.status !== "UPLOADING") return { success: false as const, error: "Upload session not found." };
  if (upload.expiresAt < new Date()) return { success: false as const, error: "Upload session expired; start the upload again." };
  const expected = Math.ceil(Number(upload.sizeBytes) / upload.partSize);
  const orderedParts = [...parsed.data.parts].sort((a, b) => a.PartNumber - b.PartNumber);
  if (orderedParts.length !== expected || orderedParts.some((part, index) => part.PartNumber !== index + 1)) return { success: false as const, error: "Every upload part must be present exactly once." };
  try {
    const actualSize = upload.storageProvider === "R2"
      ? await completeR2MultipartUpload(upload.storageKey, upload.multipartUploadId, orderedParts)
      : await completeS3MultipartUpload(upload.storageKey, upload.multipartUploadId, orderedParts);
    if (actualSize !== Number(upload.sizeBytes)) throw new Error("The completed upload size does not match the source file.");
    const asset = await prisma.mediaAsset.create({ data: {
      galleryId: upload.galleryId, kind: "VIDEO", storageProvider: upload.storageProvider, originalKey: upload.storageKey,
      filename: upload.filename, mimeType: upload.mimeType, sizeBytes: upload.sizeBytes, releaseStatus: "DRAFT", uploadedByStaffId: user.id,
    }, select: { id: true } });
    await prisma.longFormUpload.update({ where: { id: upload.id }, data: { status: "COMPLETE", mediaAssetId: asset.id } });
    revalidatePath("/admin/creative-studio");
    return { success: true as const, assetId: asset.id };
  } catch (error) {
    await prisma.longFormUpload.update({ where: { id: upload.id }, data: { status: "FAILED" } });
    return { success: false as const, error: error instanceof Error ? error.message : "Could not complete the source upload." };
  }
}

export async function abortLongFormUploadAction(uploadId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const upload = await prisma.longFormUpload.findUnique({ where: { id: uploadId } });
  if (!upload || upload.createdById !== user.id || upload.status !== "UPLOADING") return { success: false as const };
  try {
    if (upload.storageProvider === "R2") await abortR2MultipartUpload(upload.storageKey, upload.multipartUploadId);
    else await abortS3MultipartUpload(upload.storageKey, upload.multipartUploadId);
    await prisma.longFormUpload.update({ where: { id: upload.id }, data: { status: "ABORTED" } });
    return { success: true as const };
  } catch (error) { return { success: false as const, error: error instanceof Error ? error.message : "Could not abort the upload." }; }
}

export async function createLongFormProjectAction(input: unknown) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const parsed = LongFormInput.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the project details." };
  const asset = await prisma.mediaAsset.findFirst({ where: { id: parsed.data.sourceAssetId, galleryId: parsed.data.galleryId, kind: "VIDEO" } });
  if (!asset) return { success: false as const, error: "Choose a source video from the selected gallery." };
  const durationSeconds = parsed.data.durationMinutes * 60;
  const sceneTimes = (parsed.data.sceneTimes ?? []).filter((time) => time > 0 && time < durationSeconds).sort((a, b) => a - b);
  const project = await prisma.longFormEditProject.create({
    data: {
      galleryId: parsed.data.galleryId, createdById: user.id, sourceAssetId: asset.id,
      title: parsed.data.title, durationSeconds, status: "EDITING",
      sceneIndex: { sourceFilename: asset.filename, durationSeconds, sceneTimes, indexedLocally: sceneTimes.length > 0 },
    }, select: { id: true },
  });
  const sectionRanges = buildLongFormSectionRanges(durationSeconds, parsed.data.sectionMinutes * 60, sceneTimes, 4);
  await prisma.longFormEditSection.createMany({
    data: sectionRanges.map((range) => {
      return { projectId: project.id, sectionNumber: range.sectionNumber, title: `Section ${range.sectionNumber}`, startSeconds: range.startSeconds, endSeconds: range.endSeconds,
        synopsis: sceneTimes.length ? `Scene boundary indexed locally; review the cut before editing.` : `Approximate section boundary; align to a scene before editing.`,
        handleStartSeconds: range.handleStartSeconds, handleEndSeconds: range.handleEndSeconds };
    }),
  });
  revalidatePath("/admin/creative-studio");
  return { success: true as const, projectId: project.id };
}

export async function createSectionEditAction(input: { sectionId: string; prompt: string }) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const parsed = z.object({ sectionId: z.string().cuid(), prompt: z.string().trim().min(10).max(2000) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Describe the section edit." };
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings before queuing an AI section edit." };
  const section = await prisma.longFormEditSection.findUnique({ where: { id: parsed.data.sectionId }, include: { project: { include: { sourceAsset: true } } } });
  if (!section || section.project.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role)) return { success: false as const, error: "Section not found or access denied." };
  if (section.editJobId) return { success: false as const, error: "This section already has an edit job. Create a new revision in the video editor." };
  const job = await prisma.videoEditJob.create({ data: {
    galleryId: section.project.galleryId, createdById: user.id, sourceAssetIds: [section.project.sourceAssetId],
    prompt: `${parsed.data.prompt}\n\nLong-form section ${section.sectionNumber}: ${section.title}. Preserve story and character continuity. Source handles are included; create a clean section cut that can be assembled with adjacent sections.`,
    aiProvider: "GEMINI", planningMode: "AI", outputStorageProvider: getVideoEditStorageProvider(), status: "QUEUED",
    sourceWindowStartSeconds: section.handleStartSeconds, sourceWindowEndSeconds: section.handleEndSeconds,
  }, select: { id: true } });
  await prisma.longFormEditSection.update({ where: { id: section.id }, data: { status: "EDITING", designerPrompt: parsed.data.prompt, editJobId: job.id } });
  revalidatePath("/admin/creative-studio");
  return { success: true as const, jobId: job.id };
}

export async function approveLongFormSectionAction(sectionId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const section = await prisma.longFormEditSection.findUnique({ where: { id: sectionId }, include: { project: true } });
  if (!section || !section.editJobId || (section.project.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return { success: false as const, error: "Section edit not found." };
  const job = await prisma.videoEditJob.findUnique({ where: { id: section.editJobId }, select: { status: true, outputMediaAssetId: true } });
  if (!job || job.status !== "APPROVED" || !job.outputMediaAssetId) return { success: false as const, error: "Review and approve the section render in AI Video Editor first." };
  await prisma.longFormEditSection.update({ where: { id: sectionId }, data: { status: "APPROVED", approvedAt: new Date(), outputMediaAssetId: job.outputMediaAssetId } });
  revalidatePath("/admin/creative-studio");
  return { success: true as const };
}

export async function assembleLongFormProjectAction(projectId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const project = await prisma.longFormEditProject.findUnique({ where: { id: projectId }, include: { sections: { orderBy: { sectionNumber: "asc" } } } });
  if (!project || (project.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return { success: false as const, error: "Project not found." };
  const approved = project.sections.filter((section) => section.status === "APPROVED" && section.outputMediaAssetId);
  if (approved.length !== project.sections.length) return { success: false as const, error: "Approve every section before assembling the master." };
  const prior = project.deliveryManifest && typeof project.deliveryManifest === "object" && !Array.isArray(project.deliveryManifest)
    ? project.deliveryManifest as { stageJobIds?: string[]; finalJobId?: string; level?: number }
    : {};
  if (prior.finalJobId) {
    const finalJob = await prisma.videoEditJob.findUnique({ where: { id: prior.finalJobId }, select: { status: true, outputKey: true } });
    if (!finalJob) return { success: false as const, error: "The master render job could not be found." };
    if (finalJob.status !== "APPROVED") return { success: false as const, error: "Open and approve the master render before marking delivery complete." };
    await prisma.longFormEditProject.update({ where: { id: project.id }, data: { status: "COMPLETE", masterOutputKey: finalJob.outputKey ?? undefined } });
    revalidatePath("/admin/creative-studio");
    return { success: true as const, complete: true };
  }

  let sourceAssetIds = approved.map((section) => section.outputMediaAssetId!);
  let level = 1;
  if (prior.stageJobIds?.length) {
    const foundJobs = await prisma.videoEditJob.findMany({ where: { id: { in: prior.stageJobIds } } });
    const byId = new Map(foundJobs.map((job) => [job.id, job]));
    const previousJobs = prior.stageJobIds.map((id) => byId.get(id)).filter((job): job is NonNullable<typeof job> => Boolean(job));
    if (previousJobs.length !== prior.stageJobIds.length || previousJobs.some((job) => job.status !== "APPROVED" || !job.outputMediaAssetId)) {
      return { success: false as const, error: "Review and approve every group render before advancing the master assembly." };
    }
    sourceAssetIds = previousJobs.map((job) => job.outputMediaAssetId!);
    level = (prior.level ?? 1) + 1;
  }
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings to assemble the master." };
  if (sourceAssetIds.length <= 5) {
    const job = await prisma.videoEditJob.create({ data: {
      galleryId: project.galleryId, createdById: user.id, sourceAssetIds,
      prompt: `Assemble these approved ${sourceAssetIds.length === approved.length ? "film sections" : "section group masters"} in order into the final long-form master for “${project.title}”. Preserve approved cuts, story continuity and pacing; add only restrained transitions where needed.`,
      aiProvider: "GEMINI", planningMode: "AI", outputStorageProvider: getVideoEditStorageProvider(), status: "QUEUED",
    }, select: { id: true } });
    await prisma.longFormEditProject.update({ where: { id: project.id }, data: { status: "ASSEMBLING", deliveryManifest: { finalJobId: job.id, level } } });
    revalidatePath("/admin/creative-studio");
    return { success: true as const, jobId: job.id };
  }
  const groups = Array.from({ length: Math.ceil(sourceAssetIds.length / 5) }, (_, index) => sourceAssetIds.slice(index * 5, (index + 1) * 5));
  const jobs = await prisma.$transaction(groups.map((group, index) => prisma.videoEditJob.create({ data: {
    galleryId: project.galleryId, createdById: user.id, sourceAssetIds: group,
    prompt: `Create ordered assembly group ${index + 1} of ${groups.length} (tier ${level}) for the long-form film “${project.title}”. Preserve the supplied clips in order and add only smooth joins; keep these group masters ready for a later combined master.`,
    aiProvider: "GEMINI", planningMode: "AI", outputStorageProvider: getVideoEditStorageProvider(), status: "QUEUED",
  }, select: { id: true } })));
  await prisma.longFormEditProject.update({ where: { id: project.id }, data: { status: "ASSEMBLING", deliveryManifest: { stageJobIds: jobs.map((job) => job.id), level } } });
  revalidatePath("/admin/creative-studio");
  return { success: true as const, jobIds: jobs.map((job) => job.id), level };
}

export async function createSocialCampaignAction(input: unknown) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const parsed = SocialInput.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the campaign brief." };
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings to generate a campaign creative package." };
  if (parsed.data.logoAssetId) {
    const logo = await prisma.mediaAsset.findFirst({ where: { id: parsed.data.logoAssetId, galleryId: parsed.data.galleryId, kind: "PHOTO" }, select: { id: true } });
    if (!logo) return { success: false as const, error: "Choose a brand image from the selected gallery." };
  }
  try {
    const shotDurations = getSocialShotDurations(parsed.data.targetDurationSeconds);
    const creativeModel = process.env.GEMINI_SOCIAL_CREATIVE_MODEL_ID?.trim() || process.env.GEMINI_MODEL_ID || "gemini-3.5-flash-lite";
    const raw = await generateGeminiText(
      [
        SOCIAL_VIDEO_PRODUCTION_SKILL,
        "You are a senior commercial director, social-video producer, and brand-safety editor.",
        "Return only JSON matching the requested fields. Do not invent product capabilities, statistics, endorsements, discounts, guarantees, or customer results; use only claims explicitly present in the brief. If proof is missing, keep the copy descriptive and avoid the claim.",
        "Create a cohesive, production-ready shot plan. Give each shot one clear visual action, camera movement, lighting and composition direction. Keep the main subject and visual style consistent between shots. Do not ask the video model to render text, logos, captions, or UI copy into the footage; onScreenText is a separate overlay instruction.",
        "Write concise spoken narration that fits the exact target runtime at a natural speaking pace. The hook should land immediately, the middle should demonstrate the product or benefit from supplied facts, and the last beat should deliver the CTA.",
        `Return exactly ${shotDurations.length} shots. Their durations, in order, must be exactly ${shotDurations.join(", ")} seconds (sum ${parsed.data.targetDurationSeconds}). Each visualPrompt must be self-contained enough to generate without relying on unseen previous context.`,
        "Use readable, platform-appropriate copy. Do not add hashtags to spoken narration. Return a short post caption and relevant hashtags separately.",
      ].join(" "),
      JSON.stringify({
        campaignTitle: parsed.data.title,
        brief: parsed.data.brief,
        audience: parsed.data.audience || "Not specified",
        requestedCallToAction: parsed.data.callToAction || "Create a concise, truthful next step based on the brief",
        platforms: parsed.data.platforms,
        durationSeconds: parsed.data.targetDurationSeconds,
        brandColor: parsed.data.brandColor,
        brandLogoAvailable: Boolean(parsed.data.logoAssetId),
        exactShotDurationsSeconds: shotDurations,
      }),
      { model: creativeModel, maxTokens: 3000, temperature: 0.45, responseMimeType: "application/json" },
    );
    const candidate = SocialCreativeSchema.safeParse(JSON.parse(raw));
    if (!candidate.success) throw new Error("The creative model returned an incomplete campaign package. Try again.");
    const creative = candidate.data;
    if (creative.shots.length !== shotDurations.length || creative.shots.some((shot, index) => shot.number !== index + 1 || shot.durationSeconds !== shotDurations[index]) || creative.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0) !== parsed.data.targetDurationSeconds) {
      throw new Error("The campaign shot plan does not match the requested runtime. Generate the plan again.");
    }
    const campaign = await prisma.socialVideoCampaign.create({ data: {
      galleryId: parsed.data.galleryId, createdById: user.id, title: parsed.data.title, brief: parsed.data.brief,
      audience: parsed.data.audience, callToAction: parsed.data.callToAction, targetPlatforms: parsed.data.platforms,
      brandColors: [parsed.data.brandColor], logoAssetId: parsed.data.logoAssetId,
      targetDurationSeconds: parsed.data.targetDurationSeconds, approvalRequired: parsed.data.approvalRequired,
      creativePackage: creative, status: "PLANNING",
    }, select: { id: true } });
    revalidatePath("/admin/creative-studio");
    return { success: true as const, campaignId: campaign.id };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "Campaign planning failed." };
  }
}

export async function startSocialCampaignAction(campaignId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const campaign = await prisma.socialVideoCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || (campaign.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return { success: false as const, error: "Campaign not found." };
  if (campaign.status !== "PLANNING") return { success: false as const, error: "This campaign is already generating or has moved to delivery." };
  const creative = campaign.creativePackage && typeof campaign.creativePackage === "object" && !Array.isArray(campaign.creativePackage)
    ? campaign.creativePackage as { shots?: Array<{ number?: number; durationSeconds?: number; visualPrompt?: string }> }
    : {};
  if (!Array.isArray(creative.shots) || creative.shots.length < 3 || creative.shots.length > 4 || creative.shots.some((shot) => !shot.visualPrompt)) return { success: false as const, error: "The campaign creative package has an incomplete shot list." };
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings before generating campaign shots." };
  const claim = await prisma.socialVideoCampaign.updateMany({ where: { id: campaign.id, status: "PLANNING" }, data: { status: "GENERATING" } });
  if (claim.count !== 1) return { success: false as const, error: "Another request has already started this campaign." };
  try {
    const jobs = await prisma.$transaction(creative.shots.map((shot) => prisma.videoGenerationJob.create({ data: {
      galleryId: campaign.galleryId, createdById: user.id, task: "GENERATE",
      prompt: `${shot.visualPrompt}. Commercial film language; no embedded text, logos, or subtitles.`,
      durationSeconds: Math.max(5, Math.min(15, Math.round(shot.durationSeconds ?? 8))), aspectRatio: "9:16", resolution: "1080p", status: "QUEUED",
    }, select: { id: true } })));
    await prisma.socialVideoCampaign.update({ where: { id: campaign.id }, data: { videoGenerationJobIds: jobs.map((job) => job.id) } });
    revalidatePath("/admin/creative-studio");
    return { success: true as const, jobIds: jobs.map((job) => job.id) };
  } catch (error) {
    await prisma.socialVideoCampaign.update({ where: { id: campaign.id }, data: { status: "FAILED", error: error instanceof Error ? error.message : "Could not queue campaign shots." } });
    return { success: false as const, error: error instanceof Error ? error.message : "Campaign planning failed." };
  }
}

export async function assembleSocialCampaignAction(campaignId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const campaign = await prisma.socialVideoCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || (campaign.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return { success: false as const, error: "Campaign not found." };
  if (Array.isArray(campaign.videoEditJobIds) && campaign.videoEditJobIds.length) return { success: false as const, error: "This campaign already has platform edit jobs." };
  const generationIds = Array.isArray(campaign.videoGenerationJobIds) ? campaign.videoGenerationJobIds.filter((id): id is string => typeof id === "string") : [];
  const generated = await prisma.videoGenerationJob.findMany({ where: { id: { in: generationIds }, galleryId: campaign.galleryId }, orderBy: { createdAt: "asc" } });
  const expectedShots = campaign.creativePackage && typeof campaign.creativePackage === "object" && !Array.isArray(campaign.creativePackage)
    ? (campaign.creativePackage as { shots?: unknown[] }).shots?.length : 0;
  if (generated.length !== expectedShots || generated.some((job) => job.status !== "COMPLETED" || !job.outputMediaAssetId)) return { success: false as const, error: "Wait until every generated shot finishes before assembling." };
  if (!(await getGeminiApiKey())) return { success: false as const, error: "Configure a Gemini API key in Admin Settings for AI edit planning." };
  const platforms = Array.isArray(campaign.targetPlatforms) ? campaign.targetPlatforms.filter((item): item is string => typeof item === "string") : [];
  const assets = generated.map((job) => job.outputMediaAssetId!);
  const jobs = await prisma.$transaction(platforms.map((platform) => prisma.videoEditJob.create({ data: {
    galleryId: campaign.galleryId, createdById: user.id, sourceAssetIds: assets,
    prompt: `Create a finished ${platform} marketing video for “${campaign.title}”. Campaign brief: ${campaign.brief}. Audience: ${campaign.audience ?? "general"}. CTA: ${campaign.callToAction ?? "end with a clear next step"}. Use an opening hook, cohesive shot order, readable captions and a strong ending. Target ${campaign.targetDurationSeconds} seconds.`,
    aiProvider: "GEMINI", planningMode: "AI", outputStorageProvider: getVideoEditStorageProvider(), status: "QUEUED",
  }, select: { id: true } })));
  await prisma.socialVideoCampaign.update({ where: { id: campaign.id }, data: { videoEditJobIds: jobs.map((job) => job.id), status: "RENDERING" } });
  revalidatePath("/admin/creative-studio");
  return { success: true as const, jobIds: jobs.map((job) => job.id) };
}

export async function refreshSocialCampaignStatusAction(campaignId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const campaign = await prisma.socialVideoCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || (campaign.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return { success: false as const };
  const ids = Array.isArray(campaign.videoEditJobIds) ? campaign.videoEditJobIds.filter((id): id is string => typeof id === "string") : [];
  if (!ids.length) return { success: true as const, status: campaign.status };
  const jobs = await prisma.videoEditJob.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, error: true, outputKey: true, outputMediaAssetId: true } });
  const allDone = jobs.length === ids.length && jobs.every((job) => job.status === "APPROVED" || job.status === "AWAITING_REVIEW");
  const anyFailed = jobs.some((job) => job.status === "FAILED");
  const nextStatus = anyFailed ? "FAILED" : allDone ? (campaign.approvalRequired ? "READY_FOR_REVIEW" : "COMPLETE") : "RENDERING";
  await prisma.socialVideoCampaign.update({ where: { id: campaign.id }, data: { status: nextStatus, outputManifest: jobs } });
  revalidatePath("/admin/creative-studio");
  return { success: true as const, status: nextStatus };
}

export async function approveSocialCampaignAction(campaignId: string) {
  const user = await requireAdminAccess("/admin/creative-studio");
  const campaign = await prisma.socialVideoCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || (campaign.createdById !== user.id && !["ADMIN", "FOUNDER"].includes(user.role))) return { success: false as const, error: "Campaign not found." };
  if (campaign.status !== "READY_FOR_REVIEW") return { success: false as const, error: "Refresh the campaign after every platform render is ready." };
  const editIds = Array.isArray(campaign.videoEditJobIds) ? campaign.videoEditJobIds.filter((id): id is string => typeof id === "string") : [];
  for (const editId of editIds) {
    const result = await approveVideoEditAction(editId);
    if (!result.success) return { success: false as const, error: result.error ?? "Could not approve every platform render." };
  }
  await prisma.socialVideoCampaign.update({ where: { id: campaign.id }, data: { status: "COMPLETE" } });
  revalidatePath("/admin/creative-studio");
  return { success: true as const };
}

export async function getCreativeStudioDataAction() {
  const user = await requireAdminAccess("/admin/creative-studio");
  const [galleries, projects, campaigns] = await Promise.all([
    prisma.gallery.findMany({ where: { mediaAssets: { some: { kind: "VIDEO" } } }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, mediaAssets: { where: { kind: { in: ["VIDEO", "PHOTO"] } }, orderBy: { createdAt: "desc" }, select: { id: true, filename: true, kind: true } } } }),
    prisma.longFormEditProject.findMany({ where: { createdById: user.id }, orderBy: { updatedAt: "desc" }, take: 20, include: { sourceAsset: { select: { filename: true } }, sections: { orderBy: { sectionNumber: "asc" }, include: { editJob: { select: { id: true, status: true, outputMediaAssetId: true } } } } } }),
    prisma.socialVideoCampaign.findMany({ where: { createdById: user.id }, orderBy: { updatedAt: "desc" }, take: 20 }),
  ]);
  const generationIds = campaigns.flatMap((campaign) => Array.isArray(campaign.videoGenerationJobIds) ? campaign.videoGenerationJobIds.filter((id): id is string => typeof id === "string") : []);
  const editIds = campaigns.flatMap((campaign) => Array.isArray(campaign.videoEditJobIds) ? campaign.videoEditJobIds.filter((id): id is string => typeof id === "string") : []);
  const [generationJobs, editJobs] = await Promise.all([
    prisma.videoGenerationJob.findMany({ where: { id: { in: generationIds } }, select: { id: true, status: true, progress: true, error: true, outputMediaAssetId: true } }),
    prisma.videoEditJob.findMany({ where: { id: { in: editIds } }, select: { id: true, status: true, progress: true, error: true, outputKey: true, outputMediaAssetId: true } }),
  ]);
  return { galleries: galleries.map((g) => ({ id: g.id, title: g.title, videos: g.mediaAssets.filter((asset) => asset.kind === "VIDEO"), images: g.mediaAssets.filter((asset) => asset.kind === "PHOTO") })), projects, campaigns, generationJobs, editJobs };
}
