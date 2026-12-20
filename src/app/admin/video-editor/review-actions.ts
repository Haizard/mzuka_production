"use server";

import { z } from "zod";
import { requireAdminAccess } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import {
  CreateVideoReviewLinkSchema,
  getReviewLinkState,
  type ReviewLinkState,
} from "@/lib/video-review";
import { generateReviewToken, hashReviewPasscode, hashReviewToken } from "@/lib/video-review-crypto";
import { computeVideoEditOutputSha256 } from "@/lib/video-review-server";

/** Gap 9 — staff actions for client review links, comments and approvals. */

export type ReviewLinkCommentView = {
  id: string;
  timeSeconds: number | null;
  body: string;
  authorName: string;
  isStaff: boolean;
  parentId: string | null;
  resolvedAt: string | null;
  createdAt: string;
};

export type ReviewLinkApprovalView = {
  id: string;
  approvedByName: string;
  approvedAt: string;
  note: string | null;
  outputSha256: string;
};

export type ReviewLinkView = {
  id: string;
  label: string | null;
  allowDownload: boolean;
  allowComments: boolean;
  allowApprove: boolean;
  hasPasscode: boolean;
  expiresAt: string;
  maxViews: number | null;
  viewCount: number;
  revokedAt: string | null;
  outputSha256: string | null;
  createdAt: string;
  state: ReviewLinkState;
  comments: ReviewLinkCommentView[];
  approvals: ReviewLinkApprovalView[];
};

type JobForLinks = {
  status: string;
  outputKey: string | null;
  outputSha256: string | null;
};

type LinkRecord = {
  id: string;
  jobId: string;
  label: string | null;
  allowDownload: boolean;
  allowComments: boolean;
  allowApprove: boolean;
  passcodeHash: string | null;
  expiresAt: Date;
  maxViews: number | null;
  viewCount: number;
  revokedAt: Date | null;
  outputSha256: string | null;
  createdAt: Date;
  comments: Array<{
    id: string;
    timeSeconds: number | null;
    body: string;
    authorName: string;
    isStaff: boolean;
    parentId: string | null;
    resolvedAt: Date | null;
    createdAt: Date;
  }>;
  approvals: Array<{
    id: string;
    approvedByName: string;
    approvedAt: Date;
    note: string | null;
    outputSha256: string;
  }>;
};

function serializeLink(link: LinkRecord, job: JobForLinks): ReviewLinkView {
  return {
    id: link.id,
    label: link.label,
    allowDownload: link.allowDownload,
    allowComments: link.allowComments,
    allowApprove: link.allowApprove,
    hasPasscode: Boolean(link.passcodeHash),
    expiresAt: link.expiresAt.toISOString(),
    maxViews: link.maxViews,
    viewCount: link.viewCount,
    revokedAt: link.revokedAt ? link.revokedAt.toISOString() : null,
    outputSha256: link.outputSha256,
    createdAt: link.createdAt.toISOString(),
    state: getReviewLinkState({ link, job }),
    comments: link.comments.map((comment) => ({
      id: comment.id,
      timeSeconds: comment.timeSeconds,
      body: comment.body,
      authorName: comment.authorName,
      isStaff: comment.isStaff,
      parentId: comment.parentId,
      resolvedAt: comment.resolvedAt ? comment.resolvedAt.toISOString() : null,
      createdAt: comment.createdAt.toISOString(),
    })),
    approvals: link.approvals.map((approval) => ({
      id: approval.id,
      approvedByName: approval.approvedByName,
      approvedAt: approval.approvedAt.toISOString(),
      note: approval.note,
      outputSha256: approval.outputSha256,
    })),
  };
}

const JobIdSchema = z.string().min(1).max(64);
const ResolveCommentSchema = z.object({
  commentId: z.string().min(1).max(64),
  resolved: z.boolean(),
});

export async function listVideoReviewLinksAction(jobId: unknown) {
  await requireAdminAccess("/admin/video-editor");
  const parsed = JobIdSchema.safeParse(jobId);
  if (!parsed.success) return { success: false as const, error: "Invalid edit job." };
  const job = await prisma.videoEditJob.findUnique({
    where: { id: parsed.data },
    select: { id: true, status: true, outputKey: true, outputSha256: true },
  });
  if (!job) return { success: false as const, error: "Edit job not found." };
  const links = await prisma.videoReviewLink.findMany({
    where: { jobId: job.id },
    orderBy: { createdAt: "desc" },
    include: {
      comments: { orderBy: { createdAt: "asc" } },
      approvals: { orderBy: { approvedAt: "desc" } },
    },
  });
  return { success: true as const, links: links.map((link) => serializeLink(link, job)) };
}

export async function createVideoReviewLinkAction(input: unknown) {
  const user = await requireAdminAccess("/admin/video-editor");
  const parsed = CreateVideoReviewLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the review link details." };
  }
  const data = parsed.data;
  const job = await prisma.videoEditJob.findUnique({
    where: { id: data.jobId },
    select: { id: true, status: true, outputKey: true, outputSha256: true, outputStorageProvider: true },
  });
  if (!job) return { success: false as const, error: "Edit job not found." };
  if (!["AWAITING_REVIEW", "APPROVED"].includes(job.status) || !job.outputKey) {
    return { success: false as const, error: "Render the edit before you share it for review." };
  }

  const token = generateReviewToken();
  const outputSha256 = await computeVideoEditOutputSha256({
    id: job.id,
    outputKey: job.outputKey,
    outputStorageProvider: job.outputStorageProvider,
    outputSha256: job.outputSha256,
  });
  if (!outputSha256) {
    return { success: false as const, error: "The rendered output file is not available yet." };
  }
  if (data.passcode && !process.env.AUTH_SECRET) {
    return { success: false as const, error: "Passcodes need the server AUTH_SECRET setting. Create the link without a passcode." };
  }

  const expiresAt = new Date(Date.now() + data.expiresInDays * 24 * 60 * 60 * 1000);
  const link = await prisma.videoReviewLink.create({
    data: {
      jobId: job.id,
      tokenHash: hashReviewToken(token),
      label: data.label?.trim() || null,
      allowDownload: data.allowDownload,
      allowComments: data.allowComments,
      allowApprove: data.allowApprove,
      passcodeHash: data.passcode ? hashReviewPasscode(data.passcode) : null,
      expiresAt,
      maxViews: data.maxViews ?? null,
      outputSha256,
      createdById: user.id,
    },
    include: {
      comments: { orderBy: { createdAt: "asc" } },
      approvals: { orderBy: { approvedAt: "desc" } },
    },
  });
  try {
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "VIDEO_REVIEW_LINK_CREATED",
        entity: "VideoReviewLink",
        entityId: link.id,
        metadata: {
          jobId: job.id,
          label: link.label,
          expiresAt: expiresAt.toISOString(),
          allowDownload: link.allowDownload,
          allowComments: link.allowComments,
          allowApprove: link.allowApprove,
          hasPasscode: Boolean(link.passcodeHash),
          maxViews: link.maxViews,
          outputSha256,
        },
      },
    });
  } catch {
    // The link exists even if the audit write fails.
  }
  return { success: true as const, link: serializeLink(link, job), token };
}

export async function revokeVideoReviewLinkAction(linkId: unknown) {
  const user = await requireAdminAccess("/admin/video-editor");
  const parsed = JobIdSchema.safeParse(linkId);
  if (!parsed.success) return { success: false as const, error: "Invalid review link." };
  const link = await prisma.videoReviewLink.findUnique({
    where: { id: parsed.data },
    select: { id: true, jobId: true, revokedAt: true },
  });
  if (!link) return { success: false as const, error: "Review link not found." };
  if (link.revokedAt) return { success: true as const };
  await prisma.videoReviewLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
  try {
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "VIDEO_REVIEW_LINK_REVOKED",
        entity: "VideoReviewLink",
        entityId: link.id,
        metadata: { jobId: link.jobId },
      },
    });
  } catch {
    // ignore
  }
  return { success: true as const };
}

export async function resolveVideoReviewCommentAction(input: unknown) {
  const user = await requireAdminAccess("/admin/video-editor");
  const parsed = ResolveCommentSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid comment." };
  const comment = await prisma.videoReviewComment.findUnique({
    where: { id: parsed.data.commentId },
    select: { id: true, linkId: true, link: { select: { jobId: true } } },
  });
  if (!comment) return { success: false as const, error: "Comment not found." };
  await prisma.videoReviewComment.update({
    where: { id: comment.id },
    data: {
      resolvedAt: parsed.data.resolved ? new Date() : null,
      resolvedById: parsed.data.resolved ? user.id : null,
    },
  });
  try {
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "VIDEO_REVIEW_COMMENT_RESOLVED",
        entity: "VideoReviewComment",
        entityId: comment.id,
        metadata: { linkId: comment.linkId, jobId: comment.link.jobId, resolved: parsed.data.resolved },
      },
    });
  } catch {
    // ignore
  }
  return { success: true as const };
}
