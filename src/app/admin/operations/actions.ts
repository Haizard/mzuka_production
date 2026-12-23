"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { loadUnifiedWorkerHealth } from "@/lib/worker-health-server";

const BudgetSchema = z.object({
  scopeType: z.enum(["USER", "BOOKING", "PROJECT", "STUDIO"]),
  scopeId: z.string().trim().min(1).max(120),
  budgetUsd: z.coerce.number().positive().max(1_000_000),
  alertThresholdPct: z.coerce.number().int().min(1).max(100),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
});

export async function getAiOperationsDashboardAction() {
  await requireAdminAccess("/admin/operations");
  const [workers, jobs, budgets, audits, health] = await Promise.all([
    prisma.aiWorkerHeartbeat.findMany({ orderBy: { lastSeenAt: "desc" }, take: 50 }),
    prisma.aiStudioJob.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.aiUsageBudget.findMany({ orderBy: { updatedAt: "desc" }, take: 50 }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { actor: { select: { name: true, email: true } } } }),
    loadUnifiedWorkerHealth(),
  ]);
  const queueCounts = jobs.reduce<Record<string, number>>((counts, job) => {
    const key = `${job.studio}:${job.status}`;
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
  return JSON.parse(JSON.stringify({ workers, jobs, budgets, audits, queueCounts, health }));
}

export async function recoverStaleAiJobsAction() {
  const admin = await requireAdminAccess("/admin/operations");
  const cutoff = new Date(Date.now() - 15 * 60_000);
  const [studioResult, filmResult, imageResult] = await Promise.all([
    prisma.aiStudioJob.updateMany({
      where: { status: { in: ["PROCESSING", "RUNNING"] }, heartbeatAt: { lt: cutoff } },
      data: { status: "STALE", error: "Worker heartbeat expired.", attempts: { increment: 1 } },
    }),
    prisma.aiFilmProductionJob.updateMany({
      where: { status: "PROCESSING", startedAt: { lt: cutoff } },
      data: { status: "QUEUED", startedAt: null, finishedAt: null, error: "Recovered from /admin/operations after the worker stopped reporting progress." },
    }),
    prisma.aiImageJob.updateMany({
      where: { status: "PROCESSING", startedAt: { lt: cutoff } },
      data: { status: "QUEUED", startedAt: null, error: "Recovered from /admin/operations after the worker stopped reporting progress." },
    }),
  ]);
  const count = studioResult.count + filmResult.count + imageResult.count;
  if (count) {
    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: "AI_STUDIO_JOB_RECOVERED",
        entity: "AiStudioJob",
        category: "OPERATIONS",
        severity: "WARNING",
        metadata: { count, studioCount: studioResult.count, filmCount: filmResult.count, imageCount: imageResult.count, cutoff: cutoff.toISOString() },
      },
    });
  }
  return { count, studioCount: studioResult.count, filmCount: filmResult.count, imageCount: imageResult.count };
}

export async function createAiUsageBudgetAction(input: z.input<typeof BudgetSchema>) {
  const admin = await requireAdminAccess("/admin/operations");
  const data = BudgetSchema.parse(input);
  const budget = await prisma.aiUsageBudget.upsert({
    where: { scopeType_scopeId_periodStart: { scopeType: data.scopeType, scopeId: data.scopeId, periodStart: new Date(data.periodStart) } },
    update: { budgetUsd: data.budgetUsd, alertThresholdPct: data.alertThresholdPct, periodEnd: new Date(data.periodEnd) },
    create: { scopeType: data.scopeType, scopeId: data.scopeId, budgetUsd: data.budgetUsd, alertThresholdPct: data.alertThresholdPct, periodStart: new Date(data.periodStart), periodEnd: new Date(data.periodEnd) },
  });
  await prisma.auditLog.create({ data: { actorId: admin.id, action: "AI_STUDIO_BUDGET_UPDATED", entity: "AiUsageBudget", entityId: budget.id, category: "COST_CONTROL", severity: "INFO", after: { scopeType: data.scopeType, scopeId: data.scopeId, budgetUsd: data.budgetUsd } } });
  return { id: budget.id };
}

const TelemetrySchema = z.object({
  jobId: z.string().cuid(),
  providerRequestId: z.string().trim().min(1).max(240),
  usage: z.record(z.string(), z.unknown()).optional(),
  latencyMs: z.coerce.number().int().nonnegative().max(86_400_000),
  actualCostUsd: z.coerce.number().nonnegative().max(1_000_000).optional(),
  status: z.enum(["SUCCEEDED", "FAILED"]),
  error: z.string().max(4000).optional(),
});

export async function recordAiProviderTelemetryAction(input: z.input<typeof TelemetrySchema>) {
  const admin = await requireAdminAccess("/admin/operations");
  const data = TelemetrySchema.parse(input);
  const job = await prisma.aiStudioJob.update({ where: { id: data.jobId }, data: { providerRequestId: data.providerRequestId, usage: data.usage as Prisma.InputJsonValue | undefined, latencyMs: data.latencyMs, actualCostUsd: data.actualCostUsd, status: data.status, error: data.error, finishedAt: new Date() } });
  await prisma.auditLog.create({ data: { actorId: admin.id, action: "AI_STUDIO_PROVIDER_RECORDED", entity: "AiStudioJob", entityId: job.id, requestId: data.providerRequestId, category: "PROVIDER", severity: data.status === "FAILED" ? "ERROR" : "INFO", metadata: { studio: job.studio, provider: job.provider, latencyMs: data.latencyMs, usage: data.usage as Prisma.InputJsonValue | undefined } } });
  return { id: job.id };
}
