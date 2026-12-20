-- Advanced camera profiles (docs/camera-profile-spec.md).
-- Idempotent: safe to apply on a database that already has the table.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_CAMERA_PROFILE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_CAMERA_PROFILE_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIDEO_EDITOR_CAMERA_PROFILE_DELETED';

CREATE TABLE IF NOT EXISTS "CameraProfile" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isBuiltIn" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "definition" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CameraProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CameraProfile_slug_key" ON "CameraProfile"("slug");
CREATE INDEX IF NOT EXISTS "CameraProfile_isBuiltIn_isActive_idx" ON "CameraProfile"("isBuiltIn", "isActive");
