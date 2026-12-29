export const AI_FILM_VIDEO_GENERATION_MODES = ["MINIMAX_M4", "AI_VIDEO"] as const;

export type AiFilmVideoGenerationMode = (typeof AI_FILM_VIDEO_GENERATION_MODES)[number];

export function resolveAiFilmVideoGenerationMode(value: unknown): AiFilmVideoGenerationMode {
  return value === "AI_VIDEO" ? "AI_VIDEO" : "MINIMAX_M4";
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
