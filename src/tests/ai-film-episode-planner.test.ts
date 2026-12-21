import { describe, expect, it } from "vitest";
import { AiFilmEpisodeBreakdownSchema, AiFilmSceneShotListSchema } from "@/lib/ai-film-studio";
import { normalizeAiFilmEpisodeBreakdownCandidate, normalizeAiFilmSceneCoverageCandidate, normalizeAiFilmSceneShots } from "@/lib/ai-film-episode-planner";

describe("AI film episode planner normalization", () => {
  it("converts an outline-shaped model response into scene-breakdown fields", () => {
    const candidate = normalizeAiFilmEpisodeBreakdownCandidate({
      scenes: [1, 2, 3, 4].map((number) => ({
        sceneNumber: number,
        title: `Scene ${number}`,
        synopsis: `The story advances in scene ${number}.`,
        continuityStart: "Night, same location, coat and phone remain consistent.",
        continuityEnd: "The characters leave with the same emotional state and prop.",
      })),
    }, 300);
    const parsed = AiFilmEpisodeBreakdownSchema.parse(candidate);
    expect(parsed.scenes).toHaveLength(4);
    expect(parsed.scenes.reduce((total, scene) => total + scene.targetDurationSeconds, 0)).toBe(300);
    expect(parsed.scenes[0]?.heading).toBe("Scene 1");
    expect(parsed.scenes[0]?.continuityIn).toContain("Night");
  });

  it("unwraps a coverage wrapper returned by the planner", () => {
    const candidate = normalizeAiFilmSceneCoverageCandidate({ coverage: { shots: [{ shotNumber: 1, durationSeconds: 6 }] } });
    expect(candidate).toEqual({ shots: [{ shotNumber: 1, durationSeconds: 6 }] });
  });

  it("unwraps array coverage and nested episode envelopes", () => {
    expect(normalizeAiFilmSceneCoverageCandidate({ coverage: [{ shotNumber: 1 }] })).toEqual({ shots: [{ shotNumber: 1 }] });
    const candidate = normalizeAiFilmEpisodeBreakdownCandidate({ title: "Episode", episode: { scenes: [{ title: "Opening", synopsis: "The story begins." }, { title: "Turn", synopsis: "The conflict grows." }, { title: "Choice", synopsis: "The lead chooses." }, { title: "End", synopsis: "The episode ends." }] } }, 300);
    expect(AiFilmEpisodeBreakdownSchema.parse(candidate).scenes).toHaveLength(4);
  });

  it("accepts alternate shot field names from the planner", () => {
    const candidate = normalizeAiFilmSceneShots({ coverage: [{ shotType: "wide establishing shot", duration: 6, camera: "slow dolly", description: "A train arrives at the station." }] }, {
      targetRuntimeSeconds: 6,
      characterNames: [],
      locationNames: ["Central station"],
      continuityIn: "Night at the station.",
      continuityOut: "The train departs.",
    });
    expect(candidate).toMatchObject({ shots: [{ shotNumber: 1, durationSeconds: 6, cameraDirection: "slow dolly", locationName: "Central station" }] });
    expect(AiFilmSceneShotListSchema.safeParse(candidate).success).toBe(true);
  });

  it("unwraps nested scene envelopes and snake_case shot fields", () => {
    const candidate = normalizeAiFilmSceneShots({ scene: { shot_list: [{ shot_number: 1, duration_seconds: "6", camera_direction: "slow dolly", description: "A train arrives at the station." }] } }, {
      targetRuntimeSeconds: 6,
      characterNames: [],
      locationNames: ["Central station"],
      continuityIn: "Night at the station.",
      continuityOut: "The train departs.",
    });
    expect(candidate).toMatchObject({ shots: [{ shotNumber: 1, durationSeconds: 6, cameraDirection: "slow dolly", locationName: "Central station" }] });
    expect(AiFilmSceneShotListSchema.safeParse(candidate).success).toBe(true);
  });

  it("expands under-covered scenes and trims over-covered scenes to satisfy the target runtime", () => {
    const baseShot = { shotType: "medium shot", durationSeconds: 15, camera: "locked camera", description: "A character reacts to the discovery." };
    const underCovered = normalizeAiFilmSceneShots({ shots: [1, 2, 3].map((shotNumber) => ({ ...baseShot, shotNumber })) }, {
      targetRuntimeSeconds: 90,
      characterNames: [],
      locationNames: ["Warehouse"],
      continuityIn: "The search continues.",
      continuityOut: "The clue is found.",
    });
    const underParsed = AiFilmSceneShotListSchema.parse(underCovered);
    expect(underParsed.shots).toHaveLength(6);
    expect(underParsed.shots.reduce((total, shot) => total + shot.durationSeconds, 0)).toBe(90);
    expect(underParsed.shots.map((shot) => shot.shotNumber)).toEqual([1, 2, 3, 4, 5, 6]);

    const overCovered = normalizeAiFilmSceneShots({ shots: Array.from({ length: 20 }, () => baseShot) }, {
      targetRuntimeSeconds: 30,
      characterNames: [],
      locationNames: ["Warehouse"],
      continuityIn: "The search continues.",
      continuityOut: "The clue is found.",
    });
    const overParsed = AiFilmSceneShotListSchema.parse(overCovered);
    expect(overParsed.shots).toHaveLength(10);
    expect(overParsed.shots.reduce((total, shot) => total + shot.durationSeconds, 0)).toBe(30);
    expect(overParsed.shots.map((shot) => shot.shotNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("truncates overlong fields and caps character lists before schema validation", () => {
    const characterNames = Array.from({ length: 10 }, (_, index) => `Character ${index + 1}`);
    const candidate = normalizeAiFilmSceneShots({ shots: [{
      shotNumber: 9,
      durationSeconds: 6,
      prompt: "P".repeat(1500),
      cameraDirection: "C".repeat(500),
      action: "A".repeat(600),
      dialogue: "D".repeat(800),
      continuityIn: "I".repeat(500),
      continuityOut: "O".repeat(500),
      characterNames,
      locationName: "Central station",
    }] }, {
      targetRuntimeSeconds: 6,
      characterNames,
      locationNames: ["Central station"],
      continuityIn: "Night at the station.",
      continuityOut: "The train departs.",
    });
    const parsed = AiFilmSceneShotListSchema.parse(candidate);
    expect(parsed.shots[0]).toMatchObject({ shotNumber: 1, durationSeconds: 6 });
    expect(parsed.shots[0]?.prompt).toHaveLength(1200);
    expect(parsed.shots[0]?.cameraDirection).toHaveLength(400);
    expect(parsed.shots[0]?.action).toHaveLength(500);
    expect(parsed.shots[0]?.dialogue).toHaveLength(600);
    expect(parsed.shots[0]?.characterNames).toHaveLength(8);
  });

  it("rebalances alternate shot durations to the scene runtime when possible", () => {
    const candidate = normalizeAiFilmSceneShots({ shots: [1, 2, 3].map((shotNumber) => ({ shotNumber, shotType: "medium shot", duration: 3, camera: "locked camera", description: "A character reacts to the discovery." })) }, {
      targetRuntimeSeconds: 30,
      characterNames: [],
      locationNames: ["Warehouse"],
      continuityIn: "The search continues.",
      continuityOut: "The clue is found.",
    });
    expect(candidate && typeof candidate === "object" && "shots" in candidate ? candidate.shots.reduce((total, shot) => total + shot.durationSeconds, 0) : 0).toBe(30);
  });

  it("wraps and expands a direct single-scene response", () => {
    const candidate = normalizeAiFilmEpisodeBreakdownCandidate({
      sceneNumber: 1,
      title: "The arrival",
      targetDurationSeconds: 60,
      screenplay: "A train arrives and the lead notices a signal in the window.",
      continuityInput: "Night at the station.",
      continuityOutput: "The lead follows the signal.",
      cameraIntention: "Slow dolly toward the platform.",
    }, 600);
    const parsed = AiFilmEpisodeBreakdownSchema.parse(candidate);
    expect(parsed.scenes).toHaveLength(4);
    expect(parsed.scenes.reduce((total, scene) => total + scene.targetDurationSeconds, 0)).toBe(600);
    expect(parsed.scenes[0]?.continuityIn).toContain("Night");
  });
});
