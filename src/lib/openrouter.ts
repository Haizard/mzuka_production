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
    process.env.OPENROUTER_TEXT_MODEL_ID?.trim() || "qwen/qwen3.8-flash-next",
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

export async function generateOpenRouterVideo(input: { prompt: string; durationSeconds: number; resolution: "720p" | "1080p" | "4k"; aspectRatio: "16:9" | "9:16"; generateAudio?: boolean }, fetcher: typeof fetch = fetch) {
  const createTimeoutMs = envTimeoutMs("OPENROUTER_VIDEO_CREATE_TIMEOUT_MS", 60_000);
  const pollTimeoutMs = envTimeoutMs("OPENROUTER_VIDEO_POLL_TIMEOUT_MS", 30_000);
  const downloadTimeoutMs = envTimeoutMs("OPENROUTER_VIDEO_DOWNLOAD_TIMEOUT_MS", 300_000);
  let created: Record<string, unknown>;
  try {
    created = await json(await fetcher(`${BASE_URL}/videos`, { method: "POST", headers: headers(), body: JSON.stringify({ model: process.env.OPENROUTER_VIDEO_MODEL_ID?.trim() || "google/gemini-omni-1.2-flash", prompt: input.prompt, duration: input.durationSeconds, resolution: input.resolution === "4k" ? "1080p" : input.resolution, aspect_ratio: input.aspectRatio, generate_audio: input.generateAudio ?? true }), signal: AbortSignal.timeout(createTimeoutMs) }));
  } catch (error) {
    throw new Error(`OpenRouter video request failed: ${errorText(error)}`);
  }
  const id = String(created.id ?? created.generation_id ?? "");
  const pollingUrl = typeof created.polling_url === "string" ? created.polling_url : `${BASE_URL}/videos/${encodeURIComponent(id)}`;
  if (!id && !created.polling_url) throw new Error("OpenRouter did not return a video job id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    let status: Record<string, unknown>;
    try {
      status = await json(await fetcher(pollingUrl, { headers: { Authorization: `Bearer ${apiKey()}` }, signal: AbortSignal.timeout(pollTimeoutMs) }));
    } catch (error) {
      if (!isRetryableVideoPollError(error)) throw error;
      console.warn(`[openrouter] Video status poll failed; will retry: ${errorText(error)}`);
      continue;
    }
    const state = String(status.status ?? "").toLowerCase();
    if (["failed", "cancelled", "canceled"].includes(state)) throw new Error(`OpenRouter video generation ${state}: ${String(status.error ?? "unknown error")}`);
    if (["completed", "succeeded", "success"].includes(state)) {
      const urls = Array.isArray(status.unsigned_urls) ? status.unsigned_urls : [];
      const url = typeof urls[0] === "string" ? urls[0] : typeof status.video_url === "string" ? status.video_url : "";
      if (!url) throw new Error("OpenRouter completed without a downloadable video URL.");
      const video = await fetcher(url, { signal: AbortSignal.timeout(downloadTimeoutMs) });
      if (!video.ok) throw new Error(`OpenRouter video download failed (HTTP ${video.status}).`);
      return { providerJobId: id || pollingUrl, modelId: process.env.OPENROUTER_VIDEO_MODEL_ID?.trim() || "google/gemini-omni-1.2-flash", bytes: new Uint8Array(await video.arrayBuffer()), usage: status.usage };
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
