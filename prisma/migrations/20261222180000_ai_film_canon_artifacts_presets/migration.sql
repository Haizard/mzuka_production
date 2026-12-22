-- AI film canon system: style/camera presets, prop inventory, artifacts, episode versions, locked refs.

ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "stylePreset" TEXT NOT NULL DEFAULT 'cinematic';
ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "cameraGrammarPreset" TEXT NOT NULL DEFAULT 'stable-cinematic';
ALTER TABLE "AiFilmCharacter" ADD COLUMN IF NOT EXISTS "lockedReferenceAssetId" TEXT;
ALTER TABLE "AiFilmLocation" ADD COLUMN IF NOT EXISTS "lockedReferenceAssetId" TEXT;
ALTER TABLE "AiFilmShot" ADD COLUMN IF NOT EXISTS "propIds" JSONB;
ALTER TABLE "AiImageJob" ADD COLUMN IF NOT EXISTS "propId" TEXT;

CREATE TABLE IF NOT EXISTS "AiFilmProp" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "visualDescription" TEXT NOT NULL,
  "continuityState" JSONB,
  "referenceAssetIds" JSONB,
  "lockedReferenceAssetId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmProp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiFilmProp_projectId_name_key" ON "AiFilmProp"("projectId", "name");
CREATE INDEX IF NOT EXISTS "AiFilmProp_projectId_idx" ON "AiFilmProp"("projectId");
ALTER TABLE "AiFilmProp" DROP CONSTRAINT IF EXISTS "AiFilmProp_projectId_fkey";
ALTER TABLE "AiFilmProp"
  ADD CONSTRAINT "AiFilmProp_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "AiImageJob_filmProjectId_propId_idx" ON "AiImageJob"("filmProjectId", "propId");
ALTER TABLE "AiImageJob" DROP CONSTRAINT IF EXISTS "AiImageJob_propId_fkey";
ALTER TABLE "AiImageJob"
  ADD CONSTRAINT "AiImageJob_propId_fkey"
  FOREIGN KEY ("propId") REFERENCES "AiFilmProp"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AiFilmArtifact" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "episodeId" TEXT,
  "sceneId" TEXT,
  "shotId" TEXT,
  "createdById" TEXT,
  "kind" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "storageKey" TEXT,
  "storageProvider" "MediaStorageProvider",
  "contentType" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiFilmArtifact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AiFilmArtifact_projectId_createdAt_idx" ON "AiFilmArtifact"("projectId", "createdAt");
CREATE INDEX IF NOT EXISTS "AiFilmArtifact_episodeId_kind_idx" ON "AiFilmArtifact"("episodeId", "kind");
CREATE INDEX IF NOT EXISTS "AiFilmArtifact_shotId_kind_idx" ON "AiFilmArtifact"("shotId", "kind");

ALTER TABLE "AiFilmArtifact" DROP CONSTRAINT IF EXISTS "AiFilmArtifact_projectId_fkey";
ALTER TABLE "AiFilmArtifact"
  ADD CONSTRAINT "AiFilmArtifact_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiFilmArtifact" DROP CONSTRAINT IF EXISTS "AiFilmArtifact_episodeId_fkey";
ALTER TABLE "AiFilmArtifact"
  ADD CONSTRAINT "AiFilmArtifact_episodeId_fkey"
  FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiFilmArtifact" DROP CONSTRAINT IF EXISTS "AiFilmArtifact_sceneId_fkey";
ALTER TABLE "AiFilmArtifact"
  ADD CONSTRAINT "AiFilmArtifact_sceneId_fkey"
  FOREIGN KEY ("sceneId") REFERENCES "AiFilmScene"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiFilmArtifact" DROP CONSTRAINT IF EXISTS "AiFilmArtifact_shotId_fkey";
ALTER TABLE "AiFilmArtifact"
  ADD CONSTRAINT "AiFilmArtifact_shotId_fkey"
  FOREIGN KEY ("shotId") REFERENCES "AiFilmShot"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AiFilmEpisodeVersion" (
  "id" TEXT NOT NULL,
  "episodeId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'AI_ASSEMBLY',
  "outputKey" TEXT NOT NULL,
  "outputStorageProvider" "MediaStorageProvider" NOT NULL,
  "note" TEXT,
  "createdById" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiFilmEpisodeVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiFilmEpisodeVersion_episodeId_versionNumber_key" ON "AiFilmEpisodeVersion"("episodeId", "versionNumber");
CREATE INDEX IF NOT EXISTS "AiFilmEpisodeVersion_episodeId_createdAt_idx" ON "AiFilmEpisodeVersion"("episodeId", "createdAt");

ALTER TABLE "AiFilmEpisodeVersion" DROP CONSTRAINT IF EXISTS "AiFilmEpisodeVersion_episodeId_fkey";
ALTER TABLE "AiFilmEpisodeVersion"
  ADD CONSTRAINT "AiFilmEpisodeVersion_episodeId_fkey"
  FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
