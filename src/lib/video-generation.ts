import { z } from "zod";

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
  resolution: "720p";
};

export function isGeminiVideoGenerationConfigured() {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && !/^replace[-_]?me$/i.test(key));
}

export function buildGeminiVideoRequest(options: GeneratedVideoOptions, model = "gemini-omni-1.2-flash") {
  return {
    model,
    input: options.prompt,
    generation_config: { video_config: { task: "text_to_video" } },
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

export function parseGeminiVideoInteraction(input: unknown) {
  return GeminiVideoInteractionSchema.parse(input);
}

function getApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || /^replace[-_]?me$/i.test(key)) throw new Error("Gemini video generation is not configured. Set GEMINI_API_KEY on the worker.");
  return key;
}

function getInteractionUrl(id: string) {
  if (!/^[A-Za-z0-9_:-]{1,300}$/.test(id)) throw new Error("The Gemini video interaction ID is invalid.");
  return `https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(id)}`;
}

async function requestJson(url: string, init: RequestInit, fetchImpl: typeof fetch) {
  const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 600);
    throw new Error(`Gemini video request failed (HTTP ${response.status})${detail ? `: ${detail}` : "."}`);
  }
  return response.json() as Promise<unknown>;
}

export async function startGeminiVideoGeneration(
  options: GeneratedVideoOptions,
  fetchImpl: typeof fetch = fetch,
) {
  const key = getApiKey();
  const input = buildGeminiVideoRequest(options, process.env.GEMINI_VIDEO_MODEL_ID?.trim() || "gemini-omni-1.2-flash");
  const raw = await requestJson("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(input),
  }, fetchImpl);
  const interaction = parseGeminiVideoInteraction(raw);
  return interaction;
}

export async function getGeminiVideoInteraction(id: string, fetchImpl: typeof fetch = fetch) {
  const key = getApiKey();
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
    headers: { "x-goog-api-key": getApiKey() },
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
    headers: { "x-goog-api-key": getApiKey() },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok && response.status !== 404) {
    console.warn(`[video-generation] Gemini interaction cleanup failed (HTTP ${response.status}).`);
  }
}
