-- Gap 12: worker operations (priority, heartbeat, run report, usage events).
ALTER TABLE "VideoEditJob" ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "VideoEditJob" ADD COLUMN "priorityReason" TEXT;
ALTER TABLE "VideoEditJob" ADD COLUMN "workerId" TEXT;
ALTER TABLE "VideoEditJob" ADD COLUMN "heartbeatAt" TIMESTAMP(3);
ALTER TABLE "VideoEditJob" ADD COLUMN "runReport" JSONB;

DROP INDEX IF EXISTS "VideoEditJob_status_createdAt_idx";
CREATE INDEX "VideoEditJob_status_priority_createdAt_idx" ON "VideoEditJob"("status", "priority", "createdAt");

CREATE TABLE "AiUsageEvent" (
    "id" TEXT NOT NULL,
    "jobId" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 0,
    "costUsdEstimate" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiUsageEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiUsageEvent_provider_createdAt_idx" ON "AiUsageEvent"("provider", "createdAt");
CREATE INDEX "AiUsageEvent_jobId_idx" ON "AiUsageEvent"("jobId");
