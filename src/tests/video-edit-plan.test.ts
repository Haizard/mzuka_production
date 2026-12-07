import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  buildTextOverlaySvg,
  buildFfmpegArgs,
  createManualVideoEditPlan,
  getFfmpegFrameRate,
  getFfmpegTimebase,
  getVideoEditDuration,
  snapSecondsToFrame,
  snapTransitionToFrame,
  snapVideoLayerTimelineStart,
  splitVideoEditPlanAtTime,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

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
