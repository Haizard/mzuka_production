import { z } from "zod";
import { prisma } from "@/lib/db";
import { applyVideoEditCommands, type VideoEditCommandInvocation } from "@/lib/video-edit-commands";
import { validateVideoEditPlan, type VideoEditPlan } from "@/lib/video-edit-plan";
import { publishVideoEditEvent } from "@/lib/realtime";
import type { Prisma, AuditAction } from "@prisma/client";

export const EditableStatuses = ["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW"] as const;
export type EditableStatus = (typeof EditableStatuses)[number];

type JobForCommand = {
  id: string;
  status: string;
  plan: unknown;
  sourceDurations: unknown;
  musicKey: string | null;
};

function parseDurations(sourceDurations: unknown) {
  const parsed = z.array(z.number().finite().positive()).min(1).max(5).safeParse(sourceDurations);
  if (!parsed.success) throw new Error("This edit has no valid source clip durations.");
  return parsed.data;
}

export function validateStoredPlan(job: JobForCommand): { plan: VideoEditPlan; durations: number[]; hasMusicTrack: boolean } {
  if (!job.plan) throw new Error("This edit has no plan yet.");
  const durations = parseDurations(job.sourceDurations);
  const hasMusicTrack = Boolean(job.musicKey);
  const plan = validateVideoEditPlan(job.plan, durations, { hasMusicTrack });
  return { plan, durations, hasMusicTrack };
}

export async function loadOwnedJob(jobId: string, userId: string, select?: Prisma.VideoEditJobSelect) {
  const job = await prisma.videoEditJob.findFirst({
    where: { id: jobId, createdById: userId },
    select: select ?? { id: true, status: true, plan: true, sourceDurations: true, musicKey: true },
  } as never);
  if (!job) throw new Error("Edit job not found.");
  return job as any;
}

export function assertJobStatus(status: string, allowed: readonly string[], message: string) {
  if (!allowed.includes(status)) throw new Error(message);
}

export async function loadOwnedEditableJob(jobId: string, userId: string) {
  const job = await loadOwnedJob(jobId, userId, { id: true, status: true, plan: true, sourceDurations: true, musicKey: true });
  assertJobStatus(job.status, EditableStatuses, "This edit is not waiting for plan changes right now.");
  return job as JobForCommand;
}

export async function auditJobMutation(input: {
  userId: string;
  jobId: string;
  action: AuditAction;
  metadata?: Record<string, unknown>;
  eventName?: string;
  eventPayload?: Record<string, unknown>;
}) {
  await prisma.auditLog.create({
    data: {
      actorId: input.userId,
      action: input.action,
      entity: "VideoEditJob",
      entityId: input.jobId,
      metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
  if (input.eventName) {
    await publishVideoEditEvent(input.jobId, input.eventName, input.eventPayload ?? { jobId: input.jobId }).catch(() => undefined);
  }
}

export async function persistOwnedJobPlanUpdate(input: {
  jobId: string;
  userId: string;
  plan: VideoEditPlan;
  nextStatus?: string;
  progress?: number;
  error?: string | null;
  action: AuditAction;
  metadata?: Record<string, unknown>;
  eventName?: string;
  eventPayload?: Record<string, unknown>;
  extraData?: Prisma.VideoEditJobUpdateInput;
}) {
  await prisma.$transaction(async (tx) => {
    await tx.videoEditJob.update({
      where: { id: input.jobId },
      data: {
        plan: input.plan,
        ...(input.nextStatus ? { status: input.nextStatus as never } : {}),
        ...(typeof input.progress === "number" ? { progress: input.progress } : {}),
        ...(input.error !== undefined ? { error: input.error } : {}),
        ...(input.extraData ?? {}),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: input.userId,
        action: input.action,
        entity: "VideoEditJob",
        entityId: input.jobId,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  });
  if (input.eventName) {
    await publishVideoEditEvent(input.jobId, input.eventName, input.eventPayload ?? { jobId: input.jobId }).catch(() => undefined);
  }
}

export async function applyCommandsToOwnedJob(input: {
  jobId: string;
  userId: string;
  commands: VideoEditCommandInvocation[];
}) {
  const job = await loadOwnedEditableJob(input.jobId, input.userId);
  const { plan, durations, hasMusicTrack } = validateStoredPlan(job);
  const nextPlan = applyVideoEditCommands(plan, input.commands, { durations, hasMusicTrack });
  const nextStatus = job.status === "AWAITING_REVIEW" ? "AWAITING_PLAN_REVIEW" : job.status;
  await persistOwnedJobPlanUpdate({
    jobId: job.id,
    userId: input.userId,
    plan: nextPlan,
    nextStatus: job.status === "AWAITING_REVIEW" ? "AWAITING_PLAN_REVIEW" : undefined,
    progress: job.status === "AWAITING_REVIEW" ? 45 : undefined,
    error: job.status === "AWAITING_REVIEW" ? null : undefined,
    action: "VIDEO_EDIT_PLAN_UPDATED",
    metadata: {
      commandCount: input.commands.length,
      commandNames: input.commands.map((c) => c.name).slice(0, 20),
      previousStatus: job.status,
      nextStatus,
      source: "commands_api",
    },
    eventName: "plan:commands_applied",
    eventPayload: { jobId: job.id, nextStatus, commandCount: input.commands.length },
  });
  return { plan: nextPlan, status: nextStatus };
}

export async function applyCommandsToJobByIdLocal(input: {
  jobId: string;
  commands: VideoEditCommandInvocation[];
  source?: string;
}) {
  const job = await prisma.videoEditJob.findUnique({
    where: { id: input.jobId },
    select: { id: true, status: true, plan: true, sourceDurations: true, musicKey: true, createdById: true },
  });
  if (!job) throw new Error("Edit job not found.");
  assertJobStatus(job.status, EditableStatuses, "This edit is not waiting for plan changes right now.");
  const { plan, durations, hasMusicTrack } = validateStoredPlan(job);
  const nextPlan = applyVideoEditCommands(plan, input.commands, { durations, hasMusicTrack });
  const nextStatus = job.status === "AWAITING_REVIEW" ? "AWAITING_PLAN_REVIEW" : job.status;
  await prisma.$transaction(async (tx) => {
    await tx.videoEditJob.update({
      where: { id: job.id },
      data: { plan: nextPlan, ...(job.status === "AWAITING_REVIEW" ? { status: "AWAITING_PLAN_REVIEW", progress: 45, error: null } : {}) },
    });
    await tx.auditLog.create({
      data: {
        actorId: job.createdById,
        action: "VIDEO_EDIT_PLAN_UPDATED",
        entity: "VideoEditJob",
        entityId: job.id,
        metadata: {
          commandCount: input.commands.length,
          commandNames: input.commands.map((c) => c.name).slice(0, 20),
          previousStatus: job.status,
          nextStatus,
          source: input.source ?? "mcp_local",
        } as Prisma.InputJsonValue,
      },
    });
  });
  await publishVideoEditEvent(job.id, "plan:commands_applied", { jobId: job.id, nextStatus, commandCount: input.commands.length }).catch(() => undefined);
  return { jobId: job.id, plan: nextPlan, status: nextStatus };
}
