import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

function canRun(bin) {
  if (!bin) return false;
  const r = spawnSync(bin, ["-version"], { encoding: "utf8" });
  return r.status === 0;
}

const ffmpegBin = canRun(ffmpegPath) ? ffmpegPath : (canRun("ffmpeg") ? "ffmpeg" : null);
if (!ffmpegBin) {
  console.log("SKIP video editor FFmpeg smoke: no runnable ffmpeg binary found in this environment.");
  process.exit(0);
}

const dir = mkdtempSync(join(tmpdir(), "mz-video-smoke-"));
const input = join(dir, "in.mp4");
const outStereo = join(dir, "out-stereo.mp4");
const outWide = join(dir, "out-wide.mp4");
const out51 = join(dir, "out-51.mp4");

function run(args, label) {
  const r = spawnSync(ffmpegBin, args, { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(`FAIL ${label}`);
    console.error((r.stderr || r.stdout || "").slice(-1200));
    process.exit(1);
  }
  if (!existsSync(args[args.length - 1])) {
    console.error(`FAIL ${label}: output missing`);
    process.exit(1);
  }
  console.log(`OK  ${label}`);
}

try {
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", "testsrc=size=320x180:rate=30",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
    "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-ac", "2",
    input,
  ], "generate test clip");

  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", input,
    "-af", "aformat=sample_rates=48000:channel_layouts=stereo,volume=1.0",
    "-c:v", "copy", "-c:a", "aac", "-ar", "48000", "-ac", "2",
    outStereo,
  ], "stereo layout render");

  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", input,
    "-af", "aformat=sample_rates=48000:channel_layouts=stereo,extrastereo=m=1.250,volume=1.0",
    "-c:v", "copy", "-c:a", "aac", "-ar", "48000", "-ac", "2",
    outWide,
  ], "stereo width (extrastereo) render");

  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", input,
    "-af", "aformat=sample_rates=48000:channel_layouts=5.1,volume=1.0",
    "-c:v", "copy", "-c:a", "aac", "-ar", "48000", "-ac", "6",
    out51,
  ], "5.1 layout render");

  console.log(`Video editor FFmpeg smoke passed (${ffmpegBin}).`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
