"use server";

import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { buildQueueHealth } from "@/lib/video-worker-ops";
import { loadUnifiedWorkerHealth } from "@/lib/worker-health-server";
import { recoverStuckVideoEditJobs } from "@/lib/video-edit-worker";
import { revalidatePath } from "next/cache";

export async function getVideoQueueHealthAction() {
  await requireAdminAccess("/admin/video-editor");
  const [queued, processing, failedCount] = await Promise.all([
    prisma.videoEditJob.findMany({ where: { status: "QUEUED" }, select: { createdAt: true } }),
    prisma.videoEditJob.findMany({ where: { status: "PROCESSING" }, select: { id: true, heartbeatAt: true } }),
    prisma.videoEditJob.count({ where: { status: "FAILED", updatedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
  ]);
  return buildQueueHealth({
    queuedJobs: queued,
    processingJobs: processing,
    failedLast24h: failedCount,
  });
}

export async function getVideoEditorWorkerHealthAction() {
  await requireAdminAccess("/admin/video-editor");
  return loadUnifiedWorkerHealth();
}

export async function recoverStuckJobsAction() {
  await requireAdminAccess("/admin/video-editor");
  const count = await recoverStuckVideoEditJobs();
  revalidatePath("/admin/video-editor");
  return { count };
}
