ALTER TYPE "AiFilmEpisodeStatus" ADD VALUE 'SOUND_EDIT';
ALTER TYPE "AiFilmEpisodeStatus" ADD VALUE 'SUBTITLE_EDIT';
ALTER TYPE "AiFilmEpisodeStatus" ADD VALUE 'DELIVERY_REVIEW';
ALTER TYPE "AiFilmProductionTask" ADD VALUE 'FINISH_EPISODE_AUDIO';
ALTER TYPE "AiFilmProductionTask" ADD VALUE 'GENERATE_EPISODE_SUBTITLES';
ALTER TYPE "AiFilmProductionTask" ADD VALUE 'PREPARE_EPISODE_DELIVERY';

ALTER TABLE "AiFilmEpisode"
  ADD COLUMN "rawOutputKey" TEXT,
  ADD COLUMN "rawOutputStorageProvider" "MediaStorageProvider",
  ADD COLUMN "audioFinishedAt" TIMESTAMP(3),
  ADD COLUMN "audioMixReport" JSONB,
  ADD COLUMN "audioSettings" JSONB,
  ADD COLUMN "subtitleSrtKey" TEXT,
  ADD COLUMN "subtitleVttKey" TEXT,
  ADD COLUMN "subtitleStorageProvider" "MediaStorageProvider",
  ADD COLUMN "subtitleLanguage" TEXT,
  ADD COLUMN "subtitleCues" JSONB,
  ADD COLUMN "subtitlesReviewedAt" TIMESTAMP(3),
  ADD COLUMN "deliveryOutputKey" TEXT,
  ADD COLUMN "deliveryStorageProvider" "MediaStorageProvider",
  ADD COLUMN "deliveryManifest" JSONB,
  ADD COLUMN "deliveryReadyAt" TIMESTAMP(3);

CREATE TABLE "AiFilmSoundtrack" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "storageProvider" "MediaStorageProvider" NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" BIGINT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmSoundtrack_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmSoundtrack_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmSoundtrack_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AiFilmSoundtrack_projectId_createdAt_idx" ON "AiFilmSoundtrack"("projectId", "createdAt");
