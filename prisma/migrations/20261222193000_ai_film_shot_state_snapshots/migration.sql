-- AI film per-shot state snapshot for continuity tracing.

ALTER TABLE "AiFilmShot" ADD COLUMN IF NOT EXISTS "stateSnapshot" JSONB;
