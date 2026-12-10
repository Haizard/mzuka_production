CREATE TYPE "VideoGenerationTask" AS ENUM ('GENERATE', 'EDIT');

ALTER TABLE "VideoEditJob" ADD COLUMN "revisionOfJobId" TEXT;
CREATE INDEX "VideoEditJob_revisionOfJobId_idx" ON "VideoEditJob"("revisionOfJobId");
ALTER TABLE "VideoEditJob"
  ADD CONSTRAINT "VideoEditJob_revisionOfJobId_fkey"
  FOREIGN KEY ("revisionOfJobId") REFERENCES "VideoEditJob"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "VideoGenerationJob"
  ADD COLUMN "sourceMediaAssetId" TEXT,
  ADD COLUMN "task" "VideoGenerationTask" NOT NULL DEFAULT 'GENERATE',
  ADD COLUMN "sourceFileName" TEXT;

CREATE INDEX "VideoGenerationJob_sourceMediaAssetId_idx"
  ON "VideoGenerationJob"("sourceMediaAssetId");

ALTER TABLE "VideoGenerationJob"
  ADD CONSTRAINT "VideoGenerationJob_sourceMediaAssetId_fkey"
  FOREIGN KEY ("sourceMediaAssetId") REFERENCES "MediaAsset"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
