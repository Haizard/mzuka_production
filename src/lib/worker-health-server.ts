import { prisma } from "@/lib/db";
import { buildUnifiedWorkerHealth } from "@/lib/unified-worker-health";

export async function loadUnifiedWorkerHealth(now: Date = new Date()) {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [
    videoQueued,
    videoProcessing,
    videoFailed,
    filmQueued,
    filmProcessing,
    filmFailed,
    imageQueued,
    imageProcessing,
    imageFailed,
    workers,
  ] = await Promise.all([
    prisma.videoEditJob.findMany({ where: { status: "QUEUED" }, select: { id: true, createdAt: true } }),
    prisma.videoEditJob.findMany({ where: { status: "PROCESSING" }, select: { id: true, heartbeatAt: true } }),
    prisma.videoEditJob.findMany({ where: { status: "FAILED", updatedAt: { gte: since } }, select: { id: true, error: true } }),
    prisma.aiFilmProductionJob.findMany({ where: { status: "QUEUED" }, select: { id: true, createdAt: true } }),
    prisma.aiFilmProductionJob.findMany({ where: { status: "PROCESSING" }, select: { id: true, startedAt: true, updatedAt: true } }),
    prisma.aiFilmProductionJob.findMany({ where: { status: "FAILED", updatedAt: { gte: since } }, select: { id: true, error: true } }),
    prisma.aiImageJob.findMany({ where: { status: "QUEUED" }, select: { id: true, createdAt: true } }),
    prisma.aiImageJob.findMany({ where: { status: "PROCESSING" }, select: { id: true, startedAt: true, updatedAt: true } }),
    prisma.aiImageJob.findMany({ where: { status: "FAILED", updatedAt: { gte: since } }, select: { id: true, error: true } }),
    prisma.aiWorkerHeartbeat.findMany({ orderBy: { lastSeenAt: "desc" }, take: 50, select: { workerId: true, workerType: true, status: true, lastSeenAt: true, currentJobId: true } }),
  ]);

  return buildUnifiedWorkerHealth({
    now,
    workers,
    queues: [
      {
        kind: "VIDEO_EDIT",
        label: "Video editor",
        href: "/admin/video-editor",
        queuedJobs: videoQueued,
        processingJobs: videoProcessing,
        failedLast24h: videoFailed,
      },
      {
        kind: "AI_FILM",
        label: "AI film",
        href: "/admin/ai-film",
        queuedJobs: filmQueued,
        processingJobs: filmProcessing.map((job) => ({ id: job.id, startedAt: job.startedAt ?? job.updatedAt })),
        failedLast24h: filmFailed,
      },
      {
        kind: "AI_IMAGE",
        label: "AI image",
        href: "/admin/operations",
        queuedJobs: imageQueued,
        processingJobs: imageProcessing.map((job) => ({ id: job.id, startedAt: job.startedAt ?? job.updatedAt })),
        failedLast24h: imageFailed,
      },
    ],
  });
}
