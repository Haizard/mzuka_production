import { readFile } from "node:fs/promises";
import { z } from "zod";
import { VideoTranscriptSchema, type VideoTranscript } from "@/lib/video-transcript";

const ElevenWordSchema = z.object({
  start: z.number().finite().min(0),
  end: z.number().finite().positive(),
  text: z.string().trim().min(1),
  speaker_id: z.string().trim().min(1).optional(),
  logprob: z.number().finite().optional(),
}).passthrough();

const ElevenTranscriptResponseSchema = z.object({
  language_code: z.string().trim().min(1).optional(),
  words: z.array(ElevenWordSchema).optional(),
}).passthrough();

function elevenLabsKey() {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key || /^replace[-_]?me$/i.test(key)) throw new Error("ElevenLabs is not configured. Set ELEVENLABS_API_KEY on the video worker.");
  return key;
}

export function isElevenLabsConfigured() {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  return Boolean(key && !/^replace[-_]?me$/i.test(key));
}

async function elevenLabsRequest(filePath: string, fieldName: "file" | "audio", endpoint: string, extra: Record<string, string>) {
  const form = new FormData();
  form.append(fieldName, new Blob([await readFile(filePath)]), filePath.split(/[\\/]/).at(-1) ?? "source.bin");
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  const response = await fetch(`https://api.elevenlabs.io/v1/${endpoint}`, {
    method: "POST",
    headers: { "xi-api-key": elevenLabsKey() },
    body: form,
    signal: AbortSignal.timeout(30 * 60_000),
  });
  if (!response.ok) throw new Error(`ElevenLabs ${endpoint} failed (HTTP ${response.status}): ${(await response.text()).slice(0, 500)}`);
  return response;
}

export async function transcribeVideoSourcesWithElevenLabs(
  inputPaths: string[],
  durations: number[],
  assertRunning: () => Promise<void>,
): Promise<VideoTranscript> {
  if (inputPaths.length === 0 || inputPaths.length !== durations.length || inputPaths.length > 5) {
    throw new Error("ElevenLabs transcription received an invalid source list.");
  }
  const model = process.env.ELEVENLABS_STT_MODEL?.trim() === "scribe_v2" ? "scribe_v2" : "scribe_v3";
  const clips = [];
  for (let index = 0; index < inputPaths.length; index += 1) {
    await assertRunning();
    const response = await elevenLabsRequest(inputPaths[index]!, "file", "speech-to-text", {
      model_id: model,
      diarize: "true",
      timestamps_granularity: "word",
      tag_audio_events: "true",
    });
    const parsed = ElevenTranscriptResponseSchema.parse(await response.json());
    const words = (parsed.words ?? []).flatMap((word) => {
      const startSeconds = Math.max(0, word.start);
      const endSeconds = Math.min(durations[index]!, word.end);
      if (endSeconds <= startSeconds || word.text.length > 100) return [];
      return [{ startSeconds, endSeconds, text: word.text, ...(word.logprob === undefined ? {} : { confidence: Math.max(0, Math.min(1, Math.exp(word.logprob))) }), ...(word.speaker_id ? { speaker_id: word.speaker_id } : {}) }];
    });
    clips.push({ clipNumber: index + 1, language: parsed.language_code ?? "und", words });
  }
  return VideoTranscriptSchema.parse({ engine: "ELEVENLABS", model, clips });
}

export async function cloneVoiceWithElevenLabs(
  inputPath: string,
  outputPath: string,
  voiceId: string,
): Promise<void> {
  const response = await elevenLabsRequest(inputPath, "audio", `speech-to-speech/${encodeURIComponent(voiceId)}`, {
    model_id: process.env.ELEVENLABS_STS_MODEL?.trim() || "eleven_multilingual_sts_v2",
    remove_background_noise: "true",
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 500_000_000) throw new Error("ElevenLabs returned an invalid cloned-voice file.");
  const { writeFile } = await import("node:fs/promises");
  await writeFile(outputPath, bytes, { flag: "wx" });
}

export async function isolateVoiceWithElevenLabs(inputPath: string, outputPath: string, assertRunning: () => Promise<void>) {
  await assertRunning();
  const response = await elevenLabsRequest(inputPath, "audio", "audio-isolation", {});
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 500_000_000) throw new Error("ElevenLabs returned an invalid isolated-audio file.");
  const { writeFile } = await import("node:fs/promises");
  await writeFile(outputPath, bytes, { flag: "wx" });
  await assertRunning();
}
