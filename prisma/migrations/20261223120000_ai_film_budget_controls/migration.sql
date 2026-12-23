-- AI film per-project and per-episode budget/take/attempt/provider controls.

ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "budgetUsd" DECIMAL(10,4);
ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "episodeBudgetUsd" DECIMAL(10,4);
ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "maxTakesPerShot" INTEGER;
ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "maxJobAttempts" INTEGER;
ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "allowedVideoProviders" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AiFilmProject" ADD COLUMN IF NOT EXISTS "budgetAlertPct" INTEGER NOT NULL DEFAULT 80;

ALTER TABLE "AiFilmEpisode" ADD COLUMN IF NOT EXISTS "budgetUsd" DECIMAL(10,4);
ALTER TABLE "AiFilmEpisode" ADD COLUMN IF NOT EXISTS "maxTakesPerShot" INTEGER;
ALTER TABLE "AiFilmEpisode" ADD COLUMN IF NOT EXISTS "maxJobAttempts" INTEGER;
ALTER TABLE "AiFilmEpisode" ADD COLUMN IF NOT EXISTS "allowedVideoProviders" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AiFilmEpisode" ADD COLUMN IF NOT EXISTS "budgetAlertPct" INTEGER;
