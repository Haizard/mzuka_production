-- Cinematic AI video (MiniMax H3 / configured film provider) is the default.
-- MiniMax M4 procedural preview remains an explicit opt-in.
ALTER TABLE "AiFilmProject"
ALTER COLUMN "videoGenerationMode" SET DEFAULT 'AI_VIDEO';
