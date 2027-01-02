-- Add company/episode intro branding fields for AI Film Studio.
ALTER TABLE "AiFilmProject"
  ADD COLUMN "studioName" TEXT,
  ADD COLUMN "studioIntroDescription" TEXT;

ALTER TABLE "AiFilmEpisode"
  ADD COLUMN "introDescription" TEXT;
