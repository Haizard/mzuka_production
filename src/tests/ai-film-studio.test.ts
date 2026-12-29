import { describe, expect, it } from "vitest";
import {
  AiFilmEpisodeBreakdownSchema,
  AiFilmSceneShotListSchema,
  AiFilmStoryBibleSchema,
  buildAiFilmSceneShotPrompt,
  buildAiFilmStoryPrompt,
  extractAiFilmJson,
  repairAiFilmStoryBibleContinuity,
  normalizeAiFilmStoryBibleReferences,
  normalizeAiFilmStoryBible,
} from "@/lib/ai-film-studio";
import { validateAiFilmStoryBibleReferences } from "@/lib/ai-film-quality";
import { buildAiFilmImportedScenes, hasAiFilmScreenplaySceneHeadings } from "@/lib/ai-film-script-import";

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

  it("tells the planner to preserve imported source material and permits title-only ideas", () => {
    const prompt = buildAiFilmStoryPrompt({
      title: "The Last Signal",
      premise: "",
      genre: "Drama",
      creativeBrief: "",
      sourceMaterialMode: "EXISTING_MATERIAL",
      sourceStory: "Maya discovers a hidden signal.",
      sourceScript: "INT. RADIO ROOM - NIGHT\nMaya turns the dial.",
      targetRuntimeMinutes: 30,
      episodeTargetMinutes: 10,
    });

    expect(prompt).toContain("SOURCE-PRESERVATION MODE");
    expect(prompt).toContain("Maya discovers a hidden signal.");
    expect(buildAiFilmStoryPrompt({
      title: "A title only",
      premise: "",
      genre: "Drama",
      creativeBrief: "",
      targetRuntimeMinutes: 30,
      episodeTargetMinutes: 10,
    })).toContain("A title alone is valid");
  });

  it("keeps screenplay wording authoritative when planning shot coverage", () => {
    const story = AiFilmStoryBibleSchema.parse({
      logline: "A careful engineer follows a hidden signal.",
      themes: ["Trust"],
      worldRules: ["The radio signal preserves old voices."],
      visualLanguage: "Naturalistic coastal light and intimate framing.",
      audioLanguage: "Quiet radio static and restrained dialogue.",
      characters: [{ name: "Maya", storyDescription: "A careful engineer who follows a signal.", visualDescription: "Dark braided hair and navy rain jacket.", arc: ["She learns to trust the signal."], continuityState: { wardrobe: "Navy rain jacket", physicalTraits: [], relationships: [], secrets: [] } }],
      locations: [{ name: "Radio Room", description: "A small coastal radio room.", visualDescription: "An old console beneath amber desk lights.", continuityState: { geography: "Above a rocky coast", lighting: "Amber lamps", persistentDetails: [] } }],
      episodes: [{ episodeNumber: 1, title: "Night Signal", synopsis: "Maya finds a signal that appears to know what she will say next.", beginning: "Maya checks the radio room.", middle: "A hidden signal repeats her words.", ending: "Maya decides to follow it.", continuityStart: "Night at the station.", continuityEnd: "Maya leaves the station.", characterNames: ["Maya"], locationNames: ["Radio Room"] }],
    });
    const episode = story.episodes[0];
    expect(episode).toBeDefined();
    if (!episode) throw new Error("The fixture story must include an episode.");
    const prompt = buildAiFilmSceneShotPrompt({
      title: "The Last Signal",
      storyBible: story,
      episode,
      scene: { heading: "INT. RADIO ROOM - NIGHT", summary: "Maya checks the old radio.", screenplay: "MAYA: I heard it again.", continuityIn: "Night", continuityOut: "Night" },
      targetRuntimeSeconds: 60,
    });
    expect(prompt).toContain("do not rewrite, paraphrase, omit, or add story events or dialogue");
    expect(prompt).toContain("MAYA: I heard it again.");
  });

  it("canonicalizes case-insensitive episode references without changing cast names", () => {
    const story = AiFilmStoryBibleSchema.parse({
      logline: "A careful engineer follows a hidden signal.",
      themes: ["Trust"],
      worldRules: ["The radio signal preserves old voices."],
      visualLanguage: "Naturalistic coastal light and intimate framing.",
      audioLanguage: "Quiet radio static and restrained dialogue.",
      characters: [{ name: "Maya", storyDescription: "A careful engineer who follows a signal.", visualDescription: "Dark braided hair and navy rain jacket.", arc: ["She learns to trust the signal."], continuityState: { wardrobe: "Navy rain jacket", physicalTraits: [], relationships: [], secrets: [] } }],
      locations: [{ name: "Coastal Radio Station", description: "A small coastal radio room.", visualDescription: "An old console beneath amber desk lights.", continuityState: { geography: "Above a rocky coast", lighting: "Amber lamps", persistentDetails: [] } }],
      episodes: [{ episodeNumber: 1, title: "Night Signal", synopsis: "Maya finds a signal that appears to know what she will say next.", beginning: "Maya checks the radio room.", middle: "A hidden signal repeats her words.", ending: "Maya decides to follow it.", continuityStart: "Night at the station.", continuityEnd: "Maya leaves the station.", characterNames: ["maya"], locationNames: [" coastal radio station "] }],
    });
    const normalized = normalizeAiFilmStoryBibleReferences(story);
    expect(normalized.episodes[0]?.characterNames).toEqual(["Maya"]);
    expect(normalized.episodes[0]?.locationNames).toEqual(["Coastal Radio Station"]);
  });

  it("repairs missing episode entities and links payoffs to earlier planted events", () => {
    const story = AiFilmStoryBibleSchema.parse({
      logline: "A careful engineer follows a hidden signal.",
      themes: ["Trust"],
      worldRules: ["The radio signal preserves old voices."],
      visualLanguage: "Naturalistic coastal light and intimate framing.",
      audioLanguage: "Quiet radio static and restrained dialogue.",
      continuityLedger: [
        { id: "evt-1", type: "PLANT", title: "A concealed recording", description: "Maya discovers an old recording hidden in the radio console.", episodeNumber: 1, characterNames: ["Maya"], locationNames: ["Radio Room"] },
        { id: "evt-2", type: "PAYOFF", title: "The Truth Revealed", description: "The recording reveals who sent the signal.", episodeNumber: 2, paysOffEventId: "evt-5", characterNames: ["Maya"], locationNames: ["Eneo la Mikutano ya Kijiji"] },
        { id: "evt-3", type: "REMIND", title: "Tumaini's Dreams", description: "Tumaini recalls a dream connected to the recording.", episodeNumber: 2, paysOffEventId: "evt-5", characterNames: ["Maya"], locationNames: ["Radio Room"] },
      ],
      characters: [{ name: "Maya", storyDescription: "A careful engineer who follows a signal.", visualDescription: "Dark braided hair and navy rain jacket.", arc: ["She learns to trust the signal."], continuityState: { wardrobe: "Navy rain jacket", physicalTraits: [], relationships: [], secrets: [] } }],
      locations: [{ name: "Radio Room", description: "A small coastal radio room.", visualDescription: "An old console beneath amber desk lights.", continuityState: { geography: "Above a rocky coast", lighting: "Amber lamps", persistentDetails: [] } }],
      episodes: [
        { episodeNumber: 1, title: "Night Signal", synopsis: "Maya discovers an old recording in the radio room.", beginning: "Maya checks the radio room.", middle: "A recording repeats a hidden phrase.", ending: "Maya keeps the recording secret.", continuityStart: "Night at the station.", continuityEnd: "Maya keeps the recording.", characterNames: ["Maya"], locationNames: ["Radio Room"], callbackEventIds: [], plantsEventIds: ["evt-1"] },
        { episodeNumber: 2, title: "Village Meeting", synopsis: "Maya shares the recording at the village meeting place.", beginning: "Maya arrives at the meeting.", middle: "The recording reveals a hidden truth.", ending: "The villagers decide to investigate.", continuityStart: "The recording remains hidden.", continuityEnd: "The villagers begin an investigation.", characterNames: ["Maya", "Amina"], locationNames: ["Eneo la Mikutano ya Kijiji"], callbackEventIds: [], plantsEventIds: [] },
      ],
    });

    const result = repairAiFilmStoryBibleContinuity(story, { allowNewEntity: () => true });

    expect(result.story.locations.map((location) => location.name)).toContain("Eneo la Mikutano ya Kijiji");
    expect(result.story.characters.map((character) => character.name)).toContain("Amina");
    expect(result.story.continuityLedger[1]?.paysOffEventId).toBe("evt-1");
    expect(result.story.continuityLedger[2]?.paysOffEventId).toBeUndefined();
    expect(result.story.episodes[1]?.callbackEventIds).toContain("evt-1");
    expect(validateAiFilmStoryBibleReferences(result.story).errors).toEqual([]);
  });

  it("reclassifies an unplanted payoff as a reveal instead of creating story events", () => {
    const story = AiFilmStoryBibleSchema.parse({
      logline: "A careful engineer follows a hidden signal.",
      themes: ["Trust"],
      worldRules: ["The radio signal preserves old voices."],
      visualLanguage: "Naturalistic coastal light and intimate framing.",
      audioLanguage: "Quiet radio static and restrained dialogue.",
      continuityLedger: [{ id: "evt-1", type: "PAYOFF", title: "The Truth Revealed", description: "The signal's sender is identified.", episodeNumber: 1, characterNames: ["Maya"], locationNames: ["Radio Room"] }],
      characters: [{ name: "Maya", storyDescription: "A careful engineer who follows a signal.", visualDescription: "Dark braided hair and navy rain jacket.", arc: ["She learns to trust the signal."], continuityState: { wardrobe: "Navy rain jacket", physicalTraits: [], relationships: [], secrets: [] } }],
      locations: [{ name: "Radio Room", description: "A small coastal radio room.", visualDescription: "An old console beneath amber desk lights.", continuityState: { geography: "Above a rocky coast", lighting: "Amber lamps", persistentDetails: [] } }],
      episodes: [{ episodeNumber: 1, title: "Night Signal", synopsis: "Maya discovers who sent a hidden radio signal.", beginning: "Maya checks the radio room.", middle: "A hidden signal repeats her words.", ending: "Maya identifies the sender.", continuityStart: "Night at the station.", continuityEnd: "Maya knows who sent the signal.", characterNames: ["Maya"], locationNames: ["Radio Room"], callbackEventIds: [], plantsEventIds: [] }],
    });

    const result = repairAiFilmStoryBibleContinuity(story);

    expect(result.story.continuityLedger[0]?.type).toBe("REVEAL");
    expect(validateAiFilmStoryBibleReferences(result.story).errors).toEqual([]);
  });

  it("imports screenplay scenes verbatim and honors episode labels in filenames", () => {
    const source = [
      "===== SCREENPLAY DOCUMENT: Episode 2 - Final Script.docx =====",
      "INT. RADIO ROOM - NIGHT",
      "Maya turns the dial.",
      "",
      "EXT. COAST - DAWN",
      "The signal fades.",
    ].join("\n");
    const scenes = buildAiFilmImportedScenes(source, [1, 2]);
    expect(scenes).toHaveLength(2);
    expect(scenes.map((scene) => scene.episodeNumber)).toEqual([2, 2]);
    expect(scenes.map((scene) => scene.screenplay)).toEqual([
      "INT. RADIO ROOM - NIGHT\nMaya turns the dial.",
      "EXT. COAST - DAWN\nThe signal fades.",
    ]);
  });

  it("recognizes a screenplay embedded in a combined story document", () => {
    const source = "Maya's story begins at the coast.\n\nINT. RADIO ROOM - NIGHT\nMaya turns the dial.";
    expect(hasAiFilmScreenplaySceneHeadings(source)).toBe(true);
    expect(buildAiFilmImportedScenes(source, [1])[0]?.screenplay).toBe("INT. RADIO ROOM - NIGHT\nMaya turns the dial.");
    expect(hasAiFilmScreenplaySceneHeadings("Maya's story begins at the coast.")).toBe(false);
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
