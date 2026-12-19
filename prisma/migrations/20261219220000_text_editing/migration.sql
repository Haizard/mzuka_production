-- Gap 13: text-based editing upgrades (translated caption tracks).
CREATE TABLE "VideoCaptionTranslation" (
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
CREATE UNIQUE INDEX "VideoCaptionTranslation_jobId_language_key" ON "VideoCaptionTranslation"("jobId", "language");
CREATE INDEX "VideoCaptionTranslation_jobId_idx" ON "VideoCaptionTranslation"("jobId");
ALTER TABLE "VideoCaptionTranslation" ADD CONSTRAINT "VideoCaptionTranslation_jobId_fkey"
  FOREIGN KEY ("jobId") REFERENCES "VideoEditJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
