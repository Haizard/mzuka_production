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
    expect(prompt).toContain("Episode count must match ceil(total runtime / target episode minutes)");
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

  it("normalizes snake_case wrapped planner output into a valid story bible", () => {
    const normalized = normalizeAiFilmStoryBible({
      result: {
        story_bible: {
          logline: "A radio engineer follows a hidden voice across a storm-bound coast.",
          themes: ["Trust", "Memory"],
          world_rules: ["Recordings preserve the emotions of the speaker."],
          visual_language: "Naturalistic coastal light with cool night cinematography.",
          audio_language: "Low radio static, distant surf, and intimate dialogue.",
          cast: [{
            name: "Maya",
            role: "Protagonist",
            story_description: "A careful engineer who learns to trust what she hears.",
            visual_description: "Warm complexion, dark braided hair, practical navy rain jacket.",
            arc: ["Maya moves from skepticism to trust."],
            continuity_state: { wardrobe: "Navy rain jacket and brown field boots", physical_traits: ["Braided hair", "Small scar above left brow"], relationships: ["Daughter of station keeper"], secrets: ["She has heard the voice before"] },
          }],
          settings: [{
            name: "Coastal Radio Station",
            description: "A weathered broadcasting post above a stormy bay.",
            visual_description: "Peeling white walls, steel antenna mast, amber desk lamps.",
            continuity_state: { geography: "On a cliff above a rocky bay", lighting: "Amber lamp light against cool blue storm light", persistent_details: ["Cracked console dial", "Hanging sea chart"] },
          }],
          episode_outline: [{
            episode_number: 1,
            title: "Night Signal",
            synopsis: "Maya discovers a voice hidden inside a decades-old storm warning broadcast.",
            beginning: "Maya checks the station during a blackout.",
            middle: "The warning broadcast repeats her own words back to her.",
            ending: "She follows the signal to a locked room below the station.",
            continuity_start: "Night; station; dry navy jacket; missing flashlight",
            continuity_end: "Dawn; locked archive room; muddy boots; curiosity",
            character_names: "Maya",
            location_names: "Coastal Radio Station",
          }],
        },
      },
    });
    const parsed = AiFilmStoryBibleSchema.safeParse(normalized);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.characters[0]?.name).toBe("Maya");
      expect(parsed.data.episodes[0]?.characterNames).toEqual(["Maya"]);
      expect(parsed.data.locations[0]?.name).toBe("Coastal Radio Station");
    }
  });
});
