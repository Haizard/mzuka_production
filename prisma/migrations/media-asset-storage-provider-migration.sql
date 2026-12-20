-- Add storageProvider to MediaAsset (was introduced via prisma db push, no migration existed)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MediaStorageProvider') THEN
    CREATE TYPE "MediaStorageProvider" AS ENUM ('S3', 'LOCAL');
  END IF;
END $$;

ALTER TABLE "MediaAsset" ADD COLUMN IF NOT EXISTS "storageProvider" "MediaStorageProvider" NOT NULL DEFAULT 'S3';