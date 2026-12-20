import { z } from "zod";

/**
 * Gap 9 — client review links and comments.
 * Pure helpers and schemas shared by the review page, the staff panel, the
 * token routes and the tests. No Node-only imports here, so client components
 * can import this file safely.
 */

export const REVIEW_DEFAULT_EXPIRY_DAYS = 14;
export const REVIEW_MAX_EXPIRY_DAYS = 90;
export const REVIEW_MAX_VIEWS_LIMIT = 100000;
export const REVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]{24,64}$/;
export const REVIEW_NAME_MAX = 80;
export const REVIEW_BODY_MAX = 2000;

export const CreateVideoReviewLinkSchema = z.object({
  jobId: z.string().min(1).max(64),
  label: z.string().trim().max(40).optional(),
  expiresInDays: z.number().int().min(1).max(REVIEW_MAX_EXPIRY_DAYS).default(REVIEW_DEFAULT_EXPIRY_DAYS),
  maxViews: z.number().int().min(1).max(REVIEW_MAX_VIEWS_LIMIT).nullable().optional(),
  passcode: z.string().trim().min(4).max(32).regex(/^[A-Za-z0-9-]+$/, "Use 4–32 letters, numbers or dashes.").optional(),
  allowComments: z.boolean().default(true),
  allowDownload: z.boolean().default(false),
  allowApprove: z.boolean().default(true),
});
export type CreateVideoReviewLinkInput = z.infer<typeof CreateVideoReviewLinkSchema>;

export const ReviewUnlockSchema = z.object({
  token: z.string().trim().min(1).max(128),
  passcode: z.string().trim().min(1).max(64),
});

export const ReviewCommentInputSchema = z.object({
  token: z.string().trim().min(1).max(128),
  authorName: z.string().trim().min(1).max(REVIEW_NAME_MAX),
  body: z.string().trim().min(1).max(REVIEW_BODY_MAX),
  timeSeconds: z.number().finite().min(0).max(24 * 60 * 60).nullable().optional(),
  parentId: z.string().min(1).max(64).nullable().optional(),
});

export const ReviewApprovalInputSchema = z.object({
  token: z.string().trim().min(1).max(128),
  approvedByName: z.string().trim().min(2).max(REVIEW_NAME_MAX),
  note: z.string().trim().max(1000).optional(),
});

export type ReviewLinkState =
  | "active"
  | "revoked"
  | "expired"
  | "view-limit"
  | "rendering"
  | "stale";

export interface ReviewLinkStateInput {
  link: {
    expiresAt: Date | string;
    revokedAt: Date | string | null;
    maxViews: number | null;
    viewCount: number;
    outputSha256?: string | null;
  };
  job: {
    status: string;
    outputKey?: string | null;
    outputSha256?: string | null;
  };
  now?: Date;
}

/**
 * A link only plays while it is active. A later render (new output SHA-256)
 * makes the old link stale instead of silently showing a different version.
 */
export function getReviewLinkState(input: ReviewLinkStateInput): ReviewLinkState {
  const now = input.now ?? new Date();
  const { link, job } = input;
  if (link.revokedAt) return "revoked";
  const expiresAt = new Date(link.expiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) return "expired";
  if (link.maxViews !== null && link.viewCount >= link.maxViews) return "view-limit";
  if (!["AWAITING_REVIEW", "APPROVED"].includes(job.status) || !job.outputKey) return "rendering";
  if (link.outputSha256 && job.outputSha256 && link.outputSha256 !== job.outputSha256) return "stale";
  return "active";
}

export function getReviewStateMessage(state: ReviewLinkState): string {
  switch (state) {
    case "revoked":
      return "This review link was revoked.";
    case "expired":
      return "This review link has expired. Ask the studio for a new link.";
    case "view-limit":
      return "This review link has reached its view limit.";
    case "rendering":
      return "This video is still processing. Check back in a few minutes.";
    case "stale":
      return "This link is for an older version of the video. Ask the studio for a new link.";
    default:
      return "";
  }
}

/** Format seconds as M:SS (or H:MM:SS for long films). */
export function formatReviewTimecode(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export interface ReviewCommentRecord {
  id: string;
  linkId: string;
  timeSeconds: number | null;
  body: string;
  authorName: string;
  isStaff: boolean;
  parentId: string | null;
  resolvedAt: Date | string | null;
  createdAt: Date | string;
}

/**
 * Order comments by timecode for the sidebar. Replies follow their parent.
 * Comments without a timecode go last, newest first.
 */
export function orderReviewComments<T extends Pick<ReviewCommentRecord, "id" | "createdAt" | "parentId" | "timeSeconds">>(comments: T[]): T[] {
  const time = (comment: T) => new Date(comment.createdAt).getTime();
  const byTimecode = (a: T, b: T) => {
    const aHas = a.timeSeconds !== null && a.timeSeconds !== undefined;
    const bHas = b.timeSeconds !== null && b.timeSeconds !== undefined;
    if (aHas && bHas) return (a.timeSeconds as number) - (b.timeSeconds as number) || time(a) - time(b);
    if (aHas) return -1;
    if (bHas) return 1;
    return time(b) - time(a);
  };
  const parents = comments.filter((comment) => !comment.parentId).sort(byTimecode);
  const replies = comments.filter((comment) => comment.parentId);
  const ordered: T[] = [];
  for (const parent of parents) {
    ordered.push(parent);
    ordered.push(...replies.filter((reply) => reply.parentId === parent.id).sort((a, b) => time(a) - time(b)));
  }
  // Replies to a missing parent are still shown so no feedback is lost.
  const seen = new Set(ordered.map((comment) => comment.id));
  for (const reply of replies.sort((a, b) => time(a) - time(b))) {
    if (!seen.has(reply.id)) ordered.push(reply);
  }
  return ordered;
}

/**
 * Build a plain-text editorial notes block from unresolved client comments.
 * Staff see this text first and must choose to start a revision; comments are
 * never sent to the AI automatically.
 */
export function buildReviewRevisionNotes(
  comments: Array<{ timeSeconds?: number | null; body: string; authorName: string; resolvedAt?: Date | string | null }>,
  maxChars = 4000
): string {
  const open = comments.filter((comment) => !comment.resolvedAt);
  if (open.length === 0) return "";
  const sorted = [...open].sort((a, b) => {
    const aTime = a.timeSeconds ?? Number.POSITIVE_INFINITY;
    const bTime = b.timeSeconds ?? Number.POSITIVE_INFINITY;
    return aTime - bTime;
  });
  const lines = ["Client review comments (fix each item and keep the rest of the edit):"];
  for (const comment of sorted) {
    const where = comment.timeSeconds !== null && comment.timeSeconds !== undefined
      ? `[${formatReviewTimecode(comment.timeSeconds)}] `
      : "";
    const line = `- ${where}${comment.authorName.trim()}: ${comment.body.trim().replace(/\s+/g, " ")}`;
    if (lines.join("\n").length + line.length + 1 > maxChars) {
      lines.push("- …more comments are in the review panel.");
      break;
    }
    lines.push(line);
  }
  return lines.join("\n");
}
