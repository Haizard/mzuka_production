/**
 * Gap 7 — audio sync for multicam.
 *
 * Offset convention: ref(t) ~= target(t - offsetSeconds). In other words
 * offsetSeconds is the time to ADD to a target source time to reach the
 * reference time. A positive offset means the target event is heard LATER in
 * the reference recording. Cross-correlation of energy envelopes computes it.
 */

export const SYNC_WINDOW_SECONDS = 0.01;
export const SYNC_DEFAULT_MAX_OFFSET_SECONDS = 30;

/** RMS energy per window, log-scaled so loud passages do not dominate. */
export function computeEnergyEnvelope(
  samples: Int16Array,
  sampleRate = 16000,
  windowSeconds = SYNC_WINDOW_SECONDS
): number[] {
  const windowSamples = Math.max(1, Math.round(sampleRate * windowSeconds));
  const frames = Math.floor(samples.length / windowSamples);
  const envelope: number[] = [];
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0;
    const start = frame * windowSamples;
    for (let index = start; index < start + windowSamples; index += 1) {
      const value = samples[index]! / 32768;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / windowSamples);
    envelope.push(Math.log10(1e-6 + rms));
  }
  return envelope;
}

/** Removes the mean and applies a simple half-wave onset difference. */
export function toOnsetEnvelope(envelope: number[]): number[] {
  if (envelope.length === 0) return [];
  const mean = envelope.reduce((sum, value) => sum + value, 0) / envelope.length;
  const normalized = envelope.map((value) => value - mean);
  return normalized.map((value, index) => Math.max(0, value - (index > 0 ? normalized[index - 1]! : 0)));
}

export interface SyncOffsetResult {
  offsetSeconds: number;
  confidence: number;
  peakRatio: number;
}

/**
 * Cross-correlates the reference envelope with the target envelope over
 * ±maxOffsetSeconds. Positive lag means the target pattern appears earlier in
 * its own file and must be shifted later to match the reference.
 */
export function crossCorrelateOffset(
  reference: number[],
  target: number[],
  options: { windowSeconds?: number; maxOffsetSeconds?: number } = {}
): SyncOffsetResult | null {
  const step = options.windowSeconds ?? SYNC_WINDOW_SECONDS;
  const maxLag = Math.round((options.maxOffsetSeconds ?? SYNC_DEFAULT_MAX_OFFSET_SECONDS) / step);
  const ref = toOnsetEnvelope(reference);
  const tgt = toOnsetEnvelope(target);
  if (ref.length < 4 || tgt.length < 4) return null;
  const refMean = ref.reduce((sum, value) => sum + value, 0) / ref.length;
  const tgtMean = tgt.reduce((sum, value) => sum + value, 0) / tgt.length;
  const refEnergy = Math.sqrt(ref.reduce((sum, value) => sum + (value - refMean) ** 2, 0));
  const tgtEnergy = Math.sqrt(tgt.reduce((sum, value) => sum + (value - tgtMean) ** 2, 0));
  if (refEnergy < 1e-9 || tgtEnergy < 1e-9) return null;

  let bestLag = 0;
  let bestScore = -Infinity;
  const scores: number[] = [];
  // lag frames: ref[i + lag] compared with tgt[i].
  for (let lag = -maxLag; lag <= maxLag; lag += 1) {
    const refStart = Math.max(0, lag);
    const tgtStart = Math.max(0, -lag);
    const length = Math.min(ref.length - refStart, tgt.length - tgtStart);
    if (length < Math.min(10, Math.floor(Math.min(ref.length, tgt.length) / 2))) {
      scores.push(-Infinity);
      continue;
    }
    let dot = 0;
    for (let index = 0; index < length; index += 1) {
      dot += (ref[refStart + index]! - refMean) * (tgt[tgtStart + index]! - tgtMean);
    }
    const score = dot / (refEnergy * tgtEnergy);
    scores.push(score);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  if (!Number.isFinite(bestScore)) return null;
  const finite = scores.filter((score) => Number.isFinite(score));
  const mean = finite.length > 0 ? finite.reduce((sum, score) => sum + score, 0) / finite.length : 0;
  const positiveMean = Math.max(1e-6, mean > 0 ? mean : Math.max(...finite));
  const peakRatio = Math.max(0, bestScore - mean) / Math.max(1e-6, Math.max(...finite) - mean + 1e-6);
  // Confidence is a 0..1 blend of absolute correlation and peak dominance.
  const dominance = Math.max(0, bestScore - mean) / positiveMean;
  const confidence = Math.max(0, Math.min(1, 0.5 * Math.max(0, bestScore) + 0.5 * Math.min(1, dominance / 3)));
  return {
    offsetSeconds: Number((bestLag * step).toFixed(4)),
    confidence: Number(confidence.toFixed(3)),
    peakRatio: Number(peakRatio.toFixed(3)),
  };
}

/** Checks if the best lag in the first and second half disagree (clock drift). */
export function measureDriftSeconds(
  reference: number[],
  target: number[],
  options: { windowSeconds?: number; maxOffsetSeconds?: number } = {}
): number | undefined {
  const half = Math.min(reference.length, target.length);
  if (half < 80) return undefined;
  const mid = Math.floor(half / 2);
  const first = crossCorrelateOffset(reference.slice(0, mid), target.slice(0, mid), options);
  const second = crossCorrelateOffset(reference.slice(mid), target.slice(mid), options);
  if (!first || !second) return undefined;
  const drift = second.offsetSeconds - first.offsetSeconds;
  return Math.abs(drift) >= 0.05 ? Number(drift.toFixed(3)) : undefined;
}

export function confidenceLabel(confidence: number): "high" | "medium" | "low" {
  if (confidence >= 0.5) return "high";
  if (confidence >= 0.25) return "medium";
  return "low";
}

export interface SyncWord {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

/** Transcript fallback: match word sequences and take the median time difference. */
export function findOffsetFromTranscript(
  referenceWords: SyncWord[],
  targetWords: SyncWord[],
  options: { minSequence?: number } = {}
): { offsetSeconds: number; matches: number } | null {
  const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9']/g, "");
  const ref = referenceWords.map((word) => ({ ...word, key: normalize(word.text) })).filter((word) => word.key.length > 0);
  const tgt = targetWords.map((word) => ({ ...word, key: normalize(word.text) })).filter((word) => word.key.length > 0);
  const minSequence = options.minSequence ?? 3;
  const diffs: number[] = [];
  for (let t = 0; t <= tgt.length - minSequence; t += 1) {
    let bestRun = 0;
    for (let r = 0; r <= ref.length - minSequence; r += 1) {
      let run = 0;
      while (
        t + run < tgt.length
        && r + run < ref.length
        && tgt[t + run]!.key === ref[r + run]!.key
      ) run += 1;
      if (run > bestRun) bestRun = run;
      if (run >= minSequence) {
        const diff = ref[r]!.startSeconds - tgt[t]!.startSeconds;
        diffs.push(diff);
      }
    }
  }
  if (diffs.length < minSequence) return null;
  diffs.sort((left, right) => left - right);
  const middle = Math.floor(diffs.length / 2);
  const median = diffs.length % 2 === 0 ? (diffs[middle - 1]! + diffs[middle]!) / 2 : diffs[middle]!;
  return { offsetSeconds: Number(median.toFixed(4)), matches: diffs.length };
}

export interface SyncTargetInput {
  clipNumber: number;
  clipDurationSeconds: number;
  envelope?: number[];
  transcriptWords?: SyncWord[];
}

export interface SyncTargetResult {
  clipNumber: number;
  offsetSeconds: number | null;
  confidence: number;
  method: "waveform" | "transcript" | "none";
  driftSeconds?: number;
  stretchFactor?: number;
  warning?: string;
}

export interface SyncReport {
  referenceClipNumber: number;
  targets: SyncTargetResult[];
  warnings: string[];
}

/** Syncs every target angle to the reference angle. Never throws for weak audio. */
export function syncMulticamAngles(options: {
  reference: SyncTargetInput;
  targets: SyncTargetInput[];
  maxOffsetSeconds?: number;
  transcriptReferenceWords?: SyncWord[];
  minConfidence?: number;
}): SyncReport {
  const warnings: string[] = [];
  const maxOffset = options.maxOffsetSeconds ?? SYNC_DEFAULT_MAX_OFFSET_SECONDS;
  const minConfidence = options.minConfidence ?? 0.25;
  const referenceEnvelope = options.reference.envelope;
  const results: SyncTargetResult[] = [];
  if (!referenceEnvelope || referenceEnvelope.length < 4) {
    warnings.push(`Reference angle ${options.reference.clipNumber} has no usable audio; sync was not run.`);
  }
  for (const target of options.targets) {
    if (target.clipNumber === options.reference.clipNumber) {
      results.push({ clipNumber: target.clipNumber, offsetSeconds: 0, confidence: 1, method: "waveform" });
      continue;
    }
    const targetWarnings: string[] = [];
    let result: SyncTargetResult | null = null;
    if (referenceEnvelope && target.envelope && target.envelope.length >= 4) {
      const waveform = crossCorrelateOffset(referenceEnvelope, target.envelope, { maxOffsetSeconds: maxOffset });
      if (waveform) {
        if (waveform.confidence >= minConfidence) {
          const drift = measureDriftSeconds(referenceEnvelope, target.envelope, { maxOffsetSeconds: maxOffset });
          result = {
            clipNumber: target.clipNumber,
            offsetSeconds: waveform.offsetSeconds,
            confidence: waveform.confidence,
            method: "waveform",
            ...(drift !== undefined ? { driftSeconds: drift } : {}),
          };
          if (drift !== undefined) {
            const stretch = (target.envelope.length + drift / SYNC_WINDOW_SECONDS) / Math.max(1, target.envelope.length);
            result.stretchFactor = Number(stretch.toFixed(5));
            targetWarnings.push(`Clock drift of ${(drift * 1000).toFixed(0)} ms was found on angle ${target.clipNumber}; a stretch factor ${result.stretchFactor} is suggested.`);
          }
        } else {
          targetWarnings.push(`Waveform sync confidence is low for angle ${target.clipNumber} (${confidenceLabel(waveform.confidence)}).`);
        }
      }
    } else {
      targetWarnings.push(`Angle ${target.clipNumber} has no usable audio.`);
    }

    if (!result && (options.transcriptReferenceWords?.length || target.transcriptWords?.length)) {
      const referenceWords = options.transcriptReferenceWords ?? options.reference.transcriptWords ?? [];
      const transcript = findOffsetFromTranscript(referenceWords, target.transcriptWords ?? []);
      if (transcript) {
        result = {
          clipNumber: target.clipNumber,
          offsetSeconds: transcript.offsetSeconds,
          confidence: Math.min(0.75, 0.35 + transcript.matches * 0.05),
          method: "transcript",
        };
        targetWarnings.push(`Angle ${target.clipNumber} was synced from transcript words, not sound. Check the alignment.`);
      }
    }

    if (!result) {
      results.push({
        clipNumber: target.clipNumber,
        offsetSeconds: null,
        confidence: 0,
        method: "none",
        warning: `Cannot sync angle ${target.clipNumber}. ${targetWarnings.join(" ")}`.trim(),
      });
      continue;
    }

    // Clamp: the offset must fit the longer recording around the target.
    const limit = Math.min(maxOffset, Math.max(0.5, options.reference.clipDurationSeconds));
    if (Math.abs(result.offsetSeconds!) > limit) {
      targetWarnings.push(`Offset ${result.offsetSeconds!.toFixed(2)} s exceeds the usable limit; angle ${target.clipNumber} was not applied.`);
      results.push({ clipNumber: target.clipNumber, offsetSeconds: null, confidence: result.confidence, method: "none", warning: targetWarnings.join(" ") });
      continue;
    }
    if (result.offsetSeconds! < 0 && Math.abs(result.offsetSeconds!) >= target.clipDurationSeconds - 0.05) {
      targetWarnings.push(`Angle ${target.clipNumber} is shorter than the required offset; align its end instead and check it.`);
    }
    if (targetWarnings.length > 0) result.warning = targetWarnings.join(" ");
    results.push(result);
  }
  return { referenceClipNumber: options.reference.clipNumber, targets: results, warnings };
}

export interface SyncableClip {
  clipNumber: number;
  sourceStartSeconds: number;
  sourceEndSeconds: number;
  timelineStartSeconds: number;
  speed?: number;
  freezeFrame?: unknown;
  speedCurve?: unknown;
}

/**
 * Applies sync offsets to track clips without touching render filters.
 * A positive offset moves the target clip later on the timeline; a negative
 * offset trims its source in-point and keeps it at time zero. Times stay inside
 * the source range so validateVideoEditPlan stays happy.
 */
export function applySyncOffsets<T extends SyncableClip>(
  clips: T[],
  offsetsByClipNumber: Record<number, number | null | undefined>,
  sourceDurations?: Record<number, number>
): T[] {
  return clips.map((clip) => {
    const offset = offsetsByClipNumber[clip.clipNumber];
    if (!offset || !Number.isFinite(offset) || Math.abs(offset) < 1e-4) return clip;
    if (clip.freezeFrame || clip.speedCurve) return clip;
    const speed = clip.speed ?? 1;
    let sourceStart = clip.sourceStartSeconds;
    let timelineStart = clip.timelineStartSeconds;
    if (offset > 0) {
      timelineStart += offset;
    } else {
      const trim = Math.min(-offset, clip.sourceEndSeconds - clip.sourceStartSeconds - 0.05);
      if (trim > 0) {
        sourceStart += trim;
        timelineStart = Math.max(0, timelineStart + offset);
      }
    }
    const maxSource = sourceDurations?.[clip.clipNumber];
    let sourceEnd = clip.sourceEndSeconds;
    if (maxSource !== undefined && sourceEnd > maxSource) sourceEnd = maxSource;
    if (sourceEnd - sourceStart < 0.05) return clip;
    timelineStart = Math.max(0, Number(timelineStart.toFixed(6)));
    return {
      ...clip,
      sourceStartSeconds: Number(sourceStart.toFixed(6)),
      sourceEndSeconds: Number(sourceEnd.toFixed(6)),
      timelineStartSeconds: timelineStart,
    };
  });
}

/** Adds angle offsets to multicam cut resolution inputs. */
export function resolveAngleSourceStart(
  angleSourceStartSeconds: number,
  cutAtSeconds: number,
  speed: number,
  offsetSeconds: number | undefined
): number {
  const raw = angleSourceStartSeconds + cutAtSeconds * speed - (offsetSeconds ?? 0);
  return Math.max(0, Number(raw.toFixed(6)));
}
