import { describe, expect, it } from "vitest";
import {
  aggregateVideoColorStats,
  applyColorMatchToPlan,
  measureRgbFrame,
  mergeColorMatchIntoGrade,
  solveColorMatch,
  type ClipColorStats,
} from "@/lib/video-color-match";

function stats(overrides: Partial<ClipColorStats> = {}): ClipColorStats {
  return {
    meanLuma: 128,
    medianLuma: 128,
    p1: 10,
    p5: 30,
    p50: 128,
    p95: 220,
    p99: 245,
    meanR: 128,
    meanG: 128,
    meanB: 128,
    neutralR: 128,
    neutralG: 128,
    neutralB: 128,
    saturation: 0.3,
    clippedHighlightsPct: 0,
    crushedBlacksPct: 0,
    frameCount: 10,
    ...overrides,
  };
}

describe("video colour match", () => {
  it("moves a cool target warmer toward a warm reference", () => {
    const reference = stats({ neutralR: 160, neutralG: 120, neutralB: 100 });
    const target = stats({ neutralR: 100, neutralG: 120, neutralB: 160 });
    const result = solveColorMatch(reference, target);
    expect(result.grade.temperature ?? 0).toBeGreaterThan(0);
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  it("equalizes median luma between darker and brighter clips", () => {
    const reference = stats({ medianLuma: 180, meanLuma: 180 });
    const target = stats({ medianLuma: 90, meanLuma: 90 });
    const result = solveColorMatch(reference, target);
    expect(result.grade.exposure ?? 0).toBeGreaterThan(0);
  });

  it("returns low confidence and no grade for heavily clipped targets", () => {
    const reference = stats();
    const target = stats({ clippedHighlightsPct: 60, crushedBlacksPct: 40 });
    const result = solveColorMatch(reference, target);
    expect(result.confidence).toBeLessThan(0.35);
    expect(result.grade).toEqual({});
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it("never returns values outside the grade schema ranges", () => {
    const reference = stats({ medianLuma: 250, p99: 255, p1: 0, saturation: 1, neutralR: 255, neutralB: 1, neutralG: 255 });
    const target = stats({ medianLuma: 5, p99: 5, p1: 5, saturation: 0.01, neutralR: 1, neutralB: 255, neutralG: 1 });
    const result = solveColorMatch(reference, target);
    const g = result.grade;
    expect(g.exposure).toBeGreaterThanOrEqual(-1);
    expect(g.exposure).toBeLessThanOrEqual(1);
    expect(g.temperature).toBeGreaterThanOrEqual(-0.6);
    expect(g.temperature).toBeLessThanOrEqual(0.6);
    expect(g.contrast).toBeGreaterThanOrEqual(0.85);
    expect(g.contrast).toBeLessThanOrEqual(1.2);
    expect(g.saturation).toBeGreaterThanOrEqual(0.85);
    expect(g.saturation).toBeLessThanOrEqual(1.15);
  });

  it("scales the result by strength", () => {
    const reference = stats({ medianLuma: 160 });
    const target = stats({ medianLuma: 110 });
    const full = solveColorMatch(reference, target, { strength: 1 });
    const half = solveColorMatch(reference, target, { strength: 0.5 });
    expect(Math.abs(half.grade.exposure ?? 0)).toBeLessThan(Math.abs(full.grade.exposure ?? 0));
  });

  it("merges a match into an existing grade and clamps the result", () => {
    const merged = mergeColorMatchIntoGrade(
      { exposure: 1.9, contrast: 1.9, saturation: 1.9, temperature: 0.9 },
      { exposure: 0.5, contrast: 1.2, saturation: 1.15, temperature: 0.5 }
    );
    expect(merged.exposure).toBe(2);
    expect(merged.contrast).toBe(2);
    expect(merged.saturation).toBe(2);
    expect(merged.temperature).toBe(1);
  });

  it("measures raw pixels and aggregates frames", () => {
    const pixels = new Uint8Array(4 * 4 * 3);
    for (let i = 0; i < pixels.length; i += 3) {
      pixels[i] = 100;
      pixels[i + 1] = 100;
      pixels[i + 2] = 100;
    }
    const frame = measureRgbFrame(pixels, 4, 4, 3);
    expect(frame.meanLuma).toBeCloseTo(100, 1);
    expect(frame.saturation).toBeCloseTo(0, 5);
    const aggregated = aggregateVideoColorStats([frame, frame]);
    expect(aggregated?.frameCount).toBe(2);
    expect(aggregated?.meanLuma).toBeCloseTo(100, 1);
  });

  it("applies a match to a plan and writes the report", () => {
    const plan = {
      title: "Match",
      segments: [
        { clipNumber: 1, grade: undefined },
        { clipNumber: 2, grade: { temperature: 0.1 } },
      ],
    };
    const reference = stats({ neutralR: 160, neutralG: 120, neutralB: 100, medianLuma: 170 });
    const target = stats({ neutralR: 100, neutralG: 120, neutralB: 160, medianLuma: 100 });
    const { plan: matched, targets } = applyColorMatchToPlan(plan, 1, [2], { 1: reference, 2: target }, 1);
    expect(matched.segments[1]?.grade?.temperature).toBeGreaterThan(0.1);
    expect(matched.matchReport?.referenceClipNumber).toBe(1);
    expect(matched.matchReport?.targets[0]?.clipNumber).toBe(2);
    expect(targets.length).toBe(1);
  });
});
