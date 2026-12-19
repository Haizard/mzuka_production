export type ColourStats = {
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
  meanSaturation: number;
  clippedHighlightsPct: number;
  crushedBlacksPct: number;
  frameCount: number;
};

export type ColourMatchDeltas = {
  exposure: number;
  temperature: number;
  tint: number;
  contrast: number;
  saturation: number;
  whites: number;
  blacks: number;
};

export type ColourMatchResult = {
  deltas: ColourMatchDeltas;
  confidence: number;
  warnings: string[];
  applied: boolean;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function confidenceForStats(stats: ColourStats): number {
  let c = 1;
  if (stats.frameCount < 5) c -= 0.3;
  if (stats.clippedHighlightsPct > 5) c -= 0.2;
  if (stats.crushedBlacksPct > 5) c -= 0.2;
  if (stats.meanSaturation < 0.05) c -= 0.1;
  return clamp(c, 0, 1);
}

export function solveColourMatch(
  reference: ColourStats,
  target: ColourStats,
  strength = 1
): ColourMatchResult {
  const warnings: string[] = [];
  const refConf = confidenceForStats(reference);
  const tgtConf = confidenceForStats(target);
  const confidence = (refConf + tgtConf) / 2;

  if (reference.clippedHighlightsPct > 10) warnings.push("Reference has clipped highlights; white balance is less accurate.");
  if (target.clippedHighlightsPct > 10) warnings.push("Target has clipped highlights; match may be off.");
  if (reference.crushedBlacksPct > 10) warnings.push("Reference has crushed blacks.");
  if (target.crushedBlacksPct > 10) warnings.push("Target has crushed blacks.");
  if (target.meanSaturation < 0.05) warnings.push("Target is nearly greyscale; saturation match skipped.");

  // exposure from median luma ratio
  const lumaRatio = reference.medianLuma > 0 ? target.medianLuma / reference.medianLuma : 1;
  const exposureDelta = clamp(Math.log2(Math.max(0.25, Math.min(4, lumaRatio))) * -1, -1, 1);

  // white balance from neutral patch
  const refNeutralSum = reference.neutralR + reference.neutralG + reference.neutralB;
  const tgtNeutralSum = target.neutralR + target.neutralG + target.neutralB;
  const refR = refNeutralSum > 0 ? reference.neutralR / refNeutralSum : 1 / 3;
  const refB = refNeutralSum > 0 ? reference.neutralB / refNeutralSum : 1 / 3;
  const tgtR = tgtNeutralSum > 0 ? target.neutralR / tgtNeutralSum : 1 / 3;
  const tgtB = tgtNeutralSum > 0 ? target.neutralB / tgtNeutralSum : 1 / 3;
  const temperatureDelta = clamp((refR - tgtR) * 2 - (refB - tgtB) * 2, -0.6, 0.6);
  const tgtG = tgtNeutralSum > 0 ? target.neutralG / tgtNeutralSum : 1 / 3;
  const refG = refNeutralSum > 0 ? reference.neutralG / refNeutralSum : 1 / 3;
  const tintDelta = clamp((tgtG - refG) * 2, -0.6, 0.6);

  // contrast from 5-95 spread
  const refSpread = reference.p95 - reference.p5;
  const tgtSpread = target.p95 - target.p5;
  const contrastRatio = refSpread > 0 ? tgtSpread / refSpread : 1;
  const contrastDelta = clamp(contrastRatio, 0.85, 1.2);

  // whites/blacks from percentiles
  const whitesDelta = clamp((reference.p99 - target.p99) / 255, -0.35, 0.35);
  const blacksDelta = clamp((reference.p1 - target.p1) / 255, -0.35, 0.35);

  // saturation
  const satRatio = reference.meanSaturation > 0 ? target.meanSaturation / reference.meanSaturation : 1;
  const saturationDelta = target.meanSaturation < 0.05 ? 1 : clamp(satRatio, 0.85, 1.15);

  const s = clamp(strength, 0, 1);
  const deltas: ColourMatchDeltas = {
    exposure: exposureDelta * s,
    temperature: temperatureDelta * s,
    tint: tintDelta * s,
    contrast: 1 + (contrastDelta - 1) * s,
    saturation: 1 + (saturationDelta - 1) * s,
    whites: whitesDelta * s,
    blacks: blacksDelta * s,
  };

  const applied = confidence >= 0.4;
  if (!applied) warnings.push("Confidence too low; no change applied.");

  return { deltas, confidence, warnings, applied };
}

