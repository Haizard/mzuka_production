// Multi-camera colour match helpers (docs/editor-production-gaps.md, Gap 2).
// Pure functions: measure a frame, aggregate clip stats, solve safe grade deltas.
import { VideoEditGradeSchema, type VideoEditGrade } from "@/lib/video-edit-plan";

export type VideoColorFrameStats = {
  meanLuma: number;
  medianLuma: number;
  p1: number;
  p5: number;
  p50: number;
  p95: number;
  p99: number;
  meanR: number;
  meanG: number;
  meanB: number;
  neutralR: number;
  neutralG: number;
  neutralB: number;
  saturation: number;
  clippedHighlightsPct: number;
  crushedBlacksPct: number;
};

export type ClipColorStats = VideoColorFrameStats & { frameCount: number };

export type ColorMatchGrade = {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
};

export type ColorMatchResult = {
  grade: Partial<ColorMatchGrade>;
  deltas: ColorMatchGrade;
  confidence: number;
  warnings: string[];
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = clamp(Math.round((p / 100) * (sorted.length - 1)), 0, sorted.length - 1);
  return sorted[index]!;
}

/**
 * Measure colour statistics from raw RGB or RGBA pixels (0..255).
 * Large frames are sampled so the cost stays small.
 */
export function measureRgbFrame(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  channels = 3
): VideoColorFrameStats {
  const totalPixels = Math.max(1, Math.floor(width) * Math.floor(height));
  const stride = Math.max(1, Math.floor(totalPixels / 20000));
  const lumas: number[] = [];
  let sumLuma = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumSat = 0;
  let sampled = 0;
  let neutralCount = 0;
  let neutralR = 0;
  let neutralG = 0;
  let neutralB = 0;
  let clipped = 0;
  let crushed = 0;

  for (let pixel = 0; pixel < totalPixels; pixel += stride) {
    const offset = pixel * channels;
    if (offset + 2 >= pixels.length) break;
    const r = pixels[offset]!;
    const g = pixels[offset + 1]!;
    const b = pixels[offset + 2]!;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;

    lumas.push(luma);
    sumLuma += luma;
    sumR += r;
    sumG += g;
    sumB += b;
    sumSat += sat;
    if (luma >= 250) clipped += 1;
    if (luma <= 5) crushed += 1;
    if (sat < 0.15) {
      neutralCount += 1;
      neutralR += r;
      neutralG += g;
      neutralB += b;
    }
    sampled += 1;
  }

  lumas.sort((a, b) => a - b);
  const safeSampled = Math.max(1, sampled);
  const fallbackR = sumR / safeSampled;
  const fallbackG = sumG / safeSampled;
  const fallbackB = sumB / safeSampled;
  const neutralDenominator = neutralCount > 0 ? neutralCount : safeSampled;

  return {
    meanLuma: sumLuma / safeSampled,
    medianLuma: percentile(lumas, 50),
    p1: percentile(lumas, 1),
    p5: percentile(lumas, 5),
    p50: percentile(lumas, 50),
    p95: percentile(lumas, 95),
    p99: percentile(lumas, 99),
    meanR: fallbackR,
    meanG: fallbackG,
    meanB: fallbackB,
    neutralR: neutralCount > 0 ? neutralR / neutralDenominator : fallbackR,
    neutralG: neutralCount > 0 ? neutralG / neutralDenominator : fallbackG,
    neutralB: neutralCount > 0 ? neutralB / neutralDenominator : fallbackB,
    saturation: sumSat / safeSampled,
    clippedHighlightsPct: (clipped / safeSampled) * 100,
    crushedBlacksPct: (crushed / safeSampled) * 100,
  };
}

/** Average a set of per-frame statistics into one clip-level summary. */
export function aggregateVideoColorStats(frames: VideoColorFrameStats[]): ClipColorStats | null {
  if (frames.length === 0) return null;
  const keys: Array<keyof VideoColorFrameStats> = [
    "meanLuma", "medianLuma", "p1", "p5", "p50", "p95", "p99",
    "meanR", "meanG", "meanB", "neutralR", "neutralG", "neutralB",
    "saturation", "clippedHighlightsPct", "crushedBlacksPct",
  ];
  const result = { frameCount: frames.length } as ClipColorStats;
  for (const key of keys) {
    result[key] = frames.reduce((sum, frame) => sum + frame[key], 0) / frames.length;
  }
  return result;
}

/**
 * Compute a safe colour-match grade for a target clip so it looks closer to the reference.
 * Deltas are capped so the solver never pushes values outside VideoEditGradeSchema ranges.
 */
export function solveColorMatch(
  reference: ClipColorStats,
  target: ClipColorStats,
  options: { strength?: number } = {}
): ColorMatchResult {
  const strength = clamp(options.strength ?? 1, 0, 1);
  const warnings: string[] = [];
  let confidence = 1;

  if (target.clippedHighlightsPct > 10) {
    warnings.push("Target clip has clipped highlights; white balance is less accurate.");
    confidence -= Math.min(0.4, target.clippedHighlightsPct / 50);
  }
  if (target.crushedBlacksPct > 10) {
    warnings.push("Target clip has crushed blacks; shadow match is less accurate.");
    confidence -= Math.min(0.3, target.crushedBlacksPct / 60);
  }
  if (reference.clippedHighlightsPct > 15) {
    warnings.push("Reference clip has clipped highlights; the match may be unreliable.");
    confidence -= 0.2;
  }
  if (target.frameCount <= 1 || reference.frameCount <= 1) {
    warnings.push("Only one frame was measured; confidence is lower.");
    confidence -= 0.15;
  }
  confidence = clamp(confidence, 0, 1);

  const neutralTarget = target.medianLuma || target.meanLuma || 1;
  const neutralReference = reference.medianLuma || reference.meanLuma || 1;
  const exposureDelta = clamp(Math.log2(neutralReference / Math.max(1, neutralTarget)), -1, 1) * strength;

  // White balance from low-saturation patches. Warm light raises R/B.
  const refTempRatio = reference.neutralR / Math.max(1, reference.neutralB);
  const targetTempRatio = target.neutralR / Math.max(1, target.neutralB);
  const temperatureDelta = clamp((refTempRatio - targetTempRatio) * 1.5, -0.6, 0.6) * strength;

  const refGreen = reference.neutralG / Math.max(1, (reference.neutralR + reference.neutralB) / 2);
  const targetGreen = target.neutralG / Math.max(1, (target.neutralR + target.neutralB) / 2);
  const tintDelta = clamp((refGreen - targetGreen) * 1.5, -0.6, 0.6) * strength;

  const refSpread = Math.max(1, reference.p95 - reference.p5);
  const targetSpread = Math.max(1, target.p95 - target.p5);
  const contrastRatio = clamp(refSpread / targetSpread, 0.85, 1.2);
  const contrastDelta = (contrastRatio - 1) * strength;

  const refSaturation = Math.max(0.001, reference.saturation);
  const targetSaturation = Math.max(0.001, target.saturation);
  const saturationRatio = clamp(refSaturation / targetSaturation, 0.85, 1.15);
  const saturationDelta = (saturationRatio - 1) * strength;

  const whitesDelta = clamp(((reference.p99 - target.p99) / 255) * 2, -0.35, 0.35) * strength;
  const blacksDelta = clamp(((reference.p1 - target.p1) / 255) * 2, -0.35, 0.35) * strength;
  const shadowsDelta = clamp(blacksDelta, -0.35, 0.35);
  const highlightsDelta = clamp(whitesDelta, -0.35, 0.35);

  const deltas: ColorMatchGrade = {
    exposure: round4(exposureDelta),
    contrast: round4(contrastRatio === 1 ? 1 : clamp(1 + contrastDelta, 0.85, 1.2)),
    saturation: round4(saturationRatio === 1 ? 1 : clamp(1 + saturationDelta, 0.85, 1.15)),
    temperature: round4(temperatureDelta),
    tint: round4(tintDelta),
    highlights: round4(highlightsDelta),
    shadows: round4(shadowsDelta),
    whites: round4(whitesDelta),
    blacks: round4(blacksDelta),
  };

  if (confidence < 0.35) {
    warnings.push("Confidence is low; the match was not applied.");
    return { grade: {}, deltas, confidence: round4(confidence), warnings };
  }

  const grade: Partial<ColorMatchGrade> = {
    exposure: deltas.exposure,
    contrast: deltas.contrast,
    saturation: deltas.saturation,
    temperature: deltas.temperature,
    tint: deltas.tint,
    highlights: deltas.highlights,
    shadows: deltas.shadows,
    whites: deltas.whites,
    blacks: deltas.blacks,
  };
  return { grade, deltas, confidence: round4(confidence), warnings };
}

export type ColorMatchPlanReport = {
  referenceClipNumber: number;
  strength: number;
  generatedAt: string;
  targets: Array<{ clipNumber: number; confidence: number; warnings: string[] }>;
};

type MatchableSegment = { clipNumber: number; grade?: Partial<VideoEditGrade> };

/**
 * Apply a camera colour match to a plan: solve each target against the reference and
 * write the result into the segment grades, then return the new plan and report.
 * Only primary V1 segments are touched. No new render filters are needed.
 */
export function applyColorMatchToPlan<T extends { segments: MatchableSegment[]; matchReport?: ColorMatchPlanReport }>(
  plan: T,
  referenceClipNumber: number,
  targetClipNumbers: number[],
  statsByClipNumber: Record<number, ClipColorStats>,
  strength = 1
): { plan: T; targets: Array<{ clipNumber: number; confidence: number; warnings: string[] }> } {
  const reference = statsByClipNumber[referenceClipNumber];
  if (!reference) throw new Error("The reference clip has no colour statistics.");
  const targets = targetClipNumbers
    .filter((clipNumber) => clipNumber !== referenceClipNumber)
    .filter((clipNumber) => Boolean(statsByClipNumber[clipNumber]));
  const targetReports: Array<{ clipNumber: number; confidence: number; warnings: string[] }> = [];
  const segmentUpdates = new Map<number, VideoEditGrade>();

  for (const clipNumber of targets) {
    const target = statsByClipNumber[clipNumber]!;
    const solved = solveColorMatch(reference, target, { strength });
    targetReports.push({ clipNumber, confidence: solved.confidence, warnings: solved.warnings });
    if (!Object.keys(solved.grade).length) continue;
    const current = plan.segments.find((segment) => segment.clipNumber === clipNumber)?.grade;
    segmentUpdates.set(clipNumber, mergeColorMatchIntoGrade(current, solved.grade, strength));
  }

  const nextPlan: T = {
    ...plan,
    segments: plan.segments.map((segment) =>
      segmentUpdates.has(segment.clipNumber)
        ? { ...segment, grade: segmentUpdates.get(segment.clipNumber) }
        : segment
    ),
    matchReport: {
      referenceClipNumber,
      strength: clamp(strength, 0, 1),
      generatedAt: new Date().toISOString(),
      targets: targetReports,
    },
  };
  return { plan: nextPlan, targets: targetReports };
}

/**
 * Merge a solved match into an existing clip grade. Offset fields add; contrast and
 * saturation multiply. Result is clamped to VideoEditGradeSchema ranges.
 */
export function mergeColorMatchIntoGrade(
  existing: Partial<VideoEditGrade> | undefined,
  match: Partial<ColorMatchGrade>,
  strength = 1
): VideoEditGrade {
  const base = VideoEditGradeSchema.parse(existing ?? {});
  const s = clamp(strength, 0, 1);
  const merged: VideoEditGrade = {
    ...base,
    exposure: clamp(base.exposure + (match.exposure ?? 0) * s, -2, 2),
    contrast: clamp(base.contrast * (1 + ((match.contrast ?? 1) - 1) * s), 0.5, 2),
    saturation: clamp(base.saturation * (1 + ((match.saturation ?? 1) - 1) * s), 0, 2),
    temperature: clamp(base.temperature + (match.temperature ?? 0) * s, -1, 1),
    tint: clamp(base.tint + (match.tint ?? 0) * s, -1, 1),
    highlights: clamp(base.highlights + (match.highlights ?? 0) * s, -1, 1),
    shadows: clamp(base.shadows + (match.shadows ?? 0) * s, -1, 1),
    whites: clamp((base.whites ?? 0) + (match.whites ?? 0) * s, -1, 1),
    blacks: clamp((base.blacks ?? 0) + (match.blacks ?? 0) * s, -1, 1),
  };
  return merged;
}
