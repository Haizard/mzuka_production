"use server";

import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { generateDeliveryCode, fingerprintCode, bitsToCode, codeToBits } from "@/lib/video-forensic-watermark";

export async function listVideoDeliveriesAction() {
  await requireAdminAccess("/admin/galleries");
  return prisma.videoDelivery.findMany({
    orderBy: { deliveredAt: "desc" },
    take: 50,
    select: {
      id: true,
      galleryAssetId: true,
      clientId: true,
      jobId: true,
      outputSha256: true,
      watermarkCode: true,
      revoked: true,
      revokedReason: true,
      downloadCount: true,
      lastDownloadAt: true,
      expiresAt: true,
      deliveredAt: true,
    },
  });
}

export async function createVideoDeliveryAction(input: {
  galleryAssetId?: string;
  clientId?: string;
  jobId?: string;
  outputSha256: string;
  expiresAt?: string;
}) {
  const user = await requireAdminAccess("/admin/galleries");
  const code = generateDeliveryCode();
  const delivery = await prisma.videoDelivery.create({
    data: {
      galleryAssetId: input.galleryAssetId ?? null,
      clientId: input.clientId ?? null,
      jobId: input.jobId ?? null,
      outputSha256: input.outputSha256,
      watermarkCode: code,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "VIDEO_DELIVERY_CREATED",
      entity: "VideoDelivery",
      entityId: delivery.id,
      metadata: { watermarkCode: code, fingerprint: fingerprintCode(code) },
    },
  });
  return { success: true, deliveryId: delivery.id, watermarkCode: code };
}

export async function traceWatermarkCodeAction(code: string) {
  const user = await requireAdminAccess("/admin/galleries");
  const delivery = await prisma.videoDelivery.findFirst({ where: { watermarkCode: code } });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "VIDEO_WATERMARK_TRACED",
      entity: "VideoDelivery",
      entityId: delivery?.id ?? null,
      metadata: { code, found: Boolean(delivery) },
    },
  });
  return delivery;
}

export async function revokeVideoDeliveryAction(deliveryId: string, reason: string) {
  const user = await requireAdminAccess("/admin/galleries");
  await prisma.videoDelivery.update({
    where: { id: deliveryId },
    data: { revoked: true, revokedReason: reason },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "VIDEO_DELIVERY_REVOKED",
      entity: "VideoDelivery",
      entityId: deliveryId,
      metadata: { reason },
    },
  });
  return { success: true };
}

export async function recordDeliveryDownloadAction(deliveryId: string) {
  await prisma.videoDelivery.update({
    where: { id: deliveryId },
    data: { downloadCount: { increment: 1 }, lastDownloadAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: null,
      action: "VIDEO_DELIVERY_DOWNLOADED",
      entity: "VideoDelivery",
      entityId: deliveryId,
      metadata: {},
    },
  });
  return { success: true };
}

export { bitsToCode, codeToBits };
