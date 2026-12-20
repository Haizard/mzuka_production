import { describe, it, expect } from "vitest";
import { solveColourMatch, confidenceForStats } from "@/lib/video-edit-colour-match";
import type { ColourStats } from "@/lib/video-edit-colour-match";

function stats(overrides: Partial<ColourStats> = {}): ColourStats {
  return {
    meanLuma: 128, medianLuma: 128, p1: 10, p5: 30, p50: 128, p95: 220, p99: 245,
    meanR: 120, meanG: 125, meanB: 130,
    neutralR: 100, neutralG: 105, neutralB: 110,
    meanSaturation: 0.3, clippedHighlightsPct: 0, crushedBlacksPct: 0, frameCount: 10,
    ...overrides,
  };
}

describe("colour match", () => {
  it("moves a cool target toward a warm reference", () => {
    const ref = stats({ neutralR: 120, neutralG: 105, neutralB: 90 });
    const tgt = stats({ neutralR: 90, neutralG: 105, neutralB: 120 });
    const result = solveColourMatch(ref, tgt, 1);
    expect(result.applied).toBe(true);
    expect(result.deltas.temperature).toBeGreaterThan(0);
  });
  it("scales by strength", () => {
    const ref = stats({ neutralR: 120, neutralG: 105, neutralB: 90 });
    const tgt = stats({ neutralR: 90, neutralG: 105, neutralB: 120 });
    const full = solveColourMatch(ref, tgt, 1);
    const half = solveColourMatch(ref, tgt, 0.5);
    expect(Math.abs(half.deltas.temperature)).toBeLessThan(Math.abs(full.deltas.temperature));
  });
  it("skips saturation for greyscale target", () => {
    const ref = stats();
    const tgt = stats({ meanSaturation: 0.01 });
    const result = solveColourMatch(ref, tgt, 1);
    expect(result.deltas.saturation).toBe(1);
  });
  it("low confidence when clipped", () => {
    const s = stats({ clippedHighlightsPct: 20, frameCount: 2 });
    expect(confidenceForStats(s)).toBeLessThan(0.6);
  });
  it("never exceeds grade ranges", () => {
    const ref = stats({ medianLuma: 200 });
    const tgt = stats({ medianLuma: 50 });
    const result = solveColourMatch(ref, tgt, 1);
    expect(Math.abs(result.deltas.exposure)).toBeLessThanOrEqual(1);
    expect(result.deltas.contrast).toBeGreaterThanOrEqual(0.85);
    expect(result.deltas.contrast).toBeLessThanOrEqual(1.2);
  });
  it("warns on clipped highlights", () => {
    const ref = stats({ clippedHighlightsPct: 15 });
    const tgt = stats();
    const result = solveColourMatch(ref, tgt, 1);
    expect(result.warnings.some((w) => w.includes("clipped"))).toBe(true);
  });
});
