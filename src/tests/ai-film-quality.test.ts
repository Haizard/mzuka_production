import { describe, expect, it } from "vitest";
import { AI_FILM_REAL_TIME_MOTION_DIRECTIVE, buildAiFilmContinuityBinding, buildShotContinuityPrompt, compareAiFilmShotRevisions, ensureAiFilmRealTimeMotionPrompt, selectAiFilmProvider, stripLegacyAiFilmMotionSuffix, validateAiFilmContinuity } from "@/lib/ai-film-quality";

describe("AI film quality gates", () => {
  it("routes motion work to a configured specialist with an executable adapter", () => {
    const result = selectAiFilmProvider("MOTION_REFERENCE", { RUNWAY_API_KEY: "configured" });
    expect(result.provider).toBe("RUNWAY");
    expect(result.adapterReady).toBe(true);
  });

  it("selects OpenRouter as the unified media provider when configured", () => {
    const result = selectAiFilmProvider("SHOT_VIDEO", { OPENROUTER_API_KEY: "configured" });
    expect(result.provider).toBe("OPENROUTER");
    expect(result.adapterReady).toBe(true);
  });

  it("prefers the direct MiniMax video adapter ahead of FAL for cinematic shots", () => {
    const result = selectAiFilmProvider("SHOT_VIDEO", { MINIMAX_API_KEY: "configured", FAL_KEY: "configured" });
    expect(result.provider).toBe("MINIMAX");
    expect(result.activeProvider).toBe("MINIMAX");
    expect(result.adapterReady).toBe(true);

    const fallback = selectAiFilmProvider("SHOT_VIDEO", { FAL_KEY: "configured" });
    expect(fallback.provider).toBe("FAL");
  });

  it("prefers OpenRouter video when both OpenRouter and MiniMax keys are configured", () => {
    const result = selectAiFilmProvider("SHOT_VIDEO", { OPENROUTER_API_KEY: "configured", MINIMAX_API_KEY: "configured" });
    expect(result.provider).toBe("OPENROUTER");
    expect(result.activeProvider).toBe("OPENROUTER");

    const pinned = selectAiFilmProvider("SHOT_VIDEO", { OPENROUTER_API_KEY: "configured", MINIMAX_API_KEY: "configured", AI_FILM_PROVIDER: "MINIMAX" });
    expect(pinned.provider).toBe("MINIMAX");
  });

  it("blocks missing continuity references and out-of-range shots", () => {
    const result = validateAiFilmContinuity({ characters: [{ id: "c1", name: "A", referenceAssetIds: [], continuityState: null }], locations: [], scenes: [{ sceneNumber: 1, heading: "INT", continuityIn: null, continuityOut: null, continuityGraph: null, shots: [{ id: "s1", shotNumber: 1, characterIds: ["c1"], continuityIn: null, continuityOut: null, durationSeconds: 20, status: "PLANNED" }] }], voiceRecords: [] });
    expect(result.pass).toBe(false);
    expect(result.warnings.length).toBeGreaterThan(3);
  });

  it("builds a canonical prompt and orders shot revisions newest first", () => {
    expect(buildShotContinuityPrompt({ basePrompt: "A close-up", characterStates: ["A: red coat"], continuityIn: { time: "night" } })).toContain("A: red coat");
    const result = compareAiFilmShotRevisions([{ id: "old", status: "FAILED", outputKey: null, createdAt: "2026-01-01", result: null, error: "x" }, { id: "new", status: "COMPLETED", outputKey: "out", createdAt: "2026-01-02", result: { durationSeconds: 8 }, error: null }]);
    expect(result[0]?.id).toBe("new");
    expect(result[0]?.hasOutput).toBe(true);
  });

  it("strips legacy static motion suffixes and enforces real-time motion in compiled prompts", () => {
    const legacy = "Tumaini turns and runs into the trees. Subtle natural motion, stable camera, no cuts, no text, no subtitles.";
    expect(stripLegacyAiFilmMotionSuffix(legacy)).toBe("Tumaini turns and runs into the trees.");
    const compiled = buildShotContinuityPrompt({ basePrompt: legacy, characterStates: ["Tumaini: green jacket"], continuityIn: "night" });
    expect(compiled).not.toContain("Subtle natural motion");
    expect(compiled).toContain(AI_FILM_REAL_TIME_MOTION_DIRECTIVE);
  });

  it("upgrades stored prompts to real-time motion without duplicating the directive", () => {
    const legacy = "Tumaini crosses the courtyard. Preserve the exact faces, costumes, and environment from the reference images. Subtle natural motion, stable camera, no cuts, no text, no subtitles.";
    const upgraded = ensureAiFilmRealTimeMotionPrompt(legacy);
    expect(upgraded).not.toContain("Subtle natural motion");
    expect(upgraded).toContain(AI_FILM_REAL_TIME_MOTION_DIRECTIVE);
    expect(ensureAiFilmRealTimeMotionPrompt(upgraded)).toBe(upgraded);
  });

  it("binds structured continuity to canonical entity ids and wardrobe", () => {
    const binding = buildAiFilmContinuityBinding({
      base: { summary: "Tumaini enters the village", locationName: "Kijiji", setAngle: "wide establishing" },
      locationId: "loc-1",
      characterIds: ["char-1"],
      propIds: ["prop-1"],
      timeOfDay: "sunset",
      screenDirection: "left to right",
      characterStates: [{ name: "Tumaini", continuityState: { wardrobe: "worn green jacket" } }],
      episodeNumber: 2,
    });
    expect(binding).toMatchObject({
      locationId: "loc-1",
      locationName: "Kijiji",
      timeOfDay: "sunset",
      characterIds: ["char-1"],
      propIds: ["prop-1"],
      screenDirection: "left to right",
      wardrobe: { Tumaini: "worn green jacket" },
    });
  });
});
