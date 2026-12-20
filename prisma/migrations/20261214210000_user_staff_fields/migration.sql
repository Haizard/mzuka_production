-- Keep the User table aligned with the current Prisma schema.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "isProductionManager" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "staffRole" TEXT;
