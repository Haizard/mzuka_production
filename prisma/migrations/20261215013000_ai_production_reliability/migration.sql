ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_STUDIO_JOB_RECOVERED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_STUDIO_BUDGET_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_STUDIO_PROVIDER_RECORDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_STUDIO_WORKER_HEARTBEAT';

ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "severity" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "before" JSONB;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "after" JSONB;

CREATE TABLE IF NOT EXISTS "AiStudioJob" (
  "id" TEXT NOT NULL,
  "createdById" TEXT,
  "studio" TEXT NOT NULL,
  "jobType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "contractVersion" INTEGER NOT NULL DEFAULT 1,
  "provider" TEXT,
  "modelId" TEXT,
  "providerRequestId" TEXT,
  "queueKey" TEXT,
  "sourceJobId" TEXT,
  "bookingId" TEXT,
  "projectId" TEXT,
  "heartbeatAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "usage" JSONB,
  "latencyMs" INTEGER,
  "estimatedCostUsd" DECIMAL(10,4),
  "actualCostUsd" DECIMAL(10,4),
  "error" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiStudioJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AiStudioJob_status_createdAt_idx" ON "AiStudioJob"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "AiStudioJob_studio_status_idx" ON "AiStudioJob"("studio", "status");
CREATE INDEX IF NOT EXISTS "AiStudioJob_heartbeatAt_idx" ON "AiStudioJob"("heartbeatAt");
CREATE INDEX IF NOT EXISTS "AiStudioJob_bookingId_projectId_idx" ON "AiStudioJob"("bookingId", "projectId");
DO $$ BEGIN ALTER TABLE "AiStudioJob" ADD CONSTRAINT "AiStudioJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "AiWorkerHeartbeat" (
  "id" TEXT NOT NULL,
  "workerId" TEXT NOT NULL,
  "workerType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ONLINE',
  "queues" JSONB,
  "currentJobId" TEXT,
  "version" TEXT,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiWorkerHeartbeat_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AiWorkerHeartbeat_workerId_key" ON "AiWorkerHeartbeat"("workerId");
CREATE INDEX IF NOT EXISTS "AiWorkerHeartbeat_status_lastSeenAt_idx" ON "AiWorkerHeartbeat"("status", "lastSeenAt");

CREATE TABLE IF NOT EXISTS "AiUsageBudget" (
  "id" TEXT NOT NULL,
  "scopeType" TEXT NOT NULL,
  "scopeId" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "budgetUsd" DECIMAL(10,4) NOT NULL,
  "usedUsd" DECIMAL(10,4) NOT NULL DEFAULT 0,
  "alertThresholdPct" INTEGER NOT NULL DEFAULT 80,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AiUsageBudget_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AiUsageBudget_scopeType_scopeId_periodStart_key" ON "AiUsageBudget"("scopeType", "scopeId", "periodStart");
CREATE INDEX IF NOT EXISTS "AiUsageBudget_scopeType_scopeId_periodEnd_idx" ON "AiUsageBudget"("scopeType", "scopeId", "periodEnd");
