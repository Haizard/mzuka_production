import { beforeEach, describe, expect, it, vi } from "vitest";
import { createManualVideoEditPlan, validateVideoEditPlan } from "@/lib/video-edit-plan";

const tx = {
  videoEditJob: { update: vi.fn(async () => ({})) },
  auditLog: { create: vi.fn(async () => ({})) },
};
const prisma = {
  videoEditJob: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(async () => ({})),
  },
  $transaction: vi.fn(async (fn: any) => fn(tx)),
};
const publishVideoEditEvent = vi.fn(async () => undefined);

vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("@/lib/realtime", () => ({ publishVideoEditEvent }));

describe("video-edit-job-service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects command apply when job is not owned/editable", async () => {
    prisma.videoEditJob.findFirst.mockResolvedValueOnce(null);
    const { applyCommandsToOwnedJob } = await import("@/lib/video-edit-job-service");
    await expect(applyCommandsToOwnedJob({
      jobId: "c123456789012345678901234",
      userId: "u1",
      commands: [{ name: "segment.trim", params: { index: 0, startSeconds: 0, endSeconds: 2 } }],
    })).rejects.toThrow("Edit job not found.");
  });

  it("applies commands, audits, publishes event, and resets AWAITING_REVIEW to AWAITING_PLAN_REVIEW", async () => {
    const base = createManualVideoEditPlan([10]);
    const plan = validateVideoEditPlan({
      ...base,
      segments: [
        { clipNumber: 1, startSeconds: 0, endSeconds: 4 },
        { clipNumber: 1, startSeconds: 4, endSeconds: 8 },
      ],
    } as any, [10], { hasMusicTrack: false });

    prisma.videoEditJob.findFirst.mockResolvedValueOnce({
      id: "c123456789012345678901234",
      status: "AWAITING_REVIEW",
      plan,
      sourceDurations: [10],
      musicKey: null,
    });
    const { applyCommandsToOwnedJob } = await import("@/lib/video-edit-job-service");
    const result = await applyCommandsToOwnedJob({
      jobId: "c123456789012345678901234",
      userId: "u1",
      commands: [{ name: "segment.trim", params: { index: 0, startSeconds: 0, endSeconds: 2 } }],
    });
    expect(result.status).toBe("AWAITING_PLAN_REVIEW");
    expect(result.plan.segments[0]?.endSeconds).toBe(2);
    expect(tx.videoEditJob.update).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "VIDEO_EDIT_PLAN_UPDATED", entityId: "c123456789012345678901234" }),
    }));
    expect(publishVideoEditEvent).toHaveBeenCalledWith("c123456789012345678901234", "plan:commands_applied", expect.any(Object));
  });
});
