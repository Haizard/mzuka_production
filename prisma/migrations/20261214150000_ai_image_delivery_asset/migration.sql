ALTER TABLE "AiImageAsset"
  ADD COLUMN IF NOT EXISTS "deliveryMediaAssetId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "AiImageAsset_deliveryMediaAssetId_key"
  ON "AiImageAsset"("deliveryMediaAssetId");
