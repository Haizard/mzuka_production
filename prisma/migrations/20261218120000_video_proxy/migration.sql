-- Proxy copies of source videos for smooth editing (docs/editor-production-gaps.md Gap 1).
-- Idempotent: safe to apply on a database that already has the table.
DO $$ BEGIN
    CREATE TYPE "MediaProxyStatus" AS ENUM ('QUEUED', 'RUNNING', 'READY', 'FAILED', 'STALE');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "MediaProxy" (
    "id" TEXT NOT NULL,
    "mediaAssetId" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "storageProvider" "MediaStorageProvider" NOT NULL DEFAULT 'S3',
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'video/mp4',
    "sizeBytes" BIGINT,
    "width" INTEGER,
    "height" INTEGER,
    "frameRate" DOUBLE PRECISION,
    "videoCodec" TEXT,
    "bitrateKbps" INTEGER,
    "sourceFingerprint" TEXT NOT NULL,
    "status" "MediaProxyStatus" NOT NULL DEFAULT 'QUEUED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MediaProxy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MediaProxy_mediaAssetId_profile_key" ON "MediaProxy"("mediaAssetId", "profile");
CREATE INDEX IF NOT EXISTS "MediaProxy_status_createdAt_idx" ON "MediaProxy"("status", "createdAt");

DO $$ BEGIN
    ALTER TABLE "MediaProxy" ADD CONSTRAINT "MediaProxy_mediaAssetId_fkey"
        FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
