-- Gap 10: platform export presets and delivery packages.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EXPORT_QUEUED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_DELIVERY_PACKAGE_BUILT';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_DELIVERY_PACKAGE_BLOCKED';

CREATE TYPE "VideoDeliveryPackageStatus" AS ENUM ('READY', 'BLOCKED');

CREATE TABLE "VideoDeliveryPackage" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "presetId" TEXT NOT NULL,
    "status" "VideoDeliveryPackageStatus" NOT NULL,
    "manifest" JSONB,
    "qc" JSONB,
    "files" JSONB,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoDeliveryPackage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VideoDeliveryPackage_jobId_key" ON "VideoDeliveryPackage"("jobId");

ALTER TABLE "VideoDeliveryPackage" ADD CONSTRAINT "VideoDeliveryPackage_jobId_fkey"
  FOREIGN KEY ("jobId") REFERENCES "VideoEditJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
