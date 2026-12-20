CREATE TABLE "VideoEditorPreset" (
    "id" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoEditorPreset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VideoEditorPreset_createdById_updatedAt_idx" ON "VideoEditorPreset"("createdById", "updatedAt");

ALTER TABLE "VideoEditorPreset" ADD CONSTRAINT "VideoEditorPreset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
