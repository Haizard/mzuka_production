import { describe, expect, it } from "vitest";
import type { VideoEditPlan } from "@/lib/video-edit-plan";
import {
  findSilenceCandidates,
  getFillerWords,
  intersectSilenceRanges,
  isFillerWord,
  removeRangesFromPlan,
} from "@/lib/video-text-editing";

const basePlan: VideoEditPlan = {
  title: "Text edit",
  aspectRatio: "16:9",
  frameRate: 30,
  quality: "preview",
  framing: "fit",
  style: "natural",
  audio: "original",
  musicVolume: 0.25,
  transition: "cut",
  transitionDurationSeconds: 0.3,
  segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 10, speed: 1, volume: 1, hardCutAfter: false }],
  videoLayers: [],
  overlays: [],
  markers: [],
};

describe("Gap 13 — text-based editing", () => {
  it("removes a range from a segment and keeps the remainder", () => {
    const { plan, shifts } = removeRangesFromPlan(basePlan, [{ clipNumber: 1, startSeconds: 3, endSeconds: 5 }]);
    expect(plan.segments).toHaveLength(2);
    expect(plan.segments[0]).toMatchObject({ startSeconds: 0, endSeconds: 3 });
    expect(plan.segments[1]).toMatchObject({ startSeconds: 5, endSeconds: 10 });
    expect(shifts).toHaveLength(1);
    expect(shifts[0].deltaSeconds).toBe(2);
  });

  it("drops a segment that becomes too short", () => {
    const { plan } = removeRangesFromPlan(basePlan, [{ clipNumber: 1, startSeconds: 0.1, endSeconds: 9.9 }], 0.5);
    // left piece 0.1s < 0.5 dropped, right piece 0.1s dropped -> no segments -> returns original
    expect(plan.segments).toEqual(basePlan.segments);
  });

  it("returns original plan when no segments remain", () => {
    const plan: VideoEditPlan = { ...basePlan, segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false }] };
    const { plan: out } = removeRangesFromPlan(plan, [{ clipNumber: 1, startSeconds: 0, endSeconds: 2 }]);
    expect(out.segments).toEqual(plan.segments);
  });

  it("language-aware filler words", () => {
    expect(isFillerWord("um", "en")).toBe(true);
    expect(isFillerWord("like", "en")).toBe(true);
    expect(isFillerWord("euh", "fr")).toBe(true);
    expect(isFillerWord("um", "fr")).toBe(false);
    expect(getFillerWords("es").has("este")).toBe(true);
  });

  it("intersects transcript gaps with silence ranges", () => {
    const result = intersectSilenceRanges(
      [{ startSeconds: 2, endSeconds: 6 }],
      [{ startSeconds: 3, endSeconds: 5 }, { startSeconds: 7, endSeconds: 8 }]
    );
    expect(result).toEqual([{ startSeconds: 3, endSeconds: 5 }]);
  });

  it("finds silence candidates from word gaps", () => {
    const words = [
      { startSeconds: 0, endSeconds: 1 },
      { startSeconds: 2.5, endSeconds: 3 },
    ];
    expect(findSilenceCandidates(words, 0.7)).toEqual([{ startSeconds: 1, endSeconds: 2.5 }]);
  });
});
