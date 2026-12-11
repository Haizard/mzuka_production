import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  NEUTRAL_VIDEO_EDIT_GRADE,
  VIDEO_BLEND_OPTIONS,
  VIDEO_EDIT_CODEC_OUTPUT,
  VIDEO_EDIT_EFFECTS,
  VIDEO_EDIT_TRANSITIONS,
  VIDEO_EDIT_TRANSITION_OPTIONS,
  buildSegmentLookFilters,
  buildSegmentMotionFilters,
  buildSegmentOpacityFilter,
  buildShapeOverlaySvg,
  buildTextOverlaySvg,
  buildFfmpegArgs,
  createManualVideoEditPlan,
  formatCaptions,
  getFfmpegFrameRate,
  getFfmpegTimebase,
  getVideoEditDuration,
  getVideoEditOutputExtension,
  getVideoEditExportDuration,
  getVideoEditOutputMimeType,
  parseCaptions,
  rippleDeleteVideoEditSegment,
  sanitizeAiVideoEditSegments,
  rollVideoEditCut,
  rollVideoEditLayer,
  shiftVideoEditPlanFrom,
  slipVideoEditLayer,
  slipVideoEditSegment,
  snapSecondsToFrame,
  snapTransitionToFrame,
  snapVideoLayerTimelineStart,
  splitVideoEditPlanAtTime,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";
import {
  buildEdl,
  buildFcpxml,
  buildOtio,
  buildScc,
  buildXmeml,
  formatSccTimecode,
  formatTimecode,
  type VideoEditInterchangeSource,
} from "@/lib/video-edit-interchange";

const plan: VideoEditPlan = {
  title: "Wedding highlights",
  aspectRatio: "16:9",
  frameRate: 30,
  quality: "preview",
  framing: "fit",
  style: "cinematic",
  audio: "original",
  musicVolume: 0.25,
  transition: "cut",
  transitionDurationSeconds: 0.3,
  segments: [
    { clipNumber: 1, startSeconds: 1, endSeconds: 4, speed: 1, volume: 1, hardCutAfter: false },
    { clipNumber: 2, startSeconds: 0, endSeconds: 2.5, speed: 1, volume: 1, hardCutAfter: false },
  ],
  videoLayers: [],
  overlays: [],
  markers: [],
};

function runFfmpeg(args: string[], acceptFailure = false) {
  if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");

  return new Promise<string>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 || acceptFailure) resolve(stderr);
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr}`));
    });
  });
}

describe("video edit plan", () => {
  it("clamps AI source ranges to measured clip duration and removes unsupported effects", () => {
    const generated = {
      segments: [
        { clipNumber: 1, startSeconds: 0, endSeconds: 30, speed: 1, volume: 1, effect: "vignette" },
        { clipNumber: 1, startSeconds: 24, endSeconds: 30, speed: 1, volume: 1, effect: "not-a-real-effect" },
      ],
    };

    sanitizeAiVideoEditSegments(generated, [24.5]);

    expect(generated.segments[0]).toMatchObject({ startSeconds: 0, endSeconds: 24.5, effect: "vignette-strong" });
    expect(generated.segments[1]).toMatchObject({ startSeconds: 24, endSeconds: 24.5 });
    expect(generated.segments[1]).not.toHaveProperty("effect");
  });

  it("creates a bounded manual starter cut without requiring an AI plan", () => {
    const starter = createManualVideoEditPlan([3.5, 12, 0.75]);

    expect(starter.segments).toEqual([
      { clipNumber: 1, startSeconds: 0, endSeconds: 3.5, speed: 1, volume: 1, hardCutAfter: false },
      { clipNumber: 2, startSeconds: 0, endSeconds: 6, speed: 1, volume: 1, hardCutAfter: false },
      { clipNumber: 3, startSeconds: 0, endSeconds: 22 / 30, speed: 1, volume: 1, hardCutAfter: false },
    ]);
    expect(getVideoEditDuration(starter)).toBe(3.5 + 6 + 22 / 30);
    expect(() => createManualVideoEditPlan([0.3])).toThrow(/at least 0.5 seconds/);
    expect(() => createManualVideoEditPlan([])).toThrow(/between one and five/);
  });

  it("keeps a half-second source usable when its exact end is between output frames", () => {
    const starter = validateVideoEditPlan({
      ...plan,
      frameRate: 23.976,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 0.5, speed: 1, volume: 1 }],
    }, [0.5]);

    expect(starter.segments[0].endSeconds).toBe(0.5);
  });

  it("accepts only ranges within selected clip durations", () => {
    expect(validateVideoEditPlan(plan, [8, 3])).toEqual(plan);
    expect(() => validateVideoEditPlan(plan, [3, 3])).toThrow(/exceeds its duration/);
  });

  it("snaps clip and overlay edit points to the selected frame rate", () => {
    const framePlan = validateVideoEditPlan({
      ...plan,
      frameRate: 23.976,
      segments: [{ clipNumber: 1, startSeconds: 0.1, endSeconds: 1.1, speed: 1, volume: 1 }],
      overlays: [{ text: "Frame title", startSeconds: 0.1, endSeconds: 0.9, position: "center" }],
    }, [2]);

    expect(framePlan.segments[0].startSeconds).toBe(snapSecondsToFrame(0.1, 23.976));
    expect(framePlan.segments[0].endSeconds).toBe(snapSecondsToFrame(1.1, 23.976));
    expect(framePlan.overlays[0].startSeconds).toBe(snapSecondsToFrame(0.1, 23.976));
    expect(framePlan.overlays[0].endSeconds).toBe(snapSecondsToFrame(0.9, 23.976));
  });

  it("snaps sequence markers and rejects markers outside the finished timeline", () => {
    const markedPlan = validateVideoEditPlan({
      ...plan,
      frameRate: 23.976,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
      markers: [{ timeSeconds: 1.1, label: "Beat drop" }],
    }, [2]);

    expect(markedPlan.markers[0]).toEqual({
      timeSeconds: snapSecondsToFrame(1.1, 23.976),
      label: "Beat drop",
    });
    expect(() => validateVideoEditPlan({
      ...plan,
      markers: [{ timeSeconds: 6, label: "Too late" }],
    }, [8, 3])).toThrow(/Sequence markers must stay within/);
  });

  it("renders at the selected project frame rate", () => {
    const framePlan = validateVideoEditPlan({
      ...plan,
      frameRate: 24,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
    }, [2]);
    const args = buildFfmpegArgs(framePlan, ["/tmp/clip.mp4"], [false], "/tmp/film.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("fps=24,settb=1/24");
    expect(args.slice(args.indexOf("-r"), args.indexOf("-r") + 2)).toEqual(["-r", "24"]);
  });

  it("uses exact 1000/1001 broadcast frame rates in FFmpeg and timeline snapping", () => {
    const broadcastPlan = validateVideoEditPlan({
      ...plan,
      frameRate: 29.97,
    }, [8, 3]);
    const args = buildFfmpegArgs(broadcastPlan, ["/tmp/clip.mp4", "/tmp/clip-2.mp4"], [false, false], "/tmp/film.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(snapSecondsToFrame(0.1, 29.97)).toBeCloseTo(0.1001, 6);
    expect(getFfmpegFrameRate(29.97)).toBe("30000/1001");
    expect(getFfmpegTimebase(29.97)).toBe("1001/30000");
    expect(graph).toContain("fps=30000/1001,settb=1001/30000");
    expect(args.slice(args.indexOf("-r"), args.indexOf("-r") + 2)).toEqual(["-r", "30000/1001"]);
  });

  it("keeps transitions inside the supported duration bounds after frame snapping", () => {
    expect(snapTransitionToFrame(0.1, 23.976)).toBeCloseTo(3 * 1001 / 24000, 6);
    expect(snapTransitionToFrame(1.5, 23.976)).toBeLessThanOrEqual(1.5);
  });

  it("accepts manually reordered segments and edited in/out points", () => {
    const editedPlan = {
      ...plan,
      segments: [
        { clipNumber: 2, startSeconds: 0.5, endSeconds: 2.5, speed: 1, volume: 1, hardCutAfter: false },
        { clipNumber: 1, startSeconds: 2, endSeconds: 5, speed: 1, volume: 1, hardCutAfter: false },
      ],
    };

    expect(validateVideoEditPlan(editedPlan, [8, 3])).toEqual(editedPlan);
  });

  it("splits a clip at the playhead without changing existing transitions", () => {
    const transitionedPlan = validateVideoEditPlan({
      ...plan,
      transition: "dissolve",
      transitionDurationSeconds: 0.3,
    }, [8, 3]);
    const splitPlan = splitVideoEditPlanAtTime(transitionedPlan, 2.5);

    expect(splitPlan.segments).toEqual([
      { ...transitionedPlan.segments[0], endSeconds: 3.5, hardCutAfter: true },
      { ...transitionedPlan.segments[0], startSeconds: 3.5 },
      transitionedPlan.segments[1],
    ]);
    expect(getVideoEditDuration(splitPlan)).toBeCloseTo(getVideoEditDuration(transitionedPlan));
    const args = buildFfmpegArgs(splitPlan, ["/tmp/clip-a.mp4", "/tmp/clip-b.mp4"], [false, false], "/tmp/split.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("concat=n=2:v=1:a=1");
    expect(graph).toContain("xfade=transition=dissolve");
  });

  it("rejects splits too close to either clip edge", () => {
    expect(() => splitVideoEditPlanAtTime(plan, 0.1)).toThrow(/at least half a second/);
  });

  it("validates B-roll source ranges and timeline placement", () => {
    const layeredPlan = validateVideoEditPlan({
      ...plan,
      videoLayers: [{
        clipNumber: 2,
        sourceStartSeconds: 0.5,
        sourceEndSeconds: 2.5,
        timelineStartSeconds: 1,
        speed: 1,
        scale: 0.35,
        position: "bottom-right",
      }],
    }, [8, 3]);
    expect(layeredPlan.videoLayers).toHaveLength(1);

    expect(() => validateVideoEditPlan({
      ...plan,
      videoLayers: [{
        clipNumber: 3,
        sourceStartSeconds: 0,
        sourceEndSeconds: 1,
        timelineStartSeconds: 0,
        speed: 1,
        scale: 0.3,
        position: "top-right",
      }],
    }, [8, 3])).toThrow(/unavailable clip/);

    expect(() => validateVideoEditPlan({
      ...plan,
      videoLayers: [{
        clipNumber: 1,
        sourceStartSeconds: 0,
        sourceEndSeconds: 2,
        timelineStartSeconds: 4,
        speed: 1,
        scale: 0.3,
        position: "top-right",
      }],
    }, [8, 3])).toThrow(/stay within the rendered video/);
  });

  it("snaps and clamps B-roll timeline moves to valid frame boundaries", () => {
    const layer = {
      clipNumber: 1,
      sourceStartSeconds: 0.5,
      sourceEndSeconds: 2.5,
      timelineStartSeconds: 0,
      speed: 1,
      scale: 0.3,
      position: "top-right" as const,
    };

    expect(snapVideoLayerTimelineStart(layer, 0.567, 5.5, 30)).toBe(0.566667);
    expect(snapVideoLayerTimelineStart(layer, -2, 5.5, 30)).toBe(0);
    expect(snapVideoLayerTimelineStart(layer, 9, 5.5, 30)).toBe(3.5);
  });

  it("allows exports up to 60 minutes and rejects longer timelines", () => {
    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 3, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
    }, [8, 3])).toThrow(/unavailable clip/);

    expect(getVideoEditDuration(validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 3600, speed: 1, volume: 1 }],
    }, [3600]))).toBe(3600);

    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 3601, speed: 1, volume: 1 }],
    }, [3700])).toThrow(/60-minute export limit/);
  });

  it("calculates speed and transition duration and validates timed overlays", () => {
    const transitionedPlan = validateVideoEditPlan({
      ...plan,
      transition: "dissolve",
      transitionDurationSeconds: 0.5,
      segments: [
        { clipNumber: 1, startSeconds: 0, endSeconds: 4, speed: 2, volume: 1 },
        { clipNumber: 2, startSeconds: 0, endSeconds: 3, speed: 1, volume: 1 },
      ],
      overlays: [{ text: "Sample title", startSeconds: 0, endSeconds: 2, position: "bottom" }],
    }, [8, 3]);

    expect(getVideoEditDuration(transitionedPlan)).toBe(4.5);
    expect(() => validateVideoEditPlan({
      ...transitionedPlan,
      overlays: [{ text: "Late caption", startSeconds: 4, endSeconds: 5, position: "top" }],
    }, [8, 3])).toThrow(/within the rendered video/);
  });

  it("escapes user text before embedding it in an SVG overlay", () => {
    const svg = buildTextOverlaySvg('<script>alert("x")</script>', "center", "16:9");
    expect(svg).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(svg).not.toContain("<script>");
  });

  it("builds safe xfade, audio crossfade, speed, and overlay filters", () => {
    const transitionedPlan = validateVideoEditPlan({
      ...plan,
      transition: "fade",
      transitionDurationSeconds: 0.25,
      segments: [
        { clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1.5, volume: 0.5 },
        { clipNumber: 2, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 },
      ],
      videoLayers: [{
        clipNumber: 2,
        sourceStartSeconds: 0.25,
        sourceEndSeconds: 1.25,
        timelineStartSeconds: 0.5,
        speed: 1,
        scale: 0.3,
        position: "bottom-right",
      }],
      overlays: [{ text: "Muzuka", startSeconds: 0, endSeconds: 1, position: "center" }],
    }, [8, 3]);
    const args = buildFfmpegArgs(
      transitionedPlan,
      ["/tmp/clip-a.mp4", "/tmp/clip-b.mp4"],
      [true, false],
      "/tmp/render.mp4",
      { overlayPaths: ["/tmp/title.png"] }
    );
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("xfade=transition=fade");
    expect(graph).toContain("acrossfade=d=0.266667");
    expect(graph).toContain("setpts=(PTS-STARTPTS)/1.500");
    expect(graph).toContain("volume=0.5");
    expect(graph).toContain("overlay=0:0");
    expect(graph).toContain("setpts=PTS+0.500000/TB");
    expect(graph).toContain("overlay=x=W-w-22:y=H-h-22");
    expect(args).toContain("/tmp/title.png");
    expect(args.slice(args.indexOf("-progress"), args.indexOf("-progress") + 4))
      .toEqual(["-progress", "pipe:1", "-stats_period", "1"]);
  });

  it("supports fill framing by cropping after scaling", () => {
    const fillPlan = validateVideoEditPlan({
      ...plan,
      framing: "fill",
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
    }, [8]);
    const args = buildFfmpegArgs(fillPlan, ["/tmp/clip.mp4"], [false], "/tmp/fill.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("force_original_aspect_ratio=increase,crop=1280:720");
  });

  it("uses the high-resolution output dimensions when requested", () => {
    const highPlan = validateVideoEditPlan({
      ...plan,
      quality: "high",
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
    }, [8]);
    const args = buildFfmpegArgs(highPlan, ["/tmp/clip.mp4"], [false], "/tmp/high.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("scale=1920:1080");
  });

  it("uses UHD dimensions for 4K exports", () => {
    const fourKPlan = validateVideoEditPlan({
      ...plan,
      quality: "4k",
      aspectRatio: "9:16",
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
    }, [8]);
    const args = buildFfmpegArgs(fourKPlan, ["/tmp/clip.mp4"], [false], "/tmp/4k.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("scale=2160:3840");
  });

  it("requires a soundtrack for music audio and maps it for music-only output", () => {
    const musicPlan = validateVideoEditPlan({
      ...plan,
      audio: "music",
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
    }, [8], { hasMusicTrack: true });
    const args = buildFfmpegArgs(
      musicPlan,
      ["/tmp/clip.mp4"],
      [true],
      "/tmp/render.mp4",
      { musicPath: "/tmp/music.mp3" }
    );
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(args).toContain("/tmp/music.mp3");
    expect(graph).toContain("volume=0.25[music]");
    expect(args).toContain("[music]");
    expect(() => validateVideoEditPlan({
      ...musicPlan,
      audio: "mix",
    }, [8])).toThrow(/Upload a music track/);
  });

  it("builds safe FFmpeg arguments and creates silence for clips without audio", () => {
    const args = buildFfmpegArgs(
      { ...plan, audio: "mute" },
      ["/tmp/clip one.mp4", "/tmp/clip-two.mp4"],
      [false, true],
      "/tmp/render output.mp4"
    );
    const filterGraph = args[args.indexOf("-filter_complex") + 1];

    expect(args).toContain("/tmp/clip one.mp4");
    expect(args).toContain("/tmp/render output.mp4");
    expect(filterGraph).toContain("anullsrc=channel_layout=stereo");
    expect(filterGraph).toContain("concat=n=2:v=1:a=1");
    expect(args).toContain("-an");
    expect(args.filter((argument) => argument === "-map")).toHaveLength(1);
  });

  it("renders a decodable MP4 preview from local test clips", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-edit-test-"));
    try {
      const inputs = [join(workspace, "red.mp4"), join(workspace, "blue.mp4")];
      await Promise.all(inputs.map((input, index) => runFfmpeg([
        "-y",
        "-hide_banner",
        "-loglevel", "error",
        "-f", "lavfi",
        "-i", `color=c=${index === 0 ? "red" : "blue"}:s=320x240:r=30`,
        "-t", "1",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        input,
      ])));

      const probeOutput = await runFfmpeg(
        ["-hide_banner", "-i", inputs[0], "-t", "0", "-f", "null", "-"],
        true
      );
      expect(probeOutput).toMatch(/Duration:\s*00:00:01/);

      const output = join(workspace, "preview.mp4");
      const renderPlan = validateVideoEditPlan({
        title: "Test preview",
        aspectRatio: "16:9",
        frameRate: 24,
        quality: "preview",
        framing: "fit",
        style: "natural",
        audio: "original",
        musicVolume: 0.25,
        transition: "cut",
        transitionDurationSeconds: 0.3,
        segments: [
          { clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 },
          { clipNumber: 2, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 },
        ],
        overlays: [],
      }, [1, 1]);
      await runFfmpeg(buildFfmpegArgs(renderPlan, inputs, [false, false], output));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const renderedMetadata = await runFfmpeg(
        ["-hide_banner", "-i", output, "-t", "0", "-f", "null", "-"],
        true
      );
      expect(renderedMetadata).toMatch(/24 fps/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("renders a transitioned, sped-up edit with a timed title and music mix", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-edit-effects-test-"));
    try {
      const inputs = [join(workspace, "red.mp4"), join(workspace, "blue.mp4")];
      await Promise.all(inputs.map((input, index) => runFfmpeg([
        "-y",
        "-hide_banner",
        "-loglevel", "error",
        "-f", "lavfi",
        "-i", `color=c=${index === 0 ? "red" : "blue"}:s=320x240:r=30`,
        "-f", "lavfi",
        "-i", `sine=frequency=${index === 0 ? "440" : "660"}:sample_rate=48000`,
        "-t", "2",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        input,
      ])));
      const musicPath = join(workspace, "music.mp3");
      await runFfmpeg([
        "-y",
        "-hide_banner",
        "-loglevel", "error",
        "-f", "lavfi",
        "-i", "sine=frequency=220:sample_rate=48000",
        "-t", "1",
        musicPath,
      ]);

      const baseRenderPlan = validateVideoEditPlan({
        ...plan,
        style: "natural",
        transition: "dissolve",
        transitionDurationSeconds: 0.25,
        audio: "mix",
        musicVolume: 0.2,
        segments: [
          { clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1.25, volume: 0.5 },
          { clipNumber: 2, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 },
        ],
        videoLayers: [{
          clipNumber: 1,
          sourceStartSeconds: 0.25,
          sourceEndSeconds: 1.25,
          timelineStartSeconds: 0.5,
          speed: 1,
          scale: 0.3,
          position: "bottom-right",
        }],
        overlays: [{ text: "Muzuka Gilbert", startSeconds: 0, endSeconds: 1, position: "bottom" }],
      }, [2, 2], { hasMusicTrack: true });
      const renderPlan = splitVideoEditPlanAtTime(baseRenderPlan, 0.8);
      const overlayPath = join(workspace, "title.png");
      await sharp(Buffer.from(buildTextOverlaySvg(
        renderPlan.overlays[0].text,
        renderPlan.overlays[0].position,
        renderPlan.aspectRatio
      ))).png().toFile(overlayPath);

      const output = join(workspace, "effects-preview.mp4");
      await runFfmpeg(buildFfmpegArgs(
        renderPlan,
        inputs,
        [true, true],
        output,
        { musicPath, overlayPaths: [overlayPath] }
      ));

      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});

describe("video edit looks and transitions", () => {
  it("maps every transition option to a matching ffmpeg xfade transition", () => {
    for (const option of VIDEO_EDIT_TRANSITION_OPTIONS) {
      if (option.value === "cut") continue;
      const transitionedPlan = validateVideoEditPlan({ ...plan, transition: option.value }, [8, 3]);
      const args = buildFfmpegArgs(
        transitionedPlan,
        ["/tmp/clip-a.mp4", "/tmp/clip-b.mp4"],
        [false, false],
        "/tmp/transition.mp4"
      );
      const graph = args[args.indexOf("-filter_complex") + 1];
      expect(graph).toContain(`xfade=transition=${option.value}:`);
    }
  });

  it("builds per-clip grade and effect filters and leaves untouched clips clean", () => {
    const gradedPlan = validateVideoEditPlan({
      ...plan,
      transition: "cut",
      segments: [
        {
          ...plan.segments[0],
          grade: {
            exposure: 1,
            contrast: 1.4,
            saturation: 0.8,
            temperature: 0.5,
            tint: -0.2,
            highlights: -0.3,
            shadows: 0.4,
            vignette: 0.6,
          },
          effect: "sharpen",
        },
        plan.segments[1],
      ],
    }, [8, 3]);
    const args = buildFfmpegArgs(
      gradedPlan,
      ["/tmp/clip-a.mp4", "/tmp/clip-b.mp4"],
      [false, false],
      "/tmp/graded.mp4"
    );
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("eq=brightness=0.150:contrast=1.400:saturation=0.800");
    expect(graph).toContain("colorbalance=rs=0.060:gs=-0.024:bs=-0.060");
    expect(graph).toContain("curves=master='0/0 0.25/0.298 0.5/0.5 0.75/0.714 1/1'");
    expect(graph).toContain("vignette=angle=PI/3.200");
    expect(graph).toContain("unsharp=5:5:0.94:3:3:0.4");
    expect(graph.match(/eq=brightness/g)).toHaveLength(1);
  });

  it("rejects grades and effects outside the supported ranges", () => {
    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ ...plan.segments[0], grade: { exposure: 5 } }],
    }, [8, 3])).toThrow();
    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ ...plan.segments[0], effect: "not-an-effect" }],
    }, [8, 3])).toThrow();
  });

  it("renders a graded, sharpened, vignetted cut with a dip to black", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-look-test-"));
    try {
      const inputs: string[] = [];
      for (const [index, color] of ["red", "blue"].entries()) {
        const input = join(workspace, `clip-${index}.mp4`);
        await runFfmpeg([
          "-y", "-hide_banner", "-loglevel", "error",
          "-f", "lavfi", "-i", `color=c=${color}:s=320x240:r=30:d=2`,
          "-c:v", "libx264", "-pix_fmt", "yuv420p",
          input,
        ]);
        inputs.push(input);
      }

      const lookPlan = validateVideoEditPlan({
        ...plan,
        style: "natural",
        transition: "fadeblack",
        transitionDurationSeconds: 0.3,
        audio: "mute",
        segments: [
          {
            clipNumber: 1,
            startSeconds: 0,
            endSeconds: 2,
            speed: 1,
            volume: 1,
            grade: {
              exposure: 0.4,
              contrast: 1.2,
              saturation: 1.1,
              temperature: -0.4,
              tint: 0.2,
              highlights: 0.3,
              shadows: -0.2,
              vignette: 0.5,
            },
            effect: "grain",
          },
          { clipNumber: 2, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, effect: "mono" },
        ],
        videoLayers: [],
        overlays: [],
        markers: [],
      }, [2, 2]);

      const output = join(workspace, "look-preview.mp4");
      await runFfmpeg(buildFfmpegArgs(lookPlan, inputs, [false, false], output));

      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});

describe("video edit motion, captions and interchange", () => {
  const sources: VideoEditInterchangeSource[] = [
    { clipNumber: 1, filename: "ceremony.mp4", durationSeconds: 8 },
    { clipNumber: 2, filename: "reception.mov", durationSeconds: 3 },
  ];

  it("builds an animated zoom and pan expression from the motion controls", () => {
    const filters = buildSegmentMotionFilters(
      { scale: 1.4, panX: 0.5, panY: -1, rotation: 0, opacity: 1 },
      [1280, 720],
      2,
      30
    );

    expect(filters).toContain("zoompan=");
    expect(filters).toContain("s=1280x720");
    expect(filters).toContain("out_time/2.000");
    expect(filters).toContain("1+0.4000*");
    expect(buildSegmentMotionFilters(undefined, [1280, 720], 2, 30)).toBe("");
    expect(buildSegmentMotionFilters(
      { scale: 1, panX: 0, panY: 0, rotation: 0, opacity: 1 },
      [1280, 720],
      2,
      30
    )).toBe("");
  });

  it("adds rotation, opacity compositing and blend filters to the graph", () => {
    const motionPlan = validateVideoEditPlan({
      ...plan,
      segments: [{
        ...plan.segments[0],
        motion: { scale: 1.2, panX: 0, panY: 0, rotation: 15, opacity: 0.5 },
      }],
      videoLayers: [{
        clipNumber: 2,
        sourceStartSeconds: 0,
        sourceEndSeconds: 1.5,
        timelineStartSeconds: 0.5,
        speed: 1,
        scale: 1,
        position: "top-right",
        blend: "screen",
      }],
    }, [8, 3]);
    const args = buildFfmpegArgs(motionPlan, ["/tmp/a.mp4", "/tmp/b.mp4"], [false, false], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("rotate=a='15.000*PI/180*");
    expect(graph).toContain("colorchannelmixer=aa=0.500");
    expect(graph).toContain("color=c=black:s=1280x720");
    expect(graph).toContain("blend=all_mode=screen:enable='between(t\\,0.500\\,2.000)'");
    expect(graph).toContain("tpad=start_duration=0.500000");
  });

  it("parses SRT and WebVTT cues into clean text", () => {
    const srt = [
      "1",
      "00:00:01,000 --> 00:00:02,500",
      "Hello <i>world</i>",
      "",
      "2",
      "00:00:03,000 --> 00:00:04,000",
      "Second line",
      "continues &amp; ends",
    ].join("\n");
    const vtt = "WEBVTT\n\n00:01.000 --> 00:02.000 align:start\nHi\n";

    expect(parseCaptions(srt)).toEqual([
      { startSeconds: 1, endSeconds: 2.5, text: "Hello world" },
      { startSeconds: 3, endSeconds: 4, text: "Second line continues & ends" },
    ]);
    expect(parseCaptions(vtt)).toEqual([
      { startSeconds: 1, endSeconds: 2, text: "Hi" },
    ]);
    expect(parseCaptions("not a caption file")).toEqual([]);
  });

  it("formats captions back to SRT and WebVTT", () => {
    const cues = [
      { startSeconds: 1, endSeconds: 2.5, text: "First" },
      { startSeconds: 3, endSeconds: 4, text: "Second" },
    ];

    expect(formatCaptions(cues, "srt")).toBe(
      "1\n00:00:01,000 --> 00:00:02,500\nFirst\n\n" +
      "2\n00:00:03,000 --> 00:00:04,000\nSecond\n"
    );
    expect(formatCaptions(cues, "vtt")).toBe(
      "WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nFirst\n\n" +
      "00:00:03.000 --> 00:00:04.000\nSecond\n"
    );
  });

  it("keeps speaker attribution and caption style in the validated plan", () => {
    const styled = validateVideoEditPlan({
      ...plan,
      captions: [{ startSeconds: 0, endSeconds: 2, text: "I do", speaker: "Speaker 1" }],
      captionStyle: { position: "top", fontFamily: "serif", color: "#ffcc00", backgroundOpacity: 0.75 },
    }, [8, 3]);
    expect(styled.captions?.[0]?.speaker).toBe("Speaker 1");
    expect(styled.captionStyle?.position).toBe("top");
  });

  it("snaps caption cues and rejects cues outside the finished cut", () => {
    const captioned = validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
      captions: [{ startSeconds: 0.1, endSeconds: 1.9, text: "Cue" }],
    }, [2]);
    expect(captioned.captions?.[0].startSeconds).toBe(snapSecondsToFrame(0.1, 30));

    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
      captions: [{ startSeconds: 0, endSeconds: 3, text: "Too long" }],
    }, [2])).toThrow(/Caption cues must stay within/);

    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
      captions: [{ startSeconds: 1, endSeconds: 1, text: "Empty" }],
    }, [2])).toThrow(/end after it starts/);
  });

  it("maps every export codec to a real encoder and container", () => {
    expect(getVideoEditOutputExtension({ codec: "h264" })).toBe("mp4");
    expect(getVideoEditOutputExtension({ codec: "prores" })).toBe("mov");
    expect(getVideoEditOutputExtension({ codec: "vp9" })).toBe("webm");
    expect(getVideoEditOutputMimeType({ codec: "vp9" })).toBe("video/webm");
    expect(VIDEO_EDIT_CODEC_OUTPUT.hevc.videoArgs).toContain("libx265");
    expect(VIDEO_EDIT_CODEC_OUTPUT.prores.videoArgs).toContain("prores_ks");
    expect(VIDEO_EDIT_CODEC_OUTPUT.vp9.audioArgs).toContain("libopus");

    const proresPlan = validateVideoEditPlan({
      ...plan,
      codec: "prores",
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
    }, [2]);
    const args = buildFfmpegArgs(proresPlan, ["/tmp/a.mp4"], [false], "/tmp/out.mov");
    expect(args).toContain("prores_ks");
    expect(args).toContain("pcm_s16le");
  });

  it("applies the master volume and loudness normalization to the program mix", () => {
    const mixedPlan = validateVideoEditPlan({
      ...plan,
      audio: "original",
      masterVolume: 0.5,
      normalizeLoudness: true,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
    }, [2]);
    const args = buildFfmpegArgs(mixedPlan, ["/tmp/a.mp4"], [true], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("volume=0.500");
    expect(graph).toContain("loudnorm=I=-16:TP=-1.5:LRA=11");
    expect(args).toContain("[amaster]");
  });

  it("rolls a cut and slips a source without changing the sequence duration", () => {
    const editable = validateVideoEditPlan({
      ...plan,
      segments: [
        { clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false },
        { clipNumber: 2, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false },
      ],
    }, [8, 3]);
    const rolled = rollVideoEditCut(editable, 0, 0.5, [8, 3]);
    expect(rolled.segments[0].endSeconds).toBe(2.5);
    expect(rolled.segments[1].startSeconds).toBe(0.5);
    expect(getVideoEditDuration(rolled)).toBeCloseTo(getVideoEditDuration(editable));

    const slipped = slipVideoEditSegment(editable, 1, 1, [8, 3]);
    expect(slipped.segments[1].startSeconds).toBe(1);
    expect(slipped.segments[1].endSeconds).toBe(3);
    expect(slipped.segments[1].endSeconds - slipped.segments[1].startSeconds).toBe(2);

    const clamped = slipVideoEditSegment(editable, 1, -10, [8, 3]);
    expect(clamped.segments[1].startSeconds).toBe(0);
    expect(clamped.segments[1].endSeconds).toBe(2);

    expect(rippleDeleteVideoEditSegment(editable, 0).segments).toHaveLength(1);
    expect(() => rippleDeleteVideoEditSegment({ ...editable, segments: [editable.segments[0]] }, 0))
      .toThrow(/at least one segment/);
  });

  it("builds EDL, FCPXML and OpenTimelineIO documents", () => {
    const exportPlan = validateVideoEditPlan({ ...plan, transition: "dissolve" }, [8, 3]);

    expect(formatTimecode(1.5, 30)).toBe("00:00:01:15");
    const edl = buildEdl(exportPlan, sources);
    expect(edl).toContain("TITLE: Wedding highlights");
    expect(edl).toContain("FCM: NON-DROP FRAME");
    expect(edl).toContain("001  CEREMONY V     C        ");
    expect(edl).toContain("00:00:01:00 00:00:04:00 00:00:00:00 00:00:03:00");
    expect(edl).toMatch(/\nD {4}0(07|08|09)\n/);

    const fcpxml = buildFcpxml(exportPlan, sources, { width: 1280, height: 720 });
    expect(fcpxml).toContain('<fcpxml version="1.9">');
    expect(fcpxml).toContain('frameDuration="1/30s"');
    expect(fcpxml).toContain("<spine>");
    expect(fcpxml).toContain('src="ceremony.mp4"');
    expect(fcpxml).toContain('<clip offset="0/30s"');

    const otio = buildOtio(exportPlan, sources) as {
      OTIO_SCHEMA: string;
      tracks: { children: Array<{ children: Array<{ OTIO_SCHEMA: string }> }> };
    };
    expect(otio.OTIO_SCHEMA).toBe("Timeline.1");
    const track = otio.tracks.children[0];
    expect(track.children.map((child) => child.OTIO_SCHEMA)).toEqual([
      "Clip.1",
      "Transition.1",
      "Clip.1",
    ]);
  });

  it("renders a Ken Burns push with burned-in captions and a blended layer", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-motion-test-"));
    try {
      const inputs: string[] = [];
      for (const [index, color] of ["red", "blue"].entries()) {
        const input = join(workspace, `clip-${index}.mp4`);
        await runFfmpeg([
          "-y", "-hide_banner", "-loglevel", "error",
          "-f", "lavfi", "-i", `color=c=${color}:s=320x240:r=30:d=2`,
          "-c:v", "libx264", "-pix_fmt", "yuv420p",
          input,
        ]);
        inputs.push(input);
      }

      const motionPlan = validateVideoEditPlan({
        ...plan,
        style: "natural",
        audio: "mute",
        segments: [{
          clipNumber: 1,
          startSeconds: 0,
          endSeconds: 2,
          speed: 1,
          volume: 1,
          motion: { scale: 1.4, panX: 0.5, panY: 0.3, rotation: 8, opacity: 0.9 },
        }],
        videoLayers: [{
          clipNumber: 2,
          sourceStartSeconds: 0,
          sourceEndSeconds: 1,
          timelineStartSeconds: 0.5,
          speed: 1,
          scale: 1,
          position: "top-right",
          blend: "screen",
        }],
        captions: [
          { startSeconds: 0.2, endSeconds: 1.2, text: "Ken Burns caption" },
        ],
      }, [2, 2]);

      const captionPath = join(workspace, "caption-0.png");
      await sharp(Buffer.from(buildTextOverlaySvg(
        motionPlan.captions?.[0].text ?? "",
        "bottom",
        motionPlan.aspectRatio
      ))).png().toFile(captionPath);

      const output = join(workspace, "motion.mp4");
      await runFfmpeg(buildFfmpegArgs(
        motionPlan,
        inputs,
        [false, false],
        output,
        { captionPaths: [captionPath] }
      ));

      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const metadata = await runFfmpeg(
        ["-hide_banner", "-i", output, "-t", "0", "-f", "null", "-"],
        true
      );
      expect(metadata).toMatch(/Duration:\s*00:00:02\.00/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("builds keyframed motion and animated opacity filters", () => {
    const keyframes = [
      { atSeconds: 0, scale: 1, panX: 0, panY: 0, rotation: 0, opacity: 1, easing: "linear" as const },
      { atSeconds: 1, scale: 1.5, panX: 0.4, panY: -0.2, rotation: 12, opacity: 0.25, easing: "ease-in-out" as const },
      { atSeconds: 2, scale: 1.2, panX: 0, panY: 0, rotation: 0, opacity: 1, easing: "linear" as const },
    ];
    const filters = buildSegmentMotionFilters(undefined, [1280, 720], 2, 30, keyframes);
    expect(filters).toContain("zoompan=z='if(lt(out_time,1.000)");
    expect(filters).toContain("if(lt(out_time,2.000)");
    expect(filters).toContain("*PI/180");
    expect(filters).toContain("*(3-2*");

    const opacity = buildSegmentOpacityFilter(keyframes);
    expect(opacity).toContain("geq=r='r(X,Y)*if(lt(T,");
    expect(buildSegmentOpacityFilter([])).toBe("");
    expect(buildSegmentOpacityFilter([
      { atSeconds: 0, scale: 1.2, panX: 0, panY: 0, rotation: 0, opacity: 0.5, easing: "linear" },
      { atSeconds: 1, scale: 1.2, panX: 0, panY: 0, rotation: 0, opacity: 0.5, easing: "linear" },
    ])).toBe("");
  });

  it("rejects out-of-order keyframes and keyframes past the segment end", () => {
    const base = { clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 };
    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{
        ...base,
        keyframes: [
          { atSeconds: 1, scale: 1 },
          { atSeconds: 0.5, scale: 1.2 },
        ],
      }],
    }, [2])).toThrow(/ascending time order/);

    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{
        ...base,
        keyframes: [
          { atSeconds: 0, scale: 1 },
          { atSeconds: 5, scale: 1.2 },
        ],
      }],
    }, [6])).toThrow(/inside the segment/);
  });

  it("ripples B-roll, overlays, captions and markers when a segment is deleted", () => {
    const tracked = validateVideoEditPlan({
      ...plan,
      videoLayers: [{
        clipNumber: 2,
        sourceStartSeconds: 0,
        sourceEndSeconds: 1.5,
        timelineStartSeconds: 3.5,
        speed: 1,
        scale: 0.3,
        position: "top-right",
      }],
      overlays: [{ text: "Title", startSeconds: 5, endSeconds: 5.5, position: "top" }],
      captions: [{ startSeconds: 4, endSeconds: 5, text: "Ripple cue" }],
      markers: [{ timeSeconds: 5, label: "Beat" }],
    }, [8, 8]);

    const rippled = rippleDeleteVideoEditSegment(tracked, 0);
    expect(rippled.segments).toHaveLength(1);
    expect(rippled.videoLayers[0].timelineStartSeconds).toBe(0.5);
    expect(rippled.overlays[0].startSeconds).toBe(2);
    expect(rippled.captions?.[0].startSeconds).toBe(1);
    expect(rippled.markers[0].timeSeconds).toBe(2);

    const shifted = shiftVideoEditPlanFrom(tracked, 0, 0);
    expect(shifted).toBe(tracked);
  });

  it("maps the expanded effect, transition and blend catalogues", () => {
    expect(VIDEO_EDIT_TRANSITIONS.length).toBeGreaterThanOrEqual(30);
    expect(VIDEO_EDIT_TRANSITION_OPTIONS).toHaveLength(VIDEO_EDIT_TRANSITIONS.length);
    expect(VIDEO_EDIT_EFFECTS.length).toBeGreaterThanOrEqual(20);
    expect(VIDEO_BLEND_OPTIONS.length).toBeGreaterThanOrEqual(27);

    const posterize = buildSegmentLookFilters({ effect: "posterize", effectIntensity: 0.9 });
    expect(posterize).toContain("lutrgb=");
    const grain = buildSegmentLookFilters({ effect: "grain", effectIntensity: 1 });
    expect(grain).toContain("noise=alls=24");
    expect(buildSegmentLookFilters({ effect: "none" })).toBe("");
  });

  it("adds whites, blacks, vibrance, wheels and custom curves to the grade", () => {
    const filters = buildSegmentLookFilters({
      grade: {
        exposure: 0,
        contrast: 1,
        saturation: 1,
        temperature: 0,
        tint: 0,
        highlights: 0,
        shadows: 0,
        vignette: 0,
        whites: 0.4,
        blacks: -0.3,
        vibrance: 0.5,
        wheels: {
          shadows: { r: 0.2, g: 0, b: -0.2 },
          midtones: { r: 0, g: 0, b: 0 },
          highlights: { r: 0.1, g: 0.1, b: 0 },
        },
        curvePoints: [{ x: 0, y: 0 }, { x: 0.5, y: 0.4 }, { x: 1, y: 1 }],
      },
    });
    expect(filters).toContain("vibrance=intensity=0.500");
    expect(filters).toContain("curves=master='0.000/0.000 0.500/0.400 1.000/1.000'");
    expect(filters).toContain("colorbalance=rs=0.070");
    expect(filters).toContain("bh=0.000");
  });

  it("builds the audio chain, clip fades, pan and ducked music", () => {
    const audioPlan = validateVideoEditPlan({
      ...plan,
      audio: "mix",
      duckMusic: true,
      audioChain: {
        highpassHz: 90,
        lowpassHz: 12000,
        denoise: true,
        compressor: true,
        limiter: true,
        eq: [{ frequency: 240, gain: -3 }],
      },
      segments: [{
        clipNumber: 1,
        startSeconds: 0,
        endSeconds: 2,
        speed: 1,
        volume: 1,
        pan: 0.4,
        fadeInSeconds: 0.4,
        fadeOutSeconds: 0.4,
        volumeKeyframes: [{ atSeconds: 0, volume: 0 }, { atSeconds: 1, volume: 1 }],
      }],
    }, [2, 2], { hasMusicTrack: true });

    const args = buildFfmpegArgs(audioPlan, ["a.mp4", "b.mp4"], [true, true], "out.mp4", { musicPath: "music.mp3" });
    const graph = args[args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("highpass=f=90");
    expect(graph).toContain("lowpass=f=12000");
    expect(graph).toContain("equalizer=f=240");
    expect(graph).toContain("afftdn=nf=-25");
    expect(graph).toContain("acompressor=");
    expect(graph).toContain("alimiter=limit=0.95");
    expect(graph).toContain("pan=stereo|c0=0.600*c0|c1=1.000*c1");
    expect(graph).toContain("afade=t=in:st=0:d=0.400");
    expect(graph).toContain("afade=t=out:st=1.600:d=0.400");
    expect(graph).toContain("volume='if(lt(t,1.000)");
    expect(graph).toContain("sidechaincompress=");
    expect(graph).toContain("[duckprogram][musicduck]amix=");
  });

  it("applies an HSL secondary only when it changes something", () => {
    expect(buildSegmentLookFilters({
      grade: {
        ...NEUTRAL_VIDEO_EDIT_GRADE,
        secondary: { colors: ["r"], hue: 0, saturation: 0, intensity: 0 },
      },
    })).not.toContain("huesaturation");

    const filters = buildSegmentLookFilters({
      grade: {
        ...NEUTRAL_VIDEO_EDIT_GRADE,
        secondary: { colors: ["r", "y"], hue: 12, saturation: 0.2, intensity: -0.1 },
      },
    });
    expect(filters).toBe(
      "huesaturation=colors=r+y:hue=12.0:saturation=0.200:intensity=-0.100"
    );
  });

  it("styles title cards and builds shape plates", () => {
    const svg = buildTextOverlaySvg("Grand Opening", "bottom", "16:9", "preview", {
      fontFamily: "serif",
      fontWeight: 900,
      uppercase: true,
      align: "left",
      color: "#ffcc00",
      outlineColor: "#000000",
      outlineWidth: 3,
      backgroundColor: "#111111",
      backgroundOpacity: 0.8,
      shadow: true,
      offsetY: -0.1,
    });
    expect(svg).toContain("Georgia");
    expect(svg).toContain('font-weight="900"');
    expect(svg).toContain("GRAND OPENING");
    expect(svg).toContain('text-anchor="start"');
    expect(svg).toContain('stroke-width="3.0"');
    expect(svg).toContain('fill-opacity="0.80"');
    expect(svg).toContain("feDropShadow");
    expect(buildTextOverlaySvg("x", "center", "16:9", "preview", { backgroundOpacity: 0 }))
      .not.toContain("<rect");

    const rect = buildShapeOverlaySvg({
      kind: "rect", x: 0.1, y: 0.2, width: 0.3, height: 0.4,
      color: "#ff0000", opacity: 0.5, rotation: 0,
    }, "16:9");
    expect(rect).toContain("<rect");
    expect(rect).toContain('fill-opacity="0.500"');

    const ellipse = buildShapeOverlaySvg({
      kind: "ellipse", x: 0, y: 0, width: 0.5, height: 0.5,
      color: "#00ff00", opacity: 1, rotation: 45,
    }, "16:9");
    expect(ellipse).toContain("<ellipse");
    expect(ellipse).toContain("rotate(45.0");
  });

  it("renders a styled title and a shape plate", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-title-test-"));
    try {
      const input = join(workspace, "clip.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=1",
        "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p",
        input,
      ]);

      const styled = validateVideoEditPlan({
        ...plan,
        style: "natural",
        audio: "mute",
        segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
        overlays: [{
          text: "Grand Opening",
          startSeconds: 0,
          endSeconds: 1,
          position: "bottom",
          fontFamily: "serif",
          fontWeight: 900,
          uppercase: true,
          color: "#ffcc00",
          outlineColor: "#000000",
          outlineWidth: 2,
          backgroundOpacity: 0.2,
          shadow: true,
        }],
        shapes: [{
          kind: "ellipse",
          x: 0.05,
          y: 0.1,
          width: 0.3,
          height: 0.3,
          color: "#ff0000",
          opacity: 0.4,
          rotation: 20,
          startSeconds: 0,
          endSeconds: 1,
        }],
      }, [1]);

      const overlayPath = join(workspace, "title.png");
      const shapePath = join(workspace, "shape.png");
      await sharp(Buffer.from(buildTextOverlaySvg(
        styled.overlays[0].text,
        styled.overlays[0].position,
        styled.aspectRatio,
        styled.quality,
        styled.overlays[0]
      ))).png().toFile(overlayPath);
      await sharp(Buffer.from(buildShapeOverlaySvg(
        styled.shapes![0],
        styled.aspectRatio,
        styled.quality
      ))).png().toFile(shapePath);

      const output = join(workspace, "titled.mp4");
      const args = buildFfmpegArgs(styled, [input], [false], output, {
        overlayPaths: [overlayPath],
        shapePaths: [shapePath],
      });
      const graph = args[args.indexOf("-filter_complex") + 1];
      expect(graph).toContain("[vs0]");
      expect(graph).toContain("[vo0]");
      await runFfmpeg(args);
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("rejects shape timing outside the sequence", () => {
    expect(() => validateVideoEditPlan({
      ...plan,
      shapes: [{
        kind: "rect", x: 0, y: 0, width: 0.2, height: 0.2,
        color: "#000000", opacity: 1, rotation: 0,
        startSeconds: 2, endSeconds: 9,
      }],
    }, [8, 3])).toThrow(/within the rendered video/);
  });

  it("validates and applies an export range", () => {
    const ranged = validateVideoEditPlan({
      ...plan,
      exportRange: { startSeconds: 1, endSeconds: 4 },
    }, [8, 3]);
    expect(getVideoEditExportDuration(ranged)).toBeCloseTo(3, 5);
    expect(getVideoEditExportDuration(validateVideoEditPlan(plan, [8, 3])))
      .toBeCloseTo(getVideoEditDuration(validateVideoEditPlan(plan, [8, 3])), 5);

    const args = buildFfmpegArgs(ranged, ["source.mp4"], [false], "out.mp4");
    const outputAt = args.indexOf("out.mp4");
    expect(args.slice(0, outputAt)).toContain("1.000");
    expect(args[args.indexOf("-ss") + 1]).toBe("1.000");
    expect(args[args.indexOf("-t") + 1]).toBe("3.000");
    expect(args.indexOf("-ss")).toBeLessThan(outputAt);

    expect(() => validateVideoEditPlan({
      ...plan,
      exportRange: { startSeconds: 3, endSeconds: 2 },
    }, [8, 3])).toThrow(/end after it starts/);
    expect(() => validateVideoEditPlan({
      ...plan,
      exportRange: { startSeconds: 0, endSeconds: 0.1 },
    }, [8, 3])).toThrow(/at least 0.2 seconds/);
    expect(() => validateVideoEditPlan({
      ...plan,
      exportRange: { startSeconds: 2, endSeconds: 99 },
    }, [8, 3])).toThrow(/within the rendered video/);
  });

  it("renders only the export range", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-range-test-"));
    try {
      const input = join(workspace, "clip.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=2",
        "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p",
        input,
      ]);

      const ranged = validateVideoEditPlan({
        ...plan,
        style: "natural",
        audio: "mute",
        transition: "cut",
        segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1 }],
        overlays: [],
        shapes: [],
        exportRange: { startSeconds: 0.5, endSeconds: 1.5 },
      }, [2]);

      const output = join(workspace, "range.mp4");
      await runFfmpeg(buildFfmpegArgs(ranged, [input], [false], output));

      const stderr = await new Promise<string>((resolve, reject) => {
        const child = spawn(ffmpegPath!, ["-hide_banner", "-i", output], { stdio: ["ignore", "ignore", "pipe"] });
        let text = "";
        child.stderr.on("data", (chunk: Buffer) => { text += chunk.toString(); });
        child.on("error", reject);
        child.on("close", () => resolve(text));
      });
      const match = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/i);
      expect(match).toBeTruthy();
      const seconds = Number(match![1]) * 3600 + Number(match![2]) * 60 + Number(match![3]);
      expect(seconds).toBeGreaterThan(0.75);
      expect(seconds).toBeLessThan(1.35);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("renders wheels, a curve and an HSL secondary together", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-color-test-"));
    try {
      const input = join(workspace, "clip.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=1",
        "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p",
        input,
      ]);

      const graded = validateVideoEditPlan({
        ...plan,
        style: "natural",
        audio: "mute",
        segments: [{
          clipNumber: 1,
          startSeconds: 0,
          endSeconds: 1,
          speed: 1,
          volume: 1,
          grade: {
            ...NEUTRAL_VIDEO_EDIT_GRADE,
            wheels: {
              shadows: { r: 0.1, g: 0, b: -0.1 },
              midtones: { r: 0, g: 0.1, b: 0 },
              highlights: { r: 0.05, g: 0, b: 0.05 },
            },
            curvePoints: [{ x: 0, y: 0 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }],
            secondary: { colors: ["r", "y"], hue: -8, saturation: 0.15, intensity: 0.05 },
          },
        }],
      }, [1]);

      const output = join(workspace, "color.mp4");
      await runFfmpeg(buildFfmpegArgs(graded, [input], [false], output));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const graph = buildFfmpegArgs(graded, [input], [false], output);
      expect(graph[graph.indexOf("-filter_complex") + 1]).toContain("huesaturation=colors=r+y");
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("renders the new grade, effect, audio chain and ducked music", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-wave1-test-"));
    try {
      const input = join(workspace, "clip.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=2",
        "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000",
        "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        input,
      ]);
      const music = join(workspace, "music.mp3");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:d=2",
        "-c:a", "libmp3lame",
        music,
      ]);

      const wavePlan = validateVideoEditPlan({
        ...plan,
        style: "natural",
        audio: "mix",
        duckMusic: true,
        audioChain: { highpassHz: 80, lowpassHz: 12000, compressor: true, limiter: true },
        segments: [{
          clipNumber: 1,
          startSeconds: 0,
          endSeconds: 2,
          speed: 1,
          volume: 1,
          pan: 0.2,
          fadeInSeconds: 0.2,
          fadeOutSeconds: 0.2,
          effect: "posterize",
          effectIntensity: 0.8,
          grade: {
            exposure: 0.1,
            contrast: 1.05,
            saturation: 1.1,
            temperature: 0,
            tint: 0,
            highlights: 0.1,
            shadows: -0.1,
            vignette: 0.2,
            vibrance: 0.3,
            whites: 0.1,
            blacks: -0.1,
            wheels: {
              shadows: { r: 0.1, g: 0, b: -0.1 },
              midtones: { r: 0, g: 0.05, b: 0 },
              highlights: { r: 0, g: 0, b: 0 },
            },
          },
        }],
      }, [2], { hasMusicTrack: true });

      const output = join(workspace, "wave1.mp4");
      await runFfmpeg(buildFfmpegArgs(wavePlan, [input], [true], output, { musicPath: music }));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const metadata = await runFfmpeg(
        ["-hide_banner", "-i", output, "-t", "0", "-f", "null", "-"],
        true
      );
      expect(metadata).toMatch(/Duration:\s*00:00:02\.00/);
      expect(metadata).toMatch(/Audio: aac/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("writes FCP 7 XML with clip items, levels and markers", () => {
    const xmeml = buildXmeml({
      ...plan,
      markers: [{ timeSeconds: 1, label: "First kiss" }],
    } as VideoEditPlan, sources, { width: 1280, height: 720 });
    expect(xmeml).toContain("<!DOCTYPE xmeml>");
    expect(xmeml).toContain("<clipitem id=\"clipitem-1\">");
    expect(xmeml).toContain("<name>ceremony</name>");
    expect(xmeml).toContain("<name>First kiss</name>");
    expect(xmeml).toContain("<width>1280</width>");
  });

  it("slips and rolls B-roll layers inside their source clip", () => {
    const withLayer = validateVideoEditPlan({
      ...plan,
      videoLayers: [{
        clipNumber: 2,
        sourceStartSeconds: 0.5,
        sourceEndSeconds: 1.5,
        timelineStartSeconds: 0.5,
        speed: 1,
        scale: 0.3,
        position: "top-right",
      }],
    }, [8, 8]);

    const slipped = slipVideoEditLayer(withLayer, 0, 0.5, [8, 8]);
    expect(slipped.videoLayers[0].sourceStartSeconds).toBe(1);
    expect(slipped.videoLayers[0].sourceEndSeconds).toBe(2);
    expect(slipped.videoLayers[0].timelineStartSeconds).toBe(0.5);

    const inRolled = rollVideoEditLayer(withLayer, 0, "in", 0.5, [8, 8]);
    expect(inRolled.videoLayers[0].sourceStartSeconds).toBe(1);
    expect(inRolled.videoLayers[0].timelineStartSeconds).toBe(1);

    const outRolled = rollVideoEditLayer(withLayer, 0, "out", 3, [8, 8]);
    expect(outRolled.videoLayers[0].sourceEndSeconds).toBe(4.5);

    expect(rollVideoEditLayer(withLayer, 0, "out", -10, [8, 8]).videoLayers[0].sourceEndSeconds).toBe(1);
    expect(rollVideoEditLayer(withLayer, 0, "out", 0.001, [8, 8])).toBe(withLayer);
  });

  it("writes SCC captions with odd-parity CEA-608 bytes", () => {
    expect(formatSccTimecode(1.5, 30)).toBe("00:00:01:15");
    expect(formatSccTimecode(1, 29.97)).toBe("00:00:01;00");

    const scc = buildScc({
      frameRate: 30,
      captions: [{ startSeconds: 1, endSeconds: 3, text: "I do" }],
    });
    expect(scc.startsWith("Scenarist_SCC V1.0")).toBe(true);
    expect(scc).toContain("00:00:01:00\t9420");
    expect(scc).toContain("00:00:03:00\t942c");

    // "I DO" -> 49 20 44 4f, each with odd parity in bit 7.
    const words = scc.split("\n")[2].split("\t")[1].split(" ");
    expect(words.slice(0, 3)).toEqual(["9420", "4920", "c44f"]);
    const bytes = words.join("").match(/.{2}/g) ?? [];
    for (const byte of bytes) {
      const ones = [...Number.parseInt(byte, 16).toString(2).padStart(8, "0")]
        .filter((bit) => bit === "1").length;
      expect(ones % 2).toBe(1);
    }
    expect(() => buildScc({ frameRate: 30, captions: [] })).toThrow(/at least one caption cue/);
  });

  it("renders keyframed zoom, rotation and a fade with geq", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-keyframe-test-"));
    try {
      const input = join(workspace, "clip.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=orange:s=320x240:r=30:d=2",
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        input,
      ]);

      const keyframePlan = validateVideoEditPlan({
        ...plan,
        style: "natural",
        audio: "mute",
        segments: [{
          clipNumber: 1,
          startSeconds: 0,
          endSeconds: 1.5,
          speed: 1,
          volume: 1,
          keyframes: [
            { atSeconds: 0, scale: 1, panX: 0, panY: 0, rotation: 0, opacity: 1, easing: "linear" },
            { atSeconds: 0.75, scale: 1.35, panX: 0.3, panY: 0, rotation: 9, opacity: 0.6, easing: "ease-in-out" },
            { atSeconds: 1.5, scale: 1.1, panX: 0, panY: -0.2, rotation: -6, opacity: 0.2, easing: "linear" },
          ],
        }],
      }, [2]);

      const output = join(workspace, "keyframed.mp4");
      await runFfmpeg(buildFfmpegArgs(keyframePlan, [input], [false], output));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const metadata = await runFfmpeg(
        ["-hide_banner", "-i", output, "-t", "0", "-f", "null", "-"],
        true
      );
      expect(metadata).toMatch(/Duration:\s*00:00:01\.50/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("renders VP9 WebM and ProRes MOV exports", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-codec-test-"));
    try {
      const input = join(workspace, "clip.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=green:s=320x240:r=30:d=1",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
        "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        input,
      ]);

      for (const codec of ["vp9", "prores", "dnxhr", "mjpeg"] as const) {
        const codecPlan = validateVideoEditPlan({
          ...plan,
          codec,
          style: "natural",
          audio: "original",
          segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
        }, [1]);
        const output = join(workspace, `export.${getVideoEditOutputExtension(codecPlan)}`);
        await runFfmpeg(buildFfmpegArgs(codecPlan, [input], [true], output));
        expect((await stat(output)).size).toBeGreaterThan(0);
        await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      }
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
