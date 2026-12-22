import { z } from "zod";
import {
  NEUTRAL_VIDEO_EDIT_GRADE,
  NEUTRAL_VIDEO_EDIT_MOTION,
  VIDEO_EDIT_CODECS,
  VIDEO_EDIT_EFFECTS,
  VIDEO_EDIT_FONT_FAMILY_PATTERN,
  VIDEO_EDIT_TRANSITIONS,
  VideoEditGradeSchema,
  VideoEditTrackClipSchema,
  getVideoEditDuration,
  rippleDeleteVideoEditSegment,
  rollVideoEditCut,
  rollVideoEditLayer,
  slipVideoEditLayer,
  slipVideoEditSegment,
  splitVideoEditPlanAtTime,
  validateVideoEditPlan,
  type VideoEditEffect,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";
import { slipTrackClip, trimTrackClipSource } from "@/lib/video-edit-multitrack";
import {
  VideoEditFreezeFrameSchema,
  VideoEditSpeedCurveSchema,
} from "@/lib/video-edit-speed";
import { VideoLensCorrectionSchema, VideoStabilizeSchema } from "@/lib/video-edit-lens";
import {
  LOUDNESS_PRESETS,
  VideoDeEsserSettingsSchema,
  VideoDeReverbSchema,
  VideoLoudnessTargetSchema,
  VideoNoisePrintSchema,
  VideoVoiceIsolationSchema,
  type LoudnessPresetId,
} from "@/lib/video-edit-dialogue";
import {
  VIDEO_CAPTION_DELIVERY_MODES,
  VIDEO_EXPORT_PRESET_IDS,
  applyExportPreset,
} from "@/lib/video-export-presets";
import {
  BrandKitSnapshotSchema,
  applyBrandKitToPlan,
} from "@/lib/brand-kits";

/**
 * Command registry for the video editor.
 *
 * Every editing action is a named, schema-described transform of a plan, so the
 * same surface can be driven by the editor, an automation script or a JSON
 * caller without duplicating rules. Commands never touch storage or the
 * database; the caller validates and persists the returned plan.
 */

export interface VideoEditCommandContext {
  durations: number[];
  hasMusicTrack: boolean;
}

export interface VideoEditCommandDefinition {
  name: string;
  summary: string;
  params: z.ZodType;
  run: (plan: VideoEditPlan, params: unknown, context: VideoEditCommandContext) => VideoEditPlan;
}

export interface VideoEditCommandInvocation {
  name: string;
  params?: unknown;
}

const POSITION = z.enum(["top", "center", "bottom"]);
const HEX_COLOR = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const EFFECTS = z.enum([...VIDEO_EDIT_EFFECTS] as [string, ...string[]]);
const TRANSITIONS = z.enum([...VIDEO_EDIT_TRANSITIONS] as [string, ...string[]]);
const FONT_FAMILY = z.string().trim().min(1).max(80)
  .regex(VIDEO_EDIT_FONT_FAMILY_PATTERN, "Unsupported font family.");

/**
 * Partial grade patch. Every field is truly optional: unlike a `.partial()` of
 * VideoEditGradeSchema, parsing does not insert the neutral defaults, so a
 * patch that only sets `exposure` keeps the existing contrast, curves and LUT.
 */
const GRADE_SHAPE = VideoEditGradeSchema.shape;
const GRADE_PATCH = z.object({
  exposure: z.number().finite().min(-2).max(2).optional(),
  contrast: z.number().finite().min(0.5).max(2).optional(),
  saturation: z.number().finite().min(0).max(2).optional(),
  temperature: z.number().finite().min(-1).max(1).optional(),
  tint: z.number().finite().min(-1).max(1).optional(),
  highlights: z.number().finite().min(-1).max(1).optional(),
  shadows: z.number().finite().min(-1).max(1).optional(),
  vignette: z.number().finite().min(0).max(1).optional(),
  whites: z.number().finite().min(-1).max(1).optional(),
  blacks: z.number().finite().min(-1).max(1).optional(),
  vibrance: z.number().finite().min(-1).max(1).optional(),
  wheels: GRADE_SHAPE.wheels.optional(),
  curvePoints: GRADE_SHAPE.curvePoints.optional(),
  curves: GRADE_SHAPE.curves.optional(),
  logConversion: GRADE_SHAPE.logConversion.optional(),
  detail: GRADE_SHAPE.detail.optional(),
  lut: GRADE_SHAPE.lut.optional(),
  secondary: GRADE_SHAPE.secondary.optional(),
}).strict();

const OVERLAY_STYLE_FIELDS = {
  fontFamily: FONT_FAMILY.optional(),
  fontSizeRatio: z.number().finite().min(0.02).max(0.12).optional(),
  fontWeight: z.union([z.literal(400), z.literal(600), z.literal(700), z.literal(900)]).optional(),
  color: HEX_COLOR.optional(),
  uppercase: z.boolean().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  offsetX: z.number().finite().min(-0.4).max(0.4).optional(),
  offsetY: z.number().finite().min(-0.4).max(0.4).optional(),
  outlineColor: HEX_COLOR.optional(),
  outlineWidth: z.number().finite().min(0).max(6).optional(),
  backgroundColor: HEX_COLOR.optional(),
  backgroundOpacity: z.number().finite().min(0).max(1).optional(),
  shadow: z.boolean().optional(),
  letterSpacing: z.number().finite().min(-0.1).max(0.5).optional(),
  italic: z.boolean().optional(),
  smallCaps: z.boolean().optional(),
};

const OVERLAY_ADD_SCHEMA = z.object({
  text: z.string().trim().min(1).max(120),
  startSeconds: z.number().finite().min(0),
  endSeconds: z.number().finite().positive(),
  position: POSITION.default("bottom"),
  ...OVERLAY_STYLE_FIELDS,
}).strict();

const OVERLAY_UPDATE_SCHEMA = z.object({
  index: z.number().int().min(0).max(7),
  text: z.string().trim().min(1).max(120).optional(),
  startSeconds: z.number().finite().min(0).optional(),
  endSeconds: z.number().finite().positive().optional(),
  position: POSITION.optional(),
  ...OVERLAY_STYLE_FIELDS,
}).strict();

const SHAPE_FIELDS = {
  kind: z.enum(["rect", "ellipse", "polygon", "path"]).optional(),
  x: z.number().finite().min(0).max(1).optional(),
  y: z.number().finite().min(0).max(1).optional(),
  width: z.number().finite().min(0.01).max(1).optional(),
  height: z.number().finite().min(0.01).max(1).optional(),
  points: z.array(z.object({
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  }).strict()).min(3).max(24).optional(),
  path: z.string().trim().min(1).max(4000)
    .regex(/^[MmZzLlHhVvCcSsQqTtAa0-9+\-.,\s]*$/, "SVG path contains unsupported characters.")
    .optional(),
  color: HEX_COLOR.optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  rotation: z.number().finite().min(-180).max(180).optional(),
  startSeconds: z.number().finite().min(0).optional(),
  endSeconds: z.number().finite().positive().optional(),
};

function shapeGeometryComplete(shape: {
  kind: "rect" | "ellipse" | "polygon" | "path";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: Array<{ x: number; y: number }>;
  path?: string;
}) {
  if (shape.kind === "polygon") return Array.isArray(shape.points) && shape.points.length >= 3;
  if (shape.kind === "path") return typeof shape.path === "string" && shape.path.length > 0;
  return shape.x !== undefined && shape.y !== undefined && shape.width !== undefined && shape.height !== undefined;
}

const SHAPE_ADD_SCHEMA = z.object({
  ...SHAPE_FIELDS,
  kind: z.enum(["rect", "ellipse", "polygon", "path"]).default("rect"),
  color: HEX_COLOR.default("#000000"),
  opacity: z.number().finite().min(0).max(1).default(1),
  rotation: z.number().finite().min(-180).max(180).default(0),
  startSeconds: z.number().finite().min(0),
  endSeconds: z.number().finite().positive(),
}).strict().refine(shapeGeometryComplete, { message: "Shape geometry is incomplete for its kind." });

const SHAPE_UPDATE_SCHEMA = z.object({
  index: z.number().int().min(0).max(7),
  ...SHAPE_FIELDS,
}).strict();

const TRACK_KINDS = z.enum(["video", "audio"]);
const FRAME_RATE = z.union([
  z.literal(23.976), z.literal(24), z.literal(25), z.literal(29.97),
  z.literal(30), z.literal(50), z.literal(59.94), z.literal(60),
]);
const CAPTION_STYLE_PATCH = z.object({
  position: POSITION.optional(),
  fontFamily: FONT_FAMILY.optional(),
  fontSizeRatio: z.number().finite().min(0.02).max(0.12).optional(),
  fontWeight: z.union([z.literal(400), z.literal(600), z.literal(700), z.literal(900)]).optional(),
  color: HEX_COLOR.optional(),
  outlineColor: HEX_COLOR.optional(),
  outlineWidth: z.number().finite().min(0).max(6).optional(),
  backgroundColor: HEX_COLOR.optional(),
  backgroundOpacity: z.number().finite().min(0).max(1).optional(),
  shadow: z.boolean().optional(),
}).strict();
const AUDIO_CHAIN_PATCH = z.object({
  gainTrimDb: z.number().finite().min(-12).max(12).optional(),
  highpassHz: z.number().finite().min(20).max(2000).optional(),
  lowpassHz: z.number().finite().min(1000).max(20000).optional(),
  humHz: z.enum(["50", "60", "none"]).optional(),
  eq: z.array(z.object({
    frequency: z.number().finite().min(20).max(20000),
    gain: z.number().finite().min(-20).max(20),
    width: z.number().finite().min(0.1).max(4).optional(),
  }).strict()).max(5).optional(),
  compressor: z.boolean().optional(),
  limiter: z.boolean().optional(),
  deEsser: z.union([z.boolean(), VideoDeEsserSettingsSchema]).optional(),
  denoise: z.boolean().optional(),
  denoiseStrength: z.number().finite().min(0).max(1).optional(),
  voiceIsolation: VideoVoiceIsolationSchema.optional(),
  deReverb: VideoDeReverbSchema.optional(),
  noisePrint: VideoNoisePrintSchema.optional(),
  loudnessTarget: VideoLoudnessTargetSchema.optional(),
}).strict();
const TRACK_PATCH = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  enabled: z.boolean().optional(),
  muted: z.boolean().optional(),
  solo: z.boolean().optional(),
  volume: z.number().finite().min(0).max(2).optional(),
  pan: z.number().finite().min(-1).max(1).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  output: z.string().trim().min(1).max(40).optional(),
}).strict();

function planWithTrack(plan: VideoEditPlan, track: NonNullable<VideoEditPlan["tracks"]>[number]): VideoEditPlan {
  return { ...plan, tracks: [...(plan.tracks ?? []), track] };
}

function defineCommand<S extends z.ZodType>(
  name: string,
  summary: string,
  params: S,
  run: (plan: VideoEditPlan, params: z.infer<S>, context: VideoEditCommandContext) => VideoEditPlan
): VideoEditCommandDefinition {
  return {
    name,
    summary,
    params,
    run: (plan, rawParams, context) => run(plan, rawParams as z.infer<S>, context),
  };
}

function segmentAt(plan: VideoEditPlan, index: number) {
  const segment = plan.segments[index];
  if (!segment) throw new Error(`Timeline segment ${index + 1} does not exist.`);
  return segment;
}

function replaceSegment(plan: VideoEditPlan, index: number, patch: Partial<VideoEditPlan["segments"][number]>): VideoEditPlan {
  segmentAt(plan, index);
  return {
    ...plan,
    segments: plan.segments.map((segment, segmentIndex) =>
      segmentIndex === index ? { ...segment, ...patch } : segment
    ),
  };
}

const VIDEO_EDIT_COMMANDS: VideoEditCommandDefinition[] = [
  defineCommand(
    "segment.split",
    "Split the segment under a timeline time into two segments.",
    z.object({ timeSeconds: z.number().finite().min(0) }).strict(),
    (plan, params) => splitVideoEditPlanAtTime(plan, params.timeSeconds)
  ),
  defineCommand(
    "segment.rippleDelete",
    "Remove a segment and close the gap it leaves on the timeline.",
    z.object({ index: z.number().int().min(0).max(11) }).strict(),
    (plan, params) => rippleDeleteVideoEditSegment(plan, params.index)
  ),
  defineCommand(
    "segment.speed",
    "Retime a segment between quarter speed and double speed.",
    z.object({
      index: z.number().int().min(0).max(11),
      speed: z.number().finite().min(0.25).max(2),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, {
      speed: params.speed,
      speedCurve: undefined,
      freezeFrame: undefined,
    })
  ),
  defineCommand(
    "segment.speedCurve",
    "Set a speed ramp on a segment (2-12 points over clip source time), or clear it with null.",
    z.object({
      index: z.number().int().min(0).max(11),
      speedCurve: z.union([VideoEditSpeedCurveSchema, z.null()]),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, {
      speedCurve: params.speedCurve ?? undefined,
      freezeFrame: undefined,
    })
  ),
  defineCommand(
    "segment.freezeFrame",
    "Hold one source frame for a set time (exclusive with a speed ramp), or clear it with null.",
    z.object({
      index: z.number().int().min(0).max(11),
      freezeFrame: z.union([VideoEditFreezeFrameSchema, z.null()]),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, {
      freezeFrame: params.freezeFrame ?? undefined,
      speedCurve: undefined,
    })
  ),
  defineCommand(
    "segment.keepAudioNatural",
    "Keep audio at normal speed when part of a segment runs slower than 0.5x.",
    z.object({
      index: z.number().int().min(0).max(11),
      enabled: z.boolean(),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, {
      keepAudioNatural: params.enabled ? true : undefined,
    })
  ),
  defineCommand(
    "segment.trim",
    "Set the source in and out points of a segment.",
    z.object({
      index: z.number().int().min(0).max(11),
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
    }).strict(),
    (plan, params) => {
      if (params.endSeconds <= params.startSeconds) {
        throw new Error("A trimmed segment must end after it starts.");
      }
      return replaceSegment(plan, params.index, {
        startSeconds: params.startSeconds,
        endSeconds: params.endSeconds,
      });
    }
  ),
  defineCommand(
    "segment.volume",
    "Set a segment's clip gain from silent to +6 dB.",
    z.object({
      index: z.number().int().min(0).max(11),
      volume: z.number().finite().min(0).max(2),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, { volume: params.volume })
  ),
  defineCommand(
    "segment.grade",
    "Merge colour grade values into a segment, keeping fields not supplied.",
    z.object({
      index: z.number().int().min(0).max(11),
      grade: GRADE_PATCH,
    }).strict(),
    (plan, params) => {
      const segment = segmentAt(plan, params.index);
      return replaceSegment(plan, params.index, {
        grade: { ...NEUTRAL_VIDEO_EDIT_GRADE, ...segment.grade, ...params.grade },
      });
    }
  ),
  defineCommand(
    "segment.effect",
    "Apply a look to a segment, optionally at a custom intensity.",
    z.object({
      index: z.number().int().min(0).max(11),
      effect: EFFECTS,
      intensity: z.number().finite().min(0).max(1).optional(),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, {
      effect: params.effect as VideoEditPlan["segments"][number]["effect"],
      ...(params.intensity === undefined ? {} : { effectIntensity: params.intensity }),
    })
  ),
  defineCommand(
    "transition.set",
    "Choose the transition between segments and its duration.",
    z.object({
      transition: TRANSITIONS,
      durationSeconds: z.number().finite().min(0.1).max(1.5).optional(),
    }).strict(),
    (plan, params) => ({
      ...plan,
      transition: params.transition as VideoEditPlan["transition"],
      ...(params.durationSeconds === undefined
        ? {}
        : { transitionDurationSeconds: params.durationSeconds }),
    })
  ),
  defineCommand(
    "overlay.add",
    "Add a styled title card to the finished timeline.",
    OVERLAY_ADD_SCHEMA,
    (plan, params) => ({
      ...plan,
      overlays: [...plan.overlays, params as VideoEditPlan["overlays"][number]],
    })
  ),
  defineCommand(
    "overlay.remove",
    "Remove a title card by its position in the overlay list.",
    z.object({ index: z.number().int().min(0).max(7) }).strict(),
    (plan, params) => {
      if (!plan.overlays[params.index]) throw new Error(`Title ${params.index + 1} does not exist.`);
      return { ...plan, overlays: plan.overlays.filter((_, index) => index !== params.index) };
    }
  ),
  defineCommand(
    "overlay.update",
    "Merge style or timing changes into an existing title card.",
    OVERLAY_UPDATE_SCHEMA,
    (plan, params) => {
      const overlay = plan.overlays[params.index];
      if (!overlay) throw new Error(`Title ${params.index + 1} does not exist.`);
      const { index, ...patch } = params;
      return {
        ...plan,
        overlays: plan.overlays.map((item, itemIndex) =>
          itemIndex === index ? { ...item, ...patch } : item
        ),
      };
    }
  ),
  defineCommand(
    "shape.add",
    "Add a rectangle, ellipse, polygon or SVG path plate under the title cards.",
    SHAPE_ADD_SCHEMA,
    (plan, params) => ({
      ...plan,
      shapes: [...(plan.shapes ?? []), params as NonNullable<VideoEditPlan["shapes"]>[number]],
    })
  ),
  defineCommand(
    "shape.remove",
    "Remove a shape plate by its position in the shape list.",
    z.object({ index: z.number().int().min(0).max(7) }).strict(),
    (plan, params) => {
      if (!(plan.shapes ?? [])[params.index]) throw new Error(`Shape ${params.index + 1} does not exist.`);
      return { ...plan, shapes: (plan.shapes ?? []).filter((_, index) => index !== params.index) };
    }
  ),
  defineCommand(
    "shape.update",
    "Merge geometry or style changes into an existing shape plate.",
    SHAPE_UPDATE_SCHEMA,
    (plan, params) => {
      const shape = (plan.shapes ?? [])[params.index];
      if (!shape) throw new Error(`Shape ${params.index + 1} does not exist.`);
      const { index, ...patch } = params;
      return {
        ...plan,
        shapes: (plan.shapes ?? []).map((item, itemIndex) =>
          itemIndex === index ? { ...item, ...patch } : item
        ),
      };
    }
  ),
  defineCommand(
    "marker.add",
    "Drop a labelled marker on the timeline.",
    z.object({
      timeSeconds: z.number().finite().min(0),
      label: z.string().trim().max(80).default("Marker"),
    }).strict(),
    (plan, params) => ({
      ...plan,
      markers: [...plan.markers, params],
    })
  ),
  defineCommand(
    "marker.remove",
    "Remove a marker by its position in the marker list.",
    z.object({ index: z.number().int().min(0).max(49) }).strict(),
    (plan, params) => {
      if (!plan.markers[params.index]) throw new Error(`Marker ${params.index + 1} does not exist.`);
      return { ...plan, markers: plan.markers.filter((_, index) => index !== params.index) };
    }
  ),
  defineCommand(
    "segment.update",
    "Merge grade, effect, motion or audio changes into an existing segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      speed: z.number().finite().min(0.25).max(2).optional(),
      volume: z.number().finite().min(0).max(2).optional(),
      effect: EFFECTS.optional(),
      effectIntensity: z.number().finite().min(0).max(1).optional(),
      grade: GRADE_PATCH.optional(),
    }).strict(),
    (plan, params) => {
      const segment = plan.segments[params.index];
      if (!segment) throw new Error(`Segment ${params.index + 1} does not exist.`);
      const { index, grade, effect, effectIntensity, speed, volume } = params;
      const mergedGrade = grade
        ? { ...NEUTRAL_VIDEO_EDIT_GRADE, ...plan.segments[index].grade, ...grade }
        : plan.segments[index].grade;
      return {
        ...plan,
        segments: plan.segments.map((item, itemIndex) =>
          itemIndex === index
            ? {
                ...item,
                ...(speed !== undefined ? { speed, speedCurve: undefined, freezeFrame: undefined } : {}),
                ...(volume !== undefined ? { volume } : {}),
                ...(effect !== undefined ? { effect: effect as VideoEditEffect } : {}),
                ...(effectIntensity !== undefined ? { effectIntensity } : {}),
                grade: mergedGrade,
              }
            : item
        ),
      };
    }
  ),
  defineCommand(
    "segment.motion",
    "Merge scale, pan, rotation or opacity motion into a segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      motion: z.object({
        scale: z.number().finite().min(1).max(2).optional(),
        panX: z.number().finite().min(-1).max(1).optional(),
        panY: z.number().finite().min(-1).max(1).optional(),
        rotation: z.number().finite().min(-45).max(45).optional(),
        opacity: z.number().finite().min(0).max(1).optional(),
      }).strict(),
    }).strict(),
    (plan, params) => {
      const segment = plan.segments[params.index];
      if (!segment) throw new Error(`Segment ${params.index + 1} does not exist.`);
      return replaceSegment(plan, params.index, {
        motion: { ...NEUTRAL_VIDEO_EDIT_MOTION, ...segment.motion, ...params.motion },
      });
    }
  ),
  defineCommand(
    "caption.add",
    "Add a caption cue to the finished timeline.",
    z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      text: z.string().trim().min(1).max(200),
    }).strict(),
    (plan, params) => ({
      ...plan,
      captions: [...(plan.captions ?? []), params],
    })
  ),
  defineCommand(
    "caption.remove",
    "Remove a caption cue by position.",
    z.object({ index: z.number().int().min(0).max(199) }).strict(),
    (plan, params) => {
      if (!(plan.captions ?? [])[params.index]) throw new Error(`Caption ${params.index + 1} does not exist.`);
      return { ...plan, captions: (plan.captions ?? []).filter((_, index) => index !== params.index) };
    }
  ),
  defineCommand(
    "caption.update",
    "Merge timing or text changes into an existing caption cue.",
    z.object({
      index: z.number().int().min(0).max(199),
      startSeconds: z.number().finite().min(0).optional(),
      endSeconds: z.number().finite().positive().optional(),
      text: z.string().trim().min(1).max(200).optional(),
    }).strict(),
    (plan, params) => {
      const caption = (plan.captions ?? [])[params.index];
      if (!caption) throw new Error(`Caption ${params.index + 1} does not exist.`);
      const { index, ...patch } = params;
      return {
        ...plan,
        captions: (plan.captions ?? []).map((item, itemIndex) =>
          itemIndex === index ? { ...item, ...patch } : item
        ),
      };
    }
  ),
  defineCommand(
    "marker.update",
    "Move or relabel an existing marker.",
    z.object({
      index: z.number().int().min(0).max(49),
      timeSeconds: z.number().finite().min(0).optional(),
      label: z.string().trim().max(80).optional(),
    }).strict(),
    (plan, params) => {
      const marker = plan.markers[params.index];
      if (!marker) throw new Error(`Marker ${params.index + 1} does not exist.`);
      const { index, ...patch } = params;
      return {
        ...plan,
        markers: plan.markers.map((item, itemIndex) =>
          itemIndex === index ? { ...item, ...patch } : item
        ),
      };
    }
  ),
  defineCommand(
    "export.range",
    "Render only part of the finished timeline.",
    z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
    }).strict(),
    (plan, params) => ({ ...plan, exportRange: params })
  ),
  defineCommand(
    "export.rangeClear",
    "Render the whole sequence again.",
    z.object({}).strict(),
    (plan) => ({ ...plan, exportRange: undefined })
  ),
  defineCommand(
    "plan.style",
    "Choose the overall look of the sequence.",
    z.object({ style: z.enum(["natural", "warm", "cinematic"]) }).strict(),
    (plan, params) => ({ ...plan, style: params.style })
  ),
  defineCommand(
    "track.target",
    "Patch a video or audio track so it receives the next inserted clip.",
    z.object({ trackId: z.string().trim().min(1).max(40) }).strict(),
    (plan, params) => {
      const track = (plan.tracks ?? []).find((candidate) => candidate.id === params.trackId);
      if (!track) throw new Error(`Track ${params.trackId} does not exist.`);
      return {
        ...plan,
        targeting: {
          ...plan.targeting,
          ...(track.kind === "video"
            ? { videoTrackId: track.id }
            : { audioTrackId: track.id }),
        },
      };
    }
  ),
  defineCommand(
    "bus.mute",
    "Mute or unmute a mix bus, dropping or restoring its inputs.",
    z.object({
      busId: z.string().trim().min(1).max(40),
      muted: z.boolean(),
    }).strict(),
    (plan, params) => {
      const bus = (plan.audioBuses ?? []).find((candidate) => candidate.id === params.busId);
      if (!bus) throw new Error(`Mix bus ${params.busId} does not exist.`);
      return {
        ...plan,
        audioBuses: (plan.audioBuses ?? []).map((candidate) =>
          candidate.id === bus.id ? { ...candidate, muted: params.muted } : candidate
        ),
      };
    }
  ),
  defineCommand(
    "bus.solo",
    "Solo or unsolo a mix bus; soloed buses keep the buses that feed them.",
    z.object({
      busId: z.string().trim().min(1).max(40),
      solo: z.boolean(),
    }).strict(),
    (plan, params) => {
      const bus = (plan.audioBuses ?? []).find((candidate) => candidate.id === params.busId);
      if (!bus) throw new Error(`Mix bus ${params.busId} does not exist.`);
      return {
        ...plan,
        audioBuses: (plan.audioBuses ?? []).map((candidate) =>
          candidate.id === bus.id ? { ...candidate, solo: params.solo } : candidate
        ),
      };
    }
  ),
  defineCommand(
    "trackClip.slip",
    "Slip a track clip's source range without moving it on the timeline.",
    z.object({
      trackId: z.string().trim().min(1).max(40),
      clipIndex: z.number().int().min(0).max(39),
      deltaSeconds: z.number().finite().min(-30).max(30),
    }).strict(),
    (plan, params, context) => {
      const track = (plan.tracks ?? []).find((candidate) => candidate.id === params.trackId);
      const clip = track?.clips[params.clipIndex];
      if (!track || !clip) throw new Error(`Track ${params.trackId} has no clip ${params.clipIndex + 1}.`);
      const sourceDuration = context.durations[clip.clipNumber - 1];
      if (sourceDuration === undefined) {
        throw new Error(`Track ${track.name} references unavailable clip ${clip.clipNumber}.`);
      }
      return {
        ...plan,
        tracks: (plan.tracks ?? []).map((candidate) => candidate.id === track.id
          ? {
            ...candidate,
            clips: candidate.clips.map((entry, index) => index === params.clipIndex
              ? slipTrackClip(entry, params.deltaSeconds, sourceDuration, plan.frameRate)
              : entry),
          }
          : candidate),
      };
    }
  ),
  defineCommand(
    "trackClip.trim",
    "Move a track clip's in or out point by a delta, keeping the other edge fixed.",
    z.object({
      trackId: z.string().trim().min(1).max(40),
      clipIndex: z.number().int().min(0).max(39),
      edge: z.enum(["in", "out"]),
      deltaSeconds: z.number().finite().min(-30).max(30),
    }).strict(),
    (plan, params, context) => {
      const track = (plan.tracks ?? []).find((candidate) => candidate.id === params.trackId);
      const clip = track?.clips[params.clipIndex];
      if (!track || !clip) throw new Error(`Track ${params.trackId} has no clip ${params.clipIndex + 1}.`);
      const sourceDuration = context.durations[clip.clipNumber - 1];
      if (sourceDuration === undefined) {
        throw new Error(`Track ${track.name} references unavailable clip ${clip.clipNumber}.`);
      }
      return {
        ...plan,
        tracks: (plan.tracks ?? []).map((candidate) => candidate.id === track.id
          ? {
            ...candidate,
            clips: candidate.clips.map((entry, index) => {
              if (index !== params.clipIndex) return entry;
              const current = params.edge === "in" ? entry.sourceStartSeconds : entry.sourceEndSeconds;
              return trimTrackClipSource(
                entry,
                params.edge,
                current + params.deltaSeconds,
                sourceDuration,
                plan.frameRate
              );
            }),
          }
          : candidate),
      };
    }
  ),
  defineCommand(
    "track.syncLock",
    "Turn sync lock on or off so inserts on other tracks ripple this track.",
    z.object({
      trackId: z.string().trim().min(1).max(40),
      syncLock: z.boolean(),
    }).strict(),
    (plan, params) => {
      const track = (plan.tracks ?? []).find((candidate) => candidate.id === params.trackId);
      if (!track) throw new Error(`Track ${params.trackId} does not exist.`);
      return {
        ...plan,
        tracks: (plan.tracks ?? []).map((candidate) =>
          candidate.id === track.id ? { ...candidate, syncLock: params.syncLock } : candidate
        ),
      };
    }
  ),
  defineCommand(
    "segment.slip",
    "Slip a segment's source in/out points without moving it on the timeline.",
    z.object({
      index: z.number().int().min(0).max(99),
      deltaSeconds: z.number().finite(),
    }).strict(),
    (plan, params, context) => slipVideoEditSegment(plan, params.index, params.deltaSeconds, context.durations)
  ),
  defineCommand(
    "segment.rollCut",
    "Roll the cut between two adjacent segments by moving their shared boundary.",
    z.object({
      boundaryIndex: z.number().int().min(0).max(98),
      deltaSeconds: z.number().finite(),
    }).strict(),
    (plan, params, context) => rollVideoEditCut(plan, params.boundaryIndex, params.deltaSeconds, context.durations)
  ),
  defineCommand(
    "layer.slip",
    "Slip a B-roll layer's source in/out points without moving it on the timeline.",
    z.object({
      index: z.number().int().min(0).max(99),
      deltaSeconds: z.number().finite(),
    }).strict(),
    (plan, params, context) => slipVideoEditLayer(plan, params.index, params.deltaSeconds, context.durations)
  ),
  defineCommand(
    "layer.roll",
    "Roll a B-roll layer's in or out point.",
    z.object({
      index: z.number().int().min(0).max(99),
      edge: z.enum(["in", "out"]),
      deltaSeconds: z.number().finite(),
    }).strict(),
    (plan, params, context) => rollVideoEditLayer(plan, params.index, params.edge, params.deltaSeconds, context.durations)
  ),
  defineCommand(
    "plan.settings",
    "Update plan-level output and audio settings (aspect, framing, frame rate, quality, codec, master audio).",
    z.object({
      title: z.string().trim().min(1).max(80).optional(),
      summary: z.string().trim().min(1).max(500).optional(),
      aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional(),
      frameRate: FRAME_RATE.optional(),
      quality: z.enum(["preview", "high", "4k"]).optional(),
      framing: z.enum(["fit", "fill"]).optional(),
      reframeAnchor: z.enum(["center", "top", "bottom", "left", "right"]).optional(),
      audio: z.enum(["original", "mute", "music", "mix"]).optional(),
      musicVolume: z.number().finite().min(0).max(2).optional(),
      masterVolume: z.number().finite().min(0).max(2).optional(),
      normalizeLoudness: z.boolean().optional(),
      audioOutputLayout: z.enum(["mono", "stereo", "5.1"]).optional(),
      audioSpatialWidth: z.number().finite().min(0).max(2).optional(),
      duckMusic: z.boolean().optional(),
      duckAmountDb: z.number().finite().min(-30).max(0).optional(),
      codec: z.enum(VIDEO_EDIT_CODECS).optional(),
    }).strict(),
    (plan, params) => ({ ...plan, ...params })
  ),
  defineCommand(
    "plan.audioChain",
    "Merge audio cleanup/EQ/compressor/loudness settings into the plan audio chain.",
    z.object({ audioChain: AUDIO_CHAIN_PATCH }).strict(),
    (plan, params) => ({
      ...plan,
      audioChain: { ...(plan.audioChain ?? {}), ...params.audioChain },
      ...(params.audioChain.loudnessTarget ? { normalizeLoudness: true } : {}),
    })
  ),
  defineCommand(
    "plan.loudnessPreset",
    "Apply a standard loudness target (social/web/broadcast/cinema) to the plan audio chain.",
    z.object({ preset: z.enum(["social", "web", "broadcast", "cinema"]) }).strict(),
    (plan, params) => ({
      ...plan,
      normalizeLoudness: true,
      audioChain: { ...(plan.audioChain ?? {}), loudnessTarget: { ...LOUDNESS_PRESETS[params.preset as LoudnessPresetId] } },
    })
  ),
  defineCommand(
    "plan.captionStyle",
    "Merge default caption style settings into the plan.",
    z.object({ captionStyle: CAPTION_STYLE_PATCH }).strict(),
    (plan, params) => ({ ...plan, captionStyle: { ...(plan.captionStyle ?? {}), ...params.captionStyle } })
  ),
  defineCommand(
    "plan.exportPreset",
    "Apply an export preset and optional caption/poster settings to the plan.",
    z.object({
      presetId: z.enum(VIDEO_EXPORT_PRESET_IDS),
      captionMode: z.enum(VIDEO_CAPTION_DELIVERY_MODES).optional(),
      posterFrameSeconds: z.number().finite().min(0).max(60 * 60).optional(),
    }).strict(),
    (plan, params) => applyExportPreset(plan, params.presetId, {
      ...(params.captionMode ? { captionMode: params.captionMode } : {}),
      ...(params.posterFrameSeconds !== undefined ? { posterFrame: { source: "frame" as const, timeSeconds: params.posterFrameSeconds } } : {}),
    }) as VideoEditPlan
  ),
  defineCommand(
    "plan.captionDelivery",
    "Set caption delivery mode (burn-in, sidecar, embed, or none) independently of export preset.",
    z.object({ mode: z.enum(VIDEO_CAPTION_DELIVERY_MODES) }).strict(),
    (plan, params) => ({ ...plan, captionDelivery: params.mode })
  ),
  defineCommand(
    "segment.objectRemoval",
    "Set or clear a simple rectangular object-removal mask for a segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      region: z.object({
        x: z.number().int().min(1).max(8192),
        y: z.number().int().min(1).max(8192),
        width: z.number().int().min(2).max(8192),
        height: z.number().int().min(2).max(8192),
      }).strict().nullable(),
    }).strict(),
    (plan, params) => {
      const segment = segmentAt(plan, params.index);
      const next = { ...segment } as Record<string, unknown>;
      if (params.region) next.objectRemoval = params.region;
      else delete next.objectRemoval;
      return replaceSegment(plan, params.index, next as Partial<VideoEditPlan["segments"][number]>);
    }
  ),
  defineCommand(
    "segment.lensCorrection",
    "Set or clear lens correction/distortion settings for a segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      lensCorrection: z.union([VideoLensCorrectionSchema, z.null()]),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, { lensCorrection: params.lensCorrection ?? undefined })
  ),
  defineCommand(
    "segment.stabilize",
    "Set or clear FFmpeg stabilization for a segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      stabilize: z.union([VideoStabilizeSchema, z.null()]),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, { stabilize: params.stabilize ?? undefined })
  ),
  defineCommand(
    "segment.fade",
    "Set fade in/out durations for a segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      fadeInSeconds: z.number().finite().min(0).max(10).optional(),
      fadeOutSeconds: z.number().finite().min(0).max(10).optional(),
    }).strict(),
    (plan, params) => replaceSegment(plan, params.index, {
      ...(params.fadeInSeconds !== undefined ? { fadeInSeconds: params.fadeInSeconds } : {}),
      ...(params.fadeOutSeconds !== undefined ? { fadeOutSeconds: params.fadeOutSeconds } : {}),
    })
  ),
  defineCommand(
    "track.add",
    "Add an empty video or audio track.",
    z.object({
      id: z.string().trim().min(1).max(40),
      name: z.string().trim().min(1).max(40),
      kind: TRACK_KINDS,
    }).strict(),
    (plan, params) => {
      if ((plan.tracks ?? []).some((t) => t.id === params.id)) throw new Error(`Track ${params.id} already exists.`);
      return planWithTrack(plan, { id: params.id, name: params.name, kind: params.kind, enabled: true, locked: false, solo: false, muted: false, clips: [] } as NonNullable<VideoEditPlan["tracks"]>[number]);
    }
  ),
  defineCommand(
    "track.remove",
    "Remove a track by id.",
    z.object({ trackId: z.string().trim().min(1).max(40) }).strict(),
    (plan, params) => {
      const tracks = plan.tracks ?? [];
      if (!tracks.some((t) => t.id === params.trackId)) throw new Error(`Track ${params.trackId} does not exist.`);
      return { ...plan, tracks: tracks.filter((t) => t.id !== params.trackId) };
    }
  ),
  defineCommand(
    "track.update",
    "Update track properties (name, enabled, muted, solo, volume, pan, opacity, output).",
    z.object({ trackId: z.string().trim().min(1).max(40), patch: TRACK_PATCH }).strict(),
    (plan, params) => {
      const tracks = plan.tracks ?? [];
      if (!tracks.some((t) => t.id === params.trackId)) throw new Error(`Track ${params.trackId} does not exist.`);
      return { ...plan, tracks: tracks.map((t) => t.id === params.trackId ? { ...t, ...params.patch } : t) };
    }
  ),
  defineCommand(
    "trackClip.add",
    "Add a clip to a track (validated against source durations).",
    z.object({ trackId: z.string().trim().min(1).max(40), clip: VideoEditTrackClipSchema }).strict(),
    (plan, params) => {
      const tracks = plan.tracks ?? [];
      const track = tracks.find((t) => t.id === params.trackId);
      if (!track) throw new Error(`Track ${params.trackId} does not exist.`);
      return { ...plan, tracks: tracks.map((t) => t.id === params.trackId ? { ...t, clips: [...t.clips, params.clip as NonNullable<VideoEditPlan["tracks"]>[number]["clips"][number]] } : t) };
    }
  ),
  defineCommand(
    "trackClip.remove",
    "Remove a clip from a track by index.",
    z.object({ trackId: z.string().trim().min(1).max(40), clipIndex: z.number().int().min(0).max(39) }).strict(),
    (plan, params) => {
      const tracks = plan.tracks ?? [];
      const track = tracks.find((t) => t.id === params.trackId);
      if (!track?.clips[params.clipIndex]) throw new Error(`Track ${params.trackId} has no clip ${params.clipIndex + 1}.`);
      return { ...plan, tracks: tracks.map((t) => t.id === params.trackId ? { ...t, clips: t.clips.filter((_, i) => i !== params.clipIndex) } : t) };
    }
  ),
  defineCommand(
    "brandKit.apply",
    "Apply a brand kit snapshot to the plan (colors/fonts/logo overlays/caption style).",
    z.object({
      snapshot: BrandKitSnapshotSchema,
      includeLogo: z.boolean().optional(),
      addLowerThirdAtSeconds: z.number().finite().min(0).optional(),
      replaceDefaults: z.boolean().optional(),
    }).strict(),
    (plan, params) => applyBrandKitToPlan({ ...plan, duration: getVideoEditDuration(plan) } as VideoEditPlan & { duration: number }, params.snapshot, {
      includeLogo: params.includeLogo,
      addLowerThirdAtSeconds: params.addLowerThirdAtSeconds,
      replaceDefaults: params.replaceDefaults,
    }) as unknown as VideoEditPlan
  ),
];

export const VIDEO_EDIT_COMMAND_NAMES = VIDEO_EDIT_COMMANDS.map((command) => command.name);

export interface VideoEditCommandDescription {
  name: string;
  summary: string;
  params: unknown;
}

/** Machine-readable catalogue for UI pickers, scripts and JSON callers. */
export function listVideoEditCommands(): VideoEditCommandDescription[] {
  return VIDEO_EDIT_COMMANDS.map((command) => {
    let params: unknown = null;
    try {
      params = z.toJSONSchema(command.params, { io: "input" });
    } catch {
      params = null;
    }
    return { name: command.name, summary: command.summary, params };
  });
}

export function applyVideoEditCommand(
  plan: VideoEditPlan,
  name: string,
  rawParams: unknown,
  context: VideoEditCommandContext
): VideoEditPlan {
  const command = VIDEO_EDIT_COMMANDS.find((entry) => entry.name === name);
  if (!command) {
    throw new Error(`Unknown command "${name}". Available: ${VIDEO_EDIT_COMMAND_NAMES.join(", ")}.`);
  }
  const parsed = command.params.safeParse(rawParams ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? issue.path.join(".") : "params";
    throw new Error(`Command ${name} is invalid: ${path} ${issue?.message ?? "is not valid"}.`);
  }
  return command.run(plan, parsed.data, context);
}

/**
 * Applies commands in order and validates the result against the real source
 * durations, so an automation run cannot produce an unrunnable plan.
 */
export function applyVideoEditCommands(
  plan: VideoEditPlan,
  commands: VideoEditCommandInvocation[],
  context: VideoEditCommandContext
): VideoEditPlan {
  if (commands.length === 0) throw new Error("Supply at least one command.");
  if (commands.length > 20) throw new Error("Apply at most 20 commands at once.");
  let next = plan;
  for (const command of commands) {
    next = applyVideoEditCommand(next, command.name, command.params, context);
  }
  return validateVideoEditPlan(next, context.durations, { hasMusicTrack: context.hasMusicTrack });
}
