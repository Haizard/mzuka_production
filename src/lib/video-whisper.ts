import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import {
  VideoTranscriptSchema,
  VIDEO_TRANSCRIPTION_MODELS,
  type VideoTranscriptionModel,
  type VideoTranscript,
} from "@/lib/video-transcript";

const WhisperResultSchema = z.object({
  language: z.string().optional(),
  segments: z.array(z.object({
    words: z.array(z.object({
      start: z.number().finite(),
      end: z.number().finite(),
      word: z.string(),
      probability: z.number().finite().optional(),
    })).optional(),
  })).optional(),
});

let availabilityCache: { available: boolean; checkedAt: number } | undefined;
const AVAILABILITY_CACHE_MS = 60_000;

export function isWhisperEnabled() {
  return process.env.VIDEO_EDITOR_WHISPER_ENABLED?.trim().toLowerCase() === "true";
}

function pythonExecutable() {
  return process.env.VIDEO_EDITOR_WHISPER_PYTHON?.trim() || "python3";
}

export async function isLocalWhisperAvailable(): Promise<boolean> {
  if (availabilityCache && Date.now() - availabilityCache.checkedAt < AVAILABILITY_CACHE_MS) {
    return availabilityCache.available;
  }
  const available = await new Promise<boolean>((resolve) => {
    let settled = false;
    const child = spawn(pythonExecutable(), [
      "-c",
      "import importlib.util,sys; sys.exit(0 if importlib.util.find_spec('whisper') else 1)",
    ], { stdio: "ignore" });
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      finish(false);
    }, 2500);
    child.once("error", () => finish(false));
    child.once("close", (code) => finish(code === 0));
  });
  availabilityCache = { available, checkedAt: Date.now() };
  return available;
}

async function runWhisperCli(
  inputPaths: string[],
  outputDirectory: string,
  model: VideoTranscriptionModel,
  assertRunning: () => Promise<void>,
) {
  if (!(await isLocalWhisperAvailable())) {
    throw new Error("Local Whisper is unavailable. Install openai-whisper and configure VIDEO_EDITOR_WHISPER_PYTHON.");
  }
  const child = spawn(pythonExecutable(), [
    "-m", "whisper", ...inputPaths,
    "--model", model,
    "--word_timestamps", "True",
    "--output_format", "json",
    "--output_dir", outputDirectory,
    "--verbose", "False",
  ], { stdio: ["ignore", "ignore", "pipe"] });

  await new Promise<void>((resolve, reject) => {
    let stderr = "";
    let settled = false;
    let stopping = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearInterval(statusTimer);
      if (error) reject(error);
      else resolve();
    };
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5000).unref();
      finish(new Error("Local Whisper exceeded its two-hour processing limit."));
    }, 2 * 60 * 60 * 1000);
    const statusTimer = setInterval(() => {
      if (stopping) return;
      stopping = true;
      void assertRunning().catch((error) => {
        child.kill("SIGTERM");
        setTimeout(() => child.kill("SIGKILL"), 5000).unref();
        finish(error instanceof Error ? error : new Error("Whisper transcription was interrupted."));
      }).finally(() => {
        stopping = false;
      });
    }, 1000);
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-8000);
    });
    child.once("error", () => finish(new Error("Could not start the configured Python runtime for Whisper.")));
    child.once("close", (code) => {
      if (code === 0) finish();
      else finish(new Error(`Whisper transcription failed${stderr.trim() ? `: ${stderr.trim().slice(-1200)}` : ` with exit code ${code ?? "unknown"}`}.`));
    });
  });
  await assertRunning();
}

export async function transcribeVideoSourcesWithWhisper(
  inputPaths: string[],
  durations: number[],
  workspace: string,
  model: VideoTranscriptionModel,
  assertRunning: () => Promise<void>,
): Promise<VideoTranscript> {
  if (!VIDEO_TRANSCRIPTION_MODELS.includes(model)) {
    throw new Error("The selected Whisper model is not supported.");
  }
  if (inputPaths.length !== durations.length || inputPaths.length === 0 || inputPaths.length > 5) {
    throw new Error("Whisper transcription received an invalid source list.");
  }
  await runWhisperCli(inputPaths, workspace, model, assertRunning);

  const clips = await Promise.all(inputPaths.map(async (inputPath, index) => {
    const outputPath = join(workspace, `${basename(inputPath)}.json`);
    const parsed = WhisperResultSchema.safeParse(JSON.parse(await readFile(outputPath, "utf8")) as unknown);
    if (!parsed.success || !parsed.data.language) {
      throw new Error(`Whisper returned an invalid transcript for source clip ${index + 1}.`);
    }
    const words = (parsed.data.segments ?? []).flatMap((segment) => segment.words ?? [])
      .flatMap((word) => {
        const text = word.word.trim();
        const startSeconds = Math.max(0, word.start);
        const endSeconds = Math.min(durations[index], word.end);
        if (!text || text.length > 100 || endSeconds <= startSeconds) return [];
        return [{
          startSeconds,
          endSeconds,
          text,
          ...(word.probability === undefined ? {} : {
            confidence: Math.max(0, Math.min(1, word.probability)),
          }),
        }];
      });
    return { clipNumber: index + 1, language: parsed.data.language, words };
  }));
  return VideoTranscriptSchema.parse({ engine: "WHISPER", model, clips });
}
