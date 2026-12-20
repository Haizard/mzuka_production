-- Gap 14: delivery protection (watermark tracking).
CREATE TABLE IF NOT EXISTS "VideoDelivery" (
    "id" TEXT NOT NULL,
    "galleryAssetId" TEXT,
    "clientId" TEXT,
    "jobId" TEXT,
    "outputSha256" TEXT NOT NULL,
    "watermarkCode" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "lastDownloadAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "revokedReason" TEXT,
    CONSTRAINT "VideoDelivery_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "VideoDelivery_watermarkCode_idx" ON "VideoDelivery"("watermarkCode");
CREATE INDEX IF NOT EXISTS "VideoDelivery_jobId_idx" ON "VideoDelivery"("jobId");
CREATE INDEX IF NOT EXISTS "VideoDelivery_galleryAssetId_idx" ON "VideoDelivery"("galleryAssetId");
