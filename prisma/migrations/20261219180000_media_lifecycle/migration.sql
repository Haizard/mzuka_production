-- Gap 11: media lifecycle (content hash, archive, relink, cleanup).
ALTER TABLE "MediaAsset" ADD COLUMN "contentHash" TEXT;
ALTER TABLE "MediaAsset" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "MediaAsset" ADD COLUMN "replacedByAssetId" TEXT;

CREATE INDEX "MediaAsset_contentHash_idx" ON "MediaAsset"("contentHash");
CREATE INDEX "MediaAsset_galleryId_createdAt_idx" ON "MediaAsset"("galleryId", "createdAt");

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'MEDIA_CONTENT_HASH_RECORDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'MEDIA_DUPLICATE_DETECTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'MEDIA_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'MEDIA_RELINKED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'STORAGE_CLEANUP_RUN';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'STORAGE_ORPHAN_DELETED';
