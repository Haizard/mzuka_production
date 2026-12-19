import { getSpeedCurvePieces } from "@/lib/video-edit-speed";
import {
  getFramesPerSecond,
  getRenderableTracks,
  getSegmentOutputDuration,
  getTrackClipDuration,
  getVideoEditDuration,
  getVideoCaptionDisplayText,
  getVideoSegmentStartSeconds,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

export interface VideoEditInterchangeSource {
  clipNumber: number;
  filename: string;
  durationSeconds: number;
}

function clipFor(plan: VideoEditPlan, sources: VideoEditInterchangeSource[], clipNumber: number) {
  return sources.find((source) => source.clipNumber === clipNumber) ?? null;
}

function clipName(plan: VideoEditPlan, sources: VideoEditInterchangeSource[], clipNumber: number): string {
  const source = clipFor(plan, sources, clipNumber);
  const stem = (source?.filename ?? `clip-${clipNumber}`).replace(/\.[^.]+$/, "");
  return stem.replace(/[^A-Za-z0-9 _.-]/g, " ").replace(/\s+/g, " ").trim() || `clip ${clipNumber}`;
}

function segmentDuration(segment: VideoEditPlan["segments"][number]): number {
  return getSegmentOutputDuration(segment);
}

/**
 * Plain-language notes about speed ramps and freeze frames for a plan. EDL and
 * FCPXML cannot store a speed curve, so every export that cannot carry one
 * writes these notes instead of dropping the change silently.
 */
export function getSpeedRampInterchangeNotes(plan: VideoEditPlan): string[] {
  const notes: string[] = [];
  plan.segments.forEach((segment, index) => {
    if (segment.speedCurve) {
      notes.push(
        `Segment ${index + 1} has a speed ramp. FCPXML cannot carry speed curves and uses the ramped duration; EDL splits the ramp into cut events.`
      );
    }
    if (segment.freezeFrame) {
      notes.push(`Segment ${index + 1} is a freeze frame held for ${segment.freezeFrame.durationSeconds.toFixed(2)}s.`);
    }
  });
  for (const track of getRenderableTracks(plan)) {
    track.clips.forEach((clip, index) => {
      if (clip.speedCurve) {
        notes.push(`Track ${track.name} clip ${index + 1} has a speed ramp; FCPXML uses its ramped duration and EDL splits the ramp into cut events.`);
      }
      if (clip.freezeFrame) {
        notes.push(`Track ${track.name} clip ${index + 1} is a freeze frame held for ${clip.freezeFrame.durationSeconds.toFixed(2)}s.`);
      }
    });
  }
  return notes;
}

function averageSpeed(sourceSeconds: number, outputSeconds: number): number {
  return outputSeconds > 0 ? sourceSeconds / outputSeconds : 1;
}

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function pad(value: number, width = 2): string {
  return String(Math.max(0, Math.floor(value))).padStart(width, "0");
}

/** Non-drop-frame timecode for the whole-frame rate closest to the plan frame rate. */
export function formatTimecode(seconds: number, frameRate: number): string {
  const wholeRate = Math.max(1, Math.round(frameRate));
  const totalFrames = Math.max(0, Math.round(seconds * wholeRate));
  const frames = totalFrames % wholeRate;
  const totalSeconds = Math.floor(totalFrames / wholeRate);
  const secs = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600) % 24;
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}:${pad(frames)}`;
}

/**
 * CMX 3600 EDL. Each segment becomes one event; a transition between two events
 * is written as the standard `D` (dissolve) line with a frame count. A speed
 * ramp cannot be stored in an EDL, so it is split into one cut event per ramp
 * piece with frame-accurate source and record times.
 */
export function buildEdl(
  plan: VideoEditPlan,
  sources: VideoEditInterchangeSource[]
): string {
  const rate = Math.max(1, Math.round(plan.frameRate));
  const snapToFrame = (seconds: number) => Math.max(0, Math.round(seconds * rate)) / rate;
  const lines: string[] = [
    `TITLE: ${plan.title.replace(/[\r\n]+/g, " ").slice(0, 60) || "Untitled sequence"}`,
    "FCM: NON-DROP FRAME",
    "",
  ];

  const eventNumber = (index: number) => pad(index, 3);
  const reel = (clipNumber: number) =>
    (clipFor(plan, sources, clipNumber)?.filename ?? `CLIP${clipNumber}`)
      .replace(/\.[^.]+$/, "")
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase()
      .slice(0, 8) || `CLIP${clipNumber}`;
  const eventLine = (
    eventNo: number,
    reelName: string,
    kind: "V" | "A",
    sourceIn: number,
    sourceOut: number,
    recordIn: number,
    recordOut: number
  ) =>
    `${eventNumber(eventNo)}  ${reelName.padEnd(8)} ${kind}     C        ` +
    `${formatTimecode(sourceIn, plan.frameRate)} ` +
    `${formatTimecode(sourceOut, plan.frameRate)} ` +
    `${formatTimecode(recordIn, plan.frameRate)} ` +
    `${formatTimecode(recordOut, plan.frameRate)}`;

  let nextEvent = 1;
  plan.segments.forEach((segment, index) => {
    const recordStart = getVideoSegmentStartSeconds(plan, index);
    const duration = segmentDuration(segment);
    const transitionFrames = plan.transition !== "cut" &&
      !segment.hardCutAfter &&
      index < plan.segments.length - 1
      ? Math.max(1, Math.round(plan.transitionDurationSeconds * rate))
      : 0;
    const segmentReel = reel(segment.clipNumber);
    if (segment.speedCurve) {
      const sourceSpan = segment.endSeconds - segment.startSeconds;
      const pieces = getSpeedCurvePieces(segment.speedCurve, sourceSpan);
      lines.push(`* NOTE: segment ${index + 1} has a speed ramp. EDL cannot carry a speed curve; split into ${pieces.length} cut events.`);
      for (const piece of pieces) {
        const sourceIn = snapToFrame(segment.startSeconds + piece.sourceStart);
        const sourceOut = snapToFrame(segment.startSeconds + piece.sourceEnd);
        const recordIn = snapToFrame(recordStart + piece.outputStart);
        const recordOut = snapToFrame(recordStart + piece.outputStart + piece.outputDuration);
        if (recordOut <= recordIn + 1e-9 || sourceOut <= sourceIn + 1e-9) continue;
        lines.push(eventLine(nextEvent, segmentReel, "V", sourceIn, sourceOut, recordIn, recordOut));
        nextEvent += 1;
      }
      if (transitionFrames > 0) {
        lines.push(`D    ${pad(transitionFrames, 3)}`);
      }
      return;
    }
    if (segment.freezeFrame) {
      lines.push(`* NOTE: event ${eventNumber(nextEvent)} is a freeze frame held for ${segment.freezeFrame.durationSeconds.toFixed(2)}s.`);
    }
    lines.push(eventLine(nextEvent, segmentReel, "V", segment.startSeconds, segment.endSeconds, recordStart, recordStart + duration));
    nextEvent += 1;
    if (transitionFrames > 0) {
      lines.push(`D    ${pad(transitionFrames, 3)}`);
    }
  });

  for (const track of getRenderableTracks(plan)) {
    for (const clip of track.clips) {
      const recordStart = clip.timelineStartSeconds;
      const duration = getTrackClipDuration(clip);
      const kind = track.kind === "audio" ? "A" as const : "V" as const;
      const clipReel = reel(clip.clipNumber);
      lines.push(`* TRACK: ${track.name} (${track.kind})`);
      if (clip.speedCurve) {
        const sourceSpan = clip.sourceEndSeconds - clip.sourceStartSeconds;
        const pieces = getSpeedCurvePieces(clip.speedCurve, sourceSpan);
        lines.push(`* NOTE: this track clip has a speed ramp. EDL cannot carry a speed curve; split into ${pieces.length} cut events.`);
        for (const piece of pieces) {
          const sourceIn = snapToFrame(clip.sourceStartSeconds + piece.sourceStart);
          const sourceOut = snapToFrame(clip.sourceStartSeconds + piece.sourceEnd);
          const recordIn = snapToFrame(recordStart + piece.outputStart);
          const recordOut = snapToFrame(recordStart + piece.outputStart + piece.outputDuration);
          if (recordOut <= recordIn + 1e-9 || sourceOut <= sourceIn + 1e-9) continue;
          lines.push(eventLine(nextEvent, clipReel, kind, sourceIn, sourceOut, recordIn, recordOut));
          nextEvent += 1;
        }
        continue;
      }
      if (clip.freezeFrame) {
        lines.push(`* NOTE: this track clip is a freeze frame held for ${clip.freezeFrame.durationSeconds.toFixed(2)}s.`);
      }
      lines.push(eventLine(nextEvent, clipReel, kind, clip.sourceStartSeconds, clip.sourceEndSeconds, recordStart, recordStart + duration));
      nextEvent += 1;
    }
  }

  lines.push("");
  return lines.join("\n");
}

function rational(seconds: number, frameRate: number): string {
  const exact = getFramesPerSecond(frameRate);
  const frames = Math.max(0, Math.round(seconds * exact));
  if (Number.isInteger(exact)) return `${frames}/${exact}s`;
  // NTSC rates are all n000/1001; keep the exact rational so NLEs do not drift.
  const denominator = Math.round(exact * 1001);
  return `${frames * 1001}/${denominator}s`;
}

function xml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * FCPXML 1.9 sequence. Assets carry their full source duration so the receiving
 * NLE can relink to the original media; the spine is frame-accurate.
 */
export function buildFcpxml(
  plan: VideoEditPlan,
  sources: VideoEditInterchangeSource[],
  output: { width: number; height: number }
): string {
  const frameRate = getFramesPerSecond(plan.frameRate);
  const formatId = "r1";
  const totalDuration = rational(getVideoEditDuration(plan), plan.frameRate);
  const assetIds = new Map<number, string>();
  let nextResource = 2;

  const formatName = `FFVideoFormat${output.height}p${Math.round(plan.frameRate)}`;
  const resources: string[] = [
    `    <format id="${formatId}" name="${formatName}" frameDuration="1/${Math.round(frameRate)}s" ` +
    `width="${output.width}" height="${output.height}"/>`,
  ];

  const exportClipNumbers = [
    ...plan.segments.map((segment) => segment.clipNumber),
    ...getRenderableTracks(plan).flatMap((track) => track.clips.map((clip) => clip.clipNumber)),
  ];
  for (const clipNumber of exportClipNumbers) {
    if (assetIds.has(clipNumber)) continue;
    const source = clipFor(plan, sources, clipNumber);
    const fallbackEnd = plan.segments.find((segment) => segment.clipNumber === clipNumber)?.endSeconds ?? 1;
    const id = `r${nextResource}`;
    nextResource += 1;
    assetIds.set(clipNumber, id);
    resources.push(
      `    <asset id="${id}" name="${xml(clipName(plan, sources, clipNumber))}" ` +
      `start="0s" duration="${rational(source?.durationSeconds ?? fallbackEnd, plan.frameRate)}" ` +
      `hasVideo="1" hasAudio="1" format="${formatId}" src="${xml(source?.filename ?? `clip-${clipNumber}.mp4`)}"/>`
    );
  }

  const exactFrameRate = getFramesPerSecond(plan.frameRate);
  const spine: string[] = [];
  plan.segments.forEach((segment, index) => {
    const offset = getVideoSegmentStartSeconds(plan, index);
    const duration = segmentDuration(segment);
    const sourceDuration = segment.freezeFrame
      ? 1 / exactFrameRate
      : segment.endSeconds - segment.startSeconds;
    const note = segment.speedCurve
      ? `<note>Speed ramp: exported at the average speed (${averageSpeed(sourceDuration, duration).toFixed(3)}x). FCPXML cannot carry a speed curve.</note>`
      : segment.freezeFrame
        ? `<note>Freeze frame held for ${segment.freezeFrame.durationSeconds.toFixed(2)}s.</note>`
        : "";
    spine.push(
      `        <clip offset="${rational(offset, plan.frameRate)}" name="${xml(clipName(plan, sources, segment.clipNumber))} ${index + 1}" ` +
      `duration="${rational(duration, plan.frameRate)}" start="${rational(segment.startSeconds, plan.frameRate)}" format="${formatId}">` +
      `<video ref="${assetIds.get(segment.clipNumber)}" offset="0s" ` +
      `duration="${rational(sourceDuration, plan.frameRate)}" ` +
      `start="${rational(segment.startSeconds, plan.frameRate)}"/>` +
      `<adjust-volume amount="${(segment.volume === 0 ? -60 : 20 * Math.log10(segment.volume)).toFixed(2)}dB"/>` +
      note +
      `</clip>`
    );
  });

  getRenderableTracks(plan).forEach((track, trackIndex) => {
    const lane = trackIndex + 1;
    track.clips.forEach((clip, clipIndex) => {
      const offset = clip.timelineStartSeconds;
      const duration = getTrackClipDuration(clip);
      const assetId = assetIds.get(clip.clipNumber);
      const clipSourceDuration = clip.freezeFrame
        ? 1 / exactFrameRate
        : clip.sourceEndSeconds - clip.sourceStartSeconds;
      const clipNote = clip.speedCurve
        ? `<note>Speed ramp: exported at the average speed (${averageSpeed(clipSourceDuration, duration).toFixed(3)}x). FCPXML cannot carry a speed curve.</note>`
        : clip.freezeFrame
          ? `<note>Freeze frame held for ${clip.freezeFrame.durationSeconds.toFixed(2)}s.</note>`
          : "";
      spine.push(
        `        <clip offset="${rational(offset, plan.frameRate)}" name="${xml(clipName(plan, sources, clip.clipNumber))} track ${trackIndex + 1}.${clipIndex + 1}" ` +
        `duration="${rational(duration, plan.frameRate)}" start="${rational(clip.sourceStartSeconds, plan.frameRate)}" lane="${lane}" format="${formatId}">` +
        `<video ref="${assetId}" offset="0s" ` +
        `duration="${rational(clipSourceDuration, plan.frameRate)}" ` +
        `start="${rational(clip.sourceStartSeconds, plan.frameRate)}"/>` +
        `<adjust-volume amount="${(clip.volume === 0 ? -60 : 20 * Math.log10(clip.volume)).toFixed(2)}dB"/>` +
        clipNote +
        `</clip>`
      );
    });
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<!DOCTYPE fcpxml>",
    '<fcpxml version="1.9">',
    "  <resources>",
    ...resources,
    "  </resources>",
    '  <library location="file:///Mzuka/">',
    `    <event name="${xml(plan.title)}">`,
    `      <project name="${xml(plan.title)}">`,
    `        <sequence format="${formatId}" duration="${totalDuration}" tcStart="0s" tcFormat="NDF">`,
    "          <spine>",
    ...spine,
    "          </spine>",
    "        </sequence>",
    "      </project>",
    "    </event>",
    "  </library>",
    "</fcpxml>",
    "",
  ].join("\n");
}

/**
 * OpenTimelineIO JSON (schema versions used by OTIO 0.14+). One video track with
 * clips and SMPTE dissolves, plus the timed text as markers.
 */
export function buildOtio(
  plan: VideoEditPlan,
  sources: VideoEditInterchangeSource[]
): Record<string, unknown> {
  const rate = plan.frameRate;
  const time = (seconds: number) => ({
    OTIO_SCHEMA: "RationalTime.1",
    rate,
    value: Number((seconds * getFramesPerSecond(rate)).toFixed(6)) / getFramesPerSecond(rate) * rate,
  });
  const range = (startSeconds: number, durationSeconds: number) => ({
    OTIO_SCHEMA: "TimeRange.1",
    start_time: time(startSeconds),
    duration: time(durationSeconds),
  });

  const children: Record<string, unknown>[] = [];
  plan.segments.forEach((segment, index) => {
    if (index > 0 && plan.transition !== "cut" && !plan.segments[index - 1]?.hardCutAfter) {
      const half = plan.transitionDurationSeconds / 2;
      children.push({
        OTIO_SCHEMA: "Transition.1",
        name: `${plan.transition} transition`,
        transition_type: "SMPTE_Dissolve",
        in_offset: time(half),
        out_offset: time(half),
        metadata: {},
      });
    }
    const source = clipFor(plan, sources, segment.clipNumber);
    const segmentSourceSpan = segment.endSeconds - segment.startSeconds;
    const segmentOutputSpan = segmentDuration(segment);
    const segmentEffects: Record<string, unknown>[] = [];
    if (segment.speedCurve) {
      segmentEffects.push({
        OTIO_SCHEMA: "LinearTimeWarp.1",
        name: "Speed ramp (average)",
        effect_name: "LinearTimeWarp",
        time_scalar: averageSpeed(segmentSourceSpan, segmentOutputSpan),
      });
    } else if (segment.freezeFrame) {
      segmentEffects.push({
        OTIO_SCHEMA: "FreezeFrame.1",
        name: "Freeze frame",
        effect_name: "FreezeFrame",
        metadata: { mzuka: { freezeFrame: segment.freezeFrame } },
      });
    } else if (segment.speed !== 1) {
      segmentEffects.push({
        OTIO_SCHEMA: "LinearTimeWarp.1",
        name: "Speed",
        effect_name: "LinearTimeWarp",
        time_scalar: segment.speed,
      });
    }
    children.push({
      OTIO_SCHEMA: "Clip.1",
      name: `${clipName(plan, sources, segment.clipNumber)} ${index + 1}`,
      source_range: range(
        segment.startSeconds,
        segment.freezeFrame ? 1 / getFramesPerSecond(rate) : segmentSourceSpan
      ),
      effects: segmentEffects,
      media_reference: {
        OTIO_SCHEMA: "ExternalReference.1",
        name: source?.filename ?? `clip-${segment.clipNumber}.mp4`,
        target_url: source?.filename ?? `clip-${segment.clipNumber}.mp4`,
        available_range: range(0, source?.durationSeconds ?? segment.endSeconds),
        metadata: {},
      },
      metadata: {
        mzuka: {
          clipNumber: segment.clipNumber,
          volume: segment.volume,
          grade: segment.grade ?? null,
          effect: segment.effect ?? null,
          motion: segment.motion ?? null,
          keyframes: segment.keyframes ?? null,
          speedCurve: segment.speedCurve ?? null,
          freezeFrame: segment.freezeFrame ?? null,
        },
      },
    });
  });

  const markers = [...plan.markers, ...(plan.captions ?? []).map((caption) => ({
    timeSeconds: caption.startSeconds,
    label: caption.text,
  }))].map((marker) => ({
    OTIO_SCHEMA: "Marker.2",
    name: marker.label,
    marked_range: range(marker.timeSeconds, 0.001),
    metadata: {},
  }));

  const otioTracks: Record<string, unknown>[] = [
    {
      OTIO_SCHEMA: "Track.1",
      name: "V1",
      kind: "Video",
      children,
      markers,
      metadata: {},
    },
  ];
  for (const track of getRenderableTracks(plan)) {
    const trackChildren = track.clips.map((clip) => {
      const source = clipFor(plan, sources, clip.clipNumber);
      const clipSourceSpan = clip.sourceEndSeconds - clip.sourceStartSeconds;
      const clipOutputSpan = getTrackClipDuration(clip);
      const clipEffects: Record<string, unknown>[] = [];
      if (clip.speedCurve) {
        clipEffects.push({
          OTIO_SCHEMA: "LinearTimeWarp.1",
          name: "Speed ramp (average)",
          effect_name: "LinearTimeWarp",
          time_scalar: averageSpeed(clipSourceSpan, clipOutputSpan),
        });
      } else if (clip.freezeFrame) {
        clipEffects.push({
          OTIO_SCHEMA: "FreezeFrame.1",
          name: "Freeze frame",
          effect_name: "FreezeFrame",
          metadata: { mzuka: { freezeFrame: clip.freezeFrame } },
        });
      } else if (clip.speed !== 1) {
        clipEffects.push({
          OTIO_SCHEMA: "LinearTimeWarp.1",
          name: "Speed",
          effect_name: "LinearTimeWarp",
          time_scalar: clip.speed,
        });
      }
      return {
        OTIO_SCHEMA: "Clip.1",
        name: `${clipName(plan, sources, clip.clipNumber)} ${track.name}`,
        source_range: range(
          clip.sourceStartSeconds,
          clip.freezeFrame ? 1 / getFramesPerSecond(rate) : clipSourceSpan
        ),
        effects: clipEffects,
        media_reference: {
          OTIO_SCHEMA: "ExternalReference.1",
          name: source?.filename ?? `clip-${clip.clipNumber}.mp4`,
          target_url: source?.filename ?? `clip-${clip.clipNumber}.mp4`,
          available_range: range(0, source?.durationSeconds ?? clip.sourceEndSeconds),
          metadata: {},
        },
        metadata: {
          mzuka: {
            track: track.name,
            trackKind: track.kind,
            clipNumber: clip.clipNumber,
            timelineStartSeconds: clip.timelineStartSeconds,
            volume: clip.volume,
            pan: clip.pan ?? null,
            muted: clip.muted ?? false,
            grade: clip.grade ?? null,
            effect: clip.effect ?? null,
            motion: clip.motion ?? null,
            speedCurve: clip.speedCurve ?? null,
            freezeFrame: clip.freezeFrame ?? null,
          },
        },
      };
    });
    otioTracks.push({
      OTIO_SCHEMA: "Track.1",
      name: track.name,
      kind: track.kind === "audio" ? "Audio" : "Video",
      children: trackChildren,
      markers: [],
      metadata: { mzuka: { trackId: track.id } },
    });
  }

  return {
    OTIO_SCHEMA: "Timeline.1",
    name: plan.title,
    global_start_time: time(0),
    tracks: {
      OTIO_SCHEMA: "Stack.1",
      name: "tracks",
      children: otioTracks,
      metadata: {},
    },
    metadata: {
      mzuka: {
        frameRate: plan.frameRate,
        codec: plan.codec ?? "h264",
        transition: plan.transition,
      },
    },
  };
}

/* ------------------------------------------------------------------ *
 * SCC (Scenarist Closed Caption) — CEA-608 field 1.
 *
 * Every byte is sent with odd parity in bit 7, which is what decoders and
 * broadcast QC tools validate. Text is uppercase because the CEA-608 basic
 * character set has no lowercase; pop-on captions are wrapped in RCL (94 20)
 * and EOC (94 2f), then erased with EDM (94 2c) when the cue ends.
 * ------------------------------------------------------------------ */

const CEA608_SPECIAL: Record<string, number> = {
  "á": 0x2a,
  "é": 0x5c,
  "í": 0x5e,
  "ó": 0x5f,
  "ú": 0x60,
  "♪": 0x7f,
  "→": 0x7e,
};

function withOddParity(value: number): number {
  let bits = value & 0x7f;
  let ones = 0;
  for (let bit = 0; bit < 7; bit += 1) {
    if (bits & (1 << bit)) ones += 1;
  }
  bits |= 1 << 7;
  if (ones % 2 === 1) bits &= 0x7f;
  return bits & 0xff;
}

function cea608Code(character: string): number {
  const special = CEA608_SPECIAL[character];
  if (special !== undefined) return special;
  const code = character.charCodeAt(0);
  if (code >= 0x20 && code <= 0x7e) return code;
  return 0x20;
}

/** CEA-608 byte pairs for one line of text (uppercased, padded to a pair). */
export function textToCea608Pairs(text: string): number[] {
  const codes = [...text.toUpperCase()].map(cea608Code);
  if (codes.length % 2 === 1) codes.push(0x20);
  return codes.map(withOddParity);
}

function hexPairs(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sccWords(bytes: number[]): string {
  const words: string[] = [];
  for (let index = 0; index < bytes.length; index += 2) {
    words.push(hexPairs(bytes.slice(index, index + 2)));
  }
  return words.join(" ");
}

function dropFrameTimecode(totalFrames: number, frameRate: number): string {
  const roundedRate = Math.round(frameRate);
  const droppedPerMinute = Math.round(frameRate * 0.066666);
  if (droppedPerMinute === 0) {
    const frames = totalFrames % roundedRate;
    const totalSeconds = Math.floor(totalFrames / roundedRate);
    return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:` +
      `${pad(totalSeconds % 60)};${pad(frames)}`;
  }
  const framesPer10Minutes = roundedRate * 600 - droppedPerMinute * 9;
  const framesPerMinute = roundedRate * 60 - droppedPerMinute;
  const tenMinuteBlocks = Math.floor(totalFrames / framesPer10Minutes);
  const remainder = totalFrames % framesPer10Minutes;
  const adjusted = totalFrames +
    droppedPerMinute * 9 * tenMinuteBlocks +
    droppedPerMinute * Math.floor(Math.max(0, remainder - droppedPerMinute) / framesPerMinute);
  const frames = adjusted % roundedRate;
  const totalSeconds = Math.floor(adjusted / roundedRate);
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:` +
    `${pad(totalSeconds % 60)};${pad(frames)}`;
}

/** SCC timecode: non-drop `:` for whole frame rates, drop-frame `;` for 29.97/59.94. */
export function formatSccTimecode(seconds: number, frameRate: number): string {
  const exact = getFramesPerSecond(frameRate);
  const totalFrames = Math.max(0, Math.round(seconds * exact));
  if (Math.abs(frameRate - Math.round(frameRate)) > 1e-9) {
    return dropFrameTimecode(totalFrames, frameRate);
  }
  const roundedRate = Math.max(1, Math.round(frameRate));
  const frames = totalFrames % roundedRate;
  const totalSeconds = Math.floor(totalFrames / roundedRate);
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:` +
    `${pad(totalSeconds % 60)}:${pad(frames)}`;
}

/**
 * Final Cut Pro 7 XML (xmeml). NLEs that still read FCP7 XML (Premiere, Resolve,
 * Avid via conversion) accept this without an AAF writer.
 */
export function buildXmeml(
  plan: VideoEditPlan,
  sources: VideoEditInterchangeSource[],
  options: { width?: number; height?: number } = {}
): string {
  const rate = Math.max(1, Math.round(plan.frameRate));
  const frames = (seconds: number) => Math.max(0, Math.round(seconds * rate));
  const width = options.width ?? 1280;
  const height = options.height ?? 720;

  const clipItems: string[] = [];
  plan.segments.forEach((segment, index) => {
    const duration = frames(getSegmentOutputDuration(segment));
    const source = clipFor(plan, sources, segment.clipNumber);
    const itemId = `clipitem-${index + 1}`;
    const fileId = `file-${segment.clipNumber}`;
    clipItems.push([
      `            <clipitem id="${itemId}">`,
      `              <name>${escapeXml(clipName(plan, sources, segment.clipNumber))}</name>`,
      `              <duration>${frames(source?.durationSeconds ?? segment.endSeconds)}</duration>`,
      `              <rate><timebase>${rate}</timebase><ntsc>${plan.frameRate === 29.97 ? "TRUE" : "FALSE"}</ntsc></rate>`,
      `              <start>${frames(getVideoSegmentStartSeconds(plan, index))}</start>`,
      `              <end>${frames(getVideoSegmentStartSeconds(plan, index)) + duration}</end>`,
      `              <in>${frames(segment.startSeconds)}</in>`,
      `              <out>${frames(segment.endSeconds)}</out>`,
      `              <file id="${fileId}">`,
      `                <name>${escapeXml(source?.filename ?? `clip-${segment.clipNumber}.mp4`)}</name>`,
      `                <pathurl>${escapeXml(source?.filename ?? `clip-${segment.clipNumber}.mp4`)}</pathurl>`,
      `                <rate><timebase>${rate}</timebase><ntsc>FALSE</ntsc></rate>`,
      `                <duration>${frames(source?.durationSeconds ?? segment.endSeconds)}</duration>`,
      `                <media><video/><audio><channelcount>2</channelcount></audio></media>`,
      `              </file>`,
      `              <sourcetrack><mediatype>video</mediatype><trackindex>1</trackindex></sourcetrack>`,
      ...(Math.abs(segment.volume - 1) > 1e-6 || segment.pan
        ? [
          `              <filter><effect>`,
          `                <name>Audio Levels</name><effectid>audiolevels</effectid>`,
          `                <effectcategory>audiolevels</effectcategory><effecttype>audiolevels</effecttype>`,
          `                <parameter><parameterid>level</parameterid><value>${(20 * Math.log10(Math.max(0.0001, segment.volume))).toFixed(2)}</value></parameter>`,
          `              </effect></filter>`,
        ]
        : []),
      `            </clipitem>`,
    ].join("\n"));
  });

  const markerItems = plan.markers.map((marker) =>
    `            <marker><name>${escapeXml(marker.label)}</name>` +
    `<in>${frames(marker.timeSeconds)}</in><out>${frames(marker.timeSeconds)}</out></marker>`
  );

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE xmeml>`,
    `<xmeml version="5">`,
    `  <sequence id="sequence-1">`,
    `    <name>${escapeXml(plan.title)}</name>`,
    `    <duration>${frames(getVideoEditDuration(plan))}</duration>`,
    `    <rate><timebase>${rate}</timebase><ntsc>${plan.frameRate === 29.97 ? "TRUE" : "FALSE"}</ntsc></rate>`,
    `    <media>`,
    `      <video>`,
    `        <format><samplecharacteristics>`,
    `          <rate><timebase>${rate}</timebase><ntsc>FALSE</ntsc></rate>`,
    `          <width>${width}</width><height>${height}</height>`,
    `          <anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio>`,
    `          <fielddominance>none</fielddominance>`,
    `        </samplecharacteristics></format>`,
    `        <track>`,
    ...clipItems,
    ...markerItems,
    `        </track>`,
    `      </video>`,
    `      <audio><numOutputChannels>2</numOutputChannels><track>${clipItems.length > 0 ? "<clipitem id=\"audio-1\"><name>Program</name><sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack></clipitem>" : ""}</track></audio>`,
    `    </media>`,
    `  </sequence>`,
    `</xmeml>`,
    "",
  ].join("\n");
}

/** Scenarist Closed Caption export for the plan's burned-in captions. */
export function buildScc(
  plan: Pick<VideoEditPlan, "captions" | "frameRate">
): string {
  const captions = [...(plan.captions ?? [])].sort((left, right) => left.startSeconds - right.startSeconds);
  if (captions.length === 0) throw new Error("Add at least one caption cue before exporting SCC.");
  const lines = ["Scenarist_SCC V1.0", ""];

  for (const caption of captions) {
    const body = textToCea608Pairs(getVideoCaptionDisplayText(caption).replace(/\s+/g, " ").trim().slice(0, 64));
    lines.push(`${formatSccTimecode(caption.startSeconds, plan.frameRate)}\t${sccWords([
      withOddParity(0x14), withOddParity(0x20), // RCL: resume caption loading
      ...body,
      withOddParity(0x14), withOddParity(0x2f), // EOC: end of caption
    ])}`);
    lines.push(`${formatSccTimecode(caption.endSeconds, plan.frameRate)}\t${sccWords([
      withOddParity(0x14), withOddParity(0x2c), // EDM: erase displayed memory
    ])}`);
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}

export interface ParsedEdlSegment {
  eventNumber: number;
  clipNumber: number;
  sourceStartSeconds: number;
  sourceEndSeconds: number;
  recordStartSeconds: number;
  recordEndSeconds: number;
}

function edlTimecodeToSeconds(timecode: string, frameRate: number): number {
  const parts = timecode.trim().split(":");
  if (parts.length !== 4) return 0;
  const [hours, minutes, seconds, frames] = parts.map((part) => Number(part));
  const wholeRate = Math.max(1, Math.round(frameRate));
  return hours * 3600 + minutes * 60 + seconds + (Number.isFinite(frames) ? frames / wholeRate : 0);
}

/**
 * Parse a CMX 3600 EDL into structured segment ranges. The caller maps the
 * returned `clipNumber` values to its source list and validates durations.
 */
export function edlSegmentsToPlanSegments(
  parsed: ParsedEdlSegment[],
  sourceDurations: number[]
): VideoEditPlan["segments"] {
  return parsed.map((segment) => {
    const clipNumber = segment.clipNumber > 0 ? segment.clipNumber : 1;
    const duration = sourceDurations[clipNumber - 1] ?? segment.sourceEndSeconds;
    const start = Math.max(0, Math.min(segment.sourceStartSeconds, duration));
    const end = Math.max(start + 0.1, Math.min(segment.sourceEndSeconds, duration));
    return {
      clipNumber,
      startSeconds: start,
      endSeconds: end,
      speed: 1,
      volume: 1,
      hardCutAfter: false,
    };
  });
}

/**
 * A minimal AAF-style XML export. AAF is a binary compound document in its
 * full form and needs the AAF SDK to write; this export is a well-formed XML
 * sidecar that carries the same timeline data so a receiving tool can import
 * the cut list without a proprietary writer. It is not a byte-identical AAF.
 */
export function buildAafXml(
  plan: VideoEditPlan,
  sources: VideoEditInterchangeSource[],
  options: { width?: number; height?: number } = {}
): string {
  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const rate = Math.max(1, Math.round(plan.frameRate));
  const frames = (seconds: number) => Math.max(0, Math.round(seconds * rate));
  const clipitems = plan.segments.map((segment, index) => {
    const source = sources.find((item) => item.clipNumber === segment.clipNumber);
    const start = frames(getVideoSegmentStartSeconds(plan, index));
    const duration = frames(getSegmentOutputDuration(segment));
    return [
      `      <CompositionMob slot="${index + 1}">`,
      `        <Name>${escapeXml(clipName(plan, sources, segment.clipNumber))}</Name>`,
      `        <StartTime>${start}</StartTime>`,
      `        <Length>${duration}</Length>`,
      `        <SourceIn>${frames(segment.startSeconds)}</SourceIn>`,
      `        <SourceOut>${frames(segment.endSeconds)}</SourceOut>`,
      `        <MediaFile>${escapeXml(source?.filename ?? `clip-${segment.clipNumber}.mp4`)}</MediaFile>`,
      `      </CompositionMob>`,
    ].join("\n");
  });
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<AAF version="1.0" width="${width}" height="${height}" frameRate="${rate}">`,
    `  <Sequence name="${escapeXml(plan.title)}">`,
    ...clipitems,
    `  </Sequence>`,
    `</AAF>`,
    "",
  ].join("\n");
}

export function parseEdl(edlText: string, frameRate = 30): ParsedEdlSegment[] {
  const segments: ParsedEdlSegment[] = [];
  for (const rawLine of edlText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("TITLE:") || line.startsWith("FCM:") || line.startsWith("*") || line.startsWith("\"")) continue;
    const match = line.match(/^\s*(\d+)\s+(\S+)\s+(V|A|B|C)\s+(C|D)\s+(\d{2}:\d{2}:\d{2}:\d{2})\s+(\d{2}:\d{2}:\d{2}:\d{2})\s+(\d{2}:\d{2}:\d{2}:\d{2})\s+(\d{2}:\d{2}:\d{2}:\d{2})/);
    if (!match) continue;
    const clipNumber = Number(match[2].replace(/^0+/, "")) || Number(match[2]);
    segments.push({
      eventNumber: Number(match[1]),
      clipNumber: Number.isFinite(clipNumber) ? clipNumber : 0,
      sourceStartSeconds: edlTimecodeToSeconds(match[5], frameRate),
      sourceEndSeconds: edlTimecodeToSeconds(match[6], frameRate),
      recordStartSeconds: edlTimecodeToSeconds(match[7], frameRate),
      recordEndSeconds: edlTimecodeToSeconds(match[8], frameRate),
    });
  }
  return segments;
}

