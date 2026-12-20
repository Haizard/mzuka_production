-- Persist per-admin video editor studio defaults (server-side, cross-device).
CREATE TABLE IF NOT EXISTS "VideoEditorStudioSetting" (
  "userId" TEXT NOT NULL,
  "defaults" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VideoEditorStudioSetting_pkey" PRIMARY KEY ("userId")
);
