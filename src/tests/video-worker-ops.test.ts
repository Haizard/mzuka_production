import { describe, expect, it } from "vitest";
import {
  buildQueueHealth,
  computeAgedPriority,
  isStuckJob,
  makeRunReport,
  resolveEncoder,
} from "@/lib/video-worker-ops";

describe("Gap 12 — worker operations", () => {
  it("resolves software encoders directly", () => {
    expect(resolveEncoder("libx264")).toEqual({ encoder: "libx264", usedHardware: false, fellBack: false });
    expect(resolveEncoder("libx265")).toEqual({ encoder: "libx265", usedHardware: false, fellBack: false });
  });

  it("uses hardware only when capable", () => {
    expect(resolveEncoder("h264_nvenc", { nvenc: true, qsv: false, videotoolbox: false })).toMatchObject({ encoder: "h264_nvenc", usedHardware: true, fellBack: false });
    expect(resolveEncoder("h264_nvenc", { nvenc: false, qsv: false, videotoolbox: false })).toMatchObject({ encoder: "libx264", usedHardware: false, fellBack: true });
    expect(resolveEncoder("h264_qsv", { nvenc: false, qsv: true, videotoolbox: false })).toMatchObject({ usedHardware: true });
  });

  it("detects stuck jobs by heartbeat age", () => {
    const now = new Date("2026-01-01T00:10:00Z");
    const old = new Date("2026-01-01T00:00:00Z");
    expect(isStuckJob(old, 5 * 60 * 1000, now)).toBe(true);
    expect(isStuckJob(new Date("2026-01-01T00:09:00Z"), 5 * 60 * 1000, now)).toBe(false);
    expect(isStuckJob(null, 5 * 60 * 1000, now)).toBe(false);
  });

  it("builds queue health", () => {
    const now = new Date("2026-01-01T00:05:00Z");
    const health = buildQueueHealth({
      queuedJobs: [{ createdAt: new Date("2026-01-01T00:00:00Z") }],
      processingJobs: [{ id: "j1", heartbeatAt: new Date("2026-01-01T00:00:00Z") }],
      failedLast24h: 2,
      now,
      stuckTimeoutMs: 60000,
    });
    expect(health.oldestQueuedSeconds).toBe(300);
    expect(health.queuedCount).toBe(1);
    expect(health.stuckJobIds).toEqual(["j1"]);
    expect(health.failedLast24h).toBe(2);
  });

  it("ages priority over time", () => {
    const created = new Date("2026-01-01T00:00:00Z");
    const later = new Date("2026-01-01T00:35:00Z");
    expect(computeAgedPriority(0, created, later)).toBe(3);
  });

  it("builds a run report with stage timings and encoder", () => {
    const report = makeRunReport({ stageTimings: { plan: 10, render: 20 }, encoder: "libx264", usedHardware: false });
    expect(report.encoder).toBe("libx264");
    expect((report.stageTimings as any).render).toBe(20);
  });
});
