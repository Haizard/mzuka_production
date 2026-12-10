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
    shots: [{
      startSeconds: 0,
      endSeconds: 3.5,
      shotType: "medium shot",
      cameraMovement: "slow pan",
      subjectDescription: "A person crossing the garden",
      confidence: 0.92,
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

  it("rejects a shot interval beyond its source clip", () => {
    expect(() => validateVideoVisualAnalysis({
      ...analysis,
      clips: [{ ...analysis.clips[0]!, shots: [{ ...analysis.clips[0]!.shots![0]!, endSeconds: 5 }] }],
    }, [4])).toThrow(/invalid shot timestamps/);
  });
});
