"use server";

import { prisma } from "@/lib/db";
import {
  ReviewApprovalInputSchema,
  ReviewCommentInputSchema,
  ReviewUnlockSchema,
  getReviewStateMessage,
} from "@/lib/video-review";
import { verifyReviewPasscode } from "@/lib/video-review-crypto";
import {
  computeVideoEditOutputSha256,
  grantReviewAccess,
  hasReviewAccess,
  loadReviewLink,
} from "@/lib/video-review-server";

/**
 * Gap 9 — public review page actions. Each action re-checks the token, link
 * state, passcode cookie and permission flag. Comments are untrusted text.
 */

export async function unlockReviewAction(input: unknown) {
  const parsed = ReviewUnlockSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Enter the passcode." };
  const loaded = await loadReviewLink(parsed.data.token);
  if (!loaded) return { success: false as const, error: "This review link was not found." };
  if (loaded.state !== "active") return { success: false as const, error: getReviewStateMessage(loaded.state) };
  if (!loaded.link.passcodeHash) return { success: true as const };
  if (!verifyReviewPasscode(parsed.data.passcode, loaded.link.passcodeHash)) {
    return { success: false as const, error: "That passcode is not correct." };
  }
  const granted = await grantReviewAccess({
    id: loaded.link.id,
    passcodeHash: loaded.link.passcodeHash,
    expiresAt: loaded.link.expiresAt,
  });
  if (!granted) {
    return { success: false as const, error: "Review passcodes are not configured on the server yet." };
  }
  return { success: true as const };
}

export async function addReviewCommentAction(input: unknown) {
  const parsed = ReviewCommentInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Write a comment first." };
  }
  const loaded = await loadReviewLink(parsed.data.token);
  if (!loaded) return { success: false as const, error: "This review link was not found." };
  if (loaded.state !== "active") return { success: false as const, error: getReviewStateMessage(loaded.state) };
  if (!loaded.link.allowComments) return { success: false as const, error: "Comments are closed on this link." };
  if (!(await hasReviewAccess(loaded.link))) {
    return { success: false as const, error: "Unlock the link with its passcode first." };
  }
  const parentId = parsed.data.parentId ?? null;
  if (parentId && !loaded.link.comments.some((comment) => comment.id === parentId)) {
    return { success: false as const, error: "The comment you replied to was not found." };
  }

  const comment = await prisma.videoReviewComment.create({
    data: {
      linkId: loaded.link.id,
      timeSeconds: parsed.data.timeSeconds ?? null,
      body: parsed.data.body,
      authorName: parsed.data.authorName,
      isStaff: false,
      parentId,
    },
  });
  try {
    await prisma.auditLog.create({
      data: {
        action: "VIDEO_REVIEW_COMMENT_ADDED",
        entity: "VideoReviewLink",
        entityId: loaded.link.id,
        metadata: {
          jobId: loaded.job.id,
          commentId: comment.id,
          timeSeconds: comment.timeSeconds,
          isReply: Boolean(parentId),
        },
      },
    });
  } catch {
    // A failed audit write must not lose the comment.
  }
  return { success: true as const, commentId: comment.id };
}

export async function approveReviewAction(input: unknown) {
  const parsed = ReviewApprovalInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Type your name to approve." };
  }
  const loaded = await loadReviewLink(parsed.data.token);
  if (!loaded) return { success: false as const, error: "This review link was not found." };
  if (loaded.state !== "active") return { success: false as const, error: getReviewStateMessage(loaded.state) };
  if (!loaded.link.allowApprove) return { success: false as const, error: "Approval is not enabled on this link." };
  if (!(await hasReviewAccess(loaded.link))) {
    return { success: false as const, error: "Unlock the link with its passcode first." };
  }

  const outputSha256 = loaded.link.outputSha256
    ?? loaded.job.outputSha256
    ?? await computeVideoEditOutputSha256({
      id: loaded.job.id,
      outputKey: loaded.job.outputKey,
      outputStorageProvider: loaded.job.outputStorageProvider,
      outputSha256: loaded.job.outputSha256,
    });
  if (!outputSha256) {
    return { success: false as const, error: "The video is not ready for approval." };
  }

  const existing = loaded.link.approvals.find((approval) => approval.outputSha256 === outputSha256);
  if (existing) {
    return { success: true as const, approvalId: existing.id, alreadyApproved: true };
  }

  const approval = await prisma.videoReviewApproval.create({
    data: {
      linkId: loaded.link.id,
      jobId: loaded.job.id,
      outputSha256,
      approvedByName: parsed.data.approvedByName,
      note: parsed.data.note?.trim() || null,
    },
  });
  try {
    await prisma.auditLog.create({
      data: {
        action: "VIDEO_REVIEW_APPROVED",
        entity: "VideoReviewLink",
        entityId: loaded.link.id,
        metadata: { jobId: loaded.job.id, approvalId: approval.id, outputSha256 },
      },
    });
  } catch {
    // Approval is already stored; audit failure is non-fatal.
  }
  return { success: true as const, approvalId: approval.id, alreadyApproved: false };
}
