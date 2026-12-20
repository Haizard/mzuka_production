import { describe, expect, it } from "vitest";
import {
  AiFilmEpisodeBreakdownSchema,
  AiFilmSceneShotListSchema,
  AiFilmStoryBibleSchema,
  buildAiFilmStoryPrompt,
  extractAiFilmJson,
  normalizeAiFilmStoryBible,
} from "@/lib/ai-film-studio";

describe("AI Film Studio planning contracts", () => {
  it("requests a balanced episodic arc that covers the full feature runtime", () => {
    const prompt = buildAiFilmStoryPrompt({
      title: "The Last Signal",
      premise: "A radio engineer discovers a voice hidden in an old storm warning broadcast.",
      genre: "Science fiction thriller",
      creativeBrief: "Grounded performances, restrained science fiction, and naturalistic light.",
      targetRuntimeMinutes: 120,
      episodeTargetMinutes: 10,
    });
    expect(prompt).toContain("Episode outline count: 12");
    expect(prompt).toContain("continuityStart and continuityEnd");
    expect(prompt).toContain("balanced by the production planner");
  });

  it("rejects incomplete continuity bibles and shot plans", () => {
    expect(AiFilmStoryBibleSchema.safeParse({ characters: [], episodes: [] }).success).toBe(false);
    expect(AiFilmSceneShotListSchema.safeParse({ shots: [{ shotNumber: 1, durationSeconds: 60 }] }).success).toBe(false);
    expect(AiFilmEpisodeBreakdownSchema.safeParse({ scenes: [] }).success).toBe(false);
  });

  it("extracts JSON wrapped in a model code fence", () => {
    expect(extractAiFilmJson("```json\n{\"shots\":[]}\n``` ")).toEqual({ shots: [] });
  });

  it("extracts the first balanced JSON object when a model adds trailing text", () => {
    expect(extractAiFilmJson('{"scenes":[]}\nAdditional notes: use {approved} continuity.')).toEqual({ scenes: [] });
  });

  it("unwraps story and single-episode planner envelopes", () => {
    const normalized = normalizeAiFilmStoryBible({ story: { logline: "A signal changes a life.", themes: ["Trust"], worldRules: ["Signals carry memory."], visualLanguage: "Naturalistic night cinematography.", audioLanguage: "Low radio hum and intimate dialogue.", characters: [], locations: [], episode: { title: "First Signal", synopsis: "A discovery begins.", beginning: "The signal appears.", middle: "The lead investigates.", ending: "The mystery deepens.", characterNames: [], locationNames: [] } } }) as { episodes: unknown[] };
    expect(normalized.episodes).toHaveLength(1);
  });
});
