-- Add location reference support for AI film image jobs.
ALTER TABLE "AiImageJob" ADD COLUMN IF NOT EXISTS "locationId" TEXT;

ALTER TABLE "AiImageJob" DROP CONSTRAINT IF EXISTS "AiImageJob_locationId_fkey";
ALTER TABLE "AiImageJob"
  ADD CONSTRAINT "AiImageJob_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "AiFilmLocation"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "AiImageJob_filmProjectId_locationId_idx" ON "AiImageJob"("filmProjectId", "locationId");