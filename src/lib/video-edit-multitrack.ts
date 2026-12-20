import { getFramesPerSecond, snapSecondsToFrame } from "./video-edit-plan";
import type {
  VideoEditEffect,
  VideoEditGrade,
  VideoEditMotion,
} from "./video-edit-plan";
import {
  getSegmentOutputDuration,
  getSourceTimeForOutputTime,
  type VideoEditFreezeFrame,
  type VideoEditSpeedCurve,
} from "./video-edit-speed";

/**
 * Wave 2 of the FilmCraft parity port.
 *
 * The base `segments` sequence is V1: a single, continuous program spine that the
 * existing renderer and the AI planner already understand. Everything here adds
 * the layers a professional editor expects on top of that spine:
 *
 * - `tracks`: absolute-positioned video and audio tracks (gaps are simply the
 *   absence of a clip, which is what makes overwrite/lift possible).
 * - three-point editing: overwrite, insert, add edit, lift and extract, all
 *   frame-snapped and expressed as pure functions over clip arrays.
 * - multicam: a synced angle list plus cut points resolves to ordinary track
 *   clips, so the renderer stays untouched.
 * - nesting: a range of track clips grouped into one compound sequence that the
 *   plan validator flattens back into clips at render/export time.
 */

export interface TrackClip {
  clipNumber: number;
  sourceStartSeconds: number;
  sourceEndSeconds: number;
  timelineStartSeconds: number;
  speed: number;
  speedCurve?: VideoEditSpeedCurve;
  freezeFrame?: VideoEditFreezeFrame;
  keepAudioNatural?: boolean;
  volume: number;
  pan?: number;
  muted?: boolean;
  grade?: VideoEditGrade;
  effect?: VideoEditEffect;
  effectIntensity?: number;
  motion?: VideoEditMotion;
}

export interface VideoEditTrack {
  id: string;
  name: string;
  kind: "video" | "audio";
  enabled: boolean;
  locked: boolean;
  solo: boolean;
  muted: boolean;
  /** When true, inserts on other tracks ripple this track. */
  syncLock?: boolean;
  volume?: number;
  pan?: number;
  opacity?: number;
  clips: TrackClip[];
}

export interface NestedSequence {
  id: string;
  name: string;
  trackId: string;
  timelineStartSeconds: number;
  clips: TrackClip[];
}

export const TRACK_CLIP_MIN_SECONDS = 0.5;
export const MAX_TRACKS = 6;
export const MAX_TRACK_CLIPS = 40;
export const MAX_NESTED_SEQUENCES = 4;

const EPSILON = 1e-6;

export function trackClipDuration(clip: Pick<TrackClip, "sourceStartSeconds" | "sourceEndSeconds" | "speed" | "speedCurve" | "freezeFrame">): number {
  return getSegmentOutputDuration(clip);
}

export function trackClipEnd(clip: Pick<TrackClip, "timelineStartSeconds" | "sourceStartSeconds" | "sourceEndSeconds" | "speed" | "speedCurve" | "freezeFrame">): number {
  return clip.timelineStartSeconds + trackClipDuration(clip);
}

export function sortTrackClips(clips: TrackClip[]): TrackClip[] {
  return [...clips].sort((left, right) => left.timelineStartSeconds - right.timelineStartSeconds);
}

function snap(seconds: number, frameRate?: number): number {
  if (!frameRate) return Number(seconds.toFixed(6));
  return snapSecondsToFrame(seconds, frameRate);
}

function frameFloor(seconds: number, frameRate?: number): number {
  if (!frameRate) return seconds;
  const exact = getFramesPerSecond(frameRate);
  return Math.floor(seconds * exact + EPSILON) / exact;
}

/** A clip shorter than one frame can no longer be rendered or re-edited. */
function isDroppable(clip: TrackClip, frameRate?: number): boolean {
  const minimum = frameRate ? 1 / getFramesPerSecond(frameRate) : EPSILON;
  return trackClipDuration(clip) <= minimum + EPSILON;
}

/** Keeps the head of a clip and drops everything from `timeSeconds` on. */
export function trimTrackClipTail(clip: TrackClip, timeSeconds: number, frameRate?: number): TrackClip {
  const sourceSeconds = clip.sourceStartSeconds +
    getSourceTimeForOutputTime(clip, snap(timeSeconds, frameRate) - clip.timelineStartSeconds);
  return {
    ...clip,
    sourceEndSeconds: snap(Math.max(clip.sourceStartSeconds, sourceSeconds), frameRate),
  };
}

/** Keeps the tail of a clip and drops everything before `timeSeconds`. */
export function trimTrackClipHead(clip: TrackClip, timeSeconds: number, frameRate?: number): TrackClip {
  const sourceSeconds = clip.sourceStartSeconds +
    getSourceTimeForOutputTime(clip, snap(timeSeconds, frameRate) - clip.timelineStartSeconds);
  return {
    ...clip,
    timelineStartSeconds: snap(timeSeconds, frameRate),
    sourceStartSeconds: snap(Math.min(clip.sourceEndSeconds, Math.max(clip.sourceStartSeconds, sourceSeconds)), frameRate),
  };
}

/**
 * Hard edit: every clip that crosses `timeSeconds` becomes two clips that share
 * the boundary. This is the "add edit" / razor command.
 */
export function addEditAt(clips: TrackClip[], timeSeconds: number, frameRate?: number): TrackClip[] {
  const time = snap(timeSeconds, frameRate);
  const result: TrackClip[] = [];
  for (const clip of clips) {
    const start = clip.timelineStartSeconds;
    const end = trackClipEnd(clip);
    if (time <= start + EPSILON || time >= end - EPSILON) {
      result.push(clip);
      continue;
    }
    const left = trimTrackClipTail(clip, time, frameRate);
    const right = trimTrackClipHead(clip, time, frameRate);
    if (!isDroppable(left, frameRate)) result.push(left);
    if (!isDroppable(right, frameRate)) result.push(right);
  }
  return sortTrackClips(result);
}

/**
 * Removes the timeline range `[startSeconds, endSeconds)` from a track, leaving a
 * gap. Clips that only partly overlap are trimmed; a clip that covers the whole
 * range is split around it. This is "lift".
 */
export function liftTrackRange(
  clips: TrackClip[],
  startSeconds: number,
  endSeconds: number,
  frameRate?: number
): TrackClip[] {
  const start = snap(startSeconds, frameRate);
  const end = snap(endSeconds, frameRate);
  if (end <= start + EPSILON) return sortTrackClips(clips);

  const result: TrackClip[] = [];
  for (const clip of clips) {
    const clipStart = clip.timelineStartSeconds;
    const clipEnd = trackClipEnd(clip);
    if (clipEnd <= start + EPSILON || clipStart >= end - EPSILON) {
      result.push(clip);
      continue;
    }
    if (clipStart >= start - EPSILON && clipEnd <= end + EPSILON) {
      continue;
    }
    if (clipStart < start - EPSILON && clipEnd > end + EPSILON) {
      const left = trimTrackClipTail(clip, start, frameRate);
      const right = trimTrackClipHead(clip, end, frameRate);
      if (!isDroppable(left, frameRate)) result.push(left);
      if (!isDroppable(right, frameRate)) result.push(right);
      continue;
    }
    if (clipStart < start - EPSILON) {
      const left = trimTrackClipTail(clip, start, frameRate);
      if (!isDroppable(left, frameRate)) result.push(left);
      continue;
    }
    const right = trimTrackClipHead(clip, end, frameRate);
    if (!isDroppable(right, frameRate)) result.push(right);
  }
  return sortTrackClips(result);
}

export function shiftTrackClips(clips: TrackClip[], deltaSeconds: number, frameRate?: number): TrackClip[] {
  return clips.map((clip) => ({
    ...clip,
    timelineStartSeconds: Math.max(0, snap(clip.timelineStartSeconds + deltaSeconds, frameRate)),
  }));
}

/**
 * Removes a range and closes the gap by sliding everything after it to the left.
 * This is "extract" (ripple delete).
 */
export function extractTrackRange(
  clips: TrackClip[],
  startSeconds: number,
  endSeconds: number,
  frameRate?: number
): TrackClip[] {
  const start = snap(startSeconds, frameRate);
  const end = snap(endSeconds, frameRate);
  if (end <= start + EPSILON) return sortTrackClips(clips);
  const remaining = liftTrackRange(clips, start, end, frameRate);
  const span = end - start;
  return sortTrackClips(remaining.map((clip) =>
    clip.timelineStartSeconds >= end - EPSILON
      ? { ...clip, timelineStartSeconds: Math.max(0, snap(clip.timelineStartSeconds - span, frameRate)) }
      : clip
  ));
}

/**
 * Three-point overwrite: the incoming clip replaces whatever occupied its
 * timeline span, trimming or splitting the material underneath.
 */
export function overwriteTrackClips(
  clips: TrackClip[],
  incoming: TrackClip,
  atSeconds?: number,
  frameRate?: number
): TrackClip[] {
  const start = snap(atSeconds ?? incoming.timelineStartSeconds, frameRate);
  const placed: TrackClip = { ...incoming, timelineStartSeconds: start };
  const duration = trackClipDuration(placed);
  const remaining = liftTrackRange(clips, start, start + duration, frameRate);
  return sortTrackClips([...remaining, placed]);
}

/**
 * Three-point insert: everything at or after the playhead moves right by the
 * incoming duration, and clips that straddle the playhead are split first.
 */
export function insertTrackClip(
  clips: TrackClip[],
  incoming: TrackClip,
  atSeconds: number,
  frameRate?: number
): TrackClip[] {
  const start = snap(atSeconds, frameRate);
  const duration = trackClipDuration(incoming);
  const split = addEditAt(clips, start, frameRate);
  const shifted = split.map((clip) =>
    clip.timelineStartSeconds >= start - EPSILON
      ? { ...clip, timelineStartSeconds: snap(clip.timelineStartSeconds + duration, frameRate) }
      : clip
  );
  return sortTrackClips([...shifted, { ...incoming, timelineStartSeconds: start }]);
}

export type ThreePointMode = "overwrite" | "insert";

export function threePointEdit(
  clips: TrackClip[],
  incoming: TrackClip,
  mode: ThreePointMode,
  atSeconds: number,
  frameRate?: number
): TrackClip[] {
  return mode === "insert"
    ? insertTrackClip(clips, incoming, atSeconds, frameRate)
    : overwriteTrackClips(clips, incoming, atSeconds, frameRate);
}

export function trackHasOverlap(clips: TrackClip[]): boolean {
  const ordered = sortTrackClips(clips);
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (!previous || !current) continue;
    if (trackClipEnd(previous) > current.timelineStartSeconds + 1e-3) return true;
  }
  return false;
}

export interface MulticamCut {
  atSeconds: number;
  /** Index into `angleClipNumbers`. */
  angle: number;
}

/**
 * A multicam clip is a synced set of angles plus a cut list. Resolving it yields
 * ordinary track clips (one per cut), so multicam cuts are lossless edits that
 * render, export and re-edit exactly like any other track material.
 */
export function resolveMulticamCuts(options: {
  angleClipNumbers: number[];
  cuts: MulticamCut[];
  sourceStartSeconds?: number;
  sourceEndSeconds: number;
  speed?: number;
  frameRate?: number;
}): TrackClip[] {
  const { angleClipNumbers, sourceEndSeconds } = options;
  if (angleClipNumbers.length === 0) {
    throw new Error("A multicam clip needs at least one camera angle.");
  }
  const speed = options.speed ?? 1;
  const sourceStartSeconds = options.sourceStartSeconds ?? 0;
  const frameRate = options.frameRate;
  const cuts = [...options.cuts]
    .map((cut) => ({ atSeconds: snap(Math.max(0, cut.atSeconds), frameRate), angle: cut.angle }))
    .sort((left, right) => left.atSeconds - right.atSeconds);

  if (cuts.length === 0) cuts.push({ atSeconds: 0, angle: 0 });
  if (cuts[0]!.atSeconds > EPSILON) cuts.unshift({ atSeconds: 0, angle: 0 });

  const clips: TrackClip[] = [];
  for (let index = 0; index < cuts.length; index += 1) {
    const cut = cuts[index]!;
    const angleClip = angleClipNumbers[cut.angle];
    if (angleClip === undefined) {
      throw new Error(`Multicam cut ${index + 1} references camera angle ${cut.angle + 1}, which does not exist.`);
    }
    const nextStart = cuts[index + 1]?.atSeconds ?? snap(
      (sourceEndSeconds - sourceStartSeconds) / speed,
      frameRate
    );
    const rangeStart = sourceStartSeconds + cut.atSeconds * speed;
    const rangeEnd = Math.min(sourceEndSeconds, sourceStartSeconds + nextStart * speed);
    if (rangeEnd - rangeStart < 1e-3) continue;
    clips.push({
      clipNumber: angleClip,
      sourceStartSeconds: snap(rangeStart, frameRate),
      sourceEndSeconds: snap(rangeEnd, frameRate),
      timelineStartSeconds: cut.atSeconds,
      speed,
      volume: 1,
    });
  }
  return clips;
}

/**
 * Groups the clips fully inside `[startSeconds, endSeconds)` into one nested
 * sequence. Both boundaries must fall on clip edges so the nest is reversible.
 */
export function nestTrackRange(
  clips: TrackClip[],
  options: {
    trackId: string;
    name: string;
    startSeconds: number;
    endSeconds: number;
    id?: string;
    frameRate?: number;
  }
): { sequence: NestedSequence; remaining: TrackClip[] } {
  const start = snap(options.startSeconds, options.frameRate);
  const end = snap(options.endSeconds, options.frameRate);
  if (end <= start + EPSILON) {
    throw new Error("Choose a nest range that is longer than one frame.");
  }
  const ordered = sortTrackClips(clips);
  const inside: TrackClip[] = [];
  const outside: TrackClip[] = [];
  for (const clip of ordered) {
    const clipStart = clip.timelineStartSeconds;
    const clipEnd = trackClipEnd(clip);
    const startsInside = clipStart >= start - 1e-3;
    const endsInside = clipEnd <= end + 1e-3;
    if (startsInside !== endsInside && clipEnd > start + 1e-3 && clipStart < end - 1e-3) {
      throw new Error("A nest range must start and end on clip boundaries.");
    }
    if (startsInside && endsInside) inside.push(clip);
    else outside.push(clip);
  }
  if (inside.length === 0) {
    throw new Error("There are no clips in the selected nest range.");
  }
  return {
    sequence: {
      id: options.id ?? `nest-${start.toFixed(3)}`,
      name: options.name,
      trackId: options.trackId,
      timelineStartSeconds: start,
      clips: inside.map((clip) => ({
        ...clip,
        timelineStartSeconds: snap(Math.max(0, clip.timelineStartSeconds - start), options.frameRate),
      })),
    },
    remaining: outside,
  };
}

/** Expands a nested sequence back into absolute track clips. */
export function flattenNestedSequence(sequence: NestedSequence, frameRate?: number): TrackClip[] {
  return sortTrackClips(sequence.clips.map((clip) => ({
    ...clip,
    timelineStartSeconds: snap(clip.timelineStartSeconds + sequence.timelineStartSeconds, frameRate),
  })));
}

/**
 * Dynamic trim of a track clip: keeps the opposite edge fixed on the timeline,
 * so trimming the in point moves the clip's start (and its source in point)
 * together, like dragging an edge in a trim monitor.
 */
export function trimTrackClipSource(
  clip: TrackClip,
  edge: "in" | "out",
  sourceSeconds: number,
  sourceDuration: number,
  frameRate?: number
): TrackClip {
  const minimum = frameRate ? 1 / getFramesPerSecond(frameRate) : EPSILON;
  if (edge === "out") {
    const end = snap(
      Math.min(sourceDuration, Math.max(clip.sourceStartSeconds + minimum, sourceSeconds)),
      frameRate
    );
    return { ...clip, sourceEndSeconds: end };
  }
  const start = snap(
    Math.min(clip.sourceEndSeconds - minimum, Math.max(0, sourceSeconds)),
    frameRate
  );
  const trimmed = { ...clip, sourceStartSeconds: start };
  const shift = trackClipDuration(clip) - trackClipDuration(trimmed);
  return {
    ...clip,
    sourceStartSeconds: start,
    timelineStartSeconds: Math.max(0, snap(clip.timelineStartSeconds + shift, frameRate)),
  };
}

/** Moves a clip's whole source range without changing its timeline position. */
export function slipTrackClip(
  clip: TrackClip,
  deltaSeconds: number,
  sourceDuration: number,
  frameRate?: number
): TrackClip {
  const length = clip.sourceEndSeconds - clip.sourceStartSeconds;
  const maximum = Math.max(0, sourceDuration - length);
  const start = snap(
    Math.min(maximum, Math.max(0, clip.sourceStartSeconds + deltaSeconds)),
    frameRate
  );
  return { ...clip, sourceStartSeconds: start, sourceEndSeconds: snap(start + length, frameRate) };
}

export type TrackPatchKind = "video" | "audio";

export interface TrackPatchTargeting {
  videoTrackId?: string;
  audioTrackId?: string;
}

/**
 * Source patching: which track receives the next inserted clip. Falls back to
 * the lowest track of that kind when nothing is patched or the patched track is
 * gone, which is what an editor expects after deleting a patched track.
 */
export function getTrackPatchTarget(
  tracks: VideoEditTrack[],
  targeting: TrackPatchTargeting | undefined,
  kind: TrackPatchKind
): string | undefined {
  const candidates = tracks.filter((track) => track.kind === kind).map((track) => track.id);
  const patched = kind === "video" ? targeting?.videoTrackId : targeting?.audioTrackId;
  if (patched && candidates.includes(patched)) return patched;
  return candidates[0];
}

/** Returns the targeting settings after patching a track. */
export function patchTrackTargeting(
  targeting: TrackPatchTargeting | undefined,
  track: VideoEditTrack
): TrackPatchTargeting {
  return track.kind === "video"
    ? { ...targeting, videoTrackId: track.id }
    : { ...targeting, audioTrackId: track.id };
}

/**
 * Sync lock ripple: every other sync-locked track slides its clips at or after
 * `atSeconds` by `deltaSeconds`, so inserts stay in sync across tracks.
 */
export function rippleSyncLockedTracks(
  tracks: VideoEditTrack[],
  sourceTrackId: string,
  atSeconds: number,
  deltaSeconds: number,
  frameRate?: number
): VideoEditTrack[] {
  if (Math.abs(deltaSeconds) < EPSILON) return tracks;
  const start = snap(atSeconds, frameRate);
  return tracks.map((track) => {
    if (track.id === sourceTrackId || !track.syncLock) return track;
    return {
      ...track,
      clips: track.clips.map((clip) => clip.timelineStartSeconds >= start - EPSILON
        ? { ...clip, timelineStartSeconds: Math.max(0, snap(clip.timelineStartSeconds + deltaSeconds, frameRate)) }
        : clip),
    };
  });
}

/**
 * Three-point insert on one track that also ripples the sync-locked tracks, so
 * a cut on dialogue keeps the music and effects aligned.
 */
export function insertTrackClipWithSyncLock(
  tracks: VideoEditTrack[],
  trackId: string,
  incoming: TrackClip,
  atSeconds: number,
  frameRate?: number
): VideoEditTrack[] {
  const source = tracks.find((track) => track.id === trackId);
  if (!source) throw new Error(`Track ${trackId} does not exist.`);
  const inserted = insertTrackClip(source.clips, incoming, atSeconds, frameRate);
  const rippled = rippleSyncLockedTracks(
    tracks,
    trackId,
    atSeconds,
    trackClipDuration(incoming),
    frameRate
  );
  return rippled.map((track) => (track.id === trackId ? { ...track, clips: inserted } : track));
}

export function createTrack(
  kind: "video" | "audio",
  index: number,
  name?: string
): VideoEditTrack {
  const prefix = kind === "video" ? "V" : "A";
  return {
    id: `${kind}-${index + 1}`,
    name: name ?? `${prefix}${index + 1}`,
    kind,
    enabled: true,
    locked: false,
    solo: false,
    muted: false,
    clips: [],
    ...(kind === "audio" ? { volume: 1 } : { opacity: 1 }),
  };
}

/** True when the track should contribute to the render, honouring solo/mute. */
export function isTrackAudible(
  track: VideoEditTrack,
  tracks: VideoEditTrack[]
): boolean {
  if (!track.enabled || track.muted) return false;
  const anySolo = tracks.some((candidate) => candidate.kind === track.kind && candidate.solo && candidate.enabled);
  return anySolo ? track.solo : true;
}
