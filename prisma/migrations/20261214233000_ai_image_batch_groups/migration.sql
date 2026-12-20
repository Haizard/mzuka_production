ALTER TABLE "AiImageJob" ADD COLUMN "batchId" TEXT;

CREATE INDEX "AiImageJob_createdById_batchId_idx" ON "AiImageJob"("createdById", "batchId");
