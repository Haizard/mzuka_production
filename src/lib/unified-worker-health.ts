import { classifyJobFailureReason } from "@/lib/job-failure-codes";
import { buildQueueHealth, isStuckJob, STUCK_JOB_TIMEOUT_MS } from "@/lib/video-worker-ops";

export type WorkerHealthQueueKind = "VIDEO_EDIT" | "AI_FILM" | "AI_IMAGE";

export type WorkerHealthQueueInput = {
  kind: WorkerHealthQueueKind;
  label: string;
  href: string;
  queuedJobs: Array<{ id?: string; createdAt: Date | string }>;
  processingJobs: Array<{ id: string; heartbeatAt?: Date | string | null; startedAt?: Date | string | null }>;
  failedLast24h: Array<{ id?: string; error?: string | null }>;
};

export type WorkerHealthHeartbeatInput = {
  workerId: string;
  workerType?: string | null;
  status?: string | null;
  lastSeenAt: Date | string;
  currentJobId?: string | null;
};

export type UnifiedHealthAlert = {
  id: string;
  severity: "CRITICAL" | "WARNING";
  queue?: WorkerHealthQueueKind | "WORKERS";
  title: string;
  detail: string;
  href: string;
  recoveryAction?: "recoverVideoJobs" | "recoverAiJobs" | "openOperations";
};

export type UnifiedQueueHealth = {
  kind: WorkerHealthQueueKind;
  label: string;
  href: string;
  queuedCount: number;
  oldestQueuedSeconds: number | null;
  processingCount: number;
  stuckJobIds: string[];
  failedLast24h: number;
  failureCodes: Record<string, number>;
};

export type UnifiedWorkerHealth = {
  generatedAt: string;
  status: "OK" | "WARNING" | "CRITICAL";
  queues: UnifiedQueueHealth[];
  workers: {
    total: number;
    online: number;
    staleWorkerIds: string[];
  };
  alerts: UnifiedHealthAlert[];
};

export function formatHealthDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "n/a";
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  if (safe < 3600) return `${Math.floor(safe / 60)}m ${safe % 60}s`;
  return `${Math.floor(safe / 3600)}h ${Math.floor((safe % 3600) / 60)}m`;
}

export function buildUnifiedWorkerHealth(input: {
  queues: WorkerHealthQueueInput[];
  workers?: WorkerHealthHeartbeatInput[];
  now?: Date | string;
  thresholds?: {
    queuedWarnSeconds?: number;
    queuedCriticalSeconds?: number;
    stuckTimeoutMs?: number;
    workerOnlineMs?: number;
    failedWarnCount?: number;
    failedCriticalCount?: number;
  };
}): UnifiedWorkerHealth {
  const now = input.now ?? new Date();
  const nowDate = typeof now === "string" ? new Date(now) : now;
  const queuedWarnSeconds = input.thresholds?.queuedWarnSeconds ?? 10 * 60;
  const queuedCriticalSeconds = input.thresholds?.queuedCriticalSeconds ?? 30 * 60;
  const stuckTimeoutMs = input.thresholds?.stuckTimeoutMs ?? STUCK_JOB_TIMEOUT_MS;
  const workerOnlineMs = input.thresholds?.workerOnlineMs ?? 120_000;
  const failedWarnCount = input.thresholds?.failedWarnCount ?? 5;
  const failedCriticalCount = input.thresholds?.failedCriticalCount ?? 20;

  const alerts: UnifiedHealthAlert[] = [];
  const queues: UnifiedQueueHealth[] = input.queues.map((queue) => {
    const processing = queue.processingJobs.map((job) => ({
      id: job.id,
      heartbeatAt: job.heartbeatAt ?? job.startedAt ?? null,
    }));
    const health = buildQueueHealth({
      queuedJobs: queue.queuedJobs,
      processingJobs: processing,
      failedLast24h: queue.failedLast24h.length,
      now: nowDate,
      stuckTimeoutMs,
    });
    const failureCodes: Record<string, number> = {};
    for (const job of queue.failedLast24h) {
      const code = classifyJobFailureReason(job.error ?? "");
      failureCodes[code] = (failureCodes[code] ?? 0) + 1;
    }

    const oldest = health.oldestQueuedSeconds;
    if (oldest !== null && oldest >= queuedWarnSeconds) {
      const critical = oldest >= queuedCriticalSeconds || health.stuckJobIds.length >= 3;
      alerts.push({
        id: `queue-backlog:${queue.kind}`,
        severity: critical ? "CRITICAL" : "WARNING",
        queue: queue.kind,
        title: `${queue.label} queue backlog`,
        detail: `Oldest queued job is ${formatHealthDuration(oldest)} old (${health.queuedCount} queued).`,
        href: queue.href,
        recoveryAction: queue.kind === "VIDEO_EDIT" ? "recoverVideoJobs" : queue.kind === "AI_FILM" ? "recoverAiJobs" : "openOperations",
      });
    }
    if (health.stuckJobIds.length > 0) {
      const critical = health.stuckJobIds.length >= 3;
      alerts.push({
        id: `queue-stuck:${queue.kind}`,
        severity: critical ? "CRITICAL" : "WARNING",
        queue: queue.kind,
        title: `${health.stuckJobIds.length} stuck ${queue.label} job(s)`,
        detail: `No heartbeat or progress for more than ${Math.round(stuckTimeoutMs / 60000)} min. Job IDs: ${health.stuckJobIds.slice(0, 5).join(", ")}${health.stuckJobIds.length > 5 ? "…" : ""}.`,
        href: queue.href,
        recoveryAction: queue.kind === "VIDEO_EDIT" ? "recoverVideoJobs" : queue.kind === "AI_FILM" ? "recoverAiJobs" : "openOperations",
      });
    }
    if (queue.failedLast24h.length >= failedWarnCount) {
      const topCodes = Object.entries(failureCodes)
        .sort((a, b) => b[1] - a[1])
        .map(([code, count]) => `${code} ×${count}`)
        .join(", ");
      alerts.push({
        id: `queue-failures:${queue.kind}`,
        severity: queue.failedLast24h.length >= failedCriticalCount ? "CRITICAL" : "WARNING",
        queue: queue.kind,
        title: `${queue.failedLast24h.length} ${queue.label} failure(s) in 24h`,
        detail: `Failure reasons: ${topCodes || "UNKNOWN"}.`,
        href: queue.href,
        recoveryAction: "openOperations",
      });
    }
    return {
      kind: queue.kind,
      label: queue.label,
      href: queue.href,
      queuedCount: health.queuedCount,
      oldestQueuedSeconds: health.oldestQueuedSeconds,
      processingCount: queue.processingJobs.length,
      stuckJobIds: health.stuckJobIds,
      failedLast24h: health.failedLast24h,
      failureCodes,
    };
  });

  const workers = input.workers ?? [];
  const staleWorkerIds = workers
    .filter((worker) => {
      const lastSeen = typeof worker.lastSeenAt === "string" ? new Date(worker.lastSeenAt) : worker.lastSeenAt;
      return nowDate.getTime() - lastSeen.getTime() > workerOnlineMs;
    })
    .map((worker) => worker.workerId);
  const online = workers.length - staleWorkerIds.length;
  if (workers.length === 0) {
    alerts.push({
      id: "workers:none",
      severity: "CRITICAL",
      queue: "WORKERS",
      title: "No worker heartbeat detected",
      detail: "Start or redeploy the media worker; queued video, image, and film jobs will not move until a worker checks in.",
      href: "/admin/operations",
      recoveryAction: "openOperations",
    });
  } else if (staleWorkerIds.length > 0) {
    alerts.push({
      id: "workers:stale",
      severity: online === 0 ? "CRITICAL" : "WARNING",
      queue: "WORKERS",
      title: `${staleWorkerIds.length} worker(s) offline`,
      detail: `Stale worker IDs: ${staleWorkerIds.slice(0, 5).join(", ")}${staleWorkerIds.length > 5 ? "…" : ""}.`,
      href: "/admin/operations",
      recoveryAction: "openOperations",
    });
  }

  const status: UnifiedWorkerHealth["status"] = alerts.some((alert) => alert.severity === "CRITICAL")
    ? "CRITICAL"
    : alerts.length > 0
      ? "WARNING"
      : "OK";

  return {
    generatedAt: nowDate.toISOString(),
    status,
    queues,
    workers: { total: workers.length, online, staleWorkerIds },
    alerts,
  };
}

export function summarizeQueueFailureCodes(codes: Record<string, number>): string {
  const entries = Object.entries(codes).sort((a, b) => b[1] - a[1]);
  return entries.length === 0 ? "none" : entries.map(([code, count]) => `${code} ×${count}`).join(", ");
}

export { isStuckJob };
