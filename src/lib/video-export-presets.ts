/**
 * Gap 10 — platform export presets and delivery packages.
 *
 * All platform values live in this one file. Values were reviewed on
 * PRESET_CHECK_DATE against the help pages linked on each preset. Platform
 * specs change often: re-check the links before you change a value.
 */

export const EXPORT_PRESET_CHECK_DATE = "2026-12-19";

export const VIDEO_EXPORT_PRESET_IDS = [
  "youtube_1080p",
  "youtube_4k",
  "instagram_reel",
  "tiktok",
  "web_1080p",
  "master_archive",
  "broadcast_1080p",
] as const;
export type VideoExportPresetId = (typeof VIDEO_EXPORT_PRESET_IDS)[number];

export const VIDEO_CAPTION_DELIVERY_MODES = [
  "burn-in",
  "sidecar-srt",
  "sidecar-vtt",
  "sidecar-scc",
  "embed-mov-text",
  "none",
] as const;
export type VideoCaptionDeliveryMode = (typeof VIDEO_CAPTION_DELIVERY_MODES)[number];

export const CAPTION_DELIVERY_LABELS: Record<VideoCaptionDeliveryMode, string> = {
  "burn-in": "Burn captions into the picture",
  "sidecar-srt": "Sidecar captions.srt",
  "sidecar-vtt": "Sidecar captions.vtt",
  "sidecar-scc": "Sidecar captions.scc (CEA-608, broadcast)",
  "embed-mov-text": "Embed captions in the MP4 (mov_text)",
  none: "No captions",
};

export type ExportVideoCodec =
  | "h264"
  | "hevc"
  | "prores"
  | "dnxhr"
  | "mjpeg"
  | "vp9"
  | "h264_vt"
  | "hevc_vt";

export type ExportAspectRatio = "16:9" | "9:16" | "1:1";
export type ExportQuality = "preview" | "high" | "4k";

export interface ExportLoudnessTarget {
  lufs: number;
  truePeakDb: number;
  lra: number;
}

export interface ExportPreset {
  id: VideoExportPresetId;
  label: string;
  platform: string;
  description: string;
  /** Output frame size. Master archive keeps the plan size. */
  width: number | null;
  height: number | null;
  aspectRatio: ExportAspectRatio | null;
  quality: ExportQuality | null;
  codec: ExportVideoCodec;
  video: {
    bitrateMbps?: number;
    crf?: number;
    encodePreset?: string;
    pixFmt?: string;
  };
  audioArgs: string[];
  loudnessTarget: ExportLoudnessTarget | null;
  captionMode: VideoCaptionDeliveryMode;
  captionOptions: VideoCaptionDeliveryMode[];
  maxDurationSeconds: number;
  allowedAspect: ExportAspectRatio[];
  /** fit letterboxes; fill crops to fill the frame. */
  scaleMode: "fit" | "fill";
  hdrAllowed: boolean;
  requires4kSource: boolean;
  sourceUrl: string;
  checkedDate: string;
  notes: string;
}

export const EXPORT_PRESETS: Readonly<Record<VideoExportPresetId, ExportPreset>> = {
  youtube_1080p: {
    id: "youtube_1080p",
    label: "YouTube 1080p",
    platform: "YouTube",
    description: "H.264 MP4 at 1920×1080 with AAC audio and a sidecar caption file.",
    width: 1920,
    height: 1080,
    aspectRatio: "16:9",
    quality: "high",
    codec: "h264",
    video: { bitrateMbps: 12, encodePreset: "medium", pixFmt: "yuv420p" },
    audioArgs: ["-c:a", "aac", "-b:a", "192k"],
    loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 },
    captionMode: "sidecar-srt",
    captionOptions: ["sidecar-srt", "burn-in", "sidecar-vtt", "embed-mov-text", "none"],
    maxDurationSeconds: 60 * 60,
    allowedAspect: ["16:9"],
    scaleMode: "fit",
    hdrAllowed: false,
    requires4kSource: false,
    sourceUrl: "https://support.google.com/youtube/answer/1722171",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "YouTube re-encodes every upload. This is a recommended upload file, not a guarantee of processing quality.",
  },
  youtube_4k: {
    id: "youtube_4k",
    label: "YouTube 4K",
    platform: "YouTube",
    description: "H.265 10-bit MP4 at 3840×2160 with AAC audio. Needs a 4K source.",
    width: 3840,
    height: 2160,
    aspectRatio: "16:9",
    quality: "4k",
    codec: "hevc",
    video: { bitrateMbps: 45, encodePreset: "medium", pixFmt: "yuv420p10le" },
    audioArgs: ["-c:a", "aac", "-b:a", "256k"],
    loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 },
    captionMode: "sidecar-srt",
    captionOptions: ["sidecar-srt", "burn-in", "sidecar-vtt", "embed-mov-text", "none"],
    maxDurationSeconds: 60 * 60,
    allowedAspect: ["16:9"],
    scaleMode: "fit",
    hdrAllowed: true,
    requires4kSource: true,
    sourceUrl: "https://support.google.com/youtube/answer/1722171",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "H.265 4K does not play on every device. Use YouTube 1080p as the default share file.",
  },
  instagram_reel: {
    id: "instagram_reel",
    label: "Instagram Reel",
    platform: "Instagram",
    description: "H.264 MP4 at 1080×1920, up to 90 seconds, captions burned in by default.",
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    quality: "high",
    codec: "h264",
    video: { bitrateMbps: 10, encodePreset: "medium", pixFmt: "yuv420p" },
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 },
    captionMode: "burn-in",
    captionOptions: ["burn-in", "sidecar-srt", "none"],
    maxDurationSeconds: 90,
    allowedAspect: ["9:16"],
    scaleMode: "fill",
    hdrAllowed: false,
    requires4kSource: false,
    sourceUrl: "https://help.instagram.com/1038071743007909",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "Reels fill the vertical frame, so a 16:9 source is cropped, not letterboxed.",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    platform: "TikTok",
    description: "H.264 MP4 at 1080×1920, up to 10 minutes, captions burned in by default.",
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    quality: "high",
    codec: "h264",
    video: { bitrateMbps: 10, encodePreset: "medium", pixFmt: "yuv420p" },
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    loudnessTarget: { lufs: -14, truePeakDb: -1, lra: 11 },
    captionMode: "burn-in",
    captionOptions: ["burn-in", "sidecar-srt", "none"],
    maxDurationSeconds: 600,
    allowedAspect: ["9:16"],
    scaleMode: "fill",
    hdrAllowed: false,
    requires4kSource: false,
    sourceUrl: "https://support.tiktok.com/en/using-tiktok/creating-videos",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "TikTok accepts longer uploads, but short vertical edits perform best.",
  },
  web_1080p: {
    id: "web_1080p",
    label: "Web 1080p",
    platform: "Web / gallery",
    description: "Small H.264 MP4 at 1920×1080 with fast start and AAC 128k audio.",
    width: 1920,
    height: 1080,
    aspectRatio: "16:9",
    quality: "high",
    codec: "h264",
    video: { crf: 22, encodePreset: "veryfast", pixFmt: "yuv420p" },
    audioArgs: ["-c:a", "aac", "-b:a", "128k"],
    loudnessTarget: null,
    captionMode: "sidecar-srt",
    captionOptions: ["sidecar-srt", "sidecar-vtt", "embed-mov-text", "burn-in", "none"],
    maxDurationSeconds: 60 * 60,
    allowedAspect: ["16:9"],
    scaleMode: "fit",
    hdrAllowed: false,
    requires4kSource: false,
    sourceUrl: "https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Video_codecs",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "Fast start puts the MP4 index first so the file starts playing before it fully downloads. Keeps the edit loudness target.",
  },
  master_archive: {
    id: "master_archive",
    label: "Archive master (ProRes)",
    platform: "Archive",
    description: "Apple ProRes 422 MOV with PCM audio at the current timeline size.",
    width: null,
    height: null,
    aspectRatio: null,
    quality: null,
    codec: "prores",
    video: {},
    audioArgs: ["-c:a", "pcm_s16le"],
    loudnessTarget: null,
    captionMode: "sidecar-srt",
    captionOptions: ["sidecar-srt", "sidecar-vtt", "none"],
    maxDurationSeconds: 60 * 60,
    allowedAspect: ["16:9", "9:16", "1:1"],
    scaleMode: "fit",
    hdrAllowed: true,
    requires4kSource: false,
    sourceUrl: "https://support.apple.com/guide/final-cut-pro/prores-workflows-ver96e2f0d0f/mac",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "Keeps the current timeline size and quality so the archive matches the approved edit.",
  },
  broadcast_1080p: {
    id: "broadcast_1080p",
    label: "Broadcast 1080p (EBU R128)",
    platform: "Broadcast",
    description: "ProRes 422 MOV at 1920×1080, −23 LUFS, −1 dBTP and SCC closed captions.",
    width: 1920,
    height: 1080,
    aspectRatio: "16:9",
    quality: "high",
    codec: "prores",
    video: {},
    audioArgs: ["-c:a", "pcm_s16le"],
    loudnessTarget: { lufs: -23, truePeakDb: -1, lra: 7 },
    captionMode: "sidecar-scc",
    captionOptions: ["sidecar-scc", "burn-in", "none"],
    maxDurationSeconds: 60 * 60,
    allowedAspect: ["16:9"],
    scaleMode: "fit",
    hdrAllowed: false,
    requires4kSource: false,
    sourceUrl: "https://tech.ebu.ch/publications/r128",
    checkedDate: EXPORT_PRESET_CHECK_DATE,
    notes: "SCC captions carry CEA-608 data for broadcast playout. Check delivery specs with the broadcaster.",
  },
};

export const EXPORT_PRESET_LIST: ExportPreset[] = VIDEO_EXPORT_PRESET_IDS.map((id) => EXPORT_PRESETS[id]);

export function getExportPreset(id: string | null | undefined): ExportPreset | undefined {
  if (!id) return undefined;
  return (EXPORT_PRESETS as Record<string, ExportPreset>)[id];
}

export function getCaptionDeliveryFile(mode: VideoCaptionDeliveryMode): { name: string; mimeType: string } | null {
  if (mode === "sidecar-srt") return { name: "captions.srt", mimeType: "application/x-subrip" };
  if (mode === "sidecar-vtt") return { name: "captions.vtt", mimeType: "text/vtt" };
  if (mode === "sidecar-scc") return { name: "captions.scc", mimeType: "text/plain" };
  return null;
}

export interface ExportPosterFrame {
  source: "frame" | "asset";
  timeSeconds?: number;
  assetKey?: string;
}

export interface ExportPresetPlanShape {
  aspectRatio: ExportAspectRatio;
  quality: ExportQuality;
  framing: "fit" | "fill";
  codec?: ExportVideoCodec;
  audioChain?: Record<string, unknown>;
  exportRange?: { startSeconds: number; endSeconds: number };
}

/**
 * Fills quality, aspect ratio, codec, framing, loudness and caption mode from a
 * preset. Existing audio-chain settings are kept; only the loudness target is
 * replaced when the preset declares one.
 */
export function applyExportPreset<T extends ExportPresetPlanShape>(
  plan: T,
  presetId: string,
  options: { captionMode?: VideoCaptionDeliveryMode; posterFrame?: ExportPosterFrame } = {}
): T {
  const preset = getExportPreset(presetId);
  if (!preset) throw new Error(`Unknown export preset "${presetId}".`);
  const audioChain = preset.loudnessTarget
    ? { ...(plan.audioChain ?? {}), loudnessTarget: { ...preset.loudnessTarget } }
    : plan.audioChain;
  return {
    ...plan,
    ...(preset.quality ? { quality: preset.quality } : {}),
    ...(preset.aspectRatio ? { aspectRatio: preset.aspectRatio } : {}),
    framing: preset.scaleMode,
    codec: preset.codec,
    ...(audioChain ? { audioChain } : {}),
    exportPresetId: preset.id,
    captionDelivery: options.captionMode ?? preset.captionMode,
    ...(options.posterFrame ? { posterFrame: options.posterFrame } : {}),
  } as unknown as T;
}

export interface ExportPresetValidationInput {
  presetId?: string | null;
  aspectRatio: string;
  codec?: string | null;
  captionDelivery?: string | null;
  posterFrame?: ExportPosterFrame | null;
  exportDurationSeconds: number;
  sourceSizes?: Array<{ width?: number; height?: number }>;
}

export interface ExportPresetValidationResult {
  errors: string[];
  warnings: string[];
}

function formatDurationLimit(seconds: number): string {
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} hour${seconds >= 7200 ? "s" : ""}`;
  if (seconds >= 120) return `${Math.round(seconds / 60)} minutes`;
  return `${seconds} seconds`;
}

/**
 * Checks the hard platform limits (length, aspect, caption mode, 4K source) and
 * returns warnings for soft issues like a smaller source. Call this before
 * render in actions and again in the worker.
 */
export function validateExportPresetForPlan(input: ExportPresetValidationInput): ExportPresetValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!input.presetId) return { errors, warnings };
  const preset = getExportPreset(input.presetId);
  if (!preset) {
    return { errors: [`Unknown export preset "${input.presetId}".`], warnings };
  }
  if (!preset.allowedAspect.includes(input.aspectRatio as ExportAspectRatio)) {
    errors.push(`The ${preset.label} preset needs a ${preset.allowedAspect.join(" or ")} frame; this edit is ${input.aspectRatio}.`);
  }
  if (input.exportDurationSeconds > preset.maxDurationSeconds + 1e-6) {
    errors.push(
      `The ${preset.label} preset allows at most ${formatDurationLimit(preset.maxDurationSeconds)} ` +
      `(${preset.maxDurationSeconds} s); this export is ${input.exportDurationSeconds.toFixed(1)} s. ` +
      "Shorten the edit or choose another preset."
    );
  }
  const captionMode = input.captionDelivery ?? preset.captionMode;
  if (!preset.captionOptions.includes(captionMode as VideoCaptionDeliveryMode)) {
    errors.push(`The ${preset.label} preset does not allow caption mode "${captionMode}".`);
  }
  if (captionMode === "embed-mov-text" && !["h264", "hevc", "h264_vt", "hevc_vt"].includes(input.codec ?? preset.codec)) {
    errors.push("Embedded mov_text captions need an MP4 file (H.264 or H.265). Choose a sidecar caption file instead.");
  }
  if (input.posterFrame) {
    if (input.posterFrame.source === "frame") {
      if (input.posterFrame.timeSeconds === undefined || !Number.isFinite(input.posterFrame.timeSeconds)) {
        errors.push("Pick a cover frame time in seconds.");
      } else if (input.posterFrame.timeSeconds < 0 || input.posterFrame.timeSeconds > input.exportDurationSeconds + 1e-3) {
        errors.push(
          `The cover frame (${input.posterFrame.timeSeconds.toFixed(2)} s) must be inside the exported video ` +
          `(0–${input.exportDurationSeconds.toFixed(2)} s).`
        );
      }
    } else if (!input.posterFrame.assetKey) {
      errors.push("Choose an image asset for the cover.");
    }
  }
  const sizes = (input.sourceSizes ?? []).filter(
    (size): size is { width: number; height: number } =>
      typeof size.width === "number" && size.width > 0 && typeof size.height === "number" && size.height > 0
  );
  if (sizes.length > 0) {
    const widest = Math.max(...sizes.map((size) => size.width));
    const tallest = Math.max(...sizes.map((size) => size.height));
    if (preset.requires4kSource && widest < 3840 && tallest < 3840) {
      errors.push(
        `The ${preset.label} preset needs a 4K source (at least 3840 px wide or tall); ` +
        `the largest source is ${widest}×${tallest}.`
      );
    }
    if (preset.width && preset.height && preset.scaleMode === "fit" && widest < preset.width && tallest < preset.height) {
      warnings.push(
        `Source clips are smaller than ${preset.width}×${preset.height}; the ${preset.label} output will fit them ` +
        "into the frame and they may look soft."
      );
    }
  }
  return { errors, warnings };
}

/**
 * Applies preset video/audio encoder settings to args resolved from the codec
 * table. Keeps the codec table args as the base so preset values only change
 * the keys they name.
 */
export function resolvePresetEncodeArgs(input: {
  preset: ExportPreset;
  videoArgs: string[];
  audioArgs: string[];
}): { videoArgs: string[]; audioArgs: string[] } {
  const videoArgs = [...input.videoArgs];
  const setValue = (flag: string, value: string) => {
    const index = videoArgs.indexOf(flag);
    if (index !== -1 && index + 1 < videoArgs.length) {
      videoArgs[index + 1] = value;
      return true;
    }
    return false;
  };
  const removeFlag = (flag: string) => {
    const index = videoArgs.indexOf(flag);
    if (index !== -1) videoArgs.splice(index, 2);
  };

  if (input.preset.video.encodePreset) setValue("-preset", input.preset.video.encodePreset);
  if (input.preset.video.pixFmt) setValue("-pix_fmt", input.preset.video.pixFmt);

  if (input.preset.video.bitrateMbps !== undefined) {
    removeFlag("-crf");
    const zeroBitrateIndex = videoArgs.indexOf("-b:v");
    if (zeroBitrateIndex !== -1 && videoArgs[zeroBitrateIndex + 1] === "0") {
      videoArgs.splice(zeroBitrateIndex, 2);
    }
    if (!setValue("-b:v", `${input.preset.video.bitrateMbps}M`)) {
      videoArgs.push("-b:v", `${input.preset.video.bitrateMbps}M`);
    }
  } else if (input.preset.video.crf !== undefined) {
    if (!setValue("-crf", String(input.preset.video.crf))) {
      videoArgs.push("-crf", String(input.preset.video.crf));
    }
  }

  const audioArgs = input.preset.audioArgs.length > 0 ? [...input.preset.audioArgs] : [...input.audioArgs];
  return { videoArgs, audioArgs };
}

export type DeliveryQcCheckStatus = "PASS" | "BLOCK" | "WARN";

export interface DeliveryQcCheck {
  label: string;
  status: DeliveryQcCheckStatus;
  detail: string;
}

export interface DeliveryQcResult {
  pass: boolean;
  blocking: string[];
  warnings: string[];
  checks: DeliveryQcCheck[];
}

export interface DeliveryQcInput {
  preset: ExportPreset;
  /** Measured output duration in seconds. */
  durationSeconds: number;
  expectedDurationSeconds: number;
  hasAudio: boolean;
  expectsAudio: boolean;
  loudness?: { integratedLufs?: number; truePeakDbfs?: number } | null;
  loudnessTarget?: ExportLoudnessTarget | null;
  visualDefects?: { blackSegments: Array<{ start: number; end: number }>; freezeSegments: Array<{ start: number; end: number }> } | null;
  captions?: Array<{ startSeconds: number; endSeconds: number; text: string }>;
  captionMode: VideoCaptionDeliveryMode;
}

/**
 * Delivery QC gate. Hard failures block the package and list a reason. Soft
 * issues stay as warnings. Loudness must be within ±1 LU of the target, true
 * peak must be at or below the target, black intervals of 1.5 s or more block,
 * missing audio blocks, and bad caption timing blocks.
 */
export function createDeliveryQc(input: DeliveryQcInput): DeliveryQcResult {
  const checks: DeliveryQcCheck[] = [];
  const blocking: string[] = [];
  const warnings: string[] = [];
  const block = (label: string, detail: string) => {
    checks.push({ label, status: "BLOCK", detail });
    blocking.push(detail);
  };
  const pass = (label: string, detail: string) => checks.push({ label, status: "PASS", detail });
  const warn = (label: string, detail: string) => {
    checks.push({ label, status: "WARN", detail });
    warnings.push(detail);
  };

  if (input.durationSeconds > input.preset.maxDurationSeconds + 1e-3) {
    block(
      "Duration limit",
      `Output is ${input.durationSeconds.toFixed(1)} s; the ${input.preset.label} limit is ${input.preset.maxDurationSeconds} s.`
    );
  } else {
    pass("Duration limit", `${input.durationSeconds.toFixed(1)} s is within the ${input.preset.maxDurationSeconds} s limit.`);
  }
  if (Math.abs(input.durationSeconds - input.expectedDurationSeconds) > 0.25) {
    block(
      "Rendered duration",
      `Expected ${input.expectedDurationSeconds.toFixed(2)} s; output is ${input.durationSeconds.toFixed(2)} s.`
    );
  } else {
    pass("Rendered duration", `Output matches the planned length (${input.durationSeconds.toFixed(2)} s).`);
  }

  if (input.expectsAudio && !input.hasAudio) {
    block("Audio stream", "The output has no audio stream, but the preset expects audio.");
  } else if (!input.expectsAudio && input.hasAudio) {
    warn("Audio stream", "The output has an audio stream although the plan is muted.");
  } else {
    pass("Audio stream", input.expectsAudio ? "Audio stream is present." : "Output is muted as the plan requests.");
  }

  if (input.expectsAudio && input.hasAudio) {
    const target = input.loudnessTarget;
    const integrated = input.loudness?.integratedLufs;
    const truePeak = input.loudness?.truePeakDbfs;
    if (target) {
      if (integrated === undefined || !Number.isFinite(integrated)) {
        block("Integrated loudness", "Loudness could not be measured, so it cannot be checked against the target.");
      } else if (Math.abs(integrated - target.lufs) > 1) {
        block(
          "Integrated loudness",
          `Measured ${integrated.toFixed(1)} LUFS; target is ${target.lufs} LUFS ±1 (${(integrated - target.lufs).toFixed(1)} LU off).`
        );
      } else {
        pass("Integrated loudness", `Measured ${integrated.toFixed(1)} LUFS against the ${target.lufs} LUFS target.`);
      }
      if (truePeak === undefined || !Number.isFinite(truePeak)) {
        block("True peak", "True peak could not be measured.");
      } else if (truePeak > target.truePeakDb + 0.05) {
        block("True peak", `Measured ${truePeak.toFixed(1)} dBFS; target is at or below ${target.truePeakDb} dBFS.`);
      } else {
        pass("True peak", `Measured ${truePeak.toFixed(1)} dBFS (limit ${target.truePeakDb} dBFS).`);
      }
    } else {
      pass("Loudness", "This preset keeps the edit loudness target.");
    }
  }

  const blackSegments = (input.visualDefects?.blackSegments ?? []).filter((segment) => segment.end - segment.start >= 1.5);
  if (blackSegments.length > 0) {
    const list = blackSegments.slice(0, 3).map((segment) => `${segment.start.toFixed(1)}–${segment.end.toFixed(1)} s`).join(", ");
    block("Black frames", `Black interval detected: ${list}. Trim the gap or replace the missing picture.`);
  } else {
    pass("Black frames", "No black interval of 1.5 seconds or more was detected.");
  }

  const captions = input.captions ?? [];
  const badCues = captions
    .map((caption, index) => ({ caption, index }))
    .filter(({ caption }) =>
      caption.endSeconds <= caption.startSeconds
      || caption.startSeconds < 0
      || caption.endSeconds > input.durationSeconds + 0.15
    );
  if (badCues.length > 0) {
    const first = badCues[0]!;
    block(
      "Caption timing",
      `${badCues.length} caption cue${badCues.length === 1 ? "" : "s"} fall outside the video ` +
      `(${first.caption.startSeconds.toFixed(1)}–${first.caption.endSeconds.toFixed(1)} s in a ${input.durationSeconds.toFixed(1)} s video).`
    );
  } else {
    pass("Caption timing", captions.length > 0
      ? `${captions.length} caption cue${captions.length === 1 ? "" : "s"} stay inside the video.`
      : "No captions in the edit.");
  }
  if (input.captionMode !== "none" && captions.length === 0) {
    warn("Captions", `Caption mode is "${input.captionMode}" but the edit has no caption cues.`);
  }
  if (input.captionMode === "embed-mov-text" && !["h264", "hevc", "h264_vt", "hevc_vt"].includes(input.preset.codec)) {
    block("Caption mode", "Embedded mov_text captions need an MP4 file (H.264 or H.265).");
  }

  return { pass: blocking.length === 0, blocking, warnings, checks };
}

export interface DeliveryManifestFile {
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

export interface DeliveryManifestInput {
  jobId: string;
  title: string;
  preset: ExportPreset;
  captionMode: VideoCaptionDeliveryMode;
  createdAt: string;
  video: {
    filename: string;
    codec: string;
    extension: string;
    width: number;
    height: number;
    durationSeconds: number;
    sizeBytes: number;
    sha256: string;
  };
  loudness: {
    targetLufs: number | null;
    measuredLufs: number | null;
    truePeakDb: number | null;
    pass: boolean | null;
  };
  captionCueCount: number;
  qc: DeliveryQcResult;
  files: DeliveryManifestFile[];
}

export interface DeliveryManifest {
  schemaVersion: 1;
  sourceJobId: string;
  title: string;
  createdAt: string;
  preset: {
    id: VideoExportPresetId;
    label: string;
    platform: string;
    checkedDate: string;
    sourceUrl: string;
  };
  output: DeliveryManifestInput["video"];
  loudness: DeliveryManifestInput["loudness"];
  captions: { mode: VideoCaptionDeliveryMode; cueCount: number; files: string[] };
  qc: { pass: boolean; blocking: string[]; warnings: string[]; checks: DeliveryQcCheck[] };
  files: DeliveryManifestFile[];
}

export function buildDeliveryManifest(input: DeliveryManifestInput): DeliveryManifest {
  return {
    schemaVersion: 1,
    sourceJobId: input.jobId,
    title: input.title,
    createdAt: input.createdAt,
    preset: {
      id: input.preset.id,
      label: input.preset.label,
      platform: input.preset.platform,
      checkedDate: input.preset.checkedDate,
      sourceUrl: input.preset.sourceUrl,
    },
    output: input.video,
    loudness: input.loudness,
    captions: {
      mode: input.captionMode,
      cueCount: input.captionCueCount,
      files: input.files.filter((file) => file.name.startsWith("captions.")).map((file) => file.name),
    },
    qc: {
      pass: input.qc.pass,
      blocking: input.qc.blocking,
      warnings: input.qc.warnings,
      checks: input.qc.checks,
    },
    files: input.files,
  };
}

export function buildDeliveryReadme(input: {
  manifest: DeliveryManifest;
  preset: ExportPreset;
}): string {
  const { manifest, preset } = input;
  const lines = [
    `Delivery package: ${manifest.title}`,
    `Source edit job: ${manifest.sourceJobId}`,
    `Preset: ${preset.label} (${preset.platform})`,
    `Preset values checked: ${preset.checkedDate}`,
    `Created: ${manifest.createdAt}`,
    "",
    "Files",
    `- video: ${manifest.output.filename} (${manifest.output.width}×${manifest.output.height}, ${manifest.output.codec}, ${manifest.output.durationSeconds.toFixed(2)} s)`,
    "- captions: see captions mode below",
    "- thumbnail.jpg: cover frame",
    "- manifest.json: machine-readable list with SHA-256 hashes and QC results",
    "- readme.txt: this file",
    "",
    "Output",
    `- SHA-256: ${manifest.output.sha256}`,
    `- Size: ${manifest.output.sizeBytes} bytes`,
    `- Captions mode: ${manifest.captions.mode} (${manifest.captions.cueCount} cue${manifest.captions.cueCount === 1 ? "" : "s"})`,
    manifest.loudness.targetLufs !== null
      ? `- Loudness target: ${manifest.loudness.targetLufs} LUFS; measured: ${manifest.loudness.measuredLufs ?? "not measured"} LUFS; true peak: ${manifest.loudness.truePeakDb ?? "not measured"} dBFS`
      : "- Loudness target: keep edit target",
    "",
    "QC",
    ...manifest.qc.checks.map((check) => `- [${check.status}] ${check.label}: ${check.detail}`),
    "",
    "Notes",
    `- ${preset.notes}`,
    `- Platform values were checked on ${preset.checkedDate}: ${preset.sourceUrl}`,
    "- Platforms re-encode uploads. This package follows the listed values at build time and does not guarantee platform acceptance.",
    "",
  ];
  return lines.join("\n");
}

export function getPresetDisplaySize(preset: ExportPreset): string {
  return preset.width && preset.height ? `${preset.width}×${preset.height}` : "Current timeline size";
}

export function getPresetListedFiles(preset: ExportPreset, captionMode: VideoCaptionDeliveryMode): string[] {
  const extension = preset.codec === "prores" || preset.codec === "mjpeg"
    ? "mov"
    : preset.codec === "dnxhr"
      ? "mxf"
      : preset.codec === "vp9"
        ? "webm"
        : "mp4";
  const captionFile = getCaptionDeliveryFile(captionMode);
  return [
    `video.${extension}`,
    ...(captionFile ? [captionFile.name] : captionMode === "embed-mov-text" ? ["video." + extension + " (embedded captions)"] : captionMode === "burn-in" ? ["captions burned into video"] : []),
    "thumbnail.jpg",
    "manifest.json",
    "readme.txt",
  ];
}
