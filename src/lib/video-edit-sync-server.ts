import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import ffmpegPath from "ffmpeg-static";
import {
  computeEnergyEnvelope,
  syncMulticamAngles,
  type SyncReport,
  type SyncTargetInput,
  type SyncWord,
} from "@/lib/video-edit-sync";

function ffmpegExecutable() {
  const executable = process.env.FFMPEG_PATH || ffmpegPath;
  if (!executable) throw new Error("FFmpeg is unavailable. Set FFMPEG_PATH or install ffmpeg-static.");
  return executable;
}

/** Extracts mono 16 kHz PCM from a media file for waveform comparison. */
export async function extractMonoPcm(
  inputPath: string,
  options: { startSeconds?: number; durationSeconds?: number; timeoutMs?: number } = {}
): Promise<Int16Array> {
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin"];
  if (options.startSeconds !== undefined) args.push("-ss", String(options.startSeconds));
  if (options.durationSeconds !== undefined) args.push("-t", String(options.durationSeconds));
  args.push("-i", inputPath, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-");
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegExecutable(), args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Audio extraction timed out."));
    }, options.timeoutMs ?? 120_000);
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => { stderr += chunk; });
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(stderr.slice(-300) || `FFmpeg audio extraction failed with code ${code}.`));
        return;
      }
      const buffer = Buffer.concat(chunks);
      const usable = buffer.length - (buffer.length % 2);
      const samples = new Int16Array(usable / 2);
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = buffer.readInt16LE(index * 2);
      }
      resolve(samples);
    });
  });
}

export interface SyncClipSource {
  clipNumber: number;
  path: string;
  durationSeconds: number;
  transcriptWords?: SyncWord[];
}

/** Analyzes downloaded clips around the chosen window and returns a sync report. */
export async function analyzeMulticamSync(options: {
  clips: SyncClipSource[];
  referenceClipNumber: number;
  windowStartSeconds?: number;
  windowDurationSeconds?: number;
}): Promise<SyncReport> {
  const windowStart = Math.max(0, options.windowStartSeconds ?? 0);
  const windowDuration = Math.max(5, Math.min(180, options.windowDurationSeconds ?? 90));
  const inputs: SyncTargetInput[] = [];
  for (const clip of options.clips) {
    const available = Math.max(0, clip.durationSeconds - windowStart);
    if (available < 0.5) {
      inputs.push({ clipNumber: clip.clipNumber, clipDurationSeconds: clip.durationSeconds });
      continue;
    }
    try {
      const samples = await extractMonoPcm(clip.path, {
        startSeconds: windowStart,
        durationSeconds: Math.min(windowDuration, available),
      });
      const envelope = computeEnergyEnvelope(samples);
      inputs.push({
        clipNumber: clip.clipNumber,
        clipDurationSeconds: clip.durationSeconds,
        envelope,
        ...(clip.transcriptWords ? { transcriptWords: clip.transcriptWords } : {}),
      });
    } catch {
      inputs.push({
        clipNumber: clip.clipNumber,
        clipDurationSeconds: clip.durationSeconds,
        ...(clip.transcriptWords ? { transcriptWords: clip.transcriptWords } : {}),
      });
    }
  }
  const reference = inputs.find((input) => input.clipNumber === options.referenceClipNumber);
  if (!reference) throw new Error("Choose a reference clip that is part of the job.");
  const targets = inputs.filter((input) => input.clipNumber !== options.referenceClipNumber);
  return syncMulticamAngles({
    reference,
    targets,
    ...(reference.transcriptWords ? { transcriptReferenceWords: reference.transcriptWords } : {}),
  });
}
