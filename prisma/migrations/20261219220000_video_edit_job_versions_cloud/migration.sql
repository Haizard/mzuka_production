-- Add persisted plan versions and cloud project snapshot to edit jobs.
ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "planVersions" JSONB;
ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "cloudSync" JSONB;
ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "voiceCloneKey" TEXT;
