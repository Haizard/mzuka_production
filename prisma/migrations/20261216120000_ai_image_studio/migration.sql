DO $$ BEGIN
  CREATE TYPE "AiImageJobStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AiImageJobMode" AS ENUM ('GENERATE', 'EDIT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "AiImageJob" (
  "id" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "mode" "AiImageJobMode" NOT NULL DEFAULT 'GENERATE',
  "status" "AiImageJobStatus" NOT NULL DEFAULT 'QUEUED',
  "prompt" TEXT NOT NULL,
  "modelId" TEXT NOT NULL,
  "sourceMediaAssetId" TEXT,
  "sourceAiImageAssetId" TEXT,
  "filmProjectId" TEXT,
  "characterId" TEXT,
  "error" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiImageJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AiImageAsset" (
  "id" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "prompt" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiImageAsset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiImageAsset_jobId_key" ON "AiImageAsset"("jobId");
CREATE INDEX IF NOT EXISTS "AiImageJob_status_createdAt_idx" ON "AiImageJob"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "AiImageJob_createdById_createdAt_idx" ON "AiImageJob"("createdById", "createdAt");
CREATE INDEX IF NOT EXISTS "AiImageJob_filmProjectId_characterId_idx" ON "AiImageJob"("filmProjectId", "characterId");
CREATE INDEX IF NOT EXISTS "AiImageAsset_createdById_createdAt_idx" ON "AiImageAsset"("createdById", "createdAt");

DO $$ BEGIN ALTER TABLE "AiImageJob" ADD CONSTRAINT "AiImageJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AiImageJob" ADD CONSTRAINT "AiImageJob_sourceMediaAssetId_fkey" FOREIGN KEY ("sourceMediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AiImageJob" ADD CONSTRAINT "AiImageJob_sourceAiImageAssetId_fkey" FOREIGN KEY ("sourceAiImageAssetId") REFERENCES "AiImageAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AiImageJob" ADD CONSTRAINT "AiImageJob_filmProjectId_fkey" FOREIGN KEY ("filmProjectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AiImageJob" ADD CONSTRAINT "AiImageJob_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "AiFilmCharacter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AiImageAsset" ADD CONSTRAINT "AiImageAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "AiImageAsset" ADD CONSTRAINT "AiImageAsset_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "AiImageJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
