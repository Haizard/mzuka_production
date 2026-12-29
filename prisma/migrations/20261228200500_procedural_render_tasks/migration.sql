DO $$ BEGIN
    CREATE TYPE "ProceduralSceneValidationStatus" AS ENUM ('PENDING', 'VALID', 'INVALID');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    CREATE TYPE "ProceduralRenderTaskStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
CREATE TABLE IF NOT EXISTS "ProceduralSceneProjectVersion" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "episodeId" TEXT,
    "sceneId" TEXT,
    "shotId" TEXT,
    "productionJobId" TEXT,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "sourceBundle" JSONB NOT NULL,
    "manifest" JSONB NOT NULL,
    "contentHash" TEXT NOT NULL,
    "promptVersion" TEXT,
    "modelProvider" TEXT,
    "modelName" TEXT,
    "validationStatus" "ProceduralSceneValidationStatus" NOT NULL DEFAULT 'PENDING',
    "validationReport" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProceduralSceneProjectVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProceduralRenderTask" (
    "id" TEXT NOT NULL,
    "productionJobId" TEXT NOT NULL,
    "sceneVersionId" TEXT NOT NULL,
    "frameStart" INTEGER NOT NULL,
    "frameEnd" INTEGER NOT NULL,
    "fps" INTEGER NOT NULL DEFAULT 24,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "status" "ProceduralRenderTaskStatus" NOT NULL DEFAULT 'QUEUED',
    "workerId" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "heartbeatAt" TIMESTAMP(3),
    "outputKey" TEXT,
    "outputProvider" "MediaStorageProvider",
    "checksum" TEXT,
    "frameCount" INTEGER,
    "metadata" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProceduralRenderTask_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProceduralSceneProjectVersion_projectId_shotId_version_key"
ON "ProceduralSceneProjectVersion"("projectId", "shotId", "version");
CREATE INDEX IF NOT EXISTS "ProceduralSceneProjectVersion_projectId_createdAt_idx"
ON "ProceduralSceneProjectVersion"("projectId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProceduralSceneProjectVersion_shotId_createdAt_idx"
ON "ProceduralSceneProjectVersion"("shotId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProceduralSceneProjectVersion_productionJobId_idx"
ON "ProceduralSceneProjectVersion"("productionJobId");
CREATE UNIQUE INDEX IF NOT EXISTS "ProceduralRenderTask_sceneVersionId_frameStart_frameEnd_key"
ON "ProceduralRenderTask"("sceneVersionId", "frameStart", "frameEnd");
CREATE INDEX IF NOT EXISTS "ProceduralRenderTask_status_createdAt_idx"
ON "ProceduralRenderTask"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "ProceduralRenderTask_productionJobId_status_idx"
ON "ProceduralRenderTask"("productionJobId", "status");
CREATE INDEX IF NOT EXISTS "ProceduralRenderTask_heartbeatAt_idx"
ON "ProceduralRenderTask"("heartbeatAt");
CREATE INDEX IF NOT EXISTS "ProceduralRenderTask_status_completedAt_outputKey_idx"
ON "ProceduralRenderTask"("status", "completedAt", "outputKey");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralSceneProjectVersion_projectId_fkey' AND conrelid = '"ProceduralSceneProjectVersion"'::regclass) THEN
        ALTER TABLE "ProceduralSceneProjectVersion" ADD CONSTRAINT "ProceduralSceneProjectVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AiFilmProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralSceneProjectVersion_episodeId_fkey' AND conrelid = '"ProceduralSceneProjectVersion"'::regclass) THEN
        ALTER TABLE "ProceduralSceneProjectVersion" ADD CONSTRAINT "ProceduralSceneProjectVersion_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "AiFilmEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralSceneProjectVersion_sceneId_fkey' AND conrelid = '"ProceduralSceneProjectVersion"'::regclass) THEN
        ALTER TABLE "ProceduralSceneProjectVersion" ADD CONSTRAINT "ProceduralSceneProjectVersion_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "AiFilmScene"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralSceneProjectVersion_shotId_fkey' AND conrelid = '"ProceduralSceneProjectVersion"'::regclass) THEN
        ALTER TABLE "ProceduralSceneProjectVersion" ADD CONSTRAINT "ProceduralSceneProjectVersion_shotId_fkey" FOREIGN KEY ("shotId") REFERENCES "AiFilmShot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralSceneProjectVersion_productionJobId_fkey' AND conrelid = '"ProceduralSceneProjectVersion"'::regclass) THEN
        ALTER TABLE "ProceduralSceneProjectVersion" ADD CONSTRAINT "ProceduralSceneProjectVersion_productionJobId_fkey" FOREIGN KEY ("productionJobId") REFERENCES "AiFilmProductionJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralSceneProjectVersion_createdById_fkey' AND conrelid = '"ProceduralSceneProjectVersion"'::regclass) THEN
        ALTER TABLE "ProceduralSceneProjectVersion" ADD CONSTRAINT "ProceduralSceneProjectVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralRenderTask_productionJobId_fkey' AND conrelid = '"ProceduralRenderTask"'::regclass) THEN
        ALTER TABLE "ProceduralRenderTask" ADD CONSTRAINT "ProceduralRenderTask_productionJobId_fkey" FOREIGN KEY ("productionJobId") REFERENCES "AiFilmProductionJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProceduralRenderTask_sceneVersionId_fkey' AND conrelid = '"ProceduralRenderTask"'::regclass) THEN
        ALTER TABLE "ProceduralRenderTask" ADD CONSTRAINT "ProceduralRenderTask_sceneVersionId_fkey" FOREIGN KEY ("sceneVersionId") REFERENCES "ProceduralSceneProjectVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
