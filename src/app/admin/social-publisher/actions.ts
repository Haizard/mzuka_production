"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getSocialPublishingSetup } from "@/lib/social-publishing-auth";

const Platform = z.enum(["TIKTOK", "INSTAGRAM", "YOUTUBE"]);
const Source = z.discriminatedUnion("type", [
  z.object({ type: z.literal("VIDEO_EDIT"), id: z.string().cuid() }),
  z.object({ type: z.literal("AI_FILM_EPISODE"), id: z.string().cuid() }),
  z.object({ type: z.literal("AI_FILM_FEATURE"), id: z.string().cuid() }),
]);

export async function getSocialPublisherDataAction() {
  const user = await requireAdminAccess("/admin/social-publisher");
  const [accounts, editJobs, episodes, features, jobs] = await Promise.all([
    prisma.socialAccountConnection.findMany({ where: { userId: user.id, status: { not: "DISCONNECTED" } }, orderBy: [{ platform: "asc" }, { connectedAt: "desc" }], select: { id: true, platform: true, accountName: true, username: true, status: true, connectedAt: true, metadata: true } }),
    prisma.videoEditJob.findMany({ where: { createdById: user.id, status: "APPROVED", outputKey: { not: null } }, orderBy: { completedAt: "desc" }, take: 60, select: { id: true, outputKey: true, outputFilename: true, outputStorageProvider: true, outputMediaAssetId: true, gallery: { select: { title: true } } } }),
    prisma.aiFilmEpisode.findMany({ where: { project: { createdById: user.id }, status: "APPROVED", deliveryReadyAt: { not: null }, deliveryOutputKey: { not: null } }, orderBy: { updatedAt: "desc" }, take: 60, select: { id: true, episodeNumber: true, title: true, deliveryOutputKey: true, deliveryStorageProvider: true, project: { select: { title: true } } } }),
    prisma.aiFilmProject.findMany({ where: { createdById: user.id, status: "COMPLETE", finalOutputKey: { not: null } }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, title: true, finalOutputKey: true, finalOutputStorageProvider: true } }),
    prisma.socialPublishJob.findMany({ where: { createdById: user.id }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, platform: true, sourceType: true, sourceId: true, sourceFilename: true, title: true, caption: true, status: true, scheduledAt: true, publishedAt: true, externalPostUrl: true, error: true, createdAt: true, connection: { select: { accountName: true, username: true } } } }),
  ]);
  const outputIds = editJobs.map((job) => job.outputMediaAssetId).filter((id): id is string => Boolean(id));
  const outputAssets = outputIds.length ? await prisma.mediaAsset.findMany({ where: { id: { in: outputIds } }, select: { id: true, filename: true, mimeType: true, sizeBytes: true } }) : [];
  const assetMap = new Map(outputAssets.map((asset) => [asset.id, asset]));
  return {
    setup: getSocialPublishingSetup(), accounts, jobs,
    sources: [
      ...editJobs.map((job) => { const asset = job.outputMediaAssetId ? assetMap.get(job.outputMediaAssetId) : null; return { type: "VIDEO_EDIT" as const, id: job.id, label: job.outputFilename || asset?.filename || job.gallery.title, detail: `Approved edit · ${job.gallery.title}`, key: job.outputKey!, provider: job.outputStorageProvider, mimeType: asset?.mimeType ?? "video/mp4", sizeBytes: asset?.sizeBytes?.toString() ?? null, title: job.outputFilename || job.gallery.title }; }),
      ...episodes.filter((episode) => episode.deliveryStorageProvider && episode.deliveryOutputKey).map((episode) => ({ type: "AI_FILM_EPISODE" as const, id: episode.id, label: `${episode.project.title} · Episode ${episode.episodeNumber}: ${episode.title}`, detail: "Approved AI-film episode delivery", key: episode.deliveryOutputKey!, provider: episode.deliveryStorageProvider!, mimeType: "video/mp4", sizeBytes: null, title: episode.title })),
      ...features.filter((project) => project.finalOutputStorageProvider && project.finalOutputKey).map((project) => ({ type: "AI_FILM_FEATURE" as const, id: project.id, label: project.title, detail: "Completed AI-film feature master", key: project.finalOutputKey!, provider: project.finalOutputStorageProvider!, mimeType: "video/mp4", sizeBytes: null, title: project.title })),
    ],
  };
}

export async function createSocialPublishingJobsAction(input: unknown) {
  const user = await requireAdminAccess("/admin/social-publisher");
  const schema = z.object({ source: Source, platforms: z.array(Platform).min(1).max(3), title: z.string().trim().min(1).max(100), caption: z.string().trim().max(2200), aiGenerated: z.boolean(), scheduledAt: z.string().datetime().nullable().optional(), settings: z.record(z.string(), z.union([z.string(), z.boolean(), z.number()])).default({}) });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the post details." };
  const chosen = parsed.data.source;
  let source: { key: string; provider: "LOCAL" | "R2" | "S3"; filename: string; mimeType: string; sizeBytes: bigint | null } | null = null;
  if (chosen.type === "VIDEO_EDIT") {
    const job = await prisma.videoEditJob.findFirst({ where: { id: chosen.id, createdById: user.id, status: "APPROVED", outputKey: { not: null } }, select: { outputKey: true, outputStorageProvider: true, outputFilename: true, outputMediaAsset: { select: { mimeType: true, sizeBytes: true, filename: true } } } });
    if (job?.outputKey) source = { key: job.outputKey, provider: job.outputStorageProvider, filename: job.outputFilename ?? job.outputMediaAsset?.filename ?? "approved-video.mp4", mimeType: job.outputMediaAsset?.mimeType ?? "video/mp4", sizeBytes: job.outputMediaAsset?.sizeBytes ?? null };
  } else if (chosen.type === "AI_FILM_EPISODE") {
    const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: chosen.id, project: { createdById: user.id }, status: "APPROVED", deliveryReadyAt: { not: null } }, select: { title: true, deliveryOutputKey: true, deliveryStorageProvider: true } });
    if (episode?.deliveryOutputKey && episode.deliveryStorageProvider) source = { key: episode.deliveryOutputKey, provider: episode.deliveryStorageProvider, filename: `${episode.title}.mp4`, mimeType: "video/mp4", sizeBytes: null };
  } else {
    const project = await prisma.aiFilmProject.findFirst({ where: { id: chosen.id, createdById: user.id, status: "COMPLETE" }, select: { title: true, finalOutputKey: true, finalOutputStorageProvider: true } });
    if (project?.finalOutputKey && project.finalOutputStorageProvider) source = { key: project.finalOutputKey, provider: project.finalOutputStorageProvider, filename: `${project.title}.mp4`, mimeType: "video/mp4", sizeBytes: null };
  }
  if (!source) return { success: false as const, error: "That render is no longer approved or available for publishing." };
  // Account selection is by platform; only an active account owned by this user can receive a post.
  const available = await prisma.socialAccountConnection.findMany({ where: { userId: user.id, platform: { in: parsed.data.platforms }, status: "ACTIVE" }, orderBy: { connectedAt: "desc" }, select: { id: true, platform: true } });
  const chosenConnections = parsed.data.platforms.map((platform) => available.find((connection) => connection.platform === platform));
  if (chosenConnections.some((connection) => !connection)) return { success: false as const, error: "Connect an active account for each selected platform first." };
  const setup = getSocialPublishingSetup();
  if (parsed.data.platforms.some((platform) => !setup[platform].ready)) return { success: false as const, error: "Complete the provider setup before queueing a post." };
  const scheduledAt = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;
  if (scheduledAt && scheduledAt.getTime() < Date.now() + 60_000) return { success: false as const, error: "Choose a schedule at least one minute in the future." };
  const settings = { ...parsed.data.settings, aiGenerated: parsed.data.aiGenerated };
  await prisma.socialPublishJob.createMany({ data: parsed.data.platforms.map((platform) => ({ createdById: user.id, connectionId: chosenConnections.find((connection) => connection?.platform === platform)!.id, platform, sourceType: chosen.type, sourceId: chosen.id, sourceStorageProvider: source!.provider, sourceStorageKey: source!.key, sourceFilename: source!.filename, sourceMimeType: source!.mimeType, sourceSizeBytes: source!.sizeBytes, title: parsed.data.title, caption: parsed.data.caption, settings, scheduledAt })) });
  revalidatePath("/admin/social-publisher");
  return { success: true as const, count: parsed.data.platforms.length };
}

export async function disconnectSocialAccountAction(connectionId: string) {
  const user = await requireAdminAccess("/admin/social-publisher");
  const parsed = z.string().cuid().safeParse(connectionId);
  if (!parsed.success) return { success: false as const };
  await prisma.socialAccountConnection.updateMany({ where: { id: connectionId, userId: user.id }, data: { status: "DISCONNECTED", accessTokenEncrypted: null, refreshTokenEncrypted: null } });
  revalidatePath("/admin/social-publisher");
  return { success: true as const };
}

export async function cancelSocialPublishingJobAction(jobId: string) {
  const user = await requireAdminAccess("/admin/social-publisher");
  const parsed = z.string().cuid().safeParse(jobId);
  if (!parsed.success) return { success: false as const };
  const result = await prisma.socialPublishJob.updateMany({ where: { id: jobId, createdById: user.id, status: "QUEUED" }, data: { status: "CANCELLED" } });
  revalidatePath("/admin/social-publisher");
  return { success: result.count > 0 };
}
