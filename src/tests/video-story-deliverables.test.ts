import { describe, expect, it } from "vitest";
import { buildVideoStoryDeliverablePrompt, VIDEO_STORY_DELIVERABLES } from "@/lib/video-story-deliverables";

describe("production story deliverable presets", () => {
  it("defines a consistent social, cinematic, and short-form set", () => {
    expect(VIDEO_STORY_DELIVERABLES.map(({ aspectRatio, durationSeconds }) => [aspectRatio, durationSeconds])).toEqual([
      ["9:16", 30], ["16:9", 60], ["9:16", 15],
    ]);
  });

  it("combines creative direction without exceeding the planner prompt limit", () => {
    const prompt = buildVideoStoryDeliverablePrompt("vertical_teaser", "warm color, natural audio");
    expect(prompt).toContain("30-second vertical teaser");
    expect(prompt).toContain("warm color, natural audio");
    expect(prompt.length).toBeLessThanOrEqual(2000);
    expect(() => buildVideoStoryDeliverablePrompt("unknown")).toThrow(/Unknown story deliverable/);
  });
});
