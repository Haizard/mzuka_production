-- Add location reference support for AI film image jobs.
ALTER TABLE "AiImageJob" ADD COLUMN "locationId" TEXT;

ALTER TABLE "AiImageJob"
  ADD CONSTRAINT "AiImageJob_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "AiFilmLocation"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "AiImageJob_filmProjectId_locationId_idx" ON "AiImageJob"("filmProjectId", "locationId");
