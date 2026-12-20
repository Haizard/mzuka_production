-- Gap 9: client review links, time-stamped comments and version approvals.
ALTER TABLE "VideoEditJob" ADD COLUMN "outputSha256" TEXT;

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_REVIEW_LINK_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_REVIEW_LINK_REVOKED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_REVIEW_COMMENT_ADDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_REVIEW_COMMENT_RESOLVED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_REVIEW_VIEWED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_REVIEW_APPROVED';

CREATE TABLE "VideoReviewLink" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT,
    "allowDownload" BOOLEAN NOT NULL DEFAULT false,
    "allowComments" BOOLEAN NOT NULL DEFAULT true,
    "allowApprove" BOOLEAN NOT NULL DEFAULT true,
    "passcodeHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxViews" INTEGER,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMP(3),
    "outputSha256" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoReviewLink_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VideoReviewComment" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "timeSeconds" DOUBLE PRECISION,
    "body" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "isStaff" BOOLEAN NOT NULL DEFAULT false,
    "parentId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoReviewComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VideoReviewApproval" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "outputSha256" TEXT NOT NULL,
    "approvedByName" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    CONSTRAINT "VideoReviewApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VideoReviewLink_tokenHash_key" ON "VideoReviewLink"("tokenHash");
CREATE INDEX "VideoReviewLink_jobId_idx" ON "VideoReviewLink"("jobId");
CREATE INDEX "VideoReviewComment_linkId_createdAt_idx" ON "VideoReviewComment"("linkId", "createdAt");
CREATE INDEX "VideoReviewApproval_linkId_approvedAt_idx" ON "VideoReviewApproval"("linkId", "approvedAt");
CREATE INDEX "VideoReviewApproval_jobId_idx" ON "VideoReviewApproval"("jobId");

ALTER TABLE "VideoReviewLink" ADD CONSTRAINT "VideoReviewLink_jobId_fkey"
  FOREIGN KEY ("jobId") REFERENCES "VideoEditJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VideoReviewComment" ADD CONSTRAINT "VideoReviewComment_linkId_fkey"
  FOREIGN KEY ("linkId") REFERENCES "VideoReviewLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VideoReviewApproval" ADD CONSTRAINT "VideoReviewApproval_linkId_fkey"
  FOREIGN KEY ("linkId") REFERENCES "VideoReviewLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
