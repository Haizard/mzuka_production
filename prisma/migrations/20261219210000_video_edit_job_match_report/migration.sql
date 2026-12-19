-- Add a stored colour match report to the edit job.
ALTER TABLE "VideoEditJob" ADD COLUMN IF NOT EXISTS "matchReport" JSONB;
