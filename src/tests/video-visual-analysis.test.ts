import { describe, expect, it } from "vitest";
import { validateVideoVisualAnalysis } from "@/lib/video-visual-analysis";

const analysis = {
  summary: "A short outdoor scene.",
  clips: [{
    clipNumber: 1,
    summary: "A person walks through a garden.",
    highlights: [{
      startSeconds: 1,
      endSeconds: 3,
      description: "The camera follows the walk.",
    }],
  }],
};

describe("video visual analysis", () => {
  it("accepts unique clip highlights within source durations", () => {
    expect(validateVideoVisualAnalysis(analysis, [4])).toEqual(analysis);
  });

  it("rejects timestamps beyond the source clip", () => {
    expect(() => validateVideoVisualAnalysis(analysis, [2])).toThrow(/invalid timestamps/);
  });

  it("rejects duplicate clip entries", () => {
    expect(() => validateVideoVisualAnalysis({
      ...analysis,
      clips: [...analysis.clips, ...analysis.clips],
    }, [4])).toThrow(/duplicate source clip/);
  });
});
