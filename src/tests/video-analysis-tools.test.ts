import { describe, expect, it } from "vitest";
import { searchVideoAnalysis, summarizeVideoCoverage } from "@/lib/video-analysis-tools";

const clips = [{
  clipNumber: 1,
  summary: "Wedding highlights",
  highlights: [{ startSeconds: 4, endSeconds: 6, description: "The couple share a joyful embrace." }],
  dialogue: [{ startSeconds: 6, endSeconds: 7, speaker: "Maya", text: "I am so happy we are here." }],
  audioHighlights: [{ startSeconds: 7, endSeconds: 8, kind: "MUSIC", description: "Upbeat string music rises." }],
  shots: [
    { startSeconds: 1, endSeconds: 2, shotType: "Wide establishing", cameraMovement: "slow pan", subjectDescription: "Wedding venue and guests", confidence: 0.9 },
    { startSeconds: 2, endSeconds: 3, shotType: "Close-up", cameraMovement: "static", subjectDescription: "Bride's ring and hands", confidence: 0.8 },
  ],
}];

describe("video analysis search and coverage", () => {
  it("finds semantically related footage and ranks specific shot matches", () => {
    const hits = searchVideoAnalysis(clips, "people at the wedding");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((hit) => hit.description.includes("Wedding venue"))).toBe(true);
    expect(hits[0].score).toBeGreaterThan(0);
    expect(searchVideoAnalysis(clips, "   ")).toEqual([]);
    expect(searchVideoAnalysis(clips, "Maya happy").some((hit) => hit.description.includes("I am so happy"))).toBe(true);
    expect(searchVideoAnalysis(clips, "upbeat song").some((hit) => hit.description.includes("string music"))).toBe(true);
  });

  it("summarizes shot coverage and flags unobserved coverage categories", () => {
    const report = summarizeVideoCoverage(clips);
    expect(report.shotCount).toBe(2);
    expect(report.categories.find((category) => category.label === "Wide / establishing")?.present).toBe(true);
    expect(report.categories.find((category) => category.label === "Medium / interaction")?.present).toBe(false);
    expect(report.warnings).toContain("No medium / interaction detected in the analyzed footage.");
  });
});
