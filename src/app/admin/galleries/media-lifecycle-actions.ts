"use server";

import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getVideoEditStorageProvider } from "@/lib/video-editor-storage";
import { listR2Objects } from "@/lib/r2";
import { listS3Objects } from "@/lib/s3";
import { removeLocalMediaFile } from "@/lib/video-editor-storage";

import {
  computeStorageUsage,
  decideRenderRetention,
  isOrphanStorageObject,
  formatBytes,
  MEDIA_RETENTION_RULES,
} from "@/lib/media-lifecycle";

export async function getStorageUsageAction() {
  await requireAdminAccess("/admin/galleries");
  const assets = await prisma.mediaAsset.findMany({
    select: { storageProvider: true, sizeBytes: true },
  });
  const totals = computeStorageUsage(assets.map((a) => ({ storageProvider: a.storageProvider, sizeBytes: a.sizeBytes })));
  return {
    assetCount: totals.assetCount,
    totalBytes: totals.totalBytes.toString(),
    byProvider: Object.fromEntries(
      Object.entries(totals.byProvider).map(([k, v]) => [k, { bytes: v.bytes.toString(), count: v.count }])
    ),
  };
}

export async function checkDuplicateMediaAssetAction(galleryId: string, contentHash: string) {
  await requireAdminAccess("/admin/galleries");
  const existing = await prisma.mediaAsset.findFirst({
    where: { galleryId, contentHash },
    select: { id: true, filename: true, createdAt: true },
  });
  return existing;
}

export async function recordMediaContentHashAction(mediaAssetId: string, contentHash: string) {
  const user = await requireAdminAccess("/admin/galleries");
  const asset = await prisma.mediaAsset.update({
    where: { id: mediaAssetId },
    data: { contentHash },
    select: { id: true, galleryId: true },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "MEDIA_CONTENT_HASH_RECORDED",
      entity: "MediaAsset",
      entityId: mediaAssetId,
      metadata: { contentHash },
    },
  });
  // duplicate detection
  const dup = await prisma.mediaAsset.findFirst({
    where: { galleryId: asset.galleryId, contentHash, NOT: { id: mediaAssetId } },
    select: { id: true, filename: true },
  });
  if (dup) {
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "MEDIA_DUPLICATE_DETECTED",
        entity: "MediaAsset",
        entityId: mediaAssetId,
        metadata: { duplicateOf: dup.id, duplicateFilename: dup.filename },
      },
    });
  }
  return { success: true, duplicate: dup };
}

export async function archiveMediaAssetAction(mediaAssetId: string) {
  const user = await requireAdminAccess("/admin/galleries");
  await prisma.mediaAsset.update({
    where: { id: mediaAssetId },
    data: { archivedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "MEDIA_ARCHIVED",
      entity: "MediaAsset",
      entityId: mediaAssetId,
      metadata: { reason: "manual archive" },
    },
  });
  return { success: true };
}

export async function relinkMediaAssetAction(oldAssetId: string, newAssetId: string) {
  const user = await requireAdminAccess("/admin/galleries");
  await prisma.mediaAsset.update({
    where: { id: oldAssetId },
    data: { replacedByAssetId: newAssetId },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "MEDIA_RELINKED",
      entity: "MediaAsset",
      entityId: oldAssetId,
      metadata: { newAssetId },
    },
  });
  return { success: true };
}

export type CleanupCandidate = {
  key: string;
  size: number;
  lastModified: string;
  reason: string;
  provider: string;
};

export async function runStorageCleanupAction(dryRun: boolean, prefix?: string) {
  const user = await requireAdminAccess("/admin/galleries");
  const provider = getVideoEditStorageProvider();
  const scanPrefix = prefix ?? "";

  // known keys from DB
  const [assets, proxies] = await Promise.all([
    prisma.mediaAsset.findMany({ select: { originalKey: true, previewKey: true, trailerKey: true } }),
    prisma.mediaProxy.findMany({ select: { storageKey: true } }),
  ]);
  const knownKeys = new Set<string>();
  for (const a of assets) {
    if (a.originalKey) knownKeys.add(a.originalKey);
    if (a.previewKey) knownKeys.add(a.previewKey);
    if (a.trailerKey) knownKeys.add(a.trailerKey);
  }
  for (const p of proxies) knownKeys.add(p.storageKey);

  let objects: Array<{ key: string; size: number; lastModified: Date }> = [];
  if (provider === "R2") objects = await listR2Objects(scanPrefix);
  else if (provider === "S3") objects = await listS3Objects(scanPrefix);
  else {
    objects = [];
  }

  const now = new Date();
  const candidates: CleanupCandidate[] = [];
  for (const obj of objects) {
    const ageDays = (now.getTime() - obj.lastModified.getTime()) / (1000 * 60 * 60 * 24);
    if (!isOrphanStorageObject({ key: obj.key, knownKeys, ageDays })) continue;
    candidates.push({
      key: obj.key,
      size: obj.size,
      lastModified: obj.lastModified.toISOString(),
      reason: "orphan object older than grace period",
      provider,
    });
  }

  if (!dryRun) {
    for (const c of candidates) {
      try {
        if (provider === "R2") {
          const { deleteR2Object } = await import("@/lib/r2");
          await deleteR2Object(c.key);
        } else if (provider === "S3") {
          const { deleteS3Object } = await import("@/lib/s3");
          await deleteS3Object(c.key);
        } else {
          await removeLocalMediaFile(c.key);
        }
        await prisma.auditLog.create({
          data: {
            actorId: user.id,
            action: "STORAGE_ORPHAN_DELETED",
            entity: "StorageObject",
            entityId: c.key,
            metadata: { provider, size: c.size, reason: c.reason },
          },
        });
      } catch (err) {
        console.error("[cleanup] failed to delete", c.key, err);
      }
    }
  }

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "STORAGE_CLEANUP_RUN",
      entity: "Storage",
      entityId: provider,
      metadata: { dryRun, candidateCount: candidates.length, provider, prefix: scanPrefix },
    },
  });

  return {
    dryRun,
    provider,
    candidateCount: candidates.length,
    totalBytes: candidates.reduce((s, c) => s + c.size, 0),
    candidates: candidates.slice(0, 200),
  };
}

export { formatBytes };

export async function listMediaAssetsForRelinkAction() {
  await requireAdminAccess("/admin/galleries");
  const assets = await prisma.mediaAsset.findMany({
    select: { id: true, filename: true, galleryId: true, archivedAt: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return assets;
}
