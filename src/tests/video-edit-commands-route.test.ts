import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminAccess = vi.fn();
const applyCommandsToOwnedJob = vi.fn();

vi.mock("@/lib/admin-permissions", () => ({ requireAdminAccess }));
vi.mock("@/lib/video-edit-job-service", () => ({ applyCommandsToOwnedJob }));

describe("video editor commands route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET returns command registry for admin", async () => {
    requireAdminAccess.mockResolvedValueOnce({ id: "u1" });
    const { GET } = await import("@/app/api/admin/video-editor/jobs/[jobId]/commands/route");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.commands)).toBe(true);
    expect(body.commands.length).toBeGreaterThan(0);
  });

  it("POST rejects unauthorized", async () => {
    requireAdminAccess.mockRejectedValueOnce(new Error("no"));
    const { POST } = await import("@/app/api/admin/video-editor/jobs/[jobId]/commands/route");
    const req = new Request("http://localhost", { method: "POST", body: JSON.stringify({ commands: [] }) });
    const res = await POST(req as any, { params: Promise.resolve({ jobId: "c123456789012345678901234" }) });
    expect(res.status).toBe(401);
  });

  it("POST rejects invalid body", async () => {
    requireAdminAccess.mockResolvedValueOnce({ id: "u1" });
    const { POST } = await import("@/app/api/admin/video-editor/jobs/[jobId]/commands/route");
    const req = new Request("http://localhost", { method: "POST", body: JSON.stringify({ commands: [] }) });
    const res = await POST(req as any, { params: Promise.resolve({ jobId: "c123456789012345678901234" }) });
    expect(res.status).toBe(400);
  });

  it("POST applies commands for owner and returns plan/status", async () => {
    requireAdminAccess.mockResolvedValueOnce({ id: "u1" });
    applyCommandsToOwnedJob.mockResolvedValueOnce({ plan: { segments: [] }, status: "AWAITING_PLAN_REVIEW" });
    const { POST } = await import("@/app/api/admin/video-editor/jobs/[jobId]/commands/route");
    const req = new Request("http://localhost", { method: "POST", body: JSON.stringify({ commands: [{ name: "segment.trim", params: { index: 0, startSeconds: 0, endSeconds: 1 } }] }) });
    const res = await POST(req as any, { params: Promise.resolve({ jobId: "c123456789012345678901234" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("AWAITING_PLAN_REVIEW");
    expect(applyCommandsToOwnedJob).toHaveBeenCalledWith(expect.objectContaining({ jobId: "c123456789012345678901234", userId: "u1" }));
  });

  it("POST maps not-found and not-editable errors", async () => {
    requireAdminAccess.mockResolvedValue({ id: "u1" });
    applyCommandsToOwnedJob.mockRejectedValueOnce(new Error("Edit job not found."));
    const { POST } = await import("@/app/api/admin/video-editor/jobs/[jobId]/commands/route");
    const req1 = new Request("http://localhost", { method: "POST", body: JSON.stringify({ commands: [{ name: "segment.trim" }] }) });
    const res1 = await POST(req1 as any, { params: Promise.resolve({ jobId: "c123456789012345678901234" }) });
    expect(res1.status).toBe(404);

    applyCommandsToOwnedJob.mockRejectedValueOnce(new Error("This edit is not waiting for plan changes right now."));
    const req2 = new Request("http://localhost", { method: "POST", body: JSON.stringify({ commands: [{ name: "segment.trim" }] }) });
    const res2 = await POST(req2 as any, { params: Promise.resolve({ jobId: "c123456789012345678901234" }) });
    expect(res2.status).toBe(409);
  });
});
