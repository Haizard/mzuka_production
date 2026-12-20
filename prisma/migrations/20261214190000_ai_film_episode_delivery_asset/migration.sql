ALTER TABLE "AiFilmEpisode"
  ADD COLUMN IF NOT EXISTS "deliveryMediaAssetId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "AiFilmEpisode_deliveryMediaAssetId_key"
  ON "AiFilmEpisode"("deliveryMediaAssetId");
