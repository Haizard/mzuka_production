import { z } from "zod";

export const VideoEditPlanSchema = z.object({
  title: z.string().trim().min(1).max(80),
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]),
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
  }).strict()).min(1).max(12),
  overlays: z.array(z.object({
    text: z.string().trim().min(1).max(120)
      .refine((text) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text), "Text contains unsupported control characters."),
    startSeconds: z.number().finite().min(0),
    endSeconds: z.number().finite().positive(),
    position: z.enum(["top", "center", "bottom"]),
  }).strict()).max(8).default([]),
}).strict();

export type VideoEditPlan = z.infer<typeof VideoEditPlanSchema>;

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
    : Math.max(0, plan.segments.length - 1) * plan.transitionDurationSeconds;
  return segmentDuration - transitionOverlap;
}

export function validateVideoEditPlan(
  input: unknown,
  clipDurations: number[],
  options: { hasMusicTrack?: boolean } = {}
): VideoEditPlan {
  const plan = VideoEditPlanSchema.parse(input);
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

  if ((plan.audio === "music" || plan.audio === "mix") && !options.hasMusicTrack) {
    throw new Error("Upload a music track before choosing music audio.");
  }

  if (
    plan.transition !== "cut" &&
    segmentDurations.length > 1 &&
    plan.transitionDurationSeconds >= Math.min(...segmentDurations)
  ) {
    throw new Error("Transition duration must be shorter than every segment.");
  }

  const outputDuration = getVideoEditDuration(plan);
  if (outputDuration > 120) {
    throw new Error("The generated edit is longer than the 120-second preview limit.");
  }

  for (const overlay of plan.overlays) {
    if (overlay.endSeconds <= overlay.startSeconds || overlay.endSeconds > outputDuration) {
      throw new Error("Text overlay timing must stay within the rendered video.");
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
    };
  });

  return validateVideoEditPlan({
    title: "Manual starter cut",
    aspectRatio: "16:9",
    quality: "preview",
    framing: "fit",
    style: "natural",
    audio: "original",
    musicVolume: 0.25,
    transition: "cut",
    transitionDurationSeconds: 0.3,
    segments,
    overlays: [],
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
      `${framingFilters}setsar=1,fps=30,settb=AVTB,` +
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
  if (plan.segments.length > 1 && plan.transition === "cut") {
    const concatInputs = plan.segments.map((_, index) => `[v${index}][a${index}]`).join("");
    filters.push(`${concatInputs}concat=n=${plan.segments.length}:v=1:a=1[outv][outa]`);
    videoOutput = "outv";
    audioOutput = "outa";
  } else if (plan.segments.length > 1) {
    const transition = plan.transition === "fade" ? "fade" : "dissolve";
    let accumulatedDuration = (plan.segments[0].endSeconds - plan.segments[0].startSeconds) / plan.segments[0].speed;
    let currentVideo = "v0";
    let currentAudio = "a0";
    for (let index = 1; index < plan.segments.length; index += 1) {
      const duration = (plan.segments[index].endSeconds - plan.segments[index].startSeconds) / plan.segments[index].speed;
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
    videoOutput = currentVideo;
    audioOutput = currentAudio;
  }

  const args = ["-y", "-hide_banner", "-loglevel", "error", "-nostdin"];
  for (const inputPath of inputPaths) args.push("-i", inputPath);
  if (options.musicPath) args.push("-stream_loop", "-1", "-i", options.musicPath);
  for (const overlayPath of overlayPaths) args.push("-loop", "1", "-framerate", "30", "-i", overlayPath);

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
    "-r", "30",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart"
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
