CREATE TABLE IF NOT EXISTS "AdminAiProviderSetting" (
  "provider" TEXT NOT NULL,
  "encryptedApiKey" TEXT NOT NULL,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdminAiProviderSetting_pkey" PRIMARY KEY ("provider")
);
