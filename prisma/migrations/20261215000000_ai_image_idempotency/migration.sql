ALTER TABLE "AiImageJob" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "AiImageJob_createdById_idempotencyKey_key" ON "AiImageJob"("createdById", "idempotencyKey");
