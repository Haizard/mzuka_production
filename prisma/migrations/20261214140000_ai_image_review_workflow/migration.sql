DO $$
BEGIN
  CREATE TYPE "AiImageReviewStatus" AS ENUM ('PRIVATE', 'IN_REVIEW', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "AiImageAsset"
  ADD COLUMN IF NOT EXISTS "reviewStatus" "AiImageReviewStatus" NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN IF NOT EXISTS "reviewNote" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedById" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AiImageAsset_reviewedById_fkey') THEN
    ALTER TABLE "AiImageAsset" ADD CONSTRAINT "AiImageAsset_reviewedById_fkey"
      FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "AiImageAsset_reviewStatus_createdAt_idx" ON "AiImageAsset"("reviewStatus", "createdAt");
