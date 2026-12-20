DO $$ BEGIN
  CREATE TYPE "VideoGenerationStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "VideoGenerationJob" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "videoEditJobId" TEXT,
  "prompt" TEXT NOT NULL,
  "durationSeconds" INTEGER NOT NULL DEFAULT 6,
  "aspectRatio" TEXT NOT NULL DEFAULT '16:9',
  "resolution" TEXT NOT NULL DEFAULT '720p',
  "status" "VideoGenerationStatus" NOT NULL DEFAULT 'QUEUED',
  "progress" INTEGER NOT NULL DEFAULT 0,
  "interactionId" TEXT,
  "outputKey" TEXT,
  "outputMediaAssetId" TEXT,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VideoGenerationJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoGenerationJob_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VideoGenerationJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VideoGenerationJob_videoEditJobId_fkey" FOREIGN KEY ("videoEditJobId") REFERENCES "VideoEditJob"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "VideoGenerationJob_outputMediaAssetId_fkey" FOREIGN KEY ("outputMediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "VideoGenerationJob_outputMediaAssetId_key" ON "VideoGenerationJob"("outputMediaAssetId");
CREATE INDEX IF NOT EXISTS "VideoGenerationJob_status_createdAt_idx" ON "VideoGenerationJob"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoGenerationJob_galleryId_createdAt_idx" ON "VideoGenerationJob"("galleryId", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoGenerationJob_videoEditJobId_idx" ON "VideoGenerationJob"("videoEditJobId");
