import { describe, expect, it } from "vitest";
import {
  CreateVideoReviewLinkSchema,
  ReviewApprovalInputSchema,
  ReviewCommentInputSchema,
  buildReviewRevisionNotes,
  formatReviewTimecode,
  getReviewLinkState,
  orderReviewComments,
} from "@/lib/video-review";
import {
  createReviewAccessToken,
  generateReviewToken,
  hashReviewPasscode,
  hashReviewToken,
  isReviewTokenFormat,
  verifyReviewAccessToken,
  verifyReviewPasscode,
} from "@/lib/video-review-crypto";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const SECRET = "test-secret-that-is-long-enough";

function activeLink(overrides: Partial<Parameters<typeof getReviewLinkState>[0]["link"]> = {}) {
  return {
    expiresAt: new Date(NOW.getTime() + 86_400_000),
    revokedAt: null,
    maxViews: null,
    viewCount: 0,
    outputSha256: "aaa111",
    ...overrides,
  };
}

describe("review tokens and passcodes", () => {
  it("generates a URL-safe token and stores only its hash", () => {
    const token = generateReviewToken();
    expect(isReviewTokenFormat(token)).toBe(true);
    expect(token.replace(/[A-Za-z0-9_-]/g, "")).toBe("");
    const hash = hashReviewToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashReviewToken(token)).toBe(hash);
    expect(hashReviewToken(generateReviewToken())).not.toBe(hash);
    expect(isReviewTokenFormat("short")).toBe(false);
    expect(isReviewTokenFormat("bad token with spaces and more chars")).toBe(false);
  });

  it("hashes and verifies a passcode", () => {
    const stored = hashReviewPasscode("4821");
    expect(stored).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
    expect(stored).not.toContain("4821");
    expect(hashReviewPasscode("4821")).not.toBe(stored);
    expect(verifyReviewPasscode("4821", stored)).toBe(true);
    expect(verifyReviewPasscode("4822", stored)).toBe(false);
    expect(verifyReviewPasscode("4821", "not-a-hash")).toBe(false);
  });

  it("signs a passcode access cookie for one link and expiry", () => {
    const passcodeHash = hashReviewPasscode("secret");
    const expiresAtMs = NOW.getTime() + 3_600_000;
    const token = createReviewAccessToken({ linkId: "link_1", passcodeHash, expiresAtMs, secret: SECRET });
    expect(verifyReviewAccessToken({ token, linkId: "link_1", passcodeHash, secret: SECRET, now: NOW.getTime() })).toBe(true);
    expect(verifyReviewAccessToken({ token, linkId: "link_2", passcodeHash, secret: SECRET, now: NOW.getTime() })).toBe(false);
    expect(verifyReviewAccessToken({ token, linkId: "link_1", passcodeHash: hashReviewPasscode("other"), secret: SECRET, now: NOW.getTime() })).toBe(false);
    expect(verifyReviewAccessToken({ token, linkId: "link_1", passcodeHash, secret: "another-secret-value-123", now: NOW.getTime() })).toBe(false);
    expect(verifyReviewAccessToken({ token, linkId: "link_1", passcodeHash, secret: SECRET, now: expiresAtMs + 1 })).toBe(false);
    expect(verifyReviewAccessToken({ token: `${token}x`, linkId: "link_1", passcodeHash, secret: SECRET, now: NOW.getTime() })).toBe(false);
    expect(verifyReviewAccessToken({ token: undefined, linkId: "link_1", passcodeHash, secret: SECRET, now: NOW.getTime() })).toBe(false);
  });
});

describe("review link state", () => {
  const job = { status: "AWAITING_REVIEW", outputKey: "outputs/ai-edit-1.mp4", outputSha256: "aaa111" };

  it("is active while live and matching the rendered version", () => {
    expect(getReviewLinkState({ link: activeLink(), job, now: NOW })).toBe("active");
    expect(getReviewLinkState({ link: activeLink({ maxViews: 3, viewCount: 2 }), job, now: NOW })).toBe("active");
  });

  it("blocks revoked, expired and view-limited links", () => {
    expect(getReviewLinkState({ link: activeLink({ revokedAt: NOW }), job, now: NOW })).toBe("revoked");
    expect(getReviewLinkState({ link: activeLink({ expiresAt: NOW }), job, now: NOW })).toBe("expired");
    expect(getReviewLinkState({ link: activeLink({ maxViews: 2, viewCount: 2 }), job, now: NOW })).toBe("view-limit");
  });

  it("reports processing until the job has a rendered output", () => {
    expect(getReviewLinkState({ link: activeLink(), job: { status: "PROCESSING", outputKey: null, outputSha256: null }, now: NOW })).toBe("rendering");
    expect(getReviewLinkState({ link: activeLink(), job: { status: "AWAITING_REVIEW", outputKey: null, outputSha256: null }, now: NOW })).toBe("rendering");
  });

  it("marks a link stale when a later render changes the output hash", () => {
    expect(getReviewLinkState({ link: activeLink({ outputSha256: "old" }), job, now: NOW })).toBe("stale");
    // Old links without a snapshot hash keep working.
    expect(getReviewLinkState({ link: activeLink({ outputSha256: null }), job, now: NOW })).toBe("active");
  });
});

describe("review comments", () => {
  const comments = [
    { id: "c3", parentId: null, timeSeconds: 42, createdAt: "2026-12-19T10:03:00.000Z", body: "Cut here", authorName: "Dana", isStaff: false, linkId: "l1", resolvedAt: null },
    { id: "c1", parentId: null, timeSeconds: 12, createdAt: "2026-12-19T10:01:00.000Z", body: "Lower music", authorName: "client", isStaff: false, linkId: "l1", resolvedAt: null },
    { id: "c2", parentId: "c1", timeSeconds: null, createdAt: "2026-12-19T10:02:00.000Z", body: "Done", authorName: "Studio", isStaff: true, linkId: "l1", resolvedAt: null },
    { id: "c4", parentId: null, timeSeconds: null, createdAt: "2026-12-19T10:04:00.000Z", body: "Overall great", authorName: "Dana", isStaff: false, linkId: "l1", resolvedAt: null },
  ];

  it("orders comments by timecode with replies after their parent", () => {
    const ordered = orderReviewComments(comments);
    expect(ordered.map((comment) => comment.id)).toEqual(["c1", "c2", "c3", "c4"]);
    expect(formatReviewTimecode(42)).toBe("0:42");
    expect(formatReviewTimecode(3725)).toBe("1:02:05");
    expect(formatReviewTimecode(null)).toBe("—");
  });

  it("builds revision notes only from open comments, sorted by timecode", () => {
    const notes = buildReviewRevisionNotes([
      { ...comments[0]!, resolvedAt: "2026-12-19T11:00:00.000Z" },
      { ...comments[1]!, resolvedAt: null },
      { ...comments[3]!, resolvedAt: null },
    ]);
    expect(notes).toContain("Client review comments");
    expect(notes).toContain("- [0:12] client: Lower music");
    expect(notes).toContain("- Dana: Overall great");
    expect(notes).not.toContain("Cut here");
    expect(buildReviewRevisionNotes([{ ...comments[1]!, resolvedAt: "2026-12-19T11:00:00.000Z" }])).toBe("");
  });

  it("validates link, comment and approval inputs", () => {
    const link = CreateVideoReviewLinkSchema.parse({ jobId: "job_1" });
    expect(link.expiresInDays).toBe(14);
    expect(link.allowDownload).toBe(false);
    expect(link.allowComments).toBe(true);
    expect(link.allowApprove).toBe(true);
    expect(CreateVideoReviewLinkSchema.safeParse({ jobId: "job_1", passcode: "ab" }).success).toBe(false);
    expect(CreateVideoReviewLinkSchema.safeParse({ jobId: "job_1", passcode: "has space" }).success).toBe(false);
    expect(CreateVideoReviewLinkSchema.safeParse({ jobId: "job_1", expiresInDays: 500 }).success).toBe(false);

    const comment = ReviewCommentInputSchema.parse({ token: "t", authorName: "  Dana ", body: " Lower music ", timeSeconds: 12.5 });
    expect(comment.authorName).toBe("Dana");
    expect(comment.body).toBe("Lower music");
    expect(ReviewCommentInputSchema.safeParse({ token: "t", authorName: "Dana", body: "" }).success).toBe(false);
    expect(ReviewCommentInputSchema.safeParse({ token: "t", authorName: "Dana", body: "x", timeSeconds: -1 }).success).toBe(false);

    expect(ReviewApprovalInputSchema.safeParse({ token: "t", approvedByName: "Dana" }).success).toBe(true);
    expect(ReviewApprovalInputSchema.safeParse({ token: "t", approvedByName: "D" }).success).toBe(false);
  });
});
