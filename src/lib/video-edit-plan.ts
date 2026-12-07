import { z } from "zod";

export const MAX_VIDEO_EDIT_DURATION_SECONDS = 60 * 60;

export const VideoEditPlanSchema = z.object({
  title: z.string().trim().min(1).max(80),
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]),
  frameRate: z.union([
    z.literal(23.976),
    z.literal(24),
    z.literal(25),
    z.literal(29.97),
    z.literal(30),
    z.literal(50),
    z.literal(59.94),
    z.literal(60),
  ]).default(30),
  quality: z.enum(["preview", "high", "4k"]).default("preview"),
  framing: z.enum(["fit", "fill"]).default("fit"),
  style: z.enum(["natural", "warm", "cinematic"]),
  audio: z.enum(["original", "mute", "music", "mix"]).default("original"),
  musicVolume: z.number().finite().min(0).max(2).default(0.25),
  transition: z.enum(["cut", "fade", "dissolve"]).default("cut"),
  transitionDurationSeconds: z.number().finite().min(0.1).max(1.5).default(0.3),
  segments: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
    speed: z.number().finite().min(0.25).max(2).default(1),
    volume: z.number().finite().min(0).max(2).default(1),
    hardCutAfter: z.boolean().default(false),
  }).strict()).min(1).max(12),
  videoLayers: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    sourceStartSeconds: z.number().finite().min(0),
    sourceEndSeconds: z.number().finite().positive(),
    timelineStartSeconds: z.number().finite().min(0),
    speed: z.number().finite().min(0.25).max(2).default(1),
    scale: z.number().finite().min(0.15).max(0.65).default(0.3),
    position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).default("top-right"),
  }).strict()).max(6).default([]),
  overlays: z.array(z.object({
    text: z.string().trim().min(1).max(120)
      .refine((text) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text), "Text contains unsupported control characters."),
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
    position: z.enum(["top", "center", "bottom"]),
  }).strict()).max(8).default([]),
  markers: z.array(z.object({
    timeSeconds: z.number().finite().min(0),
    label: z.string().trim().max(80),
  }).strict()).max(50).default([]),
}).strict();

export type VideoEditPlan = z.infer<typeof VideoEditPlanSchema>;

const EXACT_FRAME_RATES: Record<number, number> = {
  23.976: 24_000 / 1_001,
  29.97: 30_000 / 1_001,
  59.94: 60_000 / 1_001,
};

export function getFramesPerSecond(frameRate: number): number {
  return EXACT_FRAME_RATES[frameRate] ?? frameRate;
}

export function getFfmpegFrameRate(frameRate: number): string {
  if (frameRate === 23.976) return "24000/1001";
  if (frameRate === 29.97) return "30000/1001";
  if (frameRate === 59.94) return "60000/1001";
  return String(frameRate);
}

export function getFfmpegTimebase(frameRate: number): string {
  if (frameRate === 23.976) return "1001/24000";
  if (frameRate === 29.97) return "1001/30000";
  if (frameRate === 59.94) return "1001/60000";
  return `1/${frameRate}`;
}

export function getMinimumSegmentDuration(frameRate: number): number {
  const exactFrameRate = getFramesPerSecond(frameRate);
  return Math.ceil(0.5 * exactFrameRate - 1e-6) / exactFrameRate;
}

export function snapSecondsToFrame(seconds: number, frameRate: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(frameRate) || frameRate <= 0) {
    throw new Error("Time must be finite and the frame rate must be positive.");
  }
  const exactFrameRate = getFramesPerSecond(frameRate);
  return Number((Math.round(seconds * exactFrameRate) / exactFrameRate).toFixed(6));
}

export function snapTransitionToFrame(seconds: number, frameRate: number): number {
  const exactFrameRate = getFramesPerSecond(frameRate);
  const minimumFrames = Math.ceil(0.1 * exactFrameRate - 1e-6);
  const maximumFrames = Math.floor(1.5 * exactFrameRate + 1e-6);
  const frames = Math.min(maximumFrames, Math.max(minimumFrames, Math.round(seconds * exactFrameRate)));
  return Number((frames / exactFrameRate).toFixed(6));
}

export function snapVideoLayerTimelineStart(
  layer: VideoEditPlan["videoLayers"][number],
  requestedStartSeconds: number,
  outputDurationSeconds: number,
  frameRate: number
): number {
  const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
  const maximumStart = Math.max(0, outputDurationSeconds - layerDuration);
  const exactFrameRate = getFramesPerSecond(frameRate);
  const maximumFrameAlignedStart = Math.floor(maximumStart * exactFrameRate + 1e-6) / exactFrameRate;
  return Math.min(
    maximumFrameAlignedStart,
    Math.max(0, snapSecondsToFrame(requestedStartSeconds, frameRate))
  );
}

const OUTPUT_SIZES: Record<
  VideoEditPlan["quality"],
  Record<VideoEditPlan["aspectRatio"], [number, number]>
> = {
  preview: {
    "16:9": [1280, 720],
    "9:16": [720, 1280],
    "1:1": [1080, 1080],
  },
  high: {
    "16:9": [1920, 1080],
    "9:16": [1080, 1920],
    "1:1": [1440, 1440],
  },
  "4k": {
    "16:9": [3840, 2160],
    "9:16": [2160, 3840],
    "1:1": [2160, 2160],
  },
};

function getOutputSize(
  aspectRatio: VideoEditPlan["aspectRatio"],
  quality: VideoEditPlan["quality"]
): [number, number] {
  return OUTPUT_SIZES[quality][aspectRatio];
}

const STYLE_FILTERS: Record<VideoEditPlan["style"], string> = {
  natural: "eq=contrast=1.02:saturation=1.02",
  warm: "colorbalance=rs=0.05:gs=0.01:bs=-0.04,eq=saturation=1.05",
  cinematic: "eq=contrast=1.1:saturation=0.9:brightness=-0.02",
};

export function getVideoEditDuration(plan: VideoEditPlan): number {
  const segmentDuration = plan.segments.reduce(
    (total, segment) => total + (segment.endSeconds - segment.startSeconds) / segment.speed,
    0
  );
  const transitionOverlap = plan.transition === "cut"
    ? 0
    : plan.segments.slice(0, -1).reduce(
      (total, segment) => total + (segment.hardCutAfter ? 0 : plan.transitionDurationSeconds),
      0
    );
  return segmentDuration - transitionOverlap;
}

export function getVideoSegmentStartSeconds(plan: VideoEditPlan, index: number): number {
  if (!Number.isInteger(index) || index < 0 || index >= plan.segments.length) {
    throw new Error("The requested timeline segment does not exist.");
  }
  return plan.segments.slice(0, index).reduce((start, segment) => {
    const duration = (segment.endSeconds - segment.startSeconds) / segment.speed;
    const overlap = plan.transition !== "cut" && !segment.hardCutAfter
      ? plan.transitionDurationSeconds
      : 0;
    return start + duration - overlap;
  }, 0);
}

export function splitVideoEditPlanAtTime(plan: VideoEditPlan, requestedTimeSeconds: number): VideoEditPlan {
  if (plan.segments.length >= 12) {
    throw new Error("A timeline can contain at most 12 segments.");
  }
  const timeSeconds = snapSecondsToFrame(requestedTimeSeconds, plan.frameRate);
  let segmentIndex = -1;
  let segmentStart = 0;
  for (let index = plan.segments.length - 1; index >= 0; index -= 1) {
    const start = getVideoSegmentStartSeconds(plan, index);
    const segment = plan.segments[index];
    if (!segment) continue;
    const duration = (segment.endSeconds - segment.startSeconds) / segment.speed;
    if (timeSeconds >= start && timeSeconds < start + duration) {
      segmentIndex = index;
      segmentStart = start;
      break;
    }
  }
  const segment = plan.segments[segmentIndex];
  if (!segment) {
    throw new Error("Place the playhead inside a clip before splitting.");
  }

  const splitSourceSeconds = snapSecondsToFrame(
    segment.startSeconds + (timeSeconds - segmentStart) * segment.speed,
    plan.frameRate
  );
  const minimumDuration = getMinimumSegmentDuration(plan.frameRate);
  if (
    splitSourceSeconds - segment.startSeconds < minimumDuration - 1e-6 ||
    segment.endSeconds - splitSourceSeconds < minimumDuration - 1e-6
  ) {
    throw new Error("Move the playhead at least half a second inside the clip before splitting.");
  }

  const segments = [...plan.segments];
  segments.splice(
    segmentIndex,
    1,
    { ...segment, endSeconds: splitSourceSeconds, hardCutAfter: true },
    { ...segment, startSeconds: splitSourceSeconds }
  );
  return { ...plan, segments };
}

export function validateVideoEditPlan(
  input: unknown,
  clipDurations: number[],
  options: { hasMusicTrack?: boolean } = {}
): VideoEditPlan {
  const parsedPlan = VideoEditPlanSchema.parse(input);
  const plan: VideoEditPlan = {
    ...parsedPlan,
    transitionDurationSeconds: snapTransitionToFrame(
      parsedPlan.transitionDurationSeconds,
      parsedPlan.frameRate
    ),
    segments: parsedPlan.segments.map((segment) => {
      const clipDuration = clipDurations[segment.clipNumber - 1];
      const snappedEnd = snapSecondsToFrame(segment.endSeconds, parsedPlan.frameRate);
      const startSeconds = snapSecondsToFrame(segment.startSeconds, parsedPlan.frameRate);
      const frameAlignedEnd = clipDuration === undefined || segment.endSeconds > clipDuration
        ? snappedEnd
        : Math.min(
          snappedEnd,
          Math.floor(clipDuration * getFramesPerSecond(parsedPlan.frameRate) + 1e-6) /
              getFramesPerSecond(parsedPlan.frameRate)
        );
      return {
        ...segment,
        startSeconds,
        endSeconds: clipDuration !== undefined &&
          segment.endSeconds <= clipDuration &&
          frameAlignedEnd - startSeconds < 0.5
          ? clipDuration
          : frameAlignedEnd,
      };
    }),
    videoLayers: parsedPlan.videoLayers.map((layer) => {
      const clipDuration = clipDurations[layer.clipNumber - 1];
      const sourceStartSeconds = snapSecondsToFrame(layer.sourceStartSeconds, parsedPlan.frameRate);
      const snappedEnd = snapSecondsToFrame(layer.sourceEndSeconds, parsedPlan.frameRate);
      const frameAlignedEnd = clipDuration === undefined || layer.sourceEndSeconds > clipDuration
        ? snappedEnd
        : Math.min(
          snappedEnd,
          Math.floor(clipDuration * getFramesPerSecond(parsedPlan.frameRate) + 1e-6) /
            getFramesPerSecond(parsedPlan.frameRate)
        );
      return {
        ...layer,
        sourceStartSeconds,
        sourceEndSeconds: clipDuration !== undefined &&
          layer.sourceEndSeconds <= clipDuration &&
          frameAlignedEnd - sourceStartSeconds < 0.5
          ? clipDuration
          : frameAlignedEnd,
        timelineStartSeconds: snapSecondsToFrame(layer.timelineStartSeconds, parsedPlan.frameRate),
      };
    }),
    overlays: parsedPlan.overlays.map((overlay) => ({
      ...overlay,
      startSeconds: snapSecondsToFrame(overlay.startSeconds, parsedPlan.frameRate),
      endSeconds: snapSecondsToFrame(overlay.endSeconds, parsedPlan.frameRate),
    })),
    markers: parsedPlan.markers.map((marker) => ({
      ...marker,
      timeSeconds: snapSecondsToFrame(marker.timeSeconds, parsedPlan.frameRate),
    })),
  };
  const segmentDurations: number[] = [];

  for (const segment of plan.segments) {
    const clipDuration = clipDurations[segment.clipNumber - 1];
    if (clipDuration === undefined) {
      throw new Error(`The edit plan references unavailable clip ${segment.clipNumber}.`);
    }
    if (segment.endSeconds > clipDuration) {
      throw new Error(`Clip ${segment.clipNumber} edit range exceeds its duration.`);
    }
    if (segment.endSeconds - segment.startSeconds < 0.5) {
      throw new Error(`Clip ${segment.clipNumber} edit range must be at least 0.5 seconds.`);
    }
    segmentDurations.push((segment.endSeconds - segment.startSeconds) / segment.speed);
  }

  for (const layer of plan.videoLayers) {
    const clipDuration = clipDurations[layer.clipNumber - 1];
    if (clipDuration === undefined) {
      throw new Error(`The video layer references unavailable clip ${layer.clipNumber}.`);
    }
    if (layer.sourceEndSeconds > clipDuration) {
      throw new Error(`Video layer source range exceeds clip ${layer.clipNumber}'s duration.`);
    }
    if (layer.sourceEndSeconds - layer.sourceStartSeconds < 0.5) {
      throw new Error("Video layer source range must be at least 0.5 seconds.");
    }
  }

  if ((plan.audio === "music" || plan.audio === "mix") && !options.hasMusicTrack) {
    throw new Error("Upload a music track before choosing music audio.");
  }

  if (plan.transition !== "cut") {
    for (let boundary = 1; boundary < plan.segments.length; boundary += 1) {
      if (plan.segments[boundary - 1]?.hardCutAfter) continue;
      if (
        plan.transitionDurationSeconds >= segmentDurations[boundary - 1] ||
        plan.transitionDurationSeconds >= segmentDurations[boundary]
      ) {
        throw new Error("Transition duration must be shorter than every segment it affects.");
      }
    }
  }

  const outputDuration = getVideoEditDuration(plan);
  if (outputDuration > MAX_VIDEO_EDIT_DURATION_SECONDS) {
    throw new Error("The edit is longer than the 60-minute export limit.");
  }

  for (const layer of plan.videoLayers) {
    const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
    if (layer.timelineStartSeconds + layerDuration > outputDuration) {
      throw new Error("Video layer timing must stay within the rendered video.");
    }
  }

  for (const overlay of plan.overlays) {
    if (overlay.endSeconds <= overlay.startSeconds || overlay.endSeconds > outputDuration) {
      throw new Error("Text overlay timing must stay within the rendered video.");
    }
  }

  for (const marker of plan.markers) {
    if (marker.timeSeconds > outputDuration) {
      throw new Error("Sequence markers must stay within the rendered video.");
    }
  }

  return plan;
}

export function createManualVideoEditPlan(clipDurations: number[]): VideoEditPlan {
  if (clipDurations.length < 1 || clipDurations.length > 5) {
    throw new Error("A manual edit requires between one and five source clips.");
  }

  const segments = clipDurations.map((duration, index) => {
    if (!Number.isFinite(duration) || duration < 0.5) {
      throw new Error(`Source clip ${index + 1} must be at least 0.5 seconds long.`);
    }

    return {
      clipNumber: index + 1,
      startSeconds: 0,
      endSeconds: Math.min(duration, 6),
      speed: 1,
      volume: 1,
      hardCutAfter: false,
    };
  });

  return validateVideoEditPlan({
    title: "Manual starter cut",
    aspectRatio: "16:9",
    frameRate: 30,
    quality: "preview",
    framing: "fit",
    style: "natural",
    audio: "original",
    musicVolume: 0.25,
    transition: "cut",
    transitionDurationSeconds: 0.3,
    segments,
    videoLayers: [],
    overlays: [],
    markers: [],
  }, clipDurations);
}

function escapeXmlText(text: string): string {
  return text.replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildTextOverlaySvg(
  text: string,
  position: VideoEditPlan["overlays"][number]["position"],
  aspectRatio: VideoEditPlan["aspectRatio"],
  quality: VideoEditPlan["quality"] = "preview"
): string {
  const [width, height] = getOutputSize(aspectRatio, quality);
  const y = position === "top" ? height * 0.14 : position === "center" ? height * 0.5 : height * 0.86;
  const safeText = escapeXmlText(text.replace(/\s+/g, " ").trim());
  const fontSize = Math.round(height * 0.055);
  const boxHeight = Math.round(fontSize * 1.8);

  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="${width * 0.05}" y="${y - boxHeight / 2}" width="${width * 0.9}" height="${boxHeight}" rx="${Math.round(fontSize * 0.3)}" fill="#000" fill-opacity="0.5"/><text x="${width / 2}" y="${y}" text-anchor="middle" dominant-baseline="middle" textLength="${width * 0.84}" lengthAdjust="spacingAndGlyphs" font-family="Arial,sans-serif" font-size="${fontSize}" font-weight="600" fill="#fff">${safeText}</text></svg>`;
}

export function buildFfmpegArgs(
  plan: VideoEditPlan,
  inputPaths: string[],
  audioPresence: boolean[],
  outputPath: string,
  options: { musicPath?: string; overlayPaths?: string[] } = {}
): string[] {
  if (inputPaths.length !== audioPresence.length) {
    throw new Error("Video input and audio metadata do not match.");
  }
  if ((plan.audio === "music" || plan.audio === "mix") && !options.musicPath) {
    throw new Error("A music track is required for the selected audio mode.");
  }
  const overlayPaths = options.overlayPaths ?? [];
  if (overlayPaths.length !== plan.overlays.length) {
    throw new Error("Text overlay images do not match the edit plan.");
  }

  const [width, height] = getOutputSize(plan.aspectRatio, plan.quality);
  const filters: string[] = [];

  plan.segments.forEach((segment, index) => {
    const inputIndex = segment.clipNumber - 1;
    const start = segment.startSeconds.toFixed(3);
    const end = segment.endSeconds.toFixed(3);
    const duration = ((segment.endSeconds - segment.startSeconds) / segment.speed).toFixed(3);
    const speed = segment.speed.toFixed(3);

    const framingFilters = plan.framing === "fill"
      ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},`
      : `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,`;
    filters.push(
      `[${inputIndex}:v]trim=start=${start}:end=${end},setpts=(PTS-STARTPTS)/${speed},` +
      `${framingFilters}setsar=1,fps=${getFfmpegFrameRate(plan.frameRate)},` +
      `settb=${getFfmpegTimebase(plan.frameRate)},` +
      `${STYLE_FILTERS[plan.style]},format=yuv420p[v${index}]`
    );

    if (audioPresence[inputIndex]) {
      filters.push(
        `[${inputIndex}:a]atrim=start=${start}:end=${end},` +
        `asetpts=PTS-STARTPTS,${tempoFilters(segment.speed)},volume=${segment.volume}[a${index}]`
      );
    } else {
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,` +
        `atrim=duration=${duration},asetpts=PTS-STARTPTS[a${index}]`
      );
    }
  });

  let videoOutput = "v0";
  let audioOutput = "a0";
  if (plan.segments.length > 1) {
    const transition = plan.transition === "fade" ? "fade" : "dissolve";
    let accumulatedDuration = (plan.segments[0].endSeconds - plan.segments[0].startSeconds) / plan.segments[0].speed;
    let currentVideo = "v0";
    let currentAudio = "a0";
    for (let index = 1; index < plan.segments.length; index += 1) {
      const duration = (plan.segments[index].endSeconds - plan.segments[index].startSeconds) / plan.segments[index].speed;
      const previousSegment = plan.segments[index - 1];
      if (plan.transition === "cut" || previousSegment.hardCutAfter) {
        const concatVideoLabel = `vcr${index}`;
        const videoLabel = `vc${index}`;
        const audioLabel = `ac${index}`;
        filters.push(
          `[${currentVideo}][${currentAudio}][v${index}][a${index}]concat=n=2:v=1:a=1[${concatVideoLabel}][${audioLabel}]`
        );
        filters.push(
          `[${concatVideoLabel}]settb=${getFfmpegTimebase(plan.frameRate)},setpts=PTS-STARTPTS[${videoLabel}]`
        );
        currentVideo = videoLabel;
        currentAudio = audioLabel;
        accumulatedDuration += duration;
      } else {
        const offset = (accumulatedDuration - plan.transitionDurationSeconds).toFixed(3);
        const videoLabel = `vx${index}`;
        const audioLabel = `ax${index}`;
        filters.push(
          `[${currentVideo}][v${index}]xfade=transition=${transition}:duration=${plan.transitionDurationSeconds}:offset=${offset}[${videoLabel}]`
        );
        filters.push(
          `[${currentAudio}][a${index}]acrossfade=d=${plan.transitionDurationSeconds}:c1=tri:c2=tri[${audioLabel}]`
        );
        currentVideo = videoLabel;
        currentAudio = audioLabel;
        accumulatedDuration += duration - plan.transitionDurationSeconds;
      }
    }
    videoOutput = currentVideo;
    audioOutput = currentAudio;
  }

  for (let index = 0; index < plan.videoLayers.length; index += 1) {
    const layer = plan.videoLayers[index];
    const inputIndex = layer.clipNumber - 1;
    const frameRate = getFfmpegFrameRate(plan.frameRate);
    const timebase = getFfmpegTimebase(plan.frameRate);
    const layerWidth = Math.max(2, Math.floor(width * layer.scale / 2) * 2);
    const layerHeight = Math.max(2, Math.floor(height * layer.scale / 2) * 2);
    const margin = Math.round(Math.min(width, height) * 0.03);
    const x = layer.position.endsWith("left") ? String(margin) : `W-w-${margin}`;
    const y = layer.position.startsWith("top") ? String(margin) : `H-h-${margin}`;
    const label = `layer${index}`;
    const compositedLabel = `vl${index}`;
    filters.push(
      `[${inputIndex}:v:0]trim=start=${layer.sourceStartSeconds.toFixed(6)}:end=${layer.sourceEndSeconds.toFixed(6)},` +
      `setpts=(PTS-STARTPTS)/${layer.speed.toFixed(3)},fps=${frameRate},settb=${timebase},` +
      `setpts=PTS+${layer.timelineStartSeconds.toFixed(6)}/TB,` +
      `scale=${layerWidth}:${layerHeight}:force_original_aspect_ratio=decrease,format=yuva420p[${label}]`
    );
    filters.push(
      `[${videoOutput}][${label}]overlay=x=${x}:y=${y}:eof_action=pass:repeatlast=0:shortest=0[${compositedLabel}]`
    );
    videoOutput = compositedLabel;
  }

  const args = ["-y", "-hide_banner", "-loglevel", "error", "-nostdin"];
  for (const inputPath of inputPaths) args.push("-i", inputPath);
  if (options.musicPath) args.push("-stream_loop", "-1", "-i", options.musicPath);
  for (const overlayPath of overlayPaths) args.push("-loop", "1", "-framerate", getFfmpegFrameRate(plan.frameRate), "-i", overlayPath);

  let outputAudio = audioOutput;
  if (options.musicPath && (plan.audio === "music" || plan.audio === "mix")) {
    const musicInputIndex = inputPaths.length;
    const duration = getVideoEditDuration(plan).toFixed(3);
    filters.push(
      `[${musicInputIndex}:a]atrim=duration=${duration},asetpts=PTS-STARTPTS,volume=${plan.musicVolume}[music]`
    );
    if (plan.audio === "music") {
      outputAudio = "music";
    } else {
      filters.push(`[${audioOutput}][music]amix=inputs=2:duration=first:dropout_transition=2[amixed]`);
      outputAudio = "amixed";
    }
  }

  for (let index = 0; index < plan.overlays.length; index += 1) {
    const overlay = plan.overlays[index];
    const overlayInputIndex = inputPaths.length + (options.musicPath ? 1 : 0) + index;
    const label = `vo${index}`;
    filters.push(
      `[${videoOutput}][${overlayInputIndex}:v]overlay=0:0:eof_action=pass:enable='between(t\\,${overlay.startSeconds}\\,${overlay.endSeconds})'[${label}]`
    );
    videoOutput = label;
  }

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", `[${videoOutput}]`,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "23",
    "-r", getFfmpegFrameRate(plan.frameRate),
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    "-progress", "pipe:1",
    "-stats_period", "1"
  );

  if (plan.audio !== "mute") {
    args.push("-map", `[${outputAudio}]`, "-c:a", "aac", "-b:a", "128k");
  } else {
    args.push("-an");
  }

  args.push(outputPath);
  return args;
}

function tempoFilters(speed: number): string {
  if (speed < 0.5) return `atempo=0.5,atempo=${(speed / 0.5).toFixed(3)}`;
  return `atempo=${speed.toFixed(3)}`;
}
