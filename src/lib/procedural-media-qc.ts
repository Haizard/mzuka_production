import { spawn } from "node:child_process";
import { ffprobeExecutable } from "@/lib/ffmpeg-runtime";

export type ProceduralVideoProbe = {
  durationSeconds: number;
  width: number;
  height: number;
  frameRate: number;
  frameCount: number;
  codec: string;
  pixelFormat: string;
};

type RawProbe = {
  format?: { duration?: string | number };
  streams?: Array<{
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    pix_fmt?: string;
    r_frame_rate?: string;
    avg_frame_rate?: string;
    nb_frames?: string;
  }>;
};

export type ProceduralRenderProfile = {
  width: number;
  height: number;
  fps: number;
  frameCount: number;
};

function parseFrameRate(value: string | undefined) {
  if (!value) return NaN;
  const [numerator, denominator] = value.split("/").map(Number);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return NaN;
  return numerator / denominator;
}

export function validateProceduralVideoProbe(
  raw: unknown,
  expected: ProceduralRenderProfile
): ProceduralVideoProbe {
  if (!raw || typeof raw !== "object") throw new Error("ffprobe returned invalid media metadata.");
  const result = raw as RawProbe;
  const stream = result.streams?.find((candidate) => candidate.codec_type === "video");
  const durationSeconds = Number(result.format?.duration);
  const frameRate = parseFrameRate(stream?.avg_frame_rate) || parseFrameRate(stream?.r_frame_rate);
  const frameCountFromMetadata = Number(stream?.nb_frames);
  const frameCount = Number.isSafeInteger(frameCountFromMetadata) && frameCountFromMetadata > 0
    ? frameCountFromMetadata
    : Math.round(durationSeconds * frameRate);

  if (
    !stream
    || typeof stream.width !== "number"
    || typeof stream.height !== "number"
    || typeof stream.codec_name !== "string"
    || typeof stream.pix_fmt !== "string"
    || !Number.isFinite(durationSeconds)
    || durationSeconds <= 0
  ) {
    throw new Error("Procedural render has no valid video stream or duration.");
  }
  if (stream.width !== expected.width || stream.height !== expected.height) {
    throw new Error(`Procedural render dimensions are ${stream.width}x${stream.height}; expected ${expected.width}x${expected.height}.`);
  }
  if (!Number.isFinite(frameRate) || Math.abs(frameRate - expected.fps) > 0.01) {
    throw new Error(`Procedural render frame rate is ${frameRate}; expected ${expected.fps} fps.`);
  }
  if (Math.abs(frameCount - expected.frameCount) > 1) {
    throw new Error(`Procedural render contains ${frameCount} frames; expected ${expected.frameCount}.`);
  }
  const expectedDuration = expected.frameCount / expected.fps;
  if (Math.abs(durationSeconds - expectedDuration) > Math.max(0.08, 2 / expected.fps)) {
    throw new Error(`Procedural render duration is ${durationSeconds.toFixed(3)}s; expected about ${expectedDuration.toFixed(3)}s.`);
  }
  if (stream.codec_name !== "h264" || stream.pix_fmt !== "yuv420p") {
    throw new Error(`Procedural render codec must be H.264 yuv420p; found ${stream.codec_name ?? "unknown"} ${stream.pix_fmt ?? "unknown"}.`);
  }

  return {
    durationSeconds,
    width: stream.width,
    height: stream.height,
    frameRate,
    frameCount,
    codec: stream.codec_name,
    pixelFormat: stream.pix_fmt,
  };
}

export async function probeProceduralVideo(path: string, expected: ProceduralRenderProfile) {
  const child = spawn(ffprobeExecutable(), [
    "-v", "error",
    "-show_entries",
    "format=duration:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames",
    "-of", "json",
    path,
  ], { stdio: ["ignore", "pipe", "pipe"] });

  let stdout = "";
  let stderr = "";
  let settled = false;

  return await new Promise<ProceduralVideoProbe>((resolve, reject) => {
    function finish(error?: Error, probe?: ProceduralVideoProbe) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else if (probe) resolve(probe);
      else reject(new Error("ffprobe did not return media metadata."));
    }

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("ffprobe timed out while validating the procedural render."));
    }, 30_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout = `${stdout}${chunk}`;
      if (stdout.length > 2_000_000) {
        child.kill("SIGKILL");
        finish(new Error("ffprobe metadata exceeded the allowed size."));
      }
    });
    child.stderr.on("data", (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-4_000); });
    child.once("error", (error) => {
      finish(new Error(`Could not start ffprobe. Set FFPROBE_PATH or install ffprobe: ${error.message}`));
    });
    child.once("close", (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(new Error(stderr.trim() || `ffprobe exited with code ${code ?? "unknown"}.`));
        return;
      }
      try {
        finish(undefined, validateProceduralVideoProbe(JSON.parse(stdout), expected));
      } catch (error) {
        finish(error instanceof Error ? error : new Error("Procedural media validation failed."));
      }
    });
  });
}
