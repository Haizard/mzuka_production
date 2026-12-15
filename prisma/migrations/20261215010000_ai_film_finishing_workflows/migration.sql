ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_FILM_SCRIPT_IMPORTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_FILM_COMMENT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_FILM_VOICE_RECORD_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_FILM_QC_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_FILM_PACKAGE_CREATED';

ALTER TABLE "AiFilmProject"
  ADD COLUMN "scriptImportReport" JSONB,
  ADD COLUMN "finalQc" JSONB,
  ADD COLUMN "finalQcAt" TIMESTAMP(3);
ALTER TABLE "AiFilmEpisode" ADD COLUMN "continuityGraph" JSONB;
ALTER TABLE "AiFilmScene"
  ADD COLUMN "scriptLineStart" INTEGER,
  ADD COLUMN "scriptLineEnd" INTEGER,
  ADD COLUMN "continuityGraph" JSONB;
ALTER TABLE "AiFilmShot"
  ADD COLUMN "timecodeStartSeconds" DOUBLE PRECISION,
  ADD COLUMN "timecodeEndSeconds" DOUBLE PRECISION,
  ADD COLUMN "assignment" JSONB;

CREATE TABLE "AiFilmComment" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "episodeId" TEXT,
  "sceneId" TEXT,
  "shotId" TEXT,
  "authorId" TEXT NOT NULL,
  "timecodeSeconds" DOUBLE PRECISION,
  "body" TEXT NOT NULL,
  "resolved" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmComment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmComment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmComment_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmComment_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "AiFilmScene"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmComment_shotId_fkey" FOREIGN KEY ("shotId") REFERENCES "AiFilmShot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AiFilmComment_projectId_createdAt_idx" ON "AiFilmComment"("projectId", "createdAt");
CREATE INDEX "AiFilmComment_shotId_timecodeSeconds_idx" ON "AiFilmComment"("shotId", "timecodeSeconds");

CREATE TABLE "AiFilmVoiceRecord" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "episodeId" TEXT,
  "shotId" TEXT,
  "createdById" TEXT NOT NULL,
  "voiceProvider" TEXT,
  "voiceId" TEXT,
  "pronunciationNotes" TEXT,
  "dialogueText" TEXT,
  "lipSyncStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
  "consentStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "consentEvidence" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmVoiceRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmVoiceRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmVoiceRecord_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmVoiceRecord_shotId_fkey" FOREIGN KEY ("shotId") REFERENCES "AiFilmShot"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AiFilmVoiceRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AiFilmVoiceRecord_projectId_shotId_idx" ON "AiFilmVoiceRecord"("projectId", "shotId");

CREATE TABLE "AiFilmDeliveryPackage" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "episodeId" TEXT,
  "packageType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "outputKey" TEXT,
  "captionsIncluded" BOOLEAN NOT NULL DEFAULT false,
  "aspectRatio" TEXT,
  "manifest" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiFilmDeliveryPackage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiFilmDeliveryPackage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiFilmDeliveryPackage_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AiFilmDeliveryPackage_projectId_episodeId_packageType_key" ON "AiFilmDeliveryPackage"("projectId", "episodeId", "packageType");
CREATE INDEX "AiFilmDeliveryPackage_projectId_status_idx" ON "AiFilmDeliveryPackage"("projectId", "status");
