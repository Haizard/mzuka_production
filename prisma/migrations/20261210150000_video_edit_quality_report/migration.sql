-- Persist the worker's post-render technical quality checks for admin review.
ALTER TABLE "VideoEditJob"
ADD COLUMN IF NOT EXISTS "qualityReport" JSONB;
