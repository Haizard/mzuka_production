import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  buildFfmpegArgs,
  buildShapeOverlaySvg,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

function runFfmpeg(args: string[]) {
  if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
  return new Promise<string>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(stderr) : reject(new Error(stderr))));
  });
}

describe("bezier path shape", () => {
  it("rasterizes and composites a bezier path plate", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "mg-bezier-"));
    try {
      const input = join(workspace, "a.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=1",
        "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", input,
      ]);
      const plan: VideoEditPlan = validateVideoEditPlan({
        title: "Bezier",
        aspectRatio: "16:9",
        frameRate: 30,
        quality: "preview",
        framing: "fit",
        style: "natural",
        audio: "mute",
        musicVolume: 0.25,
        transition: "cut",
        transitionDurationSeconds: 0.3,
        segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 1, speed: 1, volume: 1, hardCutAfter: false }],
        videoLayers: [],
        overlays: [],
        markers: [],
        shapes: [{
          kind: "path",
          path: "M 0.1 0.2 C 0.2 0.05 0.45 0.4 0.6 0.2 Q 0.7 0.1 0.8 0.35 Z",
          color: "#ffffff",
          opacity: 0.9,
          rotation: 0,
          startSeconds: 0,
          endSeconds: 1,
        }],
      }, [1]);

      const shapePath = join(workspace, "shape-0.png");
      const svg = buildShapeOverlaySvg(plan.shapes![0]!, plan.aspectRatio, plan.quality);
      expect(svg).toContain("C 0.2 0.05");
      await sharp(Buffer.from(svg)).png().toFile(shapePath);

      const output = join(workspace, "out.mp4");
      const args = buildFfmpegArgs(plan, [input], [false], output, {
        shapePaths: [shapePath],
      });
      await runFfmpeg(args);
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }, 60_000);
});
