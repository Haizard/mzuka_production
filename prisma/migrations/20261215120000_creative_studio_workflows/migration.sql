DO $$ BEGIN
  CREATE TYPE "LongFormProjectStatus" AS ENUM ('INDEXING', 'EDITING', 'ASSEMBLING', 'DELIVERY_REVIEW', 'COMPLETE', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LongFormSectionStatus" AS ENUM ('READY', 'EDITING', 'REVIEW', 'APPROVED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LongFormUploadStatus" AS ENUM ('UPLOADING', 'COMPLETE', 'FAILED', 'ABORTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SocialCampaignStatus" AS ENUM ('PLANNING', 'GENERATING', 'RENDERING', 'READY_FOR_REVIEW', 'COMPLETE', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "sourceWindowStartSeconds" DOUBLE PRECISION;
ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "sourceWindowEndSeconds" DOUBLE PRECISION;
ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "socialCampaignId" TEXT;

CREATE TABLE IF NOT EXISTS "LongFormEditProject" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "sourceAssetId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" "LongFormProjectStatus" NOT NULL DEFAULT 'INDEXING',
  "durationSeconds" DOUBLE PRECISION,
  "sceneIndex" JSONB NOT NULL DEFAULT '[]',
  "transcript" JSONB,
  "continuityNotes" TEXT,
  "masterOutputKey" TEXT,
  "deliveryManifest" JSONB,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LongFormEditProject_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LongFormEditSection" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "sectionNumber" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "synopsis" TEXT,
  "startSeconds" DOUBLE PRECISION NOT NULL,
  "endSeconds" DOUBLE PRECISION NOT NULL,
  "handleStartSeconds" DOUBLE PRECISION NOT NULL,
  "handleEndSeconds" DOUBLE PRECISION NOT NULL,
  "continuityIn" TEXT,
  "continuityOut" TEXT,
  "designerPrompt" TEXT,
  "editJobId" TEXT,
  "outputMediaAssetId" TEXT,
  "status" "LongFormSectionStatus" NOT NULL DEFAULT 'READY',
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LongFormEditSection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SocialVideoCampaign" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "brief" TEXT NOT NULL,
  "audience" TEXT,
  "callToAction" TEXT,
  "brandColors" JSONB NOT NULL DEFAULT '[]',
  "logoAssetId" TEXT,
  "targetPlatforms" JSONB NOT NULL DEFAULT '[]',
  "targetDurationSeconds" INTEGER NOT NULL DEFAULT 30,
  "approvalRequired" BOOLEAN NOT NULL DEFAULT false,
  "status" "SocialCampaignStatus" NOT NULL DEFAULT 'PLANNING',
  "creativePackage" JSONB,
  "videoGenerationJobIds" JSONB NOT NULL DEFAULT '[]',
  "videoEditJobIds" JSONB NOT NULL DEFAULT '[]',
  "voiceoverStorageProvider" "MediaStorageProvider",
  "voiceoverKey" TEXT,
  "voiceoverFilename" TEXT,
  "voiceoverMimeType" TEXT,
  "voiceoverSizeBytes" BIGINT,
  "backgroundMusicStorageProvider" "MediaStorageProvider",
  "backgroundMusicKey" TEXT,
  "backgroundMusicFilename" TEXT,
  "backgroundMusicMimeType" TEXT,
  "backgroundMusicSizeBytes" BIGINT,
  "outputManifest" JSONB,
  "qualityReport" JSONB,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SocialVideoCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LongFormUpload" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "storageProvider" "MediaStorageProvider" NOT NULL,
  "storageKey" TEXT NOT NULL,
  "multipartUploadId" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" BIGINT NOT NULL,
  "partSize" INTEGER NOT NULL,
  "status" "LongFormUploadStatus" NOT NULL DEFAULT 'UPLOADING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "mediaAssetId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LongFormUpload_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LongFormEditSection_projectId_sectionNumber_key" ON "LongFormEditSection"("projectId", "sectionNumber");
CREATE INDEX IF NOT EXISTS "LongFormEditProject_createdById_updatedAt_idx" ON "LongFormEditProject"("createdById", "updatedAt");
CREATE INDEX IF NOT EXISTS "LongFormEditProject_galleryId_updatedAt_idx" ON "LongFormEditProject"("galleryId", "updatedAt");
CREATE INDEX IF NOT EXISTS "LongFormEditSection_projectId_status_sectionNumber_idx" ON "LongFormEditSection"("projectId", "status", "sectionNumber");
CREATE INDEX IF NOT EXISTS "SocialVideoCampaign_createdById_updatedAt_idx" ON "SocialVideoCampaign"("createdById", "updatedAt");
CREATE INDEX IF NOT EXISTS "SocialVideoCampaign_galleryId_status_updatedAt_idx" ON "SocialVideoCampaign"("galleryId", "status", "updatedAt");
CREATE INDEX IF NOT EXISTS "LongFormUpload_createdById_status_expiresAt_idx" ON "LongFormUpload"("createdById", "status", "expiresAt");
CREATE INDEX IF NOT EXISTS "LongFormUpload_galleryId_createdAt_idx" ON "LongFormUpload"("galleryId", "createdAt");

DO $$ BEGIN ALTER TABLE "LongFormEditProject" ADD CONSTRAINT "LongFormEditProject_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormEditProject" ADD CONSTRAINT "LongFormEditProject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormEditProject" ADD CONSTRAINT "LongFormEditProject_sourceAssetId_fkey" FOREIGN KEY ("sourceAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormEditSection" ADD CONSTRAINT "LongFormEditSection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "LongFormEditProject"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormEditSection" ADD CONSTRAINT "LongFormEditSection_editJobId_fkey" FOREIGN KEY ("editJobId") REFERENCES "VideoEditJob"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormEditSection" ADD CONSTRAINT "LongFormEditSection_outputMediaAssetId_fkey" FOREIGN KEY ("outputMediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "SocialVideoCampaign" ADD CONSTRAINT "SocialVideoCampaign_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "SocialVideoCampaign" ADD CONSTRAINT "SocialVideoCampaign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormUpload" ADD CONSTRAINT "LongFormUpload_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "LongFormUpload" ADD CONSTRAINT "LongFormUpload_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
