-- Backfill legacy projects that were created before AI_VIDEO became the default.
-- Those rows still point at MiniMax M4 procedural Three.js previews, which produce
-- flat animatics instead of cinematic AI video. New/explicit opt-ins can switch
-- back to MINIMAX_M4 from Admin > AI Film Studio.
UPDATE "AiFilmProject"
SET "videoGenerationMode" = 'AI_VIDEO'
WHERE "videoGenerationMode" = 'MINIMAX_M4';
