import { describe, expect, it } from "vitest";
import { createManualVideoEditPlan } from "@/lib/video-edit-plan";
import {
  buildPlannerTranscriptContext,
  findSpeechBoundaryIssues,
  repairSpeechBoundaries,
  type VideoTranscript,
} from "@/lib/video-transcript";

const transcript: VideoTranscript = {
  engine: "WHISPER",
  model: "base",
  clips: [{
    clipNumber: 1,
    language: "en",
    words: [
      { startSeconds: 1, endSeconds: 1.4, text: "Keep" },
      { startSeconds: 1.4, endSeconds: 1.8, text: "the" },
      { startSeconds: 1.8, endSeconds: 2.3, text: "Mango" },
      { startSeconds: 2.3, endSeconds: 2.7, text: "brand" },
      { startSeconds: 3, endSeconds: 3.4, text: "visible." },
    ],
  }],
};

describe("video transcript editing helpers", () => {
  it("keeps requested transcript matches in the planner excerpt", () => {
    const context = buildPlannerTranscriptContext(transcript, "Keep every mention of Mango");
    expect(context.clips[0]?.excerpt).toContain("Mango");
    expect(context.clips[0]?.excerpt).toContain("brand");
    expect(context.truncated).toBe(false);
  });

  it("repairs a trim edge that falls inside a word and clears the warning", () => {
    const plan = createManualVideoEditPlan([5]);
    plan.segments = [{ ...plan.segments[0]!, startSeconds: 1.2, endSeconds: 3.2 }];
    expect(findSpeechBoundaryIssues(plan, transcript)).toHaveLength(2);
    const repaired = repairSpeechBoundaries(plan, transcript);
    expect(findSpeechBoundaryIssues(repaired, transcript)).toHaveLength(0);
    expect(repaired.segments[0]?.startSeconds).toBeCloseTo(1.4, 2);
    expect(repaired.segments[0]?.endSeconds).toBeCloseTo(3, 2);
  });
});
