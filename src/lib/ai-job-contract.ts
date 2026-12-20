import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export const AI_JOB_CONTRACT_VERSION = 1;

export async function createAiStudioJobContract(input: {
  createdById?: string;
  studio: string;
  jobType: string;
  sourceJobId?: string;
  provider?: string;
  modelId?: string;
  bookingId?: string;
  projectId?: string;
  queueKey?: string;
  estimatedCostUsd?: number;
  metadata?: Record<string, unknown>;
}) {
  return prisma.aiStudioJob.create({ data: { createdById: input.createdById, studio: input.studio, jobType: input.jobType, sourceJobId: input.sourceJobId, provider: input.provider, modelId: input.modelId, bookingId: input.bookingId, projectId: input.projectId, queueKey: input.queueKey, estimatedCostUsd: input.estimatedCostUsd, metadata: input.metadata as Prisma.InputJsonValue | undefined, contractVersion: AI_JOB_CONTRACT_VERSION, heartbeatAt: new Date() } });
}

export async function touchAiWorkerHeartbeat(input: { workerId?: string; workerType?: string; queues?: string[]; currentJobId?: string | null; status?: string }) {
  const workerId = input.workerId || process.env.AI_WORKER_ID?.trim() || `video-worker-${process.pid}`;
  return prisma.aiWorkerHeartbeat.upsert({ where: { workerId }, update: { workerType: input.workerType ?? "VIDEO", status: input.status ?? "ONLINE", queues: input.queues ?? [], currentJobId: input.currentJobId ?? null, version: process.env.npm_package_version ?? null, lastSeenAt: new Date() }, create: { workerId, workerType: input.workerType ?? "VIDEO", status: input.status ?? "ONLINE", queues: input.queues ?? [], currentJobId: input.currentJobId ?? null, version: process.env.npm_package_version ?? null, lastSeenAt: new Date() } });
}

export function newProviderRequestId() {
  return `mzuka_${randomUUID()}`;
}
