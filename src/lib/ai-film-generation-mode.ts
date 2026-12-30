export const AI_FILM_VIDEO_GENERATION_MODES = ["MINIMAX_M4", "AI_VIDEO"] as const;

export type AiFilmVideoGenerationMode = (typeof AI_FILM_VIDEO_GENERATION_MODES)[number];

export const DEFAULT_AI_FILM_VIDEO_GENERATION_MODE: AiFilmVideoGenerationMode = "AI_VIDEO";

/**
 * Cinematic AI video is the default for every project. MiniMax M4 renders
 * code-driven Three.js previews (rough animatics), so it must be an explicit
 * opt-in rather than the fallback for missing/legacy values.
 */
export function resolveAiFilmVideoGenerationMode(value: unknown): AiFilmVideoGenerationMode {
  return value === "MINIMAX_M4" ? "MINIMAX_M4" : DEFAULT_AI_FILM_VIDEO_GENERATION_MODE;
}

export function getAiFilmShotGenerationPlan(mode: AiFilmVideoGenerationMode, minimaxConfigured: boolean) {
  if (mode === "AI_VIDEO") return { task: "SHOT_VIDEO" as const, provider: null, error: null };
  if (!minimaxConfigured) {
    return {
      task: "PROCEDURAL_SCENE" as const,
      provider: "MINIMAX_M4",
      error: "MiniMax M4 is not configured. Save a MiniMax API key in Admin > AI providers.",
    };
  }
  return { task: "PROCEDURAL_SCENE" as const, provider: "MINIMAX_M4", error: null };
}
