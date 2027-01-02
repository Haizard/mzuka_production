import { z } from "zod";
import {
  VIDEO_EDIT_CODECS,
  VIDEO_EDIT_EFFECTS,
  VIDEO_EDIT_TRANSITIONS,
  VideoEditGradeSchema,
  type VideoEditEffect,
  type VideoEditGrade,
  type VideoEditPlan,
  type VideoEditPlanSnapshot,
  type VideoEditTransition,
} from "@/lib/video-edit-plan";
import { VIDEO_LOG_MODES } from "@/lib/video-log-conversion";
import type { VideoStylePresetId } from "@/lib/video-style-presets";

/**
 * Advanced camera profile model. A profile is a saved recipe for one camera:
 * identity, grade, limits, output settings, camera-mic audio cleanup and AI
 * rules. The full design lives in docs/camera-profile-spec.md.
 */

export const CAMERA_TYPES = ["cinema", "mirrorless", "dslr", "action", "drone", "phone", "camcorder", "broadcast"] as const;
export const CAMERA_SENSOR_SIZES = ["full_frame", "super35", "aps_c", "mft", "one_inch", "small"] as const;
export const CAMERA_CHROMA_SUBSAMPLING = ["420", "422", "444"] as const;
export const CAMERA_BIT_DEPTHS = [8, 10, 12, 16] as const;
export const CAMERA_COLOR_GAMUTS = ["rec709", "dci_p3", "rec2020"] as const;
export const CAMERA_HDR_MODES = ["sdr", "hlg", "pq"] as const;
export const CAMERA_PIX_FMTS = ["yuv420p", "yuv422p", "yuv420p10le", "yuv422p10le", "yuv444p10le"] as const;
export const CAMERA_LIGHT = ["daylight", "shade", "tungsten", "led", "mixed", "low_light", "backlit"] as const;
export const CAMERA_SOURCE_QUALITY = ["clean", "compressed", "low_light_noisy", "soft_focus", "slightly_off"] as const;

export const CameraProfileIdentitySchema = z.object({
  cameraType: z.enum(CAMERA_TYPES),
  cameraModel: z.string().trim().min(1).max(80),
  sensorSize: z.enum(CAMERA_SENSOR_SIZES),
  logMode: z.enum(VIDEO_LOG_MODES),
  bitDepth: z.union([z.literal(8), z.literal(10), z.literal(12), z.literal(16)]),
  chromaSubsampling: z.enum(CAMERA_CHROMA_SUBSAMPLING),
  nativeIso: z.number().int().min(50).max(204800),
  baseIso: z.number().int().min(50).max(204800).optional(),
  lens: z.string().trim().min(1).max(80).optional(),
  cropFactor: z.number().finite().min(0.5).max(8).optional(),
  colorGamut: z.enum(CAMERA_COLOR_GAMUTS),
}).strict();

/** Optional per-clip facts that tune how strong a profile acts. Advisory only. */
export const CameraShotFactsSchema = z.object({
  position: z.enum(["eye", "low", "high", "overhead", "gimbal", "handheld"]).optional(),
  framing: z.enum(["wide", "medium", "close", "detail"]).optional(),
  light: z.enum(CAMERA_LIGHT).optional(),
  sourceQuality: z.enum(CAMERA_SOURCE_QUALITY).optional(),
}).strict();

const CameraProfileBaseGradeSchema = VideoEditGradeSchema.pick({
  exposure: true,
  contrast: true,
  saturation: true,
  temperature: true,
  tint: true,
  highlights: true,
  shadows: true,
  vignette: true,
  whites: true,
  blacks: true,
  vibrance: true,
  wheels: true,
}).partial().strict();

export const CameraProfileGradeSchema = z.object({
  logConversion: z.object({
    fromLogMode: z.enum(VIDEO_LOG_MODES),
    exposureOffset: z.number().finite().min(-2).max(2).default(0),
    lutId: z.string().trim().min(1).max(120).optional(),
  }).strict().optional(),
  base: CameraProfileBaseGradeSchema.optional(),
  curves: VideoEditGradeSchema.shape.curves,
  detail: VideoEditGradeSchema.shape.detail,
  secondary: VideoEditGradeSchema.shape.secondary,
  look: z.object({
    lutId: z.string().trim().min(1).max(120).optional(),
    intensity: z.number().finite().min(0).max(1).default(1),
  }).strict().optional(),
  effect: z.enum(VIDEO_EDIT_EFFECTS).optional(),
  effectIntensity: z.number().finite().min(0).max(1).optional(),
}).strict();

/** Maximum allowed deviation for each numeric grade control. Omitted limits use the schema range. */
export const CameraProfileLimitsSchema = z.object({
  exposure: z.number().finite().min(0).max(2).optional(),
  contrast: z.number().finite().min(0).max(1).optional(),
  saturation: z.number().finite().min(0).max(1).optional(),
  temperature: z.number().finite().min(0).max(1).optional(),
  tint: z.number().finite().min(0).max(1).optional(),
  highlights: z.number().finite().min(0).max(1).optional(),
  shadows: z.number().finite().min(0).max(1).optional(),
  vignette: z.number().finite().min(0).max(1).optional(),
  whites: z.number().finite().min(0).max(1).optional(),
  blacks: z.number().finite().min(0).max(1).optional(),
  vibrance: z.number().finite().min(0).max(1).optional(),
  denoiseTemporal: z.number().finite().min(0).max(6).optional(),
  denoiseSpatial: z.number().finite().min(0).max(6).optional(),
  sharpenAmount: z.number().finite().min(0).max(2).optional(),
  clarity: z.number().finite().min(0).max(1).optional(),
  dehaze: z.number().finite().min(0).max(1).optional(),
}).strict();

export const CameraProfileOutputSchema = z.object({
  codec: z.enum(VIDEO_EDIT_CODECS).optional(),
  crf: z.number().int().min(12).max(40).optional(),
  bitrateMbps: z.number().finite().min(1).max(800).optional(),
  pixFmt: z.enum(CAMERA_PIX_FMTS).optional(),
  encodePreset: z.string().trim().min(1).max(24).optional(),
  hdr: z.enum(CAMERA_HDR_MODES).default("sdr"),
  hdrMasteringDisplay: z.string().trim().min(1).max(200).optional(),
  audioBitrateKbps: z.number().int().min(64).max(512).optional(),
  reviewNotes: z.string().trim().min(1).max(500).optional(),
}).strict();

export const CameraProfileAudioSchema = z.object({
  highpassHz: z.number().finite().min(20).max(2000).optional(),
  lowpassHz: z.number().finite().min(1000).max(20000).optional(),
  humHz: z.enum(["50", "60", "none"]).optional(),
  denoise: z.boolean().optional(),
  denoiseStrength: z.number().finite().min(0).max(1).optional(),
  compressor: z.boolean().optional(),
  limiter: z.boolean().optional(),
  deEsser: z.boolean().optional(),
  gainTrimDb: z.number().finite().min(-12).max(12).optional(),
  normalizeLoudness: z.boolean().optional(),
}).strict();

const STYLE_PRESET_IDS = ["documentary", "warm_event", "social_energy", "luxury_editorial"] as const;

export const CameraProfileAiSchema = z.object({
  lockGrade: z.boolean().optional(),
  lockLook: z.boolean().optional(),
  allowedEffects: z.array(z.enum(VIDEO_EDIT_EFFECTS)).max(110).optional(),
  avoidEffects: z.array(z.enum(VIDEO_EDIT_EFFECTS)).max(110).optional(),
  promptHint: z.string().trim().min(1).max(400).optional(),
  suggestedTransition: z.enum(VIDEO_EDIT_TRANSITIONS).optional(),
  suggestedStylePreset: z.enum(STYLE_PRESET_IDS).optional(),
}).strict();

export const CameraProfileSchema = z.object({
  id: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9-]+$/, "Slug must use lowercase letters, numbers and dashes."),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500).optional(),
  isBuiltIn: z.boolean().default(false),
  schemaVersion: z.number().int().min(1).max(99).default(1),
  identity: CameraProfileIdentitySchema,
  grade: CameraProfileGradeSchema,
  limits: CameraProfileLimitsSchema.optional(),
  output: CameraProfileOutputSchema.optional(),
  audio: CameraProfileAudioSchema.optional(),
  ai: CameraProfileAiSchema.optional(),
  /** Gap 5: default lens correction for clips that use this camera profile. */
  lensCorrection: z.object({
    k1: z.number().finite().min(-1).max(1),
    k2: z.number().finite().min(-1).max(1),
    k3: z.number().finite().min(-1).max(1).optional(),
    aspect: z.number().finite().min(0.25).max(4).optional(),
    chromatic: z.number().finite().min(-1).max(1).optional(),
  }).strict().optional(),
}).strict();

export type CameraProfile = z.infer<typeof CameraProfileSchema>;
export type CameraProfileGrade = z.infer<typeof CameraProfileGradeSchema>;
export type CameraProfileLimits = z.infer<typeof CameraProfileLimitsSchema>;

const GRADE_SCALAR_KEYS = [
  "exposure", "contrast", "saturation", "temperature", "tint",
  "highlights", "shadows", "vignette", "whites", "blacks", "vibrance",
] as const;

type GradeScalarKey = (typeof GRADE_SCALAR_KEYS)[number];

/** Built-in profiles. They are code constants so a fresh install works without a database seed. */
const BUILT_IN_DEFINITIONS: CameraProfile[] = [
  {
    id: "sony-fx3-slog3",
    slug: "sony-fx3-slog3",
    name: "Sony FX3 — S-Log3",
    description: "10-bit S-Log3 to Rec.709 conversion with mild noise reduction and natural colour.",
    isBuiltIn: true,
    schemaVersion: 1,
    identity: {
      cameraType: "cinema", cameraModel: "Sony FX3", sensorSize: "full_frame",
      logMode: "slog3", bitDepth: 10, chromaSubsampling: "422",
      nativeIso: 800, baseIso: 12800, colorGamut: "rec709",
    },
    grade: {
      logConversion: { fromLogMode: "slog3", exposureOffset: 0.1, lutId: "sony-slog3-to-rec709" },
      base: { exposure: 0, contrast: 1.08, saturation: 1.05, temperature: 0.05, tint: 0.02, vignette: 0.05 },
      curves: {
        master: [{ x: 0, y: 0 }, { x: 0.25, y: 0.22 }, { x: 0.75, y: 0.78 }, { x: 1, y: 1 }],
      },
      detail: {
        denoise: { temporal: 1.5, spatial: 1, method: "hqdn3d" },
        sharpen: { amount: 0.4, radius: 3, threshold: 2 },
        clarity: 0.1,
      },
    },
    limits: { exposure: 1.5, denoiseTemporal: 4, denoiseSpatial: 4, sharpenAmount: 0.8 },
    output: { codec: "h264", crf: 20, pixFmt: "yuv420p", hdr: "sdr", audioBitrateKbps: 192 },
    audio: { highpassHz: 80, lowpassHz: 16000, humHz: "50", denoise: true, denoiseStrength: 0.5, deEsser: true, compressor: true, limiter: true, normalizeLoudness: true },
    ai: {
      lockGrade: true,
      lockLook: true,
      avoidEffects: ["inverted", "posterize", "chromatic"],
      promptHint: "Keep the S-Log3 conversion and the clean natural look.",
    },
  },
  {
    id: "phone-8bit-natural",
    slug: "phone-8bit-natural",
    name: "Phone — 8-bit natural",
    description: "Easy starting grade for 8-bit phone footage with tight limits to protect the image.",
    isBuiltIn: true,
    schemaVersion: 1,
    identity: {
      cameraType: "phone", cameraModel: "Phone main camera", sensorSize: "small",
      logMode: "rec709", bitDepth: 8, chromaSubsampling: "420",
      nativeIso: 100, colorGamut: "rec709",
    },
    grade: {
      base: { exposure: 0, contrast: 1.03, saturation: 1.04, temperature: 0.02, vignette: 0 },
      look: { lutId: "phone-natural-look", intensity: 0.6 },
      detail: {
        denoise: { temporal: 1.2, spatial: 0.8, method: "hqdn3d" },
        sharpen: { amount: 0.3, radius: 2, threshold: 2 },
      },
    },
    limits: { exposure: 0.8, saturation: 0.5, vignette: 0.15, sharpenAmount: 0.5, denoiseTemporal: 3, denoiseSpatial: 3 },
    output: { codec: "h264", crf: 22, pixFmt: "yuv420p", hdr: "sdr", audioBitrateKbps: 128 },
    audio: { highpassHz: 100, lowpassHz: 14000, humHz: "50", denoise: true, denoiseStrength: 0.35, normalizeLoudness: true },
    ai: { lockGrade: true, promptHint: "Keep the light natural phone look and do not push contrast or sharpening." },
  },
  {
    id: "drone-hlg-10bit",
    slug: "drone-hlg-10bit",
    name: "Drone — HLG 10-bit",
    description: "HLG to Rec.709 starting grade for 10-bit drone footage.",
    isBuiltIn: true,
    schemaVersion: 1,
    identity: {
      cameraType: "drone", cameraModel: "DJI drone", sensorSize: "one_inch",
      logMode: "hlg", bitDepth: 10, chromaSubsampling: "420",
      nativeIso: 100, colorGamut: "rec2020",
    },
    grade: {
      logConversion: { fromLogMode: "hlg", exposureOffset: 0, lutId: "dji-hlg-to-rec709" },
      base: { exposure: 0, contrast: 1.06, saturation: 1.08, temperature: -0.02, vignette: 0.08 },
      detail: {
        denoise: { temporal: 1, spatial: 0.8, method: "hqdn3d" },
        sharpen: { amount: 0.35, radius: 3, threshold: 2 },
        clarity: 0.08,
        dehaze: 0.05,
      },
    },
    limits: { exposure: 1.2, sharpenAmount: 0.6, denoiseTemporal: 3.5, denoiseSpatial: 3.5 },
    output: { codec: "hevc", crf: 24, pixFmt: "yuv420p", hdr: "sdr", audioBitrateKbps: 128 },
    audio: { highpassHz: 120, lowpassHz: 14000, humHz: "none", denoise: true, denoiseStrength: 0.4, normalizeLoudness: true },
    ai: { lockGrade: true, promptHint: "Keep the HLG conversion, wide landscape contrast and natural sky colour." },
  },
];

export const BUILT_IN_CAMERA_PROFILES: CameraProfile[] = BUILT_IN_DEFINITIONS.map((profile) =>
  CameraProfileSchema.parse(profile)
);

/** Parse one stored CameraProfile row. The row id and slug are the source of truth. */
export function parseStoredCameraProfile(row: { id: string; slug: string; definition: unknown }): CameraProfile | undefined {
  const parsed = CameraProfileSchema.safeParse(row.definition);
  if (!parsed.success) return undefined;
  return { ...parsed.data, id: row.id, slug: row.slug, isBuiltIn: false };
}

/** Find a profile by id or slug across built-ins and optional stored profiles. */
export function getCameraProfile(
  idOrSlug: string,
  storedProfiles: CameraProfile[] = []
): CameraProfile | undefined {
  const all = [...BUILT_IN_CAMERA_PROFILES, ...storedProfiles];
  return all.find((profile) => profile.id === idOrSlug || profile.slug === idOrSlug);
}

export type CameraProfileSnapshot = VideoEditPlanSnapshot;

/** All profile ids referenced by the sequence, its segments and track clips. */
export function collectCameraProfileIds(plan: VideoEditPlan): string[] {
  const ids = new Set<string>();
  if (plan.cameraProfileId) ids.add(plan.cameraProfileId);
  for (const segment of plan.segments) {
    if (segment.cameraProfileId) ids.add(segment.cameraProfileId);
  }
  for (const track of plan.tracks ?? []) {
    for (const clip of track.clips) {
      if (clip.cameraProfileId) ids.add(clip.cameraProfileId);
    }
  }
  for (const nest of plan.nestedSequences ?? []) {
    for (const clip of nest.clips) {
      if (clip.cameraProfileId) ids.add(clip.cameraProfileId);
    }
  }
  return [...ids];
}

/**
 * Freeze the resolved camera profiles into the plan. Existing snapshots stay
 * when a profile is no longer in the store, so a queued job keeps its recipe.
 */
export function captureCameraProfileSnapshots(
  plan: VideoEditPlan,
  storedProfiles: CameraProfile[] = []
): VideoEditPlan {
  const snapshots: CameraProfileSnapshot[] = [...(plan.cameraProfileSnapshots ?? [])];
  for (const id of collectCameraProfileIds(plan)) {
    const profile = getCameraProfile(id, storedProfiles);
    if (!profile) continue;
    const snapshot: CameraProfileSnapshot = {
      id: profile.id,
      slug: profile.slug,
      definition: profile as unknown as CameraProfileSnapshot["definition"],
    };
    const index = snapshots.findIndex((entry) => entry.id === profile.id || entry.slug === profile.slug);
    if (index >= 0) snapshots[index] = snapshot;
    else snapshots.push(snapshot);
  }
  return snapshots.length > 0 ? { ...plan, cameraProfileSnapshots: snapshots } : plan;
}

export function parseCameraProfileSnapshot(snapshot: CameraProfileSnapshot): CameraProfile | undefined {
  const parsed = CameraProfileSchema.safeParse(snapshot.definition);
  if (!parsed.success) return undefined;
  return { ...parsed.data, id: snapshot.id, slug: snapshot.slug };
}

/** Resolve a profile from the plan snapshot first, then built-ins and stored profiles. */
export function getCameraProfileFromPlan(
  plan: Pick<VideoEditPlan, "cameraProfileSnapshots">,
  idOrSlug: string,
  storedProfiles: CameraProfile[] = []
): CameraProfile | undefined {
  const snapshot = plan.cameraProfileSnapshots?.find(
    (entry) => entry.id === idOrSlug || entry.slug === idOrSlug
  );
  if (snapshot) {
    const parsed = parseCameraProfileSnapshot(snapshot);
    if (parsed) return parsed;
  }
  return getCameraProfile(idOrSlug, storedProfiles);
}

const GRADE_KEY_RANGES: Record<GradeScalarKey, { min: number; max: number; symmetric: boolean }> = {
  exposure: { min: -2, max: 2, symmetric: true },
  contrast: { min: 0.5, max: 2, symmetric: false },
  saturation: { min: 0, max: 2, symmetric: false },
  temperature: { min: -1, max: 1, symmetric: true },
  tint: { min: -1, max: 1, symmetric: true },
  highlights: { min: -1, max: 1, symmetric: true },
  shadows: { min: -1, max: 1, symmetric: true },
  vignette: { min: 0, max: 1, symmetric: false },
  whites: { min: -1, max: 1, symmetric: true },
  blacks: { min: -1, max: 1, symmetric: true },
  vibrance: { min: -1, max: 1, symmetric: true },
};

/** Slider bounds for one grade control after applying the profile limits. */
export function getCameraProfileGradeBounds(
  profile: CameraProfile,
  key: GradeScalarKey
): { min: number; max: number } {
  const range = GRADE_KEY_RANGES[key];
  const limit = profile.limits?.[key];
  if (limit === undefined) return { min: range.min, max: range.max };
  if (key === "vignette") return { min: 0, max: Math.min(1, limit) };
  if (range.symmetric) {
    return { min: Math.max(range.min, -limit), max: Math.min(range.max, limit) };
  }
  return { min: Math.max(range.min, 1 - limit), max: Math.min(range.max, 1 + limit) };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Apply profile limits to a grade. Unknown fields and absent limits keep the schema range. */
export function clampGradeToProfileLimits(profile: CameraProfile, grade: VideoEditGrade): VideoEditGrade {
  const limits = profile.limits;
  if (!limits) return grade;
  const next: VideoEditGrade = { ...grade };
  const clampDelta = (key: GradeScalarKey, limit: number | undefined, symmetric: boolean, minimum: number, maximum: number) => {
    if (limit === undefined || next[key] === undefined) return;
    if (symmetric) {
      next[key] = clampNumber(next[key] as number, Math.max(minimum, -limit), Math.min(maximum, limit));
    } else {
      next[key] = clampNumber(next[key] as number, Math.max(minimum, 1 - limit), Math.min(maximum, 1 + limit));
    }
  };
  clampDelta("exposure", limits.exposure, true, -2, 2);
  clampDelta("contrast", limits.contrast, false, 0.5, 2);
  clampDelta("saturation", limits.saturation, false, 0, 2);
  clampDelta("temperature", limits.temperature, true, -1, 1);
  clampDelta("tint", limits.tint, true, -1, 1);
  clampDelta("highlights", limits.highlights, true, -1, 1);
  clampDelta("shadows", limits.shadows, true, -1, 1);
  if (limits.vignette !== undefined && next.vignette !== undefined) {
    next.vignette = clampNumber(next.vignette, 0, Math.min(1, limits.vignette));
  }
  clampDelta("whites", limits.whites, true, -1, 1);
  clampDelta("blacks", limits.blacks, true, -1, 1);
  clampDelta("vibrance", limits.vibrance, true, -1, 1);
  if (next.detail) {
    const detail = { ...next.detail };
    if (detail.denoise) {
      const denoise = { ...detail.denoise };
      if (limits.denoiseTemporal !== undefined && denoise.temporal !== undefined) {
        denoise.temporal = clampNumber(denoise.temporal, 0, limits.denoiseTemporal);
      }
      if (limits.denoiseSpatial !== undefined && denoise.spatial !== undefined) {
        denoise.spatial = clampNumber(denoise.spatial, 0, limits.denoiseSpatial);
      }
      detail.denoise = denoise;
    }
    if (detail.sharpen && limits.sharpenAmount !== undefined && detail.sharpen.amount !== undefined) {
      detail.sharpen = { ...detail.sharpen, amount: clampNumber(detail.sharpen.amount, 0, limits.sharpenAmount) };
    }
    if (limits.clarity !== undefined && detail.clarity !== undefined) {
      detail.clarity = clampNumber(detail.clarity, -limits.clarity, limits.clarity);
    }
    if (limits.dehaze !== undefined && detail.dehaze !== undefined) {
      detail.dehaze = clampNumber(detail.dehaze, 0, limits.dehaze);
    }
    next.detail = detail;
  }
  return next;
}

/**
 * Build the concrete grade for a profile, optionally merged with a per-clip
 * override. Overrides are clamped to the profile limits.
 */
export function buildProfileGrade(
  profile: CameraProfile,
  override?: Partial<VideoEditGrade>
): VideoEditGrade {
  const base = profile.grade.base ?? {};
  const merged: Record<string, unknown> = {};
  for (const key of GRADE_SCALAR_KEYS) {
    const value = override && override[key] !== undefined ? override[key] : base[key];
    if (value !== undefined) merged[key] = value;
  }
  const wheels = override?.wheels ?? base.wheels;
  if (wheels !== undefined) merged.wheels = wheels;
  const secondary = override?.secondary ?? profile.grade.secondary;
  if (secondary !== undefined) merged.secondary = secondary;
  const curves = override?.curves ?? profile.grade.curves;
  if (curves !== undefined) merged.curves = curves;
  const detail = override?.detail ?? profile.grade.detail;
  if (detail !== undefined) merged.detail = detail;

  const logConversion = profile.grade.logConversion;
  if (logConversion && (logConversion.fromLogMode !== "rec709" || logConversion.lutId)) {
    merged.logConversion = logConversion;
  }
  const lut = override?.lut ?? (
    profile.grade.look?.lutId
      ? { id: profile.grade.look.lutId, intensity: profile.grade.look.intensity ?? 1 }
      : undefined
  );
  if (lut !== undefined) merged.lut = lut;

  const parsed = VideoEditGradeSchema.parse(merged);
  return clampGradeToProfileLimits(profile, parsed);
}

export interface ApplyCameraProfileOptions {
  /** Segment indexes to update. Default: every sequence segment. */
  segmentIndexes?: number[];
  /**
   * When true, values already set on a clip win over the profile (clamped to
   * the profile limits). Default false replaces the clip grade with the profile grade.
   */
  preserveExistingGrade?: boolean;
  /** Set plan.codec from profile.output.codec when the plan has no codec yet. Default true. */
  applyOutput?: boolean;
  /** Resolved stored profiles when the id is not built in. */
  storedProfiles?: CameraProfile[];
  /** Set the sequence-level cameraProfileId. Default true; false for a per-clip override. */
  linkPlan?: boolean;
  /** Fill sequence audio chain fields from the profile. Default true; false for a per-clip override. */
  applyAudio?: boolean;
}

/**
 * Apply a camera profile to a plan. Grade, curves, detail, LUT and effect are
 * materialised on each segment so the renderer needs no profile lookup. Audio
 * settings only fill fields the plan has not set. The user's codec choice wins.
 */
export function applyCameraProfileToPlan(
  plan: VideoEditPlan,
  profileId: string,
  options: ApplyCameraProfileOptions = {}
): VideoEditPlan {
  const profile = getCameraProfile(profileId, options.storedProfiles);
  if (!profile) throw new Error(`Unknown camera profile: ${profileId}.`);
  const profileGrade = buildProfileGrade(profile);
  const targets = new Set(options.segmentIndexes ?? plan.segments.map((_, index) => index));
  const segments = plan.segments.map((segment, index) => {
    if (!targets.has(index)) return segment;
    const grade = options.preserveExistingGrade && segment.grade
      ? clampGradeToProfileLimits(profile, { ...profileGrade, ...segment.grade })
      : profileGrade;
    const next = { ...segment, grade, cameraProfileId: profile.id };
    if (!options.preserveExistingGrade && profile.grade.effect) {
      next.effect = profile.grade.effect;
      if (profile.grade.effectIntensity !== undefined) next.effectIntensity = profile.grade.effectIntensity;
    }
    return next;
  });

  const audioChain = { ...(plan.audioChain ?? {}) };
  const audio = options.applyAudio === false ? undefined : profile.audio;
  if (audio) {
    if (audio.gainTrimDb !== undefined && audioChain.gainTrimDb === undefined) audioChain.gainTrimDb = audio.gainTrimDb;
    if (audio.highpassHz !== undefined && audioChain.highpassHz === undefined) audioChain.highpassHz = audio.highpassHz;
    if (audio.lowpassHz !== undefined && audioChain.lowpassHz === undefined) audioChain.lowpassHz = audio.lowpassHz;
    if (audio.humHz !== undefined && audioChain.humHz === undefined) audioChain.humHz = audio.humHz;
    if (audio.denoise !== undefined && audioChain.denoise === undefined) audioChain.denoise = audio.denoise;
    if (audio.deEsser !== undefined && audioChain.deEsser === undefined) audioChain.deEsser = audio.deEsser;
    if (audio.denoiseStrength !== undefined && audioChain.denoiseStrength === undefined) audioChain.denoiseStrength = audio.denoiseStrength;
    if (audio.compressor !== undefined && audioChain.compressor === undefined) audioChain.compressor = audio.compressor;
    if (audio.limiter !== undefined && audioChain.limiter === undefined) audioChain.limiter = audio.limiter;
  }
  // A profile lens correction fills a missing clip value during apply (independent of audio settings).
  if (profile.lensCorrection) {
    for (const segment of segments) {
      if (!segment.lensCorrection) segment.lensCorrection = profile.lensCorrection;
    }
  }
  const hasAudioChain = Object.keys(audioChain).length > 0;

  let codec = plan.codec;
  if (options.applyOutput !== false && codec === undefined && profile.output?.codec) {
    codec = profile.output.codec;
  }

  const normalizeLoudness = plan.normalizeLoudness === undefined &&
    plan.audio !== "mute" && audio?.normalizeLoudness !== undefined
    ? audio.normalizeLoudness
    : plan.normalizeLoudness;

  const linkPlan = options.linkPlan !== false;
  return {
    ...plan,
    ...(linkPlan ? { cameraProfileId: profile.id } : {}),
    segments,
    ...(codec !== undefined ? { codec } : {}),
    ...(hasAudioChain ? { audioChain } : {}),
    ...(normalizeLoudness !== undefined ? { normalizeLoudness } : {}),
  };
}

/** Convert a profile's AI rules into a compact prompt block. Undefined when there are no rules or output hint. */
export function buildCameraProfilePromptBlock(profile: CameraProfile): string | undefined {
  const ai = profile.ai;
  if (!ai && !profile.output?.codec) return undefined;
  const lines: string[] = [];
  lines.push(`Camera profile: ${profile.name} (${profile.identity.cameraModel}, ${profile.identity.logMode}, ${profile.identity.bitDepth}-bit).`);
  if (ai?.lockGrade) lines.push("Do not emit grade values or look effects for clips that use this camera profile.");
  if (ai?.lockLook) lines.push("Do not add a new creative look that conflicts with the camera profile.");
  if (ai?.allowedEffects?.length) lines.push(`Only these effects may be used: ${ai.allowedEffects.join(", ")}.`);
  if (ai?.avoidEffects?.length) lines.push(`Never use these effects: ${ai.avoidEffects.join(", ")}.`);
  if (ai?.suggestedTransition) lines.push(`Suggested transition: ${ai.suggestedTransition}.`);
  if (ai?.suggestedStylePreset) lines.push(`Suggested treatment preset: ${ai.suggestedStylePreset}.`);
  if (ai?.promptHint) lines.push(ai.promptHint);
  if (profile.output?.codec) lines.push(`Preferred output codec: ${profile.output.codec}.`);
  return lines.join(" ");
}

/** Which segments use a profile, directly or through the sequence default. */
function profileTargets(plan: VideoEditPlan, profile: CameraProfile): Set<number> {
  const targets = new Set<number>();
  plan.segments.forEach((segment, index) => {
    if (segment.cameraProfileId === profile.id ||
      (!segment.cameraProfileId && plan.cameraProfileId === profile.id)) {
      targets.add(index);
    }
  });
  return targets;
}

/**
 * Enforce a profile's AI rules on a plan the AI just produced. When the profile
 * locks the grade, AI grade values and looks are removed and the profile grade
 * is materialised in their place. Disallowed effects are removed too.
 */
export function enforceCameraProfileAiRules(
  plan: VideoEditPlan,
  profile: CameraProfile
): VideoEditPlan {
  const ai = profile.ai;
  if (!ai) return plan;
  let targets = profileTargets(plan, profile);
  const anyAssignment = plan.cameraProfileId !== undefined ||
    plan.segments.some((segment) => segment.cameraProfileId !== undefined);
  if (targets.size === 0 && !anyAssignment) {
    targets = new Set(plan.segments.map((_, index) => index));
  }
  const allowed = ai.allowedEffects?.length ? new Set<string>(ai.allowedEffects) : undefined;
  const avoided = new Set<string>(ai.avoidEffects ?? []);
  const effectBlocked = (effect: string | undefined) => {
    if (!effect || effect === "none") return false;
    if (avoided.has(effect)) return true;
    return allowed !== undefined && !allowed.has(effect);
  };
  const cleanSegment = <T extends { effect?: VideoEditEffect; effectIntensity?: number; grade?: VideoEditGrade }>(
    segment: T,
    locked: boolean
  ): T => {
    const blockedEffect = effectBlocked(segment.effect);
    if (!locked && !blockedEffect) return segment;
    return {
      ...segment,
      ...(locked ? { grade: undefined, effect: "none" as const, effectIntensity: undefined } : {}),
      ...(!locked && blockedEffect ? { effect: "none" as const, effectIntensity: undefined } : {}),
    };
  };
  let next: VideoEditPlan = {
    ...plan,
    segments: plan.segments.map((segment, index) =>
      cleanSegment(segment, Boolean(ai.lockGrade) && targets.has(index))
    ),
    ...(plan.tracks ? {
      tracks: plan.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) => {
          const clipUsesProfile = clip.cameraProfileId === profile.id ||
            (!clip.cameraProfileId && plan.cameraProfileId === profile.id);
          return cleanSegment(clip, Boolean(ai.lockGrade) && clipUsesProfile);
        }),
      })),
    } : {}),
  };
  if (targets.size > 0) {
    next = applyCameraProfileToPlan(next, profile.id, {
      storedProfiles: [profile],
      preserveExistingGrade: !ai.lockGrade,
    });
  }
  return next;
}

/**
 * Apply a camera profile to a single clip (segment index) instead of the whole
 * sequence. The clip keeps its own grade baseline; the profile grade is merged
 * when `preserveExistingGrade` is set, otherwise it replaces the clip grade.
 * The sequence-level cameraProfileId and audio chain are left untouched.
 */
export function applyCameraProfileToClip(
  plan: VideoEditPlan,
  profileId: string,
  segmentIndex: number,
  options: Omit<ApplyCameraProfileOptions, "segmentIndexes" | "linkPlan" | "applyAudio"> = {}
): VideoEditPlan {
  return applyCameraProfileToPlan(plan, profileId, {
    ...options,
    segmentIndexes: [segmentIndex],
    linkPlan: false,
    applyAudio: false,
  });
}

export type CameraProfileTransition = VideoEditTransition;
export type CameraProfileEffect = VideoEditEffect;
export type CameraProfileStylePreset = VideoStylePresetId;
