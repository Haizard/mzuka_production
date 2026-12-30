import { describe, expect, it } from "vitest";
import { getAiFilmShotGenerationPlan, resolveAiFilmVideoGenerationMode } from "@/lib/ai-film-generation-mode";

describe("AI Film shot generation mode", () => {
  it("defaults missing project settings to cinematic AI video", () => {
    const mode = resolveAiFilmVideoGenerationMode(undefined);

    expect(mode).toBe("AI_VIDEO");
    expect(getAiFilmShotGenerationPlan(mode, false)).toEqual({
      task: "SHOT_VIDEO",
      provider: null,
      error: null,
    });
  });

  it("keeps MiniMax M4 procedural preview as an explicit opt-in only", () => {
    const mode = resolveAiFilmVideoGenerationMode("MINIMAX_M4");

    expect(mode).toBe("MINIMAX_M4");
    expect(getAiFilmShotGenerationPlan(mode, true)).toEqual({
      task: "PROCEDURAL_SCENE",
      provider: "MINIMAX_M4",
      error: null,
    });
  });

  it("routes an explicit standard AI video choice to model video jobs", () => {
    const mode = resolveAiFilmVideoGenerationMode("AI_VIDEO");

    expect(getAiFilmShotGenerationPlan(mode, false)).toEqual({
      task: "SHOT_VIDEO",
      provider: null,
      error: null,
    });
  });

  it("blocks MiniMax mode with an actionable error when its key is unavailable", () => {
    const plan = getAiFilmShotGenerationPlan(resolveAiFilmVideoGenerationMode("MINIMAX_M4"), false);

    expect(plan.task).toBe("PROCEDURAL_SCENE");
    expect(plan.error).toContain("MiniMax M4 is not configured");
  });
});
