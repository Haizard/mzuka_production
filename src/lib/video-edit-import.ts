import type { VideoEditPlan } from "@/lib/video-edit-plan";

/**
 * Timeline import for the video editor.
 *
 * The plan references source clips by number, so an imported timeline must
 * resolve each edit to one of the sequence's sources. Clips are matched by
 * media filename first, then by clip number written in the Mzuka metadata, and
 * finally by their order on each track.
 */

export interface ImportSources {
  /** Source filenames in clip-number order (index 0 is clip 1). */
  filenames: string[];
}

export interface ImportedSequence {
  segments: VideoEditPlan["segments"];
  tracks: NonNullable<VideoEditPlan["tracks"]>;
  markers: VideoEditPlan["markers"];
  transition: VideoEditPlan["transition"];
  transitionDurationSeconds: number;
  frameRate: number;
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberFromTime(value: unknown, fallbackRate: number): number {
  if (!isRecord(value)) return 0;
  const rate = typeof value.rate === "number" && value.rate > 0 ? value.rate : fallbackRate;
  const frames = typeof value.value === "number" ? value.value : 0;
  return frames / rate;
}

function trackChildren(track: Json): Json[] {
  return Array.isArray(track.children) ? track.children.filter(isRecord) : [];
}

function clipNumberFor(child: Json, filenames: string[], fallbackIndex: number): number | undefined {
  const metadata = isRecord(child.metadata) && isRecord(child.metadata.mzuka)
    ? child.metadata.mzuka as Json
    : undefined;
  const recorded = metadata?.clipNumber;
  if (typeof recorded === "number" && recorded >= 1 && recorded <= filenames.length) {
    return Math.round(recorded);
  }
  const reference = isRecord(child.media_reference) ? child.media_reference : undefined;
  const candidates = [reference?.target_url, reference?.name, child.name]
    .filter((value): value is string => typeof value === "string");
  for (const candidate of candidates) {
    const index = filenames.findIndex((filename) => filename === candidate ||
      (candidate.startsWith(filename) && /^[\s\d]/.test(candidate.slice(filename.length))));
    if (index >= 0) return index + 1;
  }
  return fallbackIndex >= 0 && fallbackIndex < filenames.length ? fallbackIndex + 1 : undefined;
}

function speedOf(child: Json): number {
  const effects = Array.isArray(child.effects) ? child.effects.filter(isRecord) : [];
  for (const effect of effects) {
    const scalar = effect.time_scalar ?? effect.rate;
    if (typeof scalar === "number" && scalar > 0) return Math.min(2, Math.max(0.25, scalar));
  }
  return 1;
}

function mzukaMetadata(child: Json): Json {
  return isRecord(child.metadata) && isRecord(child.metadata.mzuka)
    ? child.metadata.mzuka as Json
    : {};
}

/** Parses an OpenTimelineIO JSON document into plan fields. */
export function parseOtio(
  document: unknown,
  options: { filenames: string[]; frameRate?: number }
): ImportedSequence {
  if (!isRecord(document)) throw new Error("The OTIO timeline must be a JSON object.");
  const timeline = document.OTIO_SCHEMA === "Timeline.1"
    ? document
    : isRecord(document.timeline) ? document.timeline as Json : document;
  const tracks = Array.isArray(timeline.tracks)
    ? timeline.tracks.filter(isRecord)
    : isRecord(timeline.tracks) && Array.isArray((timeline.tracks as Json).children)
      ? (timeline.tracks as Json).children as Json[]
      : [];
  if (tracks.length === 0) throw new Error("The OTIO timeline has no tracks.");

  const globalRate = isRecord(timeline.global_start_time) && typeof timeline.global_start_time.rate === "number"
    ? timeline.global_start_time.rate
    : options.frameRate ?? 30;

  const segments: VideoEditPlan["segments"] = [];
  const editTracks: ImportedSequence["tracks"] = [];
  const markers: VideoEditPlan["markers"] = [];
  let sawTransition = false;
  let transitionDuration = 0.3;

  for (const track of tracks) {
    const name = typeof track.name === "string" ? track.name : "Track";
    const kind = String(track.kind ?? "Video").toLowerCase() === "audio" ? "audio" : "video";
    const children = trackChildren(track);
    const trackMarkers = Array.isArray(track.markers) ? track.markers.filter(isRecord) : [];

    if (name.toUpperCase() === "V1" && segments.length === 0) {
      children.forEach((child, index) => {
        const schema = String(child.OTIO_SCHEMA ?? "");
        if (schema.startsWith("Transition")) {
          sawTransition = true;
          const inOffset = numberFromTime(child.in_offset, globalRate);
          if (inOffset > 0) transitionDuration = Math.min(1.5, Math.max(0.1, inOffset * 2));
          return;
        }
        if (!schema.startsWith("Clip")) return;
        if (!isRecord(child.source_range)) return;
        const startSeconds = numberFromTime(child.source_range.start_time, globalRate);
        const durationSeconds = numberFromTime(child.source_range.duration, globalRate);
        if (durationSeconds <= 0) return;
        const clipNumber = clipNumberFor(child, options.filenames, index);
        if (clipNumber === undefined) {
          throw new Error(`Could not match timeline clip "${String(child.name ?? index + 1)}" to a source file.`);
        }
        const metadata = mzukaMetadata(child);
        segments.push({
          clipNumber,
          startSeconds,
          endSeconds: startSeconds + durationSeconds,
          speed: speedOf(child),
          volume: typeof metadata.volume === "number" ? metadata.volume : 1,
          hardCutAfter: false,
          ...(isRecord(metadata.grade) ? { grade: metadata.grade as NonNullable<VideoEditPlan["segments"][number]["grade"]> } : {}),
          ...(typeof metadata.effect === "string" ? { effect: metadata.effect as NonNullable<VideoEditPlan["segments"][number]["effect"]> } : {}),
          ...(isRecord(metadata.motion) ? { motion: metadata.motion as NonNullable<VideoEditPlan["segments"][number]["motion"]> } : {}),
        });
      });
      trackMarkers.forEach((marker) => {
        if (!isRecord(marker.marked_range)) return;
        markers.push({
          timeSeconds: numberFromTime(marker.marked_range.start_time, globalRate),
          label: typeof marker.name === "string" && marker.name.trim() ? marker.name.slice(0, 80) : "Marker",
        });
      });
      continue;
    }

    if (children.length === 0) continue;
    const trackIndex = editTracks.filter((entry) => entry.kind === kind).length + 1;
    const clips = children.flatMap((child, index) => {
      if (!String(child.OTIO_SCHEMA ?? "").startsWith("Clip") || !isRecord(child.source_range)) return [];
      const startSeconds = numberFromTime(child.source_range.start_time, globalRate);
      const durationSeconds = numberFromTime(child.source_range.duration, globalRate);
      const clipNumber = clipNumberFor(child, options.filenames, -1);
      if (clipNumber === undefined || durationSeconds <= 0) return [];
      const metadata = mzukaMetadata(child);
      const speed = speedOf(child);
      return [{
        clipNumber,
        sourceStartSeconds: startSeconds,
        sourceEndSeconds: startSeconds + durationSeconds,
        timelineStartSeconds: typeof metadata.timelineStartSeconds === "number"
          ? metadata.timelineStartSeconds
          : index === 0 ? 0 : startSeconds,
        speed,
        volume: typeof metadata.volume === "number" ? metadata.volume : 1,
        ...(typeof metadata.muted === "boolean" ? { muted: metadata.muted } : {}),
      }];
    });
    if (clips.length === 0) continue;
    editTracks.push({
      id: `${kind}-${trackIndex}`,
      name,
      kind,
      enabled: true,
      locked: false,
      solo: false,
      muted: false,
      clips,
    });
  }

  if (segments.length === 0) {
    throw new Error("The OTIO timeline has no video clips on V1.");
  }

  return {
    segments,
    tracks: editTracks,
    markers,
    transition: sawTransition ? "dissolve" : "cut",
    transitionDurationSeconds: transitionDuration,
    frameRate: globalRate,
  };
}

/** Parses OTIO JSON text into plan fields. */
export function parseOtioJson(
  json: string,
  options: { filenames: string[]; frameRate?: number }
): ImportedSequence {
  let document: unknown;
  try {
    document = JSON.parse(json);
  } catch (error) {
    throw new Error(`The OTIO file is not valid JSON: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return parseOtio(document, options);
}
