import { setTimeout as delay } from "node:timers/promises";

const BASE_URL = "https://openrouter.ai/api/v1";

function apiKey() {
  const value = process.env.OPENROUTER_API_KEY?.trim();
  if (!value || /^replace[-_]?me$/i.test(value)) throw new Error("OPENROUTER_API_KEY is not configured.");
  return value;
}

async function json(response: Response) {
  const text = await response.text();
  let payload: unknown = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
  if (!response.ok) throw new Error(`OpenRouter request failed (HTTP ${response.status}): ${typeof payload === "string" ? payload : JSON.stringify(payload)}`.slice(0, 2000));
  return payload as Record<string, unknown>;
}

function headers() {
  return { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json", "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://mzuka.com", "X-Title": "Mzuka AI Studios" };
}

function envTimeoutMs(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name]?.trim() || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isTimeoutError(error: unknown) {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError" || /timed? ?out|aborted due to timeout/i.test(error.message));
}

function isRetryableVideoPollError(error: unknown) {
  if (isTimeoutError(error)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket|HTTP (429|5\d\d)/i.test(message);
}

function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return isTimeoutError(error) ? `Request timed out${message ? ` (${message})` : "."}` : message;
}

export async function generateOpenRouterText(systemPrompt: string, userPrompt: string, options?: { maxTokens?: number; temperature?: number; responseMimeType?: string; preferPaid?: boolean }, fetcher: typeof fetch = fetch) {
  const csv = (value: string | undefined) => value?.split(",").map((model) => model.trim()).filter(Boolean) ?? [];
  const freeModels = [
    ...csv(process.env.OPENROUTER_TEXT_FREE_MODEL_IDS),
    process.env.OPENROUTER_TEXT_FREE_MODEL_ID?.trim() || "openrouter/free",
    "meta-llama/llama-3.3-70b-instruct:free",
    "qwen/qwen3-32b:free",
  ];
  const paidModels = [
    ...csv(process.env.OPENROUTER_TEXT_PAID_MODEL_IDS),
    process.env.OPENROUTER_TEXT_MODEL_ID?.trim() || "openai/gpt-4o-mini",
    "openai/gpt-4o-mini",
  ];
  const models = options?.preferPaid || process.env.OPENROUTER_FREE_FIRST?.trim().toLowerCase() === "false"
    ? [...paidModels, ...freeModels]
    : [...freeModels, ...paidModels];
  const requestTimeoutMs = envTimeoutMs("OPENROUTER_TEXT_REQUEST_TIMEOUT_MS", 90_000);
  const totalTimeoutMs = Math.max(requestTimeoutMs, envTimeoutMs("OPENROUTER_TEXT_TOTAL_TIMEOUT_MS", 180_000));
  const deadline = Date.now() + totalTimeoutMs;
  let lastError = "OpenRouter returned no text.";
  for (const model of [...new Set(models)]) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      lastError = `OpenRouter text planning exceeded the ${Math.ceil(totalTimeoutMs / 1000)}s total timeout.${lastError ? ` Last error: ${lastError}` : ""}`;
      break;
    }
    const attemptTimeoutMs = Math.min(requestTimeoutMs, remainingMs);
    try {
      console.info(`[openrouter] Requesting text from ${model} (${Math.ceil(attemptTimeoutMs / 1000)}s timeout).`);
      const payload = await json(await fetcher(`${BASE_URL}/chat/completions`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }], max_tokens: options?.maxTokens ?? 2048, temperature: options?.temperature ?? 0.2, ...(options?.responseMimeType === "application/json" ? { response_format: { type: "json_object" } } : {}) }),
        signal: AbortSignal.timeout(attemptTimeoutMs),
      }));
      const choice = Array.isArray(payload.choices) ? payload.choices[0] as { message?: { content?: unknown } } | undefined : undefined;
      const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
      if (content.trim()) return content;
      lastError = `${model} returned no text.`;
      console.warn(`[openrouter] ${lastError}`);
    } catch (error) {
      lastError = `${model}: ${errorText(error)}${isTimeoutError(error) ? ` after ${Math.ceil(attemptTimeoutMs / 1000)}s` : ""}`;
      console.warn(`[openrouter] ${lastError}`);
    }
  }
  throw new Error(lastError);
}

export const DEFAULT_OPENROUTER_VIDEO_MODEL_ID = "google/veo-3.1-lite";

export type OpenRouterVideoModelInfo = {
  id: string;
  supported_durations?: Array<number | null> | null;
  supported_resolutions?: string[] | null;
  supported_aspect_ratios?: string[] | null;
  supported_frame_images?: string[] | null;
  generate_audio?: boolean | null;
  pricing_skus?: Record<string, string> | null;
};

export type OpenRouterVideoRequest = {
  prompt: string;
  durationSeconds: number;
  resolution: "720p" | "1080p" | "4k";
  aspectRatio: "16:9" | "9:16";
  generateAudio?: boolean;
  imageUrl?: string;
  model?: string;
};

let openRouterVideoModelsCache: { fetchedAt: number; models: Map<string, OpenRouterVideoModelInfo> } | null = null;

function resolutionRank(value: string) {
  const normalized = value.trim().toLowerCase();
  if (normalized === "4k") return 2160;
  if (normalized === "2k") return 1440;
  if (normalized === "1k") return 1080;
  const parsed = Number.parseInt(normalized, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function closestNumber(values: number[], requested: number) {
  let best = values[0]!;
  for (const value of values) {
    const currentDistance = Math.abs(value - requested);
    const bestDistance = Math.abs(best - requested);
    if (currentDistance < bestDistance || (currentDistance === bestDistance && value > best)) best = value;
  }
  return best;
}

export function resolveOpenRouterVideoRequest(modelId: string, input: OpenRouterVideoRequest, model?: OpenRouterVideoModelInfo | null) {
  const requestedDuration = Math.max(1, Math.round(input.durationSeconds));
  const supportedDurations = (model?.supported_durations ?? []).filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0);
  const duration = supportedDurations.length > 0 ? closestNumber(supportedDurations, requestedDuration) : requestedDuration;

  const requestedResolution = input.resolution === "4k" ? "4K" : input.resolution;
  const supportedResolutions = (model?.supported_resolutions ?? []).filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  let resolution = requestedResolution;
  if (supportedResolutions.length > 0) {
    const exact = supportedResolutions.find((candidate) => candidate.toLowerCase() === requestedResolution.toLowerCase());
    if (exact) resolution = exact;
    else {
      const requestedRank = resolutionRank(requestedResolution);
      resolution = [...supportedResolutions].sort((left, right) => {
        const leftDistance = Math.abs(resolutionRank(left) - requestedRank);
        const rightDistance = Math.abs(resolutionRank(right) - requestedRank);
        if (leftDistance !== rightDistance) return leftDistance - rightDistance;
        return resolutionRank(left) - resolutionRank(right);
      })[0]!;
    }
  }

  const supportedAspectRatios = (model?.supported_aspect_ratios ?? []).filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  const aspectRatio = supportedAspectRatios.length === 0
    ? input.aspectRatio
    : supportedAspectRatios.find((candidate) => candidate === input.aspectRatio) ?? (supportedAspectRatios.includes("16:9") ? "16:9" : supportedAspectRatios[0]!);

  const payload: Record<string, unknown> = {
    model: modelId,
    prompt: input.prompt,
    duration,
    resolution,
    aspect_ratio: aspectRatio,
  };
  if (model ? model.generate_audio === true : true) {
    payload.generate_audio = Boolean(input.generateAudio ?? false);
  }
  const supportsFirstFrame = model
    ? Array.isArray(model.supported_frame_images) && model.supported_frame_images.includes("first_frame")
    : true;
  if (input.imageUrl && supportsFirstFrame) {
    payload.frame_images = [{ type: "image_url", image_url: { url: input.imageUrl }, frame_type: "first_frame" }];
  }
  return payload;
}

async function getOpenRouterVideoModels(fetcher: typeof fetch) {
  if (openRouterVideoModelsCache && Date.now() - openRouterVideoModelsCache.fetchedAt < 10 * 60_000) {
    return openRouterVideoModelsCache.models;
  }
  try {
    const payload = await json(await fetcher(`${BASE_URL}/videos/models`, { headers: { Authorization: `Bearer ${apiKey()}` }, signal: AbortSignal.timeout(15_000) }));
    const models = new Map<string, OpenRouterVideoModelInfo>();
    for (const candidate of Array.isArray(payload.data) ? payload.data : []) {
      if (candidate && typeof candidate === "object" && typeof (candidate as OpenRouterVideoModelInfo).id === "string") {
        const info = candidate as OpenRouterVideoModelInfo;
        models.set(info.id, info);
      }
    }
    openRouterVideoModelsCache = { fetchedAt: Date.now(), models };
    return models;
  } catch (error) {
    console.warn(`[openrouter] Could not load video model capabilities; using safe defaults: ${errorText(error)}`);
    return new Map<string, OpenRouterVideoModelInfo>();
  }
}

function describeVideoStatusError(error: unknown) {
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error ?? "unknown error");
  }
}

function describeOpenRouterVideoRequestError(error: unknown) {
  const text = errorText(error);
  if (/HTTP 402/.test(text)) {
    if (/in_flight_budget_exhausted/i.test(text)) {
      return `OpenRouter video in-flight budget is reserved by other running jobs (${text}). Wait for them to finish or request a shorter/lower-resolution clip.`;
    }
    if (/weight_exceeds_budget/i.test(text)) {
      return `OpenRouter rejected this video job because its up-front hold exceeds the available in-flight budget (${text}). Use a shorter or lower-resolution clip, or add OpenRouter credits.`;
    }
    return `OpenRouter video generation failed because of insufficient credits or budget (${text}). Add OpenRouter credits or lower the model/resolution/duration.`;
  }
  if (/HTTP 401|HTTP 403/.test(text)) return `OpenRouter video authentication failed (${text}). Check OPENROUTER_API_KEY.`;
  if (/HTTP 400/.test(text)) return `OpenRouter rejected the video request parameters (${text}).`;
  return `OpenRouter video request failed: ${text}`;
}

export async function generateOpenRouterVideo(input: OpenRouterVideoRequest, fetcher: typeof fetch = fetch) {
  const createTimeoutMs = envTimeoutMs("OPENROUTER_VIDEO_CREATE_TIMEOUT_MS", 60_000);
  const pollTimeoutMs = envTimeoutMs("OPENROUTER_VIDEO_POLL_TIMEOUT_MS", 30_000);
  const pollIntervalMs = envTimeoutMs("OPENROUTER_VIDEO_POLL_INTERVAL_MS", 5_000);
  const downloadTimeoutMs = envTimeoutMs("OPENROUTER_VIDEO_DOWNLOAD_TIMEOUT_MS", 300_000);
  const modelId = input.model?.trim() || process.env.OPENROUTER_VIDEO_MODEL_ID?.trim() || DEFAULT_OPENROUTER_VIDEO_MODEL_ID;
  const models = await getOpenRouterVideoModels(fetcher);
  const payload = resolveOpenRouterVideoRequest(modelId, input, models.get(modelId) ?? null);
  let created: Record<string, unknown>;
  try {
    created = await json(await fetcher(`${BASE_URL}/videos`, { method: "POST", headers: headers(), body: JSON.stringify(payload), signal: AbortSignal.timeout(createTimeoutMs) }));
  } catch (error) {
    throw new Error(describeOpenRouterVideoRequestError(error));
  }
  const id = String(created.id ?? created.generation_id ?? "");
  const pollingUrl = typeof created.polling_url === "string" ? created.polling_url : `${BASE_URL}/videos/${encodeURIComponent(id)}`;
  if (!id && !created.polling_url) throw new Error("OpenRouter did not return a video job id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(pollIntervalMs);
    let status: Record<string, unknown>;
    try {
      status = await json(await fetcher(pollingUrl, { headers: { Authorization: `Bearer ${apiKey()}` }, signal: AbortSignal.timeout(pollTimeoutMs) }));
    } catch (error) {
      if (!isRetryableVideoPollError(error)) throw error;
      console.warn(`[openrouter] Video status poll failed; will retry: ${errorText(error)}`);
      continue;
    }
    const state = String(status.status ?? "").toLowerCase();
    if (["failed", "cancelled", "canceled", "expired"].includes(state)) {
      throw new Error(`OpenRouter video generation ${state}: ${describeVideoStatusError(status.error)}`);
    }
    if (["completed", "succeeded", "success"].includes(state)) {
      const unsignedUrls = Array.isArray(status.unsigned_urls) ? status.unsigned_urls.filter((value): value is string => typeof value === "string" && value.length > 0) : [];
      const signedUrls = Array.isArray(status.urls) ? status.urls.filter((value): value is string => typeof value === "string" && value.length > 0) : [];
      const candidates = [
        ...unsignedUrls.map((url) => ({ url, headers: { Authorization: `Bearer ${apiKey()}` } })),
        ...signedUrls.map((url) => ({ url, headers: undefined })),
        ...(typeof status.video_url === "string" && status.video_url ? [{ url: status.video_url, headers: undefined }] : []),
      ];
      if (candidates.length === 0) throw new Error("OpenRouter completed without a downloadable video URL.");
      let video: Response | null = null;
      let lastDownloadError = "";
      for (const candidate of candidates) {
        try {
          const response = await fetcher(candidate.url, { headers: candidate.headers, signal: AbortSignal.timeout(downloadTimeoutMs) });
          if (response.ok) {
            video = response;
            break;
          }
          lastDownloadError = `HTTP ${response.status}`;
        } catch (error) {
          lastDownloadError = errorText(error);
        }
      }
      if (!video) throw new Error(`OpenRouter video download failed (${lastDownloadError || "no response"}).`);
      return { providerJobId: id || pollingUrl, modelId, bytes: new Uint8Array(await video.arrayBuffer()), usage: { ...(typeof status.usage === "object" && status.usage ? status.usage as Record<string, unknown> : {}), request: payload } };
    }
  }
  throw new Error("OpenRouter video generation exceeded the 30-minute limit.");
}

export async function generateOpenRouterImage(prompt: string, fetcher: typeof fetch = fetch) {
  const csv = (value: string | undefined) => value?.split(",").map((model) => model.trim()).filter(Boolean) ?? [];
  const freeModels = [
    ...csv(process.env.OPENROUTER_IMAGE_FREE_MODEL_IDS),
    "openrouter/free",
  ];
  const paidModels = [
    ...csv(process.env.OPENROUTER_IMAGE_PAID_MODEL_IDS),
    process.env.OPENROUTER_IMAGE_MODEL_ID?.trim() || "openai/gpt-image-2",
  ];
  const models = process.env.OPENROUTER_FREE_FIRST?.trim().toLowerCase() === "false"
    ? [...paidModels, ...freeModels]
    : [...freeModels, ...paidModels];
  const requestTimeoutMs = envTimeoutMs("OPENROUTER_IMAGE_TIMEOUT_MS", 120_000);
  let lastError = "OpenRouter returned no supported image.";
  for (const model of [...new Set(models)]) {
    try {
      const payload = await json(await fetcher(`${BASE_URL}/images/generations`, { method: "POST", headers: headers(), body: JSON.stringify({ model, prompt, response_format: "b64_json", quality: process.env.OPENROUTER_IMAGE_QUALITY?.trim() || "low" }), signal: AbortSignal.timeout(requestTimeoutMs) }));
      const item = Array.isArray(payload.data) ? payload.data[0] as { b64_json?: unknown; url?: unknown } | undefined : undefined;
      if (typeof item?.b64_json === "string") {
        const bytes = Buffer.from(item.b64_json, "base64");
        if (bytes.length > 0 && bytes.length <= 20_000_000) return { bytes, mimeType: "image/png", model };
      }
      if (typeof item?.url === "string") {
        const image = await fetcher(item.url, { signal: AbortSignal.timeout(requestTimeoutMs) });
        if (!image.ok) throw new Error(`OpenRouter image download failed (HTTP ${image.status}).`);
        const bytes = Buffer.from(await image.arrayBuffer());
        if (bytes.length > 0 && bytes.length <= 20_000_000) return { bytes, mimeType: image.headers.get("content-type") || "image/png", model };
      }
      lastError = `${model} returned no supported image.`;
    } catch (error) {
      lastError = `${model}: ${errorText(error)}`;
    }
  }
  throw new Error(lastError);
}

export async function generateOpenRouterSpeech(input: { text: string; voice?: string; responseFormat?: string }, fetcher: typeof fetch = fetch) {
  const freeModels = (process.env.OPENROUTER_TTS_FREE_MODEL_IDS || "fish-audio/s3-pro:free,heygen/heygen-voice-1-turbo:free,fish-audio/s2.1-pro-free:free")
    .split(",").map((model) => model.trim()).filter(Boolean);
  const models = process.env.OPENROUTER_FREE_FIRST?.trim().toLowerCase() === "false"
    ? [process.env.OPENROUTER_TTS_MODEL_ID?.trim() || "google/gemini-3.8-flash-lite-tts"]
    : [...freeModels, process.env.OPENROUTER_TTS_MODEL_ID?.trim() || "google/gemini-3.8-flash-lite-tts"];
  const requestTimeoutMs = envTimeoutMs("OPENROUTER_SPEECH_TIMEOUT_MS", 120_000);
  let lastError = "OpenRouter returned no speech audio.";
  for (const model of [...new Set(models)]) {
    try {
      const response = await fetcher(`${BASE_URL}/audio/speech`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          model,
          input: input.text,
          voice: input.voice?.trim() || process.env.OPENROUTER_TTS_VOICE?.trim() || "Kore",
          response_format: input.responseFormat?.trim() || process.env.OPENROUTER_TTS_FORMAT?.trim() || "wav",
        }),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
      if (!response.ok) {
        lastError = `${model} failed (HTTP ${response.status}): ${(await response.text()).slice(0, 500)}`;
        continue;
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > 100_000_000) {
        lastError = `${model} returned empty or oversized speech audio.`;
        continue;
      }
      return { bytes, mimeType: response.headers.get("content-type") || "audio/wav", model };
    } catch (error) {
      lastError = `${model}: ${errorText(error)}`;
    }
  }
  throw new Error(lastError);
}

export function isOpenRouterConfigured() {
  const value = process.env.OPENROUTER_API_KEY?.trim();
  return Boolean(value && !/^replace[-_]?me$/i.test(value));
}
