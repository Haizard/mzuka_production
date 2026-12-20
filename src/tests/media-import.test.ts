import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { describe, expect, it } from "vitest";
import { validateMediaFile, MAX_VIDEO_BYTES } from "../lib/s3";
import { buildFfmpegArgs, validateVideoEditPlan } from "../lib/video-edit-plan";

function runFfmpeg(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error("ffmpeg-static has no binary for this platform."));
      return;
    }
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with ${code}: ${stderr.slice(-1200)}`));
    });
  });
}

describe("media import matrix", () => {
  it("accepts the camera and edit-deck containers the renderer can decode", () => {
    const sources: Array<[string, string]> = [
      ["clip.mp4", "video/mp4"],
      ["clip.mov", "video/quicktime"],
      ["clip.m4v", "video/x-m4v"],
      ["clip.mkv", "video/x-matroska"],
      ["clip.webm", "video/webm"],
      ["clip.avi", "video/x-msvideo"],
      ["clip.mpg", "video/mpeg"],
      ["clip.mpeg", "video/mpeg"],
      ["clip.ts", "video/mp2t"],
      ["clip.m2ts", "video/mp2t"],
      ["clip.mts", "video/mp2t"],
      ["clip.mxf", "application/mxf"],
    ];

    for (const [filename, mimeType] of sources) {
      expect(validateMediaFile(mimeType, filename, 1024), `${filename} (${mimeType})`).toEqual({
        valid: true,
        kind: "VIDEO",
      });
    }
  });

  it("accepts a container whose MIME type the client could not report", () => {
    expect(validateMediaFile("application/octet-stream", "A001C002.mxf", 1024)).toEqual({
      valid: true,
      kind: "VIDEO",
    });
    expect(validateMediaFile("", "clip.ts", 1024)).toEqual({ valid: true, kind: "VIDEO" });
  });

  it("keeps images, size limits and unknown formats strict", () => {
    expect(validateMediaFile("image/png", "still.png", 1024)).toEqual({ valid: true, kind: "PHOTO" });
    expect(validateMediaFile("video/mp4", "clip.mp4", MAX_VIDEO_BYTES + 1).valid).toBe(false);
    expect(validateMediaFile("video/mp4", "notes.txt", 1024).valid).toBe(false);
    expect(validateMediaFile("application/zip", "bundle.zip", 1024).valid).toBe(false);
  });

  it("renders a timeline built from AVI, MXF, MPEG-TS and WebM sources", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-media-import-"));
    try {
      const sources: Array<{ file: string; codec: string[] }> = [
        { file: "clip-avi.avi", codec: ["-c:v", "mpeg4", "-q:v", "4"] },
        { file: "clip-dnxhr.mxf", codec: ["-c:v", "dnxhd", "-profile:v", "dnxhr_lb", "-pix_fmt", "yuv422p"] },
        { file: "clip-mpegts.ts", codec: ["-c:v", "mpeg2video", "-q:v", "4", "-f", "mpegts"] },
        { file: "clip-vp9.webm", codec: ["-c:v", "libvpx-vp9", "-b:v", "400k", "-deadline", "realtime", "-cpu-used", "8"] },
      ];

      for (const source of sources) {
        await runFfmpeg([
          "-y", "-hide_banner", "-loglevel", "error",
          "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=0.6",
          "-t", "0.6", "-pix_fmt", "yuv420p",
          ...source.codec,
          join(workspace, source.file),
        ]);
        expect((await stat(join(workspace, source.file))).size).toBeGreaterThan(0);
      }

      const plan = validateVideoEditPlan({
        title: "Import matrix",
        aspectRatio: "16:9",
        frameRate: 30,
        quality: "preview",
        framing: "fit",
        style: "natural",
        audio: "mute",
        transition: "cut",
        transitionDurationSeconds: 0.5,
        segments: sources.map((_, index) => ({
          clipNumber: index + 1,
          startSeconds: 0,
          endSeconds: 0.5,
          speed: 1,
          volume: 1,
        })),
        overlays: [],
      }, sources.map(() => 0.6));

      const output = join(workspace, "imported.mp4");
      await runFfmpeg(buildFfmpegArgs(
        plan,
        sources.map((source) => join(workspace, source.file)),
        sources.map(() => false),
        output,
        {}
      ));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
