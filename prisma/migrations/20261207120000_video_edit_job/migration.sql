-- Video edit job queue (AI video editor)
--
-- This table, its enums and the MediaStorageProvider enum were introduced through
-- `prisma db push` / Supabase MCP, so no migration ever existed for them. The
-- statements below are written to be idempotent: applying this migration to a
-- database that already has the objects (the drifted production database) succeeds
-- without changes, and applying it to a database built from prisma/migrations
-- creates them with the same shape Prisma Client expects.
--
-- Read docs/database-migrations.md before running `prisma migrate deploy`.

-- CreateEnum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MediaStorageProvider') THEN
    CREATE TYPE "MediaStorageProvider" AS ENUM ('S3', 'LOCAL');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'VideoEditJobStatus') THEN
    CREATE TYPE "VideoEditJobStatus" AS ENUM (
      'AWAITING_UPLOAD',
      'QUEUED',
      'PROCESSING',
      'PAUSED',
      'CANCELLED',
      'AWAITING_PLAN_REVIEW',
      'AWAITING_REVIEW',
      'APPROVED',
      'FAILED'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'VideoEditAiProvider') THEN
    CREATE TYPE "VideoEditAiProvider" AS ENUM ('BEDROCK', 'GEMINI');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'VideoEditPlanningMode') THEN
    CREATE TYPE "VideoEditPlanningMode" AS ENUM ('AI', 'MANUAL');
  END IF;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "VideoEditJob" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "sourceAssetIds" JSONB NOT NULL,
  "prompt" TEXT NOT NULL,
  "aiProvider" "VideoEditAiProvider",
  "planningMode" "VideoEditPlanningMode" NOT NULL DEFAULT 'AI',
  "visualUnderstanding" BOOLEAN NOT NULL DEFAULT false,
  "visualProvider" "VideoEditAiProvider",
  "visualAnalysis" JSONB,
  "outputStorageProvider" "MediaStorageProvider" NOT NULL DEFAULT 'S3',
  "status" "VideoEditJobStatus" NOT NULL DEFAULT 'QUEUED',
  "progress" INTEGER NOT NULL DEFAULT 0,
  "plan" JSONB,
  "revisionContext" JSONB,
  "planCheckpoints" JSONB,
  "sourceDurations" JSONB,
  "musicStorageProvider" "MediaStorageProvider",
  "musicKey" TEXT,
  "musicFilename" TEXT,
  "musicMimeType" TEXT,
  "musicSizeBytes" BIGINT,
  "outputKey" TEXT,
  "outputFilename" TEXT,
  "outputMediaAssetId" TEXT,
  "error" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "VideoEditJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VideoEditJob_outputMediaAssetId_key" ON "VideoEditJob"("outputMediaAssetId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VideoEditJob_status_createdAt_idx" ON "VideoEditJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VideoEditJob_galleryId_createdAt_idx" ON "VideoEditJob"("galleryId", "createdAt");

-- AddForeignKey (guarded: the objects may already exist on a drifted database)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VideoEditJob_galleryId_fkey') THEN
    ALTER TABLE "VideoEditJob"
      ADD CONSTRAINT "VideoEditJob_galleryId_fkey"
      FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VideoEditJob_createdById_fkey') THEN
    ALTER TABLE "VideoEditJob"
      ADD CONSTRAINT "VideoEditJob_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VideoEditJob_outputMediaAssetId_fkey') THEN
    ALTER TABLE "VideoEditJob"
      ADD CONSTRAINT "VideoEditJob_outputMediaAssetId_fkey"
      FOREIGN KEY ("outputMediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
