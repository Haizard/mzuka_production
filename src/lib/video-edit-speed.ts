import { z } from "zod";

/**
 * Speed ramps, freeze frames and the shared duration math for them
 * (docs/editor-production-gaps.md Gap 4).
 *
 * Curve point times are seconds inside the clip's selected source range, so a
 * segment from 10s to 20s with points at 0 and 10 is valid. Points outside the
 * first/last point keep the first/last speed constant.
 */

/** Below this speed stretched audio sounds robotic; offer "keep audio natural". */
export const KEEP_AUDIO_NATURAL_BELOW_SPEED = 0.5;

export const SPEED_CURVE_MIN_SPEED = 0.1;
export const SPEED_CURVE_MAX_SPEED = 4;
export const SPEED_CURVE_MIN_POINTS = 2;
export const SPEED_CURVE_MAX_POINTS = 12;
export const SPEED_CURVE_PIECES = 16;
export const FREEZE_FRAME_MIN_SECONDS = 0.1;
export const FREEZE_FRAME_MAX_SECONDS = 60;

export const VideoEditSpeedPointSchema = z.object({
  timeSeconds: z.number().finite().min(0),
  speed: z.number().finite().min(SPEED_CURVE_MIN_SPEED).max(SPEED_CURVE_MAX_SPEED),
}).strict();

export const VideoEditSpeedCurveSchema = z.object({
  points: z.array(VideoEditSpeedPointSchema).min(SPEED_CURVE_MIN_POINTS).max(SPEED_CURVE_MAX_POINTS),
  easing: z.enum(["linear", "ease-in-out"]).default("linear"),
  interpolation: z.enum(["nearest", "blend", "motion"]).default("nearest"),
}).strict();

export const VideoEditFreezeFrameSchema = z.object({
  /** Frame to hold, in source seconds. Must sit inside the clip's source range. */
  atSourceSeconds: z.number().finite().min(0),
  /** How long the held frame stays on screen. */
  durationSeconds: z.number().finite().min(FREEZE_FRAME_MIN_SECONDS).max(FREEZE_FRAME_MAX_SECONDS),
}).strict();

export type VideoEditSpeedCurve = z.infer<typeof VideoEditSpeedCurveSchema>;
export type VideoEditSpeedPoint = z.infer<typeof VideoEditSpeedPointSchema>;
export type VideoEditFreezeFrame = z.infer<typeof VideoEditFreezeFrameSchema>;

export type VideoEditSpeedTiming = {
  speed?: number;
  speedCurve?: VideoEditSpeedCurve;
  freezeFrame?: VideoEditFreezeFrame;
  /** Play audio at normal speed instead of stretching it below 0.5x. */
  keepAudioNatural?: boolean;
};

export type VideoEditSegmentTiming = VideoEditSpeedTiming & {
  startSeconds: number;
  endSeconds: number;
};

export type VideoEditClipTiming = VideoEditSpeedTiming & {
  sourceStartSeconds: number;
  sourceEndSeconds: number;
};

export type VideoEditAnySpeedTiming = VideoEditSegmentTiming | VideoEditClipTiming;

export type SpeedPiece = {
  sourceStart: number;
  sourceEnd: number;
  startSpeed: number;
  endSpeed: number;
  /** Output seconds before this piece starts. */
  outputStart: number;
  /** Output length of this piece. */
  outputDuration: number;
};

export function getSpeedTimingSourceRange(timing: VideoEditAnySpeedTiming): {
  sourceStart: number;
  sourceEnd: number;
} {
  if ("startSeconds" in timing && typeof timing.startSeconds === "number") {
    return { sourceStart: timing.startSeconds, sourceEnd: timing.endSeconds };
  }
  const clip = timing as VideoEditClipTiming;
  return { sourceStart: clip.sourceStartSeconds, sourceEnd: clip.sourceEndSeconds };
}

function ease(u: number, easing: VideoEditSpeedCurve["easing"]): number {
  const clamped = Math.max(0, Math.min(1, u));
  return easing === "ease-in-out" ? clamped * clamped * (3 - 2 * clamped) : clamped;
}

/** Speed at a source time measured from the start of the selected source range. */
export function evaluateSpeedCurve(
  curve: VideoEditSpeedCurve,
  localSourceSeconds: number,
  sourceDuration: number
): number {
  const points = [...curve.points].sort((left, right) => left.timeSeconds - right.timeSeconds);
  if (points.length === 0) return 1;
  const time = Math.max(0, Math.min(Math.max(0, sourceDuration), localSourceSeconds));
  const first = points[0]!;
  if (time <= first.timeSeconds) return first.speed;
  const last = points[points.length - 1]!;
  if (time >= last.timeSeconds) return last.speed;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    if (time <= to.timeSeconds + 1e-9) {
      const span = Math.max(1e-6, to.timeSeconds - from.timeSeconds);
      const progress = ease((time - from.timeSeconds) / span, curve.easing);
      return from.speed + (to.speed - from.speed) * progress;
    }
  }
  return last.speed;
}

function pieceOutputDuration(sourceSpan: number, startSpeed: number, endSpeed: number): number {
  if (sourceSpan <= 0) return 0;
  if (Math.abs(endSpeed - startSpeed) < 1e-9) return sourceSpan / startSpeed;
  return (sourceSpan * Math.log(endSpeed / startSpeed)) / (endSpeed - startSpeed);
}

/**
 * Samples the eased curve into at most 16 linear pieces. The duration helper
 * and the FFmpeg `setpts` expression both use this list, so the computed
 * duration, the rendered file and the progress bar agree.
 */
export function getSpeedCurvePieces(curve: VideoEditSpeedCurve, sourceDuration: number): SpeedPiece[] {
  const duration = Math.max(0, sourceDuration);
  if (duration <= 0) return [];
  const speeds = Array.from(
    { length: SPEED_CURVE_PIECES + 1 },
    (_, index) => evaluateSpeedCurve(curve, (duration * index) / SPEED_CURVE_PIECES, duration)
  );
  const constant = speeds.every((value) => Math.abs(value - speeds[0]!) < 1e-9);
  const raw: Array<{ sourceStart: number; sourceEnd: number; startSpeed: number; endSpeed: number }> = [];
  if (constant) {
    raw.push({ sourceStart: 0, sourceEnd: duration, startSpeed: speeds[0]!, endSpeed: speeds[0]! });
  } else {
    for (let index = 0; index < SPEED_CURVE_PIECES; index += 1) {
      const sourceStart = (duration * index) / SPEED_CURVE_PIECES;
      const sourceEnd = (duration * (index + 1)) / SPEED_CURVE_PIECES;
      const startSpeed = speeds[index]!;
      const endSpeed = speeds[index + 1]!;
      raw.push({ sourceStart, sourceEnd, startSpeed, endSpeed });
    }
  }
  const pieces: SpeedPiece[] = [];
  let outputStart = 0;
  for (const piece of raw) {
    const outputDuration = pieceOutputDuration(
      piece.sourceEnd - piece.sourceStart,
      piece.startSpeed,
      piece.endSpeed
    );
    pieces.push({ ...piece, outputStart, outputDuration });
    outputStart += outputDuration;
  }
  return pieces;
}

/** Speed at a source time inside the selected range, with the constant fallback. */
export function getEffectiveSpeedAtSourceTime(
  timing: VideoEditSpeedTiming,
  localSourceSeconds: number,
  sourceDuration: number
): number {
  if (timing.speedCurve) {
    return evaluateSpeedCurve(timing.speedCurve, localSourceSeconds, sourceDuration);
  }
  return timing.speed ?? 1;
}

/**
 * Shared output duration for a segment or a track clip. A freeze frame holds
 * one frame for its duration; a speed curve integrates 1/speed over source
 * time; otherwise the constant `speed` is used, as before.
 */
export function getSegmentOutputDuration(timing: VideoEditAnySpeedTiming): number {
  if (timing.freezeFrame) return timing.freezeFrame.durationSeconds;
  const { sourceStart, sourceEnd } = getSpeedTimingSourceRange(timing);
  const sourceDuration = Math.max(0, sourceEnd - sourceStart);
  if (timing.speedCurve) {
    return getSpeedCurvePieces(timing.speedCurve, sourceDuration).reduce(
      (total, piece) => total + piece.outputDuration,
      0
    );
  }
  return sourceDuration / (timing.speed ?? 1);
}

/** Output seconds from the start of the clip for a source time inside the clip. */
export function getOutputTimeForSourceTime(
  timing: VideoEditAnySpeedTiming,
  localSourceSeconds: number
): number {
  const { sourceStart, sourceEnd } = getSpeedTimingSourceRange(timing);
  const sourceDuration = Math.max(0, sourceEnd - sourceStart);
  const local = Math.max(0, Math.min(sourceDuration, localSourceSeconds));
  if (timing.freezeFrame) {
    return local < timing.freezeFrame.atSourceSeconds - sourceStart ? 0 : timing.freezeFrame.durationSeconds;
  }
  if (!timing.speedCurve) return local / (timing.speed ?? 1);
  const pieces = getSpeedCurvePieces(timing.speedCurve, sourceDuration);
  for (const piece of pieces) {
    if (local >= piece.sourceEnd - 1e-9) continue;
    const start = Math.max(piece.sourceStart, local);
    if (Math.abs(piece.endSpeed - piece.startSpeed) < 1e-9) {
      return piece.outputStart + (start - piece.sourceStart) / piece.startSpeed;
    }
    const slope = (piece.endSpeed - piece.startSpeed) / (piece.sourceEnd - piece.sourceStart);
    const speedAtStart = piece.startSpeed + slope * (start - piece.sourceStart);
    const elapsed = (Math.log(speedAtStart / piece.startSpeed) / slope);
    return piece.outputStart + elapsed;
  }
  return pieces.reduce((total, piece) => total + piece.outputDuration, 0);
}

/** Source seconds inside the clip for an output time measured from the clip start. */
export function getSourceTimeForOutputTime(
  timing: VideoEditAnySpeedTiming,
  outputSeconds: number
): number {
  const { sourceStart, sourceEnd } = getSpeedTimingSourceRange(timing);
  const sourceDuration = Math.max(0, sourceEnd - sourceStart);
  const target = Number.isFinite(outputSeconds) ? outputSeconds : 0;
  if (timing.freezeFrame) {
    return Math.max(0, Math.min(sourceDuration, timing.freezeFrame.atSourceSeconds - sourceStart));
  }
  if (!timing.speedCurve) {
    return Math.max(0, Math.min(sourceDuration, target * (timing.speed ?? 1)));
  }
  const pieces = getSpeedCurvePieces(timing.speedCurve, sourceDuration);
  if (target <= 0) return 0;
  const totalOutput = pieces.reduce((total, piece) => total + piece.outputDuration, 0);
  if (target >= totalOutput - 1e-9) return sourceDuration;
  for (const piece of pieces) {
    if (target > piece.outputStart + piece.outputDuration + 1e-9) continue;
    const within = Math.max(0, target - piece.outputStart);
    const span = piece.sourceEnd - piece.sourceStart;
    if (Math.abs(piece.endSpeed - piece.startSpeed) < 1e-9) {
      return Math.min(sourceDuration, piece.sourceStart + within * piece.startSpeed);
    }
    const slope = (piece.endSpeed - piece.startSpeed) / span;
    const speedAtTime = piece.startSpeed * Math.exp(slope * within);
    return Math.min(sourceDuration, piece.sourceStart + (speedAtTime - piece.startSpeed) / slope);
  }
  return sourceDuration;
}

/**
 * FFmpeg `setpts` expression that maps source seconds to output seconds for a
 * speed curve. `sourceVar` is the expression that gives local source seconds.
 */
export function buildSpeedCurveSetptsExpression(
  curve: VideoEditSpeedCurve,
  sourceDuration: number,
  sourceVar = "S"
): string {
  const pieces = getSpeedCurvePieces(curve, Math.max(0, sourceDuration));
  if (pieces.length === 0) return sourceVar;
  const outputEnd = pieces.reduce((total, piece) => total + piece.outputDuration, 0);

  const pieceExpression = (piece: SpeedPiece): string => {
    const from = piece.sourceStart.toFixed(6);
    const cumulative = piece.outputStart.toFixed(6);
    const offset = `${sourceVar}-${from}`;
    if (Math.abs(piece.endSpeed - piece.startSpeed) < 1e-9) {
      return `(${cumulative}+${offset}/${piece.startSpeed.toFixed(6)})`;
    }
    const slope = (piece.endSpeed - piece.startSpeed) / (piece.sourceEnd - piece.sourceStart);
    const baseline = piece.startSpeed.toFixed(6);
    return (
      `(${cumulative}+log((${baseline}+${slope.toFixed(6)}*${offset})/${baseline})/${slope.toFixed(6)})`
    );
  };

  const last = pieces[pieces.length - 1]!;
  let expression = pieceExpression(last);
  for (let index = pieces.length - 2; index >= 0; index -= 1) {
    const piece = pieces[index]!;
    expression = `if(lt(${sourceVar},${piece.sourceEnd.toFixed(6)}),${pieceExpression(piece)},${expression})`;
  }
  // A tiny constant keeps FFmpeg from producing NaN at the exact clip end.
  return `min(${expression},${outputEnd.toFixed(6)})`;
}

/** `setpts` filter for a curved clip. Uses TB so the expression works in seconds. */
export function buildSpeedCurveSetptsFilter(
  curve: VideoEditSpeedCurve,
  sourceDuration: number
): string {
  const expression = buildSpeedCurveSetptsExpression(curve, sourceDuration, "((PTS-STARTPTS)*TB)");
  return `setpts='(${expression})/TB'`;
}

/** `atempo` chain that stays inside the 0.5–2.0 range of each stage. */
export function buildAtempoChain(speed: number): string[] {
  let remaining = Math.max(0.01, speed);
  const stages: string[] = [];
  while (remaining > 2 + 1e-9) {
    stages.push("atempo=2.000");
    remaining /= 2;
  }
  while (remaining < 0.5 - 1e-9) {
    stages.push("atempo=0.500");
    remaining /= 0.5;
  }
  stages.push(`atempo=${remaining.toFixed(3)}`);
  return stages;
}

export function buildAtempoChainFilter(speed: number): string {
  return buildAtempoChain(speed).join(",");
}

/** True when any part of a speed curve is slower than 0.75x. */
export function curveHasSlowMotion(curve: VideoEditSpeedCurve, sourceDuration: number): boolean {
  return getSpeedCurvePieces(curve, sourceDuration).some(
    (piece) => Math.min(piece.startSpeed, piece.endSpeed) < 0.75 - 1e-9
  );
}

/** Lowest speed the timing reaches, ignoring freeze frames. */
export function getMinimumSpeed(timing: VideoEditSpeedTiming, sourceDuration?: number): number {
  if (timing.speedCurve) {
    const duration = sourceDuration ?? 0;
    const pieces = duration > 0 ? getSpeedCurvePieces(timing.speedCurve, duration) : null;
    const speeds = pieces && pieces.length > 0
      ? pieces.flatMap((piece) => [piece.startSpeed, piece.endSpeed])
      : timing.speedCurve.points.map((point) => point.speed);
    return speeds.length > 0 ? Math.min(...speeds) : 1;
  }
  return timing.speed ?? 1;
}

/**
 * "Keep audio natural" is active when the option is set and the picture runs
 * slower than 0.5x. The audio then plays at normal speed and the rest of the
 * slowed clip is silent, instead of stretching into a robotic sound.
 */
export function shouldKeepAudioNatural(timing: VideoEditSpeedTiming): boolean {
  if (!timing.keepAudioNatural || timing.freezeFrame) return false;
  return getMinimumSpeed(timing) < KEEP_AUDIO_NATURAL_BELOW_SPEED - 1e-9;
}

/**
 * Checks a speed curve or freeze frame against its source range. Returns a
 * human-readable error, or null when valid.
 */
export function validateSpeedTiming(
  timing: VideoEditSpeedTiming,
  sourceStart: number,
  sourceEnd: number
): string | null {
  if (timing.speedCurve && timing.freezeFrame) {
    return "A clip cannot have a speed ramp and a freeze frame at the same time.";
  }
  const sourceDuration = Math.max(0, sourceEnd - sourceStart);
  if (timing.speedCurve) {
    const points = timing.speedCurve.points;
    let previous = -Infinity;
    for (const point of points) {
      if (point.timeSeconds <= previous + 1e-6) {
        return "Speed ramp points must be in ascending time order.";
      }
      if (point.timeSeconds < -1e-6 || point.timeSeconds > sourceDuration + 1e-3) {
        return "Speed ramp points must stay inside the clip's source range.";
      }
      if (point.speed < SPEED_CURVE_MIN_SPEED - 1e-9 || point.speed > SPEED_CURVE_MAX_SPEED + 1e-9) {
        return `Speed ramp speeds must be between ${SPEED_CURVE_MIN_SPEED}x and ${SPEED_CURVE_MAX_SPEED}x.`;
      }
      previous = point.timeSeconds;
    }
  }
  if (timing.freezeFrame) {
    const at = timing.freezeFrame.atSourceSeconds;
    if (at < sourceStart - 1e-6 || at > sourceEnd + 1e-6) {
      return "The freeze frame must be inside the clip's source range.";
    }
  }
  return null;
}
