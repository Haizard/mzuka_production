import { z } from "zod";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { fetchGeminiWithRetry, geminiHttpError } from "@/lib/ai-client";
import { getGeminiApiKey } from "@/lib/gemini-credentials";

const GeminiVideoInteractionSchema = z.object({
  id: z.string().min(1).max(300),
  status: z.string().min(1).max(40),
  steps: z.array(z.object({
    type: z.string().optional(),
    content: z.array(z.object({
      type: z.string().optional(),
      mime_type: z.string().optional(),
      data: z.string().optional(),
      uri: z.string().optional(),
    }).passthrough()).optional(),
  }).passthrough()).optional(),
  error: z.unknown().optional(),
}).passthrough();

export type GeminiVideoInteraction = z.infer<typeof GeminiVideoInteractionSchema>;
export type GeneratedVideoOptions = {
  prompt: string;
  durationSeconds: number;
  aspectRatio: "16:9" | "9:16";
  resolution: "720p" | "1080p" | "4k";
};

export type UploadedGeminiVideo = {
  name: string;
  uri: string;
  mimeType: string;
  state?: string;
};

export async function isGeminiVideoGenerationConfigured() {
  const key = await getGeminiApiKey();
  return Boolean(key && !/^replace[-_]?me$/i.test(key));
}

export function buildGeminiVideoRequest(
  options: GeneratedVideoOptions,
  model = "gemini-omni-1.2-flash",
  sourceVideoUri?: string,
  referenceImages: UploadedGeminiVideo[] = [],
) {
  const inputs = [
    ...(sourceVideoUri ? [{ type: "video", uri: sourceVideoUri }] : []),
    ...referenceImages.map((image) => ({ type: "image", uri: image.uri, mime_type: image.mimeType })),
    { type: "text", text: options.prompt },
  ];
  return {
    model,
    input: sourceVideoUri || referenceImages.length > 0 ? inputs : options.prompt,
    generation_config: { video_config: { task: sourceVideoUri ? "edit" : referenceImages.length > 0 ? "reference_to_video" : "text_to_video" } },
    response_format: {
      type: "video",
      duration: `${options.durationSeconds}s`,
      resolution: options.resolution,
      aspect_ratio: options.aspectRatio,
    },
    background: true,
    store: true,
  };
}

export async function uploadGeminiVideoFile(
  filePath: string,
  mimeType: string,
  displayName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UploadedGeminiVideo> {
  const key = await getApiKey();
  const fileStats = await stat(filePath);
  if (!fileStats.isFile() || fileStats.size <= 0 || fileStats.size > 500_000_000) {
    throw new Error("The source video is empty or exceeds the 500 MB editing limit.");
  }
  const started = await fetchImpl("https://generativelanguage.googleapis.com/upload/v1beta/files", {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(fileStats.size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!started.ok) throw new Error(`Gemini source upload could not be started (HTTP ${started.status}).`);
  const uploadUrl = started.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("Gemini did not return a resumable source upload URL.");
  const parsedUploadUrl = new URL(uploadUrl);
  if (parsedUploadUrl.protocol !== "https:" || parsedUploadUrl.hostname !== "generativelanguage.googleapis.com") {
    throw new Error("Gemini returned an unexpected source upload destination.");
  }
  const source = createReadStream(filePath);
  const iterator = source[Symbol.asyncIterator]();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      source.destroy();
      await iterator.return?.();
    },
  });
  const request: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: {
      "Content-Length": String(fileStats.size),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body,
    duplex: "half",
    signal: AbortSignal.timeout(30 * 60_000),
  };
  const uploaded = await fetchImpl(parsedUploadUrl, request);
  if (!uploaded.ok) throw new Error(`Gemini source upload failed (HTTP ${uploaded.status}).`);
  return parseGeminiFile(await uploaded.json());
}

function parseGeminiFile(input: unknown): UploadedGeminiVideo {
  const raw = z.object({ file: z.object({
    name: z.string().regex(/^files\/[A-Za-z0-9-]+$/),
    uri: z.string().url(),
    mimeType: z.string().optional(),
    state: z.string().optional(),
  }).passthrough() }).parse(input).file;
  if (!raw.uri.startsWith("https://generativelanguage.googleapis.com/")) {
    throw new Error("Gemini returned an unsupported source file URI.");
  }
  return { name: raw.name, uri: raw.uri, mimeType: raw.mimeType ?? "video/mp4", state: raw.state };
}

export async function getGeminiVideoFile(name: string, fetchImpl: typeof fetch = fetch) {
  if (!/^files\/[A-Za-z0-9-]+$/.test(name)) throw new Error("The Gemini source file ID is invalid.");
  const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/${name}`, {
    headers: { "x-goog-api-key": await getApiKey() },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Gemini source file status failed (HTTP ${response.status}).`);
  return parseGeminiFile(await response.json());
}

export async function deleteGeminiVideoFile(name: string, fetchImpl: typeof fetch = fetch) {
  if (!/^files\/[A-Za-z0-9-]+$/.test(name)) return;
  const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/${name}`, {
    method: "DELETE",
    headers: { "x-goog-api-key": await getApiKey() },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok && response.status !== 404) {
    console.warn(`[video-generation] Gemini source file cleanup failed (HTTP ${response.status}).`);
  }
}

export async function waitForGeminiVideoFile(
  file: UploadedGeminiVideo,
  fetchImpl: typeof fetch = fetch,
  onPoll?: () => Promise<void>,
  pollIntervalMs = 5000,
) {
  const deadline = Date.now() + 15 * 60_000;
  let current = file;
  while (current.state === "PROCESSING") {
    if (Date.now() >= deadline) throw new Error("Gemini source video processing exceeded its 15-minute limit.");
    await onPoll?.();
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    current = await getGeminiVideoFile(current.name, fetchImpl);
  }
  if (current.state === "FAILED") throw new Error("Gemini could not process the source video for editing.");
  return current;
}

export function parseGeminiVideoInteraction(input: unknown) {
  return GeminiVideoInteractionSchema.parse(input);
}

async function getApiKey() {
  const key = await getGeminiApiKey();
  if (!key || /^replace[-_]?me$/i.test(key)) throw new Error("Gemini video generation is not configured. Add a key in Admin > Settings or set GEMINI_API_KEY on the worker.");
  return key;
}

function getInteractionUrl(id: string) {
  if (!/^[A-Za-z0-9_:-]{1,300}$/.test(id)) throw new Error("The Gemini video interaction ID is invalid.");
  return `https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(id)}`;
}

async function requestJson(url: string, init: RequestInit, fetchImpl: typeof fetch) {
  const response = await fetchGeminiWithRetry(url, init, fetchImpl, 5);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 600);
    throw new Error(geminiHttpError(response.status, detail));
  }
  return response.json() as Promise<unknown>;
}

export async function startGeminiVideoGeneration(
  options: GeneratedVideoOptions,
  fetchImpl: typeof fetch = fetch,
  sourceVideoUri?: string,
  referenceImages: UploadedGeminiVideo[] = [],
) {
  const key = await getApiKey();
  const input = buildGeminiVideoRequest(options, process.env.GEMINI_VIDEO_MODEL_ID?.trim() || "gemini-omni-1.2-flash", sourceVideoUri, referenceImages);
  const raw = await requestJson("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(input),
  }, fetchImpl);
  const interaction = parseGeminiVideoInteraction(raw);
  return interaction;
}

export async function getGeminiVideoInteraction(id: string, fetchImpl: typeof fetch = fetch) {
  const key = await getApiKey();
  const raw = await requestJson(getInteractionUrl(id), {
    headers: { "x-goog-api-key": key },
  }, fetchImpl);
  return parseGeminiVideoInteraction(raw);
}

export async function downloadGeminiGeneratedVideo(
  interaction: GeminiVideoInteraction,
  fetchImpl: typeof fetch = fetch,
): Promise<Buffer> {
  const item = interaction.steps?.flatMap((step) => step.type === "model_output" ? step.content ?? [] : [])
    .find((content) => content.type === "video" && (content.mime_type === undefined || content.mime_type === "video/mp4"));
  if (!item) throw new Error("Gemini completed generation without returning an MP4 video.");
  if (item.data) {
    const bytes = Buffer.from(item.data, "base64");
    if (bytes.length === 0 || bytes.length > 500_000_000) throw new Error("Gemini returned an empty or oversized video.");
    return bytes;
  }
  if (!item.uri) throw new Error("Gemini's generated video has no downloadable data.");
  const uri = new URL(item.uri);
  if (uri.protocol !== "https:" || uri.hostname !== "generativelanguage.googleapis.com" || !uri.pathname.startsWith("/v1beta/files/")) {
    throw new Error("Gemini returned an unsupported generated video location.");
  }
  const response = await fetchImpl(uri, {
    headers: { "x-goog-api-key": await getApiKey() },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Could not download the generated video (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 500_000_000) throw new Error("Gemini returned an empty or oversized video.");
  return bytes;
}

export async function deleteGeminiVideoInteraction(id: string, fetchImpl: typeof fetch = fetch) {
  const response = await fetchImpl(getInteractionUrl(id), {
    method: "DELETE",
    headers: { "x-goog-api-key": await getApiKey() },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok && response.status !== 404) {
    console.warn(`[video-generation] Gemini interaction cleanup failed (HTTP ${response.status}).`);
  }
}
