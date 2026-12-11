CREATE TYPE "AiFilmProjectStatus" AS ENUM ('DEVELOPMENT', 'PLANNING', 'IN_PRODUCTION', 'POST_PRODUCTION', 'COMPLETE', 'ARCHIVED');
CREATE TYPE "AiFilmEpisodeStatus" AS ENUM ('OUTLINE', 'READY', 'IN_PRODUCTION', 'REVIEW', 'APPROVED', 'FAILED');
CREATE TYPE "AiFilmShotStatus" AS ENUM ('PLANNED', 'QUEUED', 'GENERATING', 'REVIEW', 'APPROVED', 'FAILED');
CREATE TYPE "AiFilmProductionTask" AS ENUM ('STORY_BIBLE', 'EPISODE_BREAKDOWN', 'CHARACTER_REFERENCE', 'LOCATION_REFERENCE', 'STORYBOARD_FRAME', 'SHOT_VIDEO', 'ASSEMBLE_EPISODE', 'ASSEMBLE_FILM');
CREATE TYPE "AiFilmProductionJobStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');

CREATE TABLE "AiFilmProject" (
  "id" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "premise" TEXT NOT NULL,
  "genre" TEXT,
  "creativeBrief" TEXT NOT NULL,
  "targetRuntimeMinutes" INTEGER NOT NULL DEFAULT 120,
  "episodeTargetMinutes" INTEGER NOT NULL DEFAULT 10,
  "status" "AiFilmProjectStatus" NOT NULL DEFAULT 'DEVELOPMENT',
  "storyBible" JSONB,
  "episodeOutline" JSONB,
  "continuityLedger" JSONB,
  "finalOutputKey" TEXT,
  "finalOutputStorageProvider" "MediaStorageProvider",
  "approvedStoryAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmProject_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmProject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AiFilmProject_createdById_createdAt_idx" ON "AiFilmProject"("createdById", "createdAt");
CREATE INDEX "AiFilmProject_status_updatedAt_idx" ON "AiFilmProject"("status", "updatedAt");

CREATE TABLE "AiFilmEpisode" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "episodeNumber" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "synopsis" TEXT NOT NULL,
  "targetRuntimeSeconds" INTEGER NOT NULL DEFAULT 600,
  "screenplay" TEXT,
  "continuityStart" JSONB,
  "continuityEnd" JSONB,
  "status" "AiFilmEpisodeStatus" NOT NULL DEFAULT 'OUTLINE',
  "approvedAt" TIMESTAMP(3),
  "outputKey" TEXT,
  "outputStorageProvider" "MediaStorageProvider",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmEpisode_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmEpisode_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiFilmEpisode_projectId_episodeNumber_key" ON "AiFilmEpisode"("projectId", "episodeNumber");
CREATE INDEX "AiFilmEpisode_projectId_status_idx" ON "AiFilmEpisode"("projectId", "status");

CREATE TABLE "AiFilmCharacter" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "role" TEXT,
  "storyDescription" TEXT NOT NULL,
  "visualDescription" TEXT NOT NULL,
  "voiceDescription" TEXT,
  "arc" JSONB,
  "continuityState" JSONB,
  "referenceAssetIds" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmCharacter_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmCharacter_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiFilmCharacter_projectId_name_key" ON "AiFilmCharacter"("projectId", "name");
CREATE INDEX "AiFilmCharacter_projectId_idx" ON "AiFilmCharacter"("projectId");

CREATE TABLE "AiFilmLocation" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "visualDescription" TEXT NOT NULL,
  "continuityState" JSONB,
  "referenceAssetIds" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmLocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmLocation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiFilmLocation_projectId_name_key" ON "AiFilmLocation"("projectId", "name");
CREATE INDEX "AiFilmLocation_projectId_idx" ON "AiFilmLocation"("projectId");

CREATE TABLE "AiFilmScene" (
  "id" TEXT NOT NULL,
  "episodeId" TEXT NOT NULL,
  "sceneNumber" INTEGER NOT NULL,
  "targetDurationSeconds" INTEGER NOT NULL DEFAULT 90,
  "heading" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "screenplay" TEXT,
  "continuityIn" JSONB,
  "continuityOut" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmScene_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmScene_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiFilmScene_episodeId_sceneNumber_key" ON "AiFilmScene"("episodeId", "sceneNumber");
CREATE INDEX "AiFilmScene_episodeId_idx" ON "AiFilmScene"("episodeId");

CREATE TABLE "AiFilmShot" (
  "id" TEXT NOT NULL,
  "sceneId" TEXT NOT NULL,
  "shotNumber" INTEGER NOT NULL,
  "durationSeconds" INTEGER NOT NULL DEFAULT 8,
  "prompt" TEXT NOT NULL,
  "cameraDirection" TEXT,
  "action" TEXT,
  "dialogue" TEXT,
  "characterIds" JSONB,
  "referenceAssetIds" JSONB,
  "continuityIn" JSONB,
  "continuityOut" JSONB,
  "status" "AiFilmShotStatus" NOT NULL DEFAULT 'PLANNED',
  "selectedOutputKey" TEXT,
  "selectedOutputStorageProvider" "MediaStorageProvider",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmShot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmShot_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "AiFilmScene"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiFilmShot_sceneId_shotNumber_key" ON "AiFilmShot"("sceneId", "shotNumber");
CREATE INDEX "AiFilmShot_sceneId_status_idx" ON "AiFilmShot"("sceneId", "status");

CREATE TABLE "AiFilmProductionJob" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "episodeId" TEXT,
  "shotId" TEXT,
  "createdById" TEXT NOT NULL,
  "task" "AiFilmProductionTask" NOT NULL,
  "status" "AiFilmProductionJobStatus" NOT NULL DEFAULT 'QUEUED',
  "priority" INTEGER NOT NULL DEFAULT 0,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "provider" TEXT,
  "modelId" TEXT,
  "providerJobId" TEXT,
  "request" JSONB,
  "result" JSONB,
  "outputKey" TEXT,
  "outputStorageProvider" "MediaStorageProvider",
  "estimatedCostUsd" DECIMAL(10,4),
  "actualCostUsd" DECIMAL(10,4),
  "error" TEXT,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmProductionJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmProductionJob_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmProductionJob_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmProductionJob_shotId_fkey" FOREIGN KEY ("shotId") REFERENCES "AiFilmShot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmProductionJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AiFilmProductionJob_status_priority_createdAt_idx" ON "AiFilmProductionJob"("status", "priority", "createdAt");
CREATE INDEX "AiFilmProductionJob_projectId_status_idx" ON "AiFilmProductionJob"("projectId", "status");
CREATE INDEX "AiFilmProductionJob_episodeId_status_idx" ON "AiFilmProductionJob"("episodeId", "status");
CREATE INDEX "AiFilmProductionJob_shotId_status_idx" ON "AiFilmProductionJob"("shotId", "status");
