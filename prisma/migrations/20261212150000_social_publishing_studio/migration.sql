DO $$ BEGIN
  CREATE TYPE "SocialPlatform" AS ENUM ('TIKTOK', 'INSTAGRAM', 'YOUTUBE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SocialConnectionStatus" AS ENUM ('ACTIVE', 'REAUTH_REQUIRED', 'DISCONNECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SocialPublishStatus" AS ENUM ('QUEUED', 'PROCESSING', 'PUBLISHED', 'FAILED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "SocialAccountConnection" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "platform" "SocialPlatform" NOT NULL,
  "platformAccountId" TEXT NOT NULL,
  "accountName" TEXT NOT NULL,
  "username" TEXT,
  "accessTokenEncrypted" TEXT,
  "refreshTokenEncrypted" TEXT,
  "tokenExpiresAt" TIMESTAMP(3),
  "refreshExpiresAt" TIMESTAMP(3),
  "scopes" JSONB NOT NULL DEFAULT '[]',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "status" "SocialConnectionStatus" NOT NULL DEFAULT 'ACTIVE',
  "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SocialAccountConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SocialPublishJob" (
  "id" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "connectionId" TEXT,
  "platform" "SocialPlatform" NOT NULL,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "sourceStorageProvider" "MediaStorageProvider" NOT NULL,
  "sourceStorageKey" TEXT NOT NULL,
  "sourceFilename" TEXT NOT NULL,
  "sourceMimeType" TEXT NOT NULL,
  "sourceSizeBytes" BIGINT,
  "title" TEXT,
  "caption" TEXT NOT NULL,
  "settings" JSONB NOT NULL DEFAULT '{}',
  "status" "SocialPublishStatus" NOT NULL DEFAULT 'QUEUED',
  "scheduledAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "externalPostId" TEXT,
  "externalPostUrl" TEXT,
  "providerData" JSONB,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SocialPublishJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SocialAccountConnection_userId_platform_platformAccountId_key"
  ON "SocialAccountConnection"("userId", "platform", "platformAccountId");
CREATE INDEX IF NOT EXISTS "SocialAccountConnection_userId_platform_status_idx"
  ON "SocialAccountConnection"("userId", "platform", "status");
CREATE INDEX IF NOT EXISTS "SocialPublishJob_status_scheduledAt_createdAt_idx"
  ON "SocialPublishJob"("status", "scheduledAt", "createdAt");
CREATE INDEX IF NOT EXISTS "SocialPublishJob_createdById_createdAt_idx"
  ON "SocialPublishJob"("createdById", "createdAt");
CREATE INDEX IF NOT EXISTS "SocialPublishJob_connectionId_status_idx"
  ON "SocialPublishJob"("connectionId", "status");

DO $$ BEGIN
  ALTER TABLE "SocialAccountConnection" ADD CONSTRAINT "SocialAccountConnection_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "SocialPublishJob" ADD CONSTRAINT "SocialPublishJob_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "SocialPublishJob" ADD CONSTRAINT "SocialPublishJob_connectionId_fkey"
    FOREIGN KEY ("connectionId") REFERENCES "SocialAccountConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
