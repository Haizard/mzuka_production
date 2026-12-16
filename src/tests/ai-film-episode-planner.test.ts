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
