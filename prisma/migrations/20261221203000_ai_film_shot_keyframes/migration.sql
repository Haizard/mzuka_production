-- Add shot keyframe support for AI film image-conditioned generation.
ALTER TABLE "AiFilmShot" ADD COLUMN IF NOT EXISTS "keyframeAssetId" TEXT;
ALTER TABLE "AiImageJob" ADD COLUMN IF NOT EXISTS "shotId" TEXT;

ALTER TABLE "AiImageJob" DROP CONSTRAINT IF EXISTS "AiImageJob_shotId_fkey";
ALTER TABLE "AiImageJob"
  ADD CONSTRAINT "AiImageJob_shotId_fkey"
  FOREIGN KEY ("shotId") REFERENCES "AiFilmShot"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "AiImageJob_filmProjectId_shotId_idx" ON "AiImageJob"("filmProjectId", "shotId");