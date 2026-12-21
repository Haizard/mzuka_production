import { z } from "zod";

/**
 * Gap 6 — dialogue cleanup depth.
 *
 * Single documented chain order:
 * gain trim -> high-pass/low-pass/hum -> noise print or afftdn -> voice
 * isolation -> de-reverb -> EQ -> de-esser -> compressor -> limiter ->
 * loudness target (master stage).
 */

export const VideoVoiceIsolationSchema = z.object({
  mode: z.enum(["off", "arnndn", "cloud"]).default("off"),
  strength: z.number().finite().min(0).max(1).default(0.5),
  model: z.enum(["bd", "mp", "slr"]).optional(),
}).strict();
export type VideoVoiceIsolation = z.infer<typeof VideoVoiceIsolationSchema>;

export const VideoDeReverbSchema = z.object({
  strength: z.number().finite().min(0).max(1).default(0.5),
}).strict();

export const VideoNoisePrintSchema = z.object({
  assetKey: z.string().trim().min(1).max(300),
  reductionDb: z.number().finite().min(0).max(30).default(12),
  /** Noise floor in dB measured from the room-tone sample; -30 when unknown. */
  noiseFloorDb: z.number().finite().min(-80).max(0).optional(),
}).strict();

export const VideoDeEsserSettingsSchema = z.object({
  frequencyHz: z.number().finite().min(2000).max(12000).default(5500),
  thresholdDb: z.number().finite().min(-40).max(0).default(-20),
}).strict();

export const VideoLoudnessTargetSchema = z.object({
  lufs: z.number().finite().min(-40).max(-8),
  truePeakDb: z.number().finite().min(-6).max(0),
  lra: z.number().finite().min(1).max(30).default(11),
}).strict();
export type VideoLoudnessTarget = z.infer<typeof VideoLoudnessTargetSchema>;

export const LOUDNESS_PRESETS = {
  social: { lufs: -14, truePeakDb: -1, lra: 11 },
  web: { lufs: -16, truePeakDb: -1.5, lra: 11 },
  broadcast: { lufs: -23, truePeakDb: -1, lra: 7 },
  cinema: { lufs: -27, truePeakDb: -1.5, lra: 20 },
} as const satisfies Record<string, VideoLoudnessTarget>;

export type LoudnessPresetId = keyof typeof LOUDNESS_PRESETS;

export interface DialogueChainInput {
  gainTrimDb?: number;
  highpassHz?: number;
  lowpassHz?: number;
  humHz?: "50" | "60" | "none";
  eq?: Array<{ frequency: number; gain: number; width?: number }>;
  compressor?: boolean;
  limiter?: boolean;
  deEsser?: boolean | z.infer<typeof VideoDeEsserSettingsSchema>;
  denoise?: boolean;
  denoiseStrength?: number;
  voiceIsolation?: VideoVoiceIsolation;
  deReverb?: z.infer<typeof VideoDeReverbSchema>;
  noisePrint?: z.infer<typeof VideoNoisePrintSchema>;
  loudnessTarget?: VideoLoudnessTarget;
}

export interface AudioModelPaths {
  /** .rnnn model files resolved server-side. Missing files fall back with a warning. */
  voice?: string;
  dereverb?: string;
  noise?: string;
}

function escapeFilterPath(path: string): string {
  return path.replace(/\\/g, "\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

function deEsserFilter(deEsser: DialogueChainInput["deEsser"]): string {
  if (!deEsser) return "";
  if (deEsser === true) return "deesser";
  const normalizedFrequency = Math.max(0.0001, Math.min(1, deEsser.frequencyHz / 48000));
  const intensity = Math.max(0, Math.min(1, (deEsser.thresholdDb + 40) / 40));
  return `deesser=i=${intensity.toFixed(3)}:m=0.5:f=${normalizedFrequency.toFixed(5)}`;
}

/**
 * Builds the audio cleanup filters in the documented order. Missing model
 * files never fail a job: the stage is skipped and a warning is recorded.
 */
export function buildAudioChainFilters(
  chain: DialogueChainInput | undefined,
  options: { models?: AudioModelPaths; warnings?: string[] } = {}
): string[] {
  if (!chain) return [];
  const filters: string[] = [];
  const warn = (message: string) => options.warnings?.push(message);
  if (chain.gainTrimDb && Math.abs(chain.gainTrimDb) > 1e-6) {
    filters.push(`volume=${dbToGain(chain.gainTrimDb).toFixed(4)}`);
  }
  if (chain.highpassHz) filters.push(`highpass=f=${chain.highpassHz}`);
  if (chain.lowpassHz) filters.push(`lowpass=f=${chain.lowpassHz}`);
  if (chain.humHz === "50" || chain.humHz === "60") {
    const hum = Number(chain.humHz);
    filters.push(
      `equalizer=f=${hum}:width_type=q:width=10:g=-30`,
      `equalizer=f=${hum * 2}:width_type=q:width=10:g=-24`
    );
  }

  // Noise stage: a measured noise print wins over the generic denoise.
  if (chain.noisePrint) {
    if (!chain.noisePrint.assetKey || chain.noisePrint.assetKey === "room-tone") {
      warn("Noise-print asset is not resolved (using generic noise reduction). Upload/select a real room-tone sample for true noise-print cleanup.");
    }
    const floor = chain.noisePrint.noiseFloorDb ?? -30;
    const nr = Math.round(Math.max(0.1, Math.min(97, chain.noisePrint.reductionDb)));
    filters.push(`afftdn=nr=${nr}:nf=${floor}:nt=w`);
  } else if (chain.denoise) {
    const strength = chain.denoiseStrength;
    filters.push(strength === undefined
      ? "afftdn=nf=-25"
      : `afftdn=nr=${Math.round(6 + Math.max(0, Math.min(1, strength)) * 18)}:nf=-25`);
  }

  // Voice isolation. Cloud cleanup is opt-in only; this build has no cloud
  // provider wired, so it warns and uses the local path.
  const isolation = chain.voiceIsolation;
  if (isolation && isolation.mode !== "off") {
    if (isolation.mode === "cloud") {
      warn("Voice isolation cloud cleanup is not configured in this build; local noise reduction is used.");
    }
    const modelPath = options.models?.voice;
    if (modelPath) {
      const mix = (0.4 + Math.max(0, Math.min(1, isolation.strength)) * 0.6).toFixed(3);
      filters.push(`arnndn=m='${escapeFilterPath(modelPath)}':mix=${mix}`);
    } else {
      warn("Voice isolation model file is not installed; fell back to standard noise reduction.");
      if (!chain.noisePrint && !chain.denoise) filters.push("afftdn=nr=18:nf=-25");
    }
  }

  if (chain.deReverb && chain.deReverb.strength > 0) {
    const modelPath = options.models?.dereverb ?? options.models?.voice;
    if (modelPath) {
      const mix = (0.35 + Math.max(0, Math.min(1, chain.deReverb.strength)) * 0.65).toFixed(3);
      filters.push(`arnndn=m='${escapeFilterPath(modelPath)}':mix=${mix}`);
    } else {
      warn("De-reverb model file is not installed; room echo reduction was skipped. Heavy reverb may remain.");
    }
  }

  for (const band of chain.eq ?? []) {
    filters.push(
      `equalizer=f=${band.frequency}:width_type=q:width=${(band.width ?? 1).toFixed(2)}:g=${band.gain.toFixed(2)}`
    );
  }
  const deEsser = deEsserFilter(chain.deEsser);
  if (deEsser) filters.push(deEsser);
  if (chain.compressor) {
    filters.push("acompressor=threshold=-18dB:ratio=4:attack=10:release=200:makeup=2");
  }
  if (chain.limiter) filters.push("alimiter=limit=0.95:level=false");
  return filters;
}

/** Auto speech chain presets. Returned values stay editable in the plan. */
export function buildSpeechChainPreset(kind: "camera-mic" | "lav" | "room-mic"): Partial<DialogueChainInput> {
  const common = { compressor: true, limiter: true, deEsser: true, eq: [{ frequency: 250, gain: -2, width: 1.2 }, { frequency: 3000, gain: 2, width: 1.0 }] };
  if (kind === "lav") {
    return { ...common, highpassHz: 80, lowpassHz: 16000, denoise: true, denoiseStrength: 0.35 };
  }
  if (kind === "room-mic") {
    return {
      ...common,
      highpassHz: 120,
      lowpassHz: 12000,
      denoise: true,
      denoiseStrength: 0.7,
      noisePrint: undefined,
      voiceIsolation: { mode: "arnndn", strength: 0.7, model: "mp" },
      deReverb: { strength: 0.6 },
    };
  }
  return { ...common, highpassHz: 100, lowpassHz: 14000, denoise: true, denoiseStrength: 0.5, voiceIsolation: { mode: "arnndn", strength: 0.5, model: "bd" } };
}

export function getLoudnessPreset(target?: VideoLoudnessTarget | null): LoudnessPresetId | "custom" | "off" {
  if (!target) return "off";
  for (const [id, preset] of Object.entries(LOUDNESS_PRESETS) as Array<[LoudnessPresetId, VideoLoudnessTarget]>) {
    if (Math.abs(preset.lufs - target.lufs) < 0.01
      && Math.abs(preset.truePeakDb - target.truePeakDb) < 0.01
      && Math.abs(preset.lra - target.lra) < 0.01) return id;
  }
  return "custom";
}

/**
 * Resolves the master loudness target. A structured loudnessTarget wins;
 * the legacy normalizeLoudness boolean still means -16 LUFS / -1.5 dBTP.
 */
export function resolveLoudnessTarget(plan: {
  normalizeLoudness?: boolean;
  audioChain?: { loudnessTarget?: VideoLoudnessTarget };
}): VideoLoudnessTarget | undefined {
  if (plan.audioChain?.loudnessTarget) return plan.audioChain.loudnessTarget;
  if (plan.normalizeLoudness) return { lufs: -16, truePeakDb: -1.5, lra: 11 };
  return undefined;
}

export function buildLoudnormFilter(target: VideoLoudnessTarget): string {
  return `loudnorm=I=${target.lufs}:TP=${target.truePeakDb}:LRA=${target.lra}`;
}

export interface LoudnessProof {
  targetLufs: number;
  targetTruePeakDb: number;
  measuredLufs: number | null;
  truePeakDb: number | null;
  pass: boolean;
}

/** Pass when measured loudness is within ±1 LU and true peak is at or below target. */
export function createLoudnessProof(
  target: VideoLoudnessTarget,
  measured: { integratedLufs?: number; truePeakDbfs?: number }
): LoudnessProof {
  const measuredLufs = measured.integratedLufs ?? null;
  const truePeakDb = measured.truePeakDbfs ?? null;
  const pass = measuredLufs !== null
    && Math.abs(measuredLufs - target.lufs) <= 1
    && truePeakDb !== null
    && truePeakDb <= target.truePeakDb + 0.05;
  return { targetLufs: target.lufs, targetTruePeakDb: target.truePeakDb, measuredLufs, truePeakDb, pass };
}

/** Estimates a noise floor in dB from room-tone RMS reported by FFmpeg astats. */
export function estimateNoiseFloorDb(rmsLevelDb: number): number {
  if (!Number.isFinite(rmsLevelDb)) return -30;
  return Math.max(-80, Math.min(0, Math.round(rmsLevelDb)));
}
