-- Add location reference support for AI film image jobs.
ALTER TABLE "AiImageJob" ADD COLUMN IF NOT EXISTS "locationId" TEXT;

DO 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'AiImageJob_locationId_fkey'
  ) THEN
    ALTER TABLE "AiImageJob"
      ADD CONSTRAINT "AiImageJob_locationId_fkey"
      FOREIGN KEY ("locationId") REFERENCES "AiFilmLocation"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END ;

CREATE INDEX IF NOT EXISTS "AiImageJob_filmProjectId_locationId_idx" ON "AiImageJob"("filmProjectId", "locationId");