ALTER TABLE "AiImageAsset"
  ADD COLUMN "rightsConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "safeForDelivery" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "watermarkPolicy" VARCHAR(40);
