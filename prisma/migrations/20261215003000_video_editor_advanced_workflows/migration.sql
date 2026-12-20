ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_ADVANCED_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_TEMPLATE_CREATED';

ALTER TABLE "VideoEditJob"
  ADD COLUMN "speakerDetection" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "voiceCleanupSuggestions" JSONB,
  ADD COLUMN "advancedSearchIndex" JSONB,
  ADD COLUMN "referenceAssetIds" JSONB,
  ADD COLUMN "motionReferenceAssetIds" JSONB,
  ADD COLUMN "providerCapabilities" JSONB,
  ADD COLUMN "proxyStorageKey" TEXT,
  ADD COLUMN "templateId" TEXT;

ALTER TABLE "VideoGenerationJob"
  ADD COLUMN "transformation" TEXT,
  ADD COLUMN "referenceAssetIds" JSONB,
  ADD COLUMN "motionReferenceAssetIds" JSONB;

CREATE TABLE "VideoEditorTemplate" (
  "id" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "settings" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VideoEditorTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoEditorTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "VideoEditorTemplate_createdById_updatedAt_idx" ON "VideoEditorTemplate"("createdById", "updatedAt");
