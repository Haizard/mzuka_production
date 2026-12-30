import { afterEach, describe, expect, it } from "vitest";
import { ffmpegExecutable, ffprobeExecutable, normalizeExecutablePath } from "@/lib/ffmpeg-runtime";

const originalFfmpegPath = process.env.FFMPEG_PATH;
const originalFfprobePath = process.env.FFPROBE_PATH;

afterEach(() => {
  if (originalFfmpegPath === undefined) delete process.env.FFMPEG_PATH;
  else process.env.FFMPEG_PATH = originalFfmpegPath;
  if (originalFfprobePath === undefined) delete process.env.FFPROBE_PATH;
  else process.env.FFPROBE_PATH = originalFfprobePath;
});

describe("ffmpeg runtime executable resolution", () => {
  it("strips surrounding quotes from configured executable paths", () => {
    expect(normalizeExecutablePath('"/usr/bin/ffmpeg"')).toBe("/usr/bin/ffmpeg");
    expect(normalizeExecutablePath("'/usr/bin/ffprobe'")).toBe("/usr/bin/ffprobe");
    expect(normalizeExecutablePath("  /usr/bin/ffmpeg  ")).toBe("/usr/bin/ffmpeg");
    expect(normalizeExecutablePath("\"\"")).toBeUndefined();
  });

  it("uses unquoted FFMPEG_PATH and FFPROBE_PATH values", () => {
    process.env.FFMPEG_PATH = '"/usr/bin/ffmpeg"';
    process.env.FFPROBE_PATH = '"/usr/bin/ffprobe"';
    expect(ffmpegExecutable()).toBe("/usr/bin/ffmpeg");
    expect(ffprobeExecutable()).toBe("/usr/bin/ffprobe");
  });
});
