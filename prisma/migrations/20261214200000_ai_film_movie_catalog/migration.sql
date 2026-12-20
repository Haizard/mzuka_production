DO $$
BEGIN
  CREATE TYPE "AiFilmPublicStatus" AS ENUM ('PRIVATE', 'UPCOMING', 'PUBLISHED', 'ARCHIVED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "AiFilmEpisodePublicStatus" AS ENUM ('PRIVATE', 'UPCOMING', 'PUBLISHED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "AiFilmProject"
  ADD COLUMN IF NOT EXISTS "publicSlug" TEXT,
  ADD COLUMN IF NOT EXISTS "publicStatus" "AiFilmPublicStatus" NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN IF NOT EXISTS "publicSynopsis" TEXT,
  ADD COLUMN IF NOT EXISTS "publicPublishedAt" TIMESTAMP(3);

ALTER TABLE "AiFilmEpisode"
  ADD COLUMN IF NOT EXISTS "publicStatus" "AiFilmEpisodePublicStatus" NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN IF NOT EXISTS "publicReleaseAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "publicDownloadEnabled" BOOLEAN NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS "AiFilmProject_publicSlug_key" ON "AiFilmProject"("publicSlug");
CREATE INDEX IF NOT EXISTS "AiFilmProject_publicStatus_updatedAt_idx" ON "AiFilmProject"("publicStatus", "updatedAt");
CREATE INDEX IF NOT EXISTS "AiFilmEpisode_publicStatus_publicReleaseAt_idx" ON "AiFilmEpisode"("publicStatus", "publicReleaseAt");
