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

export async function generateOpenRouterText(systemPrompt: string, userPrompt: string, options?: { maxTokens?: number; temperature?: number; responseMimeType?: string }, fetcher: typeof fetch = fetch) {
  const payload = await json(await fetcher(`${BASE_URL}/chat/completions`, { method: "POST", headers: headers(), body: JSON.stringify({ model: process.env.OPENROUTER_TEXT_MODEL_ID?.trim() || "deepseek/deepseek-v4.1-flash", messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }], max_tokens: options?.maxTokens ?? 2048, temperature: options?.temperature ?? 0.2, ...(options?.responseMimeType === "application/json" ? { response_format: { type: "json_object" } } : {}) }) }));
  const choice = Array.isArray(payload.choices) ? payload.choices[0] as { message?: { content?: unknown } } | undefined : undefined;
  const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
  if (!content.trim()) throw new Error("OpenRouter returned no text.");
  return content;
}

export async function generateOpenRouterVideo(input: { prompt: string; durationSeconds: number; resolution: "720p" | "1080p" | "4k"; aspectRatio: "16:9" | "9:16"; generateAudio?: boolean }, fetcher: typeof fetch = fetch) {
  const created = await json(await fetcher(`${BASE_URL}/videos`, { method: "POST", headers: headers(), body: JSON.stringify({ model: process.env.OPENROUTER_VIDEO_MODEL_ID?.trim() || "google/gemini-omni-1.2-flash", prompt: input.prompt, duration: input.durationSeconds, resolution: input.resolution === "4k" ? "1080p" : input.resolution, aspect_ratio: input.aspectRatio, generate_audio: input.generateAudio ?? true }) }));
  const id = String(created.id ?? created.generation_id ?? "");
  const pollingUrl = typeof created.polling_url === "string" ? created.polling_url : `${BASE_URL}/videos/${encodeURIComponent(id)}`;
  if (!id && !created.polling_url) throw new Error("OpenRouter did not return a video job id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const status = await json(await fetcher(pollingUrl, { headers: { Authorization: `Bearer ${apiKey()}` } }));
    const state = String(status.status ?? "").toLowerCase();
    if (["failed", "cancelled", "canceled"].includes(state)) throw new Error(`OpenRouter video generation ${state}: ${String(status.error ?? "unknown error")}`);
    if (["completed", "succeeded", "success"].includes(state)) {
      const urls = Array.isArray(status.unsigned_urls) ? status.unsigned_urls : [];
      const url = typeof urls[0] === "string" ? urls[0] : typeof status.video_url === "string" ? status.video_url : "";
      if (!url) throw new Error("OpenRouter completed without a downloadable video URL.");
      const video = await fetcher(url);
      if (!video.ok) throw new Error(`OpenRouter video download failed (HTTP ${video.status}).`);
      return { providerJobId: id || pollingUrl, modelId: process.env.OPENROUTER_VIDEO_MODEL_ID?.trim() || "google/gemini-omni-1.2-flash", bytes: new Uint8Array(await video.arrayBuffer()), usage: status.usage };
    }
  }
  throw new Error("OpenRouter video generation exceeded the 30-minute limit.");
}

export async function generateOpenRouterImage(prompt: string, fetcher: typeof fetch = fetch) {
  const payload = await json(await fetcher(`${BASE_URL}/images/generations`, { method: "POST", headers: headers(), body: JSON.stringify({ model: process.env.OPENROUTER_IMAGE_MODEL_ID?.trim() || "openai/gpt-image-2", prompt, response_format: "b64_json", quality: process.env.OPENROUTER_IMAGE_QUALITY?.trim() || "low" }) }));
  const item = Array.isArray(payload.data) ? payload.data[0] as { b64_json?: unknown; url?: unknown } | undefined : undefined;
  if (typeof item?.b64_json === "string") {
    const bytes = Buffer.from(item.b64_json, "base64");
    if (bytes.length > 0 && bytes.length <= 20_000_000) return { bytes, mimeType: "image/png", model: process.env.OPENROUTER_IMAGE_MODEL_ID?.trim() || "openai/gpt-image-2" };
  }
  if (typeof item?.url === "string") {
    const image = await fetcher(item.url);
    if (!image.ok) throw new Error(`OpenRouter image download failed (HTTP ${image.status}).`);
    const bytes = Buffer.from(await image.arrayBuffer());
    if (bytes.length > 0 && bytes.length <= 20_000_000) return { bytes, mimeType: image.headers.get("content-type") || "image/png", model: process.env.OPENROUTER_IMAGE_MODEL_ID?.trim() || "openai/gpt-image-2" };
  }
  throw new Error("OpenRouter returned no supported image.");
}

export async function generateOpenRouterSpeech(input: { text: string; voice?: string; responseFormat?: string }, fetcher: typeof fetch = fetch) {
  const response = await fetcher(`${BASE_URL}/audio/speech`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: process.env.OPENROUTER_TTS_MODEL_ID?.trim() || "google/gemini-3.8-flash-lite-tts",
      input: input.text,
      voice: input.voice?.trim() || process.env.OPENROUTER_TTS_VOICE?.trim() || "Kore",
      response_format: input.responseFormat?.trim() || process.env.OPENROUTER_TTS_FORMAT?.trim() || "wav",
    }),
  });
  if (!response.ok) throw new Error(`OpenRouter speech generation failed (HTTP ${response.status}): ${(await response.text()).slice(0, 1000)}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 100_000_000) throw new Error("OpenRouter returned empty or oversized speech audio.");
  return { bytes, mimeType: response.headers.get("content-type") || "audio/wav", model: process.env.OPENROUTER_TTS_MODEL_ID?.trim() || "google/gemini-3.8-flash-lite-tts" };
}

export function isOpenRouterConfigured() {
  const value = process.env.OPENROUTER_API_KEY?.trim();
  return Boolean(value && !/^replace[-_]?me$/i.test(value));
}
