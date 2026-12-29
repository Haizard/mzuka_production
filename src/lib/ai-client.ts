/**
 * Centralized text and Gemini multimodal AI client for Muzuka Gilbert.
 */

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import OpenAI from "openai";
import { generateOpenRouterText, isOpenRouterConfigured } from "@/lib/openrouter";
import { generateMinimaxM4Text, isMinimaxM4Configured } from "@/lib/minimax-m4";

function retryDelay(response: Response, attempt: number, maxWaitMs: number) {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const dateDelay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(dateDelay) && dateDelay > 0) return Math.min(dateDelay, maxWaitMs);
  }
  return Math.min(maxWaitMs, 750 * 2 ** attempt) + Math.floor(Math.random() * Math.min(500, maxWaitMs / 4));
}

export function geminiHttpError(status: number, detail = "") {
  if (status === 503 || status === 502 || status === 504) {
    return `Gemini is temporarily unavailable (HTTP ${status})${detail ? `: ${detail}` : ". The provider may be overloaded; retry in a moment."}`;
  }
  if (status === 429) return `Gemini rate limit reached (HTTP 429)${detail ? `: ${detail}` : ". Wait briefly before retrying."}`;
  return `Gemini request failed with HTTP ${status}${detail ? `: ${detail}` : ". Check the Gemini model and API-key configuration."}`;
}

export async function fetchGeminiWithRetry(url: string | URL, init: RequestInit, fetchImpl: typeof fetch = fetch, attempts = 5, maxWaitMs = 20_000) {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    let response: Response;
    try {
      response = await fetchImpl(url, { ...init, signal: init.signal ?? AbortSignal.timeout(120_000) });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt + 1 < attempts) {
        await delay(Math.min(maxWaitMs, 750 * 2 ** attempt) + Math.floor(Math.random() * Math.min(500, maxWaitMs / 4)));
        continue;
      }
      throw lastError;
    }
    if (response.ok || ![429, 500, 502, 503, 504].includes(response.status) || attempt + 1 >= attempts) return response;
    const waitMs = retryDelay(response, attempt, maxWaitMs);
    await response.body?.cancel().catch(() => undefined);
    await delay(waitMs);
    lastError = new Error(geminiHttpError(response.status));
  }
  throw lastError ?? new Error("Gemini request failed after retries.");
}

// ── Chat completion interface ───────────────────────────────────────────────

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  model?: string;
}

export interface ChatCompletionResult {
  content: string;
  stopReason?: string;
  usage?: { inputTokens: number; outputTokens: number };
}

export async function isTextPlannerConfigured() {
  if (await isMinimaxM4Configured()) return true;
  if (isOpenRouterConfigured()) return true;
  if (await getGeminiApiKey()) return true;
  const fallbackKey = process.env.OPENAI_API_KEY?.trim();
  return Boolean(fallbackKey && !/^replace[-_]?me$/i.test(fallbackKey));
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: unknown }> };
    finishReason?: string;
  }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

// ── Text chat with configured provider fallbacks ────────────────────────────

export async function chatCompletion(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
  const { messages, maxTokens = 2048, temperature = 0.7, model } = options;
  const systemPrompt = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
  const minimaxMessages: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    const previous = minimaxMessages.at(-1);
    if (previous?.role === message.role) previous.content += `\n\n${message.content}`;
    else minimaxMessages.push({ role: message.role, content: message.content });
  }
  if (minimaxMessages[0]?.role !== "user") {
    minimaxMessages.unshift({ role: "user", content: "Please help me with the following:" });
  }
  if (minimaxMessages.length === 0) minimaxMessages.push({ role: "user", content: "Hello" });

  if (await isMinimaxM4Configured()) {
    try {
      const result = await generateMinimaxM4Text({
        system: systemPrompt,
        messages: minimaxMessages,
        maxTokens,
        effort: "medium",
      });
      console.info("[ai] Completed chat with MiniMax M4.");
      return {
        content: result.text,
        usage: { inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens },
      };
    } catch (error) {
      console.warn("[ai] MiniMax M4 chat failed; trying configured text fallbacks:", error);
    }
  }

  if (isOpenRouterConfigured()) {
    try {
      const conversation = messages
        .filter((message) => message.role !== "system")
        .map((message) => `${message.role.toUpperCase()}:\n${message.content}`)
        .join("\n\n") || "Hello";
      const content = await generateOpenRouterText(systemPrompt, conversation, { maxTokens, temperature });
      console.info("[ai] Completed chat with the configured OpenRouter fallback.");
      return { content };
    } catch (error) {
      console.warn("[ai] OpenRouter chat failed; trying Gemini:", error);
    }
  }

  try {
    const apiKey = await getGeminiApiKey();
    if (!apiKey) throw new Error("Gemini is not configured. Add a key in Admin > Settings or set GEMINI_API_KEY on the app and worker.");

    const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
    for (const message of messages) {
      if (message.role === "system") continue;
      const role = message.role === "assistant" ? "model" : "user";
      const previous = contents.at(-1);
      if (previous?.role === role) previous.parts[0]!.text += `\n\n${message.content}`;
      else contents.push({ role, parts: [{ text: message.content }] });
    }
    if (contents[0]?.role !== "user") contents.unshift({ role: "user", parts: [{ text: "Please help me with the following:" }] });
    if (contents.length === 0) contents.push({ role: "user", parts: [{ text: "Hello" }] });

    const modelId = model || process.env.GEMINI_MODEL_ID || "gemini-3.5-flash-lite";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
    const body = JSON.stringify({
      ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
      contents,
      generationConfig: { maxOutputTokens: maxTokens, temperature },
    });

    const response = await fetchGeminiWithRetry(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body,
    }, fetch, 4, 1_500);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error(geminiHttpError(response.status, detail));
    }
    const result = await response.json() as GeminiResponse;
    const content = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text).filter((text): text is string => typeof text === "string").join("") ?? "";
    if (!content.trim()) throw new Error("Gemini returned no text.");
    return {
      content,
      stopReason: result.candidates?.[0]?.finishReason,
      usage: result.usageMetadata
        ? { inputTokens: result.usageMetadata.promptTokenCount ?? 0, outputTokens: result.usageMetadata.candidatesTokenCount ?? 0 }
        : undefined,
    };
  } catch (primaryError) {
    const fallbackKey = process.env.OPENAI_API_KEY?.trim();
    if (!fallbackKey || /^replace[-_]?me$/i.test(fallbackKey)) throw primaryError;
    const client = new OpenAI({ apiKey: fallbackKey, timeout: 120_000, maxRetries: 1 });
    const response = await client.chat.completions.create({
      model: process.env.OPENAI_PLANNER_MODEL_ID?.trim() || "gpt-4o-mini",
      messages: messages.map(({ role, content }) => ({ role, content })),
      max_tokens: maxTokens,
      temperature,
    });
    const content = response.choices[0]?.message?.content;
    if (!content?.trim()) throw new Error("The fallback AI provider returned no text.");
    console.warn("[ai] Gemini unavailable; completed chat with the configured OpenAI fallback.");
    return {
      content,
      usage: response.usage
        ? { inputTokens: response.usage.prompt_tokens ?? 0, outputTokens: response.usage.completion_tokens ?? 0 }
        : undefined,
    };
  }
}

// ── Convenience: simple prompt → response ───────────────────────────────────

export async function generateText(
  systemPrompt: string,
  userPrompt: string,
  options?: { maxTokens?: number; temperature?: number; model?: string }
): Promise<string> {
  return (await chatCompletion({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    ...options,
  })).content;
}

export async function generateGeminiText(
  systemPrompt: string,
  userPrompt: string,
  options?: { maxTokens?: number; temperature?: number; model?: string; responseMimeType?: string }
): Promise<string> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) throw new Error("Gemini is not configured. Add a key in Admin > Settings or set GEMINI_API_KEY on the app and worker.");

  const model = options?.model || process.env.GEMINI_MODEL_ID || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: {
      maxOutputTokens: options?.maxTokens ?? 2048,
      temperature: options?.temperature ?? 0.7,
      ...(options?.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
    },
  });

  const response = await fetchGeminiWithRetry(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body,
  }, fetch, 4, 1_500);
  if (response.ok) {
    const result = await response.json() as GeminiResponse;
    const text = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text)
      .filter((part): part is string => typeof part === "string")
      .join("") ?? "";
    if (!text.trim()) throw new Error("Gemini returned no text for the video edit plan.");
    return text;
  }
  const detail = (await response.text()).slice(0, 500);
  throw new Error(geminiHttpError(response.status, detail));
}

/**
 * General planning prefers MiniMax and can fall back to other configured text
 * providers. AI Film opts into MiniMax-only routing at its call sites.
 */
export async function generatePlannerTextWithFallback(
  systemPrompt: string,
  userPrompt: string,
  options?: { maxTokens?: number; temperature?: number; responseMimeType?: string; preferPaid?: boolean; model?: string; effort?: "low" | "medium" | "high" | "xhigh" | "max"; minimaxOnly?: boolean },
) {
  if (options?.minimaxOnly) {
    if (!(await isMinimaxM4Configured())) {
      throw new Error("MiniMax is required for this AI Film task, but no MiniMax API key is configured.");
    }
    const minimaxSystemPrompt = options.responseMimeType === "application/json"
      ? `${systemPrompt}\n\nReturn only valid JSON. Do not include markdown fences or any text outside the JSON object.`
      : systemPrompt;
    const result = await generateMinimaxM4Text({
      system: minimaxSystemPrompt,
      prompt: userPrompt,
      maxTokens: options.maxTokens,
      effort: options.effort ?? "medium",
      model: options.model,
    });
    console.info(`[ai-film] Completed text planning with MiniMax ${result.model}.`);
    return result.text;
  }

  if (await isMinimaxM4Configured()) {
    try {
      const minimaxSystemPrompt = options?.responseMimeType === "application/json"
        ? `${systemPrompt}\n\nReturn only valid JSON. Do not include markdown fences or any text outside the JSON object.`
        : systemPrompt;
      const result = await generateMinimaxM4Text({
        system: minimaxSystemPrompt,
        prompt: userPrompt,
        maxTokens: options?.maxTokens,
        effort: options?.effort ?? "medium",
        model: options?.model,
      });
      console.info(`[ai] Completed text planning with MiniMax ${result.model}.`);
      return result.text;
    } catch (minimaxError) {
      console.warn("[ai] MiniMax M4 planner failed; trying configured text fallbacks:", minimaxError);
    }
  }
  if (isOpenRouterConfigured()) {
    try {
      const content = await generateOpenRouterText(systemPrompt, userPrompt, options);
      console.info("[ai] Completed text planning with the configured OpenRouter planner.");
      return content;
    } catch (openRouterError) {
      console.warn("[ai] OpenRouter planner failed; trying Gemini:", openRouterError);
    }
  }
  try {
    return await generateGeminiText(systemPrompt, userPrompt, options);
  } catch (primaryError) {
    const fallbackKey = process.env.OPENAI_API_KEY?.trim();
    if (!fallbackKey || /^replace[-_]?me$/i.test(fallbackKey)) throw primaryError;
    const client = new OpenAI({ apiKey: fallbackKey, timeout: 120_000, maxRetries: 1 });
    const response = await client.chat.completions.create({
      model: process.env.OPENAI_PLANNER_MODEL_ID?.trim() || "gpt-4o-mini",
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
      max_tokens: options?.maxTokens ?? 2048,
      temperature: options?.temperature ?? 0.2,
      ...(options?.responseMimeType === "application/json" ? { response_format: { type: "json_object" as const } } : {}),
    });
    const content = response.choices[0]?.message?.content;
    if (!content?.trim()) throw new Error("The fallback AI planner returned no text.");
    console.warn("[ai] Gemini planner unavailable; completed text planning with the configured OpenAI fallback.");
    return content;
  }
}

interface GeminiFile {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: "PROCESSING" | "ACTIVE" | "FAILED" | string;
  error?: { message?: string };
}

interface GeminiFileResponse {
  file?: GeminiFile;
}

interface GeminiVideoInput {
  path: string;
  mimeType: string;
  displayName: string;
}

async function uploadGeminiVideo(input: GeminiVideoInput): Promise<GeminiFile> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) throw new Error("Gemini is not configured. Add a key in Admin > Settings or set GEMINI_API_KEY on the app and worker.");
  const fileStats = await stat(input.path);
  if (!fileStats.isFile() || fileStats.size <= 0) throw new Error("A source video is empty or unavailable.");

  const start = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(fileStats.size),
      "X-Goog-Upload-Header-Content-Type": input.mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: input.displayName } }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!start.ok) throw new Error(`Gemini video upload could not be started (HTTP ${start.status}): ${(await start.text()).slice(0, 800)}`);

  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("Gemini did not return a resumable upload URL.");
  const parsedUploadUrl = new URL(uploadUrl);
  if (parsedUploadUrl.protocol !== "https:" || parsedUploadUrl.hostname !== "generativelanguage.googleapis.com") {
    throw new Error("Gemini returned an unexpected video upload destination.");
  }

  const source = createReadStream(input.path);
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
  const uploadOptions: RequestInit & { duplex: "half" } = {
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
  const uploaded = await fetch(parsedUploadUrl, uploadOptions);
  if (!uploaded.ok) throw new Error(`Gemini video upload failed (HTTP ${uploaded.status}).`);

  const result = await uploaded.json() as GeminiFileResponse;
  const file = result.file;
  if (!file?.name || !file.uri || !file.mimeType) {
    throw new Error("Gemini returned incomplete metadata for an uploaded video.");
  }
  if (!/^files\/[A-Za-z0-9-]+$/.test(file.name)) {
    throw new Error("Gemini returned an invalid uploaded file identifier.");
  }
  return file;
}

async function waitForGeminiVideo(file: GeminiFile): Promise<GeminiFile> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey || !file.name) throw new Error("Gemini video file metadata is incomplete.");
  const deadline = Date.now() + 15 * 60_000;

  while (Date.now() < deadline) {
    if (file.state === "ACTIVE") return file;
    if (file.state === "FAILED") {
      throw new Error(file.error?.message || "Gemini could not process the uploaded video.");
    }
    await delay(5000);
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${file.name}`,
      {
        headers: { "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(30_000),
      }
    );
    if (!response.ok) throw new Error(`Gemini video processing status failed (HTTP ${response.status}).`);
    const result = await response.json() as GeminiFileResponse;
    if (!result.file) throw new Error("Gemini returned no video processing status.");
    file = result.file;
  }

  throw new Error("Gemini video processing exceeded its 15-minute limit.");
}

export async function generateGeminiVideoText(
  systemPrompt: string,
  userPrompt: string,
  videos: GeminiVideoInput[],
  options?: { maxTokens?: number; temperature?: number; model?: string }
): Promise<string> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) throw new Error("Gemini is not configured. Add a key in Admin > Settings or set GEMINI_API_KEY on the app and worker.");
  if (videos.length < 1 || videos.length > 5) throw new Error("Video analysis requires between one and five source clips.");

  const uploadedFiles: GeminiFile[] = [];
  try {
    for (let index = 0; index < videos.length; index += 1) {
      uploadedFiles.push(await uploadGeminiVideo({
        ...videos[index],
        displayName: `video-edit-source-${index + 1}`,
      }));
    }
    const readyFiles = await Promise.all(uploadedFiles.map(waitForGeminiVideo));
    const model = options?.model || process.env.GEMINI_MODEL_ID || "gemini-3.5-flash-lite";
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{
            role: "user",
            parts: [
              { text: userPrompt },
              ...readyFiles.map((file) => ({
                file_data: { mime_type: file.mimeType, file_uri: file.uri },
              })),
            ],
          }],
          generationConfig: {
            maxOutputTokens: options?.maxTokens ?? 3000,
            temperature: options?.temperature ?? 0.2,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(10 * 60_000),
      }
    );
    if (!response.ok) {
      throw new Error(`Gemini video analysis failed (HTTP ${response.status}). Check the model and API-key configuration.`);
    }

    const result = await response.json() as GeminiResponse;
    const text = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text)
      .filter((part): part is string => typeof part === "string")
      .join("") ?? "";
    if (!text.trim()) throw new Error("Gemini returned no video analysis.");
    return text;
  } finally {
    await Promise.all(uploadedFiles.map(async (file) => {
      if (!file.name) return;
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/${file.name}`,
          {
            method: "DELETE",
            headers: { "x-goog-api-key": apiKey },
            signal: AbortSignal.timeout(30_000),
          }
        );
        if (!response.ok && response.status !== 404) {
          console.error(`[ai] Gemini temporary video deletion failed (HTTP ${response.status}).`);
        }
      } catch (error) {
        console.error("[ai] Gemini temporary video deletion failed.", error);
      }
    }));
  }
}
