import { z } from "zod";
import {
  NEUTRAL_VIDEO_EDIT_GRADE,
  NEUTRAL_VIDEO_EDIT_MOTION,
  VIDEO_EDIT_EFFECTS,
  VIDEO_EDIT_TRANSITIONS,
  VideoEditGradeSchema,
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
/** Partial grade patch: keeps curves, detail, LUT, log conversion, secondary and wheels. */
const GRADE_PATCH = VideoEditGradeSchema.partial().strict();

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
    z.object({
      text: z.string().trim().min(1).max(120),
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      position: POSITION.default("bottom"),
      fontFamily: z.enum(["sans", "serif", "mono"]).optional(),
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
    }).strict(),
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
    z.object({
      index: z.number().int().min(0).max(7),
      text: z.string().trim().min(1).max(120).optional(),
      startSeconds: z.number().finite().min(0).optional(),
      endSeconds: z.number().finite().positive().optional(),
      position: POSITION.optional(),
      color: HEX_COLOR.optional(),
      uppercase: z.boolean().optional(),
      align: z.enum(["left", "center", "right"]).optional(),
      offsetX: z.number().finite().min(-0.4).max(0.4).optional(),
      offsetY: z.number().finite().min(-0.4).max(0.4).optional(),
      shadow: z.boolean().optional(),
      letterSpacing: z.number().finite().min(-0.1).max(0.5).optional(),
      italic: z.boolean().optional(),
      smallCaps: z.boolean().optional(),
    }).strict(),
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
    "Add a rectangle or ellipse plate under the title cards.",
    z.object({
      kind: z.enum(["rect", "ellipse", "polygon", "path"]).default("rect"),
      x: z.number().finite().min(0).max(1).optional(),
      y: z.number().finite().min(0).max(1).optional(),
      width: z.number().finite().min(0.01).max(1).optional(),
      height: z.number().finite().min(0.01).max(1).optional(),
      points: z.array(z.object({
        x: z.number().finite().min(0).max(1),
        y: z.number().finite().min(0).max(1),
      })).min(3).max(24).optional(),
      color: HEX_COLOR.default("#000000"),
      opacity: z.number().finite().min(0).max(1).default(1),
      rotation: z.number().finite().min(-180).max(180).default(0),
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
    }).strict().refine((shape) =>
      shape.kind === "polygon"
        ? Array.isArray(shape.points) && shape.points.length >= 3
        : shape.x !== undefined && shape.y !== undefined && shape.width !== undefined && shape.height !== undefined,
      { message: "Shape geometry is incomplete for its kind." }
    ),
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
    z.object({
      index: z.number().int().min(0).max(7),
      kind: z.enum(["rect", "ellipse", "polygon", "path"]).optional(),
      x: z.number().finite().min(0).max(1).optional(),
      y: z.number().finite().min(0).max(1).optional(),
      width: z.number().finite().min(0.01).max(1).optional(),
      height: z.number().finite().min(0.01).max(1).optional(),
      points: z.array(z.object({
        x: z.number().finite().min(0).max(1),
        y: z.number().finite().min(0).max(1),
      })).min(3).max(24).optional(),
      path: z.string().trim().min(1).max(4000)
        .regex(/^[MmZzLlHhVvCcSsQqTtAa0-9+\-.,\s]*$/, "SVG path contains unsupported characters.")
        .optional(),
      color: HEX_COLOR.optional(),
      opacity: z.number().finite().min(0).max(1).optional(),
      rotation: z.number().finite().min(-180).max(180).optional(),
      startSeconds: z.number().finite().min(0).optional(),
      endSeconds: z.number().finite().positive().optional(),
    }).strict(),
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
      speed: z.number().finite().min(0.25).max(4).optional(),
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
                ...(speed !== undefined ? { speed } : {}),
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
    "Merge motion settings into a segment.",
    z.object({
      index: z.number().int().min(0).max(99),
      motion: z.object({
        push: z.number().finite().min(0).max(0.4).optional(),
        panX: z.number().finite().min(-0.5).max(0.5).optional(),
        panY: z.number().finite().min(-0.5).max(0.5).optional(),
        rotate: z.number().finite().min(-45).max(45).optional(),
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
