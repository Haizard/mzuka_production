import { describe, expect, it } from "vitest";
import { VideoEditPlanSchema } from "@/lib/video-edit-plan";
import { buildAudioCleanupPlan, buildShortFormRepurposeRequests, findTranscriptPhraseMatches, removeTranscriptMatchesFromPlan } from "@/lib/video-editor-automation";

const transcript = {
  engine: "WHISPER" as const,
  model: "base" as const,
  clips: [{ clipNumber: 1, language: "en", words: [
    { startSeconds: 0, endSeconds: 0.5, text: "Welcome" },
    { startSeconds: 0.6, endSeconds: 1.1, text: "to" },
    { startSeconds: 1.2, endSeconds: 1.8, text: "Muzuka" },
    { startSeconds: 2.2, endSeconds: 2.7, text: "today" },
  ] }],
};

const plan = VideoEditPlanSchema.parse({
  title: "Test", summary: "Test", frameRate: 30, aspectRatio: "16:9", quality: "preview", framing: "fit", style: "natural", audio: "original", transition: "cut", transitionDurationSeconds: 0.3,
  segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 4, speed: 1, volume: 1, hardCutAfter: false }],
  videoLayers: [], overlays: [], captions: [], shapes: [],
});

describe("video editor automation", () => {
  it("finds exact phrase matches by word timing", () => {
    expect(findTranscriptPhraseMatches(transcript, "to muzuka")).toEqual([{ clipNumber: 1, startSeconds: 0.6, endSeconds: 1.8, text: "to Muzuka" }]);
  });

  it("removes a transcript phrase by splitting the edit segment", () => {
    const updated = removeTranscriptMatchesFromPlan(plan, findTranscriptPhraseMatches(transcript, "to muzuka"));
    expect(updated.segments).toHaveLength(2);
    expect(updated.segments[0]?.endSeconds).toBe(0.6);
    expect(updated.segments[1]?.startSeconds).toBe(1.8);
  });

  it("builds three mobile repurpose variants", () => {
    expect(buildShortFormRepurposeRequests("Wedding master").map((item) => item.name)).toEqual(["REEL", "SHORT", "STORY"]);
  });

  it("builds deterministic voice cleanup settings", () => {
    expect(buildAudioCleanupPlan({}).filters).toEqual(["afftdn", "highpass=80", "lowpass=12000", "acompressor", "loudnorm=I=-16:TP=-1.5:LRA=11"]);
  });
});
