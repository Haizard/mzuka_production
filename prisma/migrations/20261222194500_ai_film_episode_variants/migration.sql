-- Episode-specific continuity variants for characters/locations/props.

ALTER TABLE "AiFilmCharacter" ADD COLUMN IF NOT EXISTS "episodeVariants" JSONB;
ALTER TABLE "AiFilmLocation" ADD COLUMN IF NOT EXISTS "episodeVariants" JSONB;
ALTER TABLE "AiFilmProp" ADD COLUMN IF NOT EXISTS "episodeVariants" JSONB;
