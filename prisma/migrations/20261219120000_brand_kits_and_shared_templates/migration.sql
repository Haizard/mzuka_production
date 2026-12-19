-- Gap 8: brand kits and shared templates. Existing preset/template rows become private.
CREATE TYPE "BrandKitAssetKind" AS ENUM ('LOGO', 'FONT', 'LOWER_THIRD', 'CARD');

CREATE TABLE "BrandKit" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "clientId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "tokens" JSONB NOT NULL,
    "lockedFields" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BrandKit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BrandKitAsset" (
    "id" TEXT NOT NULL,
    "brandKitId" TEXT NOT NULL,
    "kind" "BrandKitAssetKind" NOT NULL,
    "name" TEXT NOT NULL,
    "storageProvider" "MediaStorageProvider" NOT NULL DEFAULT 'S3',
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BrandKitAsset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BrandKit_isActive_idx" ON "BrandKit"("isActive");
CREATE INDEX "BrandKit_clientId_idx" ON "BrandKit"("clientId");
CREATE INDEX "BrandKitAsset_brandKitId_kind_idx" ON "BrandKitAsset"("brandKitId", "kind");
ALTER TABLE "BrandKitAsset" ADD CONSTRAINT "BrandKitAsset_brandKitId_fkey"
  FOREIGN KEY ("brandKitId") REFERENCES "BrandKit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VideoEditorPreset"
  ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'private',
  ADD COLUMN "clientId" TEXT,
  ADD COLUMN "brandKitId" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
CREATE INDEX "VideoEditorPreset_scope_idx" ON "VideoEditorPreset"("scope");

ALTER TABLE "VideoEditorTemplate"
  ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'private',
  ADD COLUMN "clientId" TEXT,
  ADD COLUMN "brandKitId" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
CREATE INDEX "VideoEditorTemplate_scope_idx" ON "VideoEditorTemplate"("scope");

-- Gap 7: per-job multicam audio sync report.
ALTER TABLE "VideoEditJob" ADD COLUMN "syncReport" JSONB;

-- Gap 8 audit actions.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_BRAND_KIT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_BRAND_KIT_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_BRAND_KIT_DELETED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_BRAND_KIT_ASSET_ADDED';
