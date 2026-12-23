import { describe, expect, it } from "vitest";
import { buildUnifiedWorkerHealth, formatHealthDuration, summarizeQueueFailureCodes } from "@/lib/unified-worker-health";

const NOW = "2026-12-23T12:00:00.000Z";

describe("Unified worker health alerts", () => {
  it("raises prioritized alerts for backlog, stuck jobs, failures, and stale workers", () => {
    const health = buildUnifiedWorkerHealth({
      now: NOW,
      workers: [
        { workerId: "media-worker-1", workerType: "MEDIA", lastSeenAt: "2026-12-23T11:59:30.000Z" },
        { workerId: "media-worker-2", workerType: "MEDIA", lastSeenAt: "2026-12-23T11:40:00.000Z" },
      ],
      queues: [
        {
          kind: "VIDEO_EDIT",
          label: "Video editor",
          href: "/admin/video-editor",
          queuedJobs: [{ id: "q1", createdAt: "2026-12-23T11:25:00.000Z" }],
          processingJobs: [
            { id: "stuck-1", heartbeatAt: "2026-12-23T11:40:00.000Z" },
            { id: "stuck-2", heartbeatAt: "2026-12-23T11:30:00.000Z" },
          ],
          failedLast24h: [
            { id: "f1", error: "HTTP 429 rate limit" },
            { id: "f2", error: "OpenRouter key invalid 401" },
            { id: "f3", error: "HTTP 429 too many requests" },
            { id: "f4", error: "FFmpeg render failed exit code 1" },
            { id: "f5", error: "Timeout waiting for provider" },
          ],
        },
        {
          kind: "AI_FILM",
          label: "AI film",
          href: "/admin/ai-film",
          queuedJobs: [],
          processingJobs: [],
          failedLast24h: [],
        },
        {
          kind: "AI_IMAGE",
          label: "AI image",
          href: "/admin/operations",
          queuedJobs: [],
          processingJobs: [],
          failedLast24h: [],
        },
      ],
    });

    expect(health.status).toBe("CRITICAL");
    expect(health.alerts.map((alert) => alert.id)).toContain("queue-backlog:VIDEO_EDIT");
    expect(health.alerts.map((alert) => alert.id)).toContain("queue-stuck:VIDEO_EDIT");
    expect(health.alerts.map((alert) => alert.id)).toContain("queue-failures:VIDEO_EDIT");
    expect(health.alerts.map((alert) => alert.id)).toContain("workers:stale");
    expect(health.workers).toEqual({ total: 2, online: 1, staleWorkerIds: ["media-worker-2"] });
    expect(health.queues[0].failureCodes).toEqual({ RATE_LIMIT: 2, AUTH: 1, RENDER: 1, TIMEOUT: 1 });
    expect(health.alerts.find((alert) => alert.id === "workers:stale")?.severity).toBe("WARNING");
    expect(health.alerts.find((alert) => alert.id === "queue-stuck:VIDEO_EDIT")?.recoveryAction).toBe("recoverVideoJobs");
  });

  it("flags missing workers and stays OK when queues are empty and workers are online", () => {
    const empty = buildUnifiedWorkerHealth({
      now: NOW,
      workers: [{ workerId: "worker-1", lastSeenAt: NOW }],
      queues: [{ kind: "AI_FILM", label: "AI film", href: "/admin/ai-film", queuedJobs: [], processingJobs: [], failedLast24h: [] }],
    });
    expect(empty.status).toBe("OK");
    expect(empty.alerts).toEqual([]);

    const noWorkers = buildUnifiedWorkerHealth({
      now: NOW,
      workers: [],
      queues: [{ kind: "AI_FILM", label: "AI film", href: "/admin/ai-film", queuedJobs: [], processingJobs: [], failedLast24h: [] }],
    });
    expect(noWorkers.status).toBe("CRITICAL");
    expect(noWorkers.alerts[0].id).toBe("workers:none");
  });

  it("formats durations and failure summaries", () => {
    expect(formatHealthDuration(45)).toBe("45s");
    expect(formatHealthDuration(125)).toBe("2m 5s");
    expect(formatHealthDuration(3660)).toBe("1h 1m");
    expect(summarizeQueueFailureCodes({})).toBe("none");
    expect(summarizeQueueFailureCodes({ AUTH: 1, RATE_LIMIT: 2 })).toBe("RATE_LIMIT ×2, AUTH ×1");
  });
});
