-- Gap 13: text-based editing upgrades (translated caption tracks).
CREATE TABLE IF NOT EXISTS "VideoCaptionTranslation" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "cues" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoCaptionTranslation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "VideoCaptionTranslation_jobId_language_key" ON "VideoCaptionTranslation"("jobId", "language");
CREATE INDEX IF NOT EXISTS "VideoCaptionTranslation_jobId_idx" ON "VideoCaptionTranslation"("jobId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VideoCaptionTranslation_jobId_fkey') THEN
    ALTER TABLE "VideoCaptionTranslation" ADD CONSTRAINT "VideoCaptionTranslation_jobId_fkey"
      FOREIGN KEY ("jobId") REFERENCES "VideoEditJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
