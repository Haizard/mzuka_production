import ffmpegPath from "ffmpeg-static";

export function normalizeExecutablePath(value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const unquoted = trimmed.replace(/^(['"])(.*)\1$/, "$2").trim();
  return unquoted || undefined;
}

export function ffmpegExecutable() {
  const executable = normalizeExecutablePath(process.env.FFMPEG_PATH) || ffmpegPath;
  if (!executable) throw new Error("FFmpeg is unavailable. Set FFMPEG_PATH or install ffmpeg-static.");
  return executable;
}

export function ffprobeExecutable() {
  return normalizeExecutablePath(process.env.FFPROBE_PATH) || "ffprobe";
}

export function videoEditFfmpegTimeoutMs(durationSeconds: number, minimumMinutes = 60) {
  const configuredMinutes = Number(process.env.VIDEO_EDITOR_FFMPEG_TIMEOUT_MINUTES);
  const minimumMs = (Number.isFinite(configuredMinutes) && configuredMinutes >= 30 ? configuredMinutes : minimumMinutes) * 60_000;
  return Math.min(Math.max(minimumMs, Math.ceil(durationSeconds * 10_000)), 4 * 60 * 60_000);
}
