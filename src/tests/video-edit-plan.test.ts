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
  getVideoEditDuration,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

const plan: VideoEditPlan = {
  title: "Wedding highlights",
  aspectRatio: "16:9",
  quality: "preview",
  framing: "fit",
  style: "cinematic",
  audio: "original",
  musicVolume: 0.25,
  transition: "cut",
  transitionDurationSeconds: 0.3,
  segments: [
    { clipNumber: 1, startSeconds: 1, endSeconds: 4, speed: 1, volume: 1 },
    { clipNumber: 2, startSeconds: 0, endSeconds: 2.5, speed: 1, volume: 1 },
  ],
  overlays: [],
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
      else reject(new Error(`FFmpeg exited with code ${code}.`));
    });
  });
}

describe("video edit plan", () => {
  it("creates a bounded manual starter cut without requiring an AI plan", () => {
    const starter = createManualVideoEditPlan([3.5, 12, 0.75]);

    expect(starter.segments).toEqual([
      { clipNumber: 1, startSeconds: 0, endSeconds: 3.5, speed: 1, volume: 1 },
      { clipNumber: 2, startSeconds: 0, endSeconds: 6, speed: 1, volume: 1 },
      { clipNumber: 3, startSeconds: 0, endSeconds: 0.75, speed: 1, volume: 1 },
    ]);
    expect(getVideoEditDuration(starter)).toBe(10.25);
    expect(() => createManualVideoEditPlan([0.3])).toThrow(/at least 0.5 seconds/);
    expect(() => createManualVideoEditPlan([])).toThrow(/between one and five/);
  });

  it("accepts only ranges within selected clip durations", () => {
    expect(validateVideoEditPlan(plan, [8, 3])).toEqual(plan);
    expect(() => validateVideoEditPlan(plan, [3, 3])).toThrow(/exceeds its duration/);
  });

  it("accepts manually reordered segments and edited in/out points", () => {
    const editedPlan = {
      ...plan,
      segments: [
        { clipNumber: 2, startSeconds: 0.5, endSeconds: 2.5, speed: 1, volume: 1 },
        { clipNumber: 1, startSeconds: 2, endSeconds: 5, speed: 1, volume: 1 },
      ],
    };

    expect(validateVideoEditPlan(editedPlan, [8, 3])).toEqual(editedPlan);
  });

  it("rejects unselected clips and previews longer than two minutes", () => {
    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 3, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1 }],
    }, [8, 3])).toThrow(/unavailable clip/);

    expect(() => validateVideoEditPlan({
      ...plan,
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 121, speed: 1, volume: 1 }],
    }, [130])).toThrow(/120-second preview limit/);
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
    expect(graph).toContain("acrossfade=d=0.25");
    expect(graph).toContain("setpts=(PTS-STARTPTS)/1.500");
    expect(graph).toContain("volume=0.5");
    expect(graph).toContain("overlay=0:0");
    expect(args).toContain("/tmp/title.png");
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

      const renderPlan = validateVideoEditPlan({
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
        overlays: [{ text: "Muzuka Gilbert", startSeconds: 0, endSeconds: 1, position: "bottom" }],
      }, [2, 2], { hasMusicTrack: true });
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
