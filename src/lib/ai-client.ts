/**
 * ai-client.ts — Centralized AWS Bedrock AI client for Muzuka Gilbert
 *
 * Uses the Bedrock Converse API which provides a unified interface
 * across all Bedrock models (DeepSeek, Claude, Titan, Llama, etc.)
 *
 * Environment variables:
 *   BEDROCK_ACCESS_KEY_ID     — AWS access key for Bedrock
 *   BEDROCK_SECRET_ACCESS_KEY — AWS secret key for Bedrock
 *   AWS_BEDROCK_REGION         — AWS region (e.g. us-east-1)
 *   AWS_BEDROCK_MODEL_ID       — Model ID (e.g. deepseek.v3-v1:0)
 *
 * Recommended models for customer service:
 *   deepseek.v3-v1:0          — DeepSeek V3.1 (fast, light, cost-effective)
 *   anthropic.claude-3-haiku-20240307-v1:0 — Claude 3 Haiku (fast, high quality)
 *   amazon.titan-text-express-v1 — Amazon Titan Express
 */

import {
  BedrockRuntimeClient,
  ConverseCommand,
  type Message,
  type SystemContentBlock,
  type VideoFormat,
} from "@aws-sdk/client-bedrock-runtime";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

// ── Client singleton ────────────────────────────────────────────────────────

let client: BedrockRuntimeClient | null = null;

function getClient(): BedrockRuntimeClient {
  if (client) return client;

  const region = process.env.AWS_BEDROCK_REGION || "us-east-1";
  const accessKeyId = process.env.BEDROCK_ACCESS_KEY_ID;
  const secretAccessKey = process.env.BEDROCK_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("AWS_BEDROCK credentials not configured. Set BEDROCK_ACCESS_KEY_ID and BEDROCK_SECRET_ACCESS_KEY.");
  }

  client = new BedrockRuntimeClient({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  return client;
}

function getModelId(): string {
  return process.env.AWS_BEDROCK_MODEL_ID || "us.deepseek.v3-v1:0";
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

// ── Core chat function ──────────────────────────────────────────────────────

export async function chatCompletion(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
  const { messages, maxTokens = 2048, temperature = 0.7, model } = options;

  const bedrock = getClient();
  const modelId = model || getModelId();

  // Separate system message from conversation messages
  const systemMessages: SystemContentBlock[] = [];
  const conversationMessages: Message[] = [];

  for (const msg of messages) {
    if (msg.role === "system") {
      systemMessages.push({ text: msg.content });
    } else {
      conversationMessages.push({
        role: msg.role as "user" | "assistant",
        content: [{ text: msg.content }],
      });
    }
  }

  // Ensure conversation starts with user message (Bedrock requirement)
  if (conversationMessages.length > 0 && conversationMessages[0].role !== "user") {
    conversationMessages.unshift({ role: "user", content: [{ text: "Please help me with the following:" }] });
  }

  // Ensure alternating roles (Bedrock requirement)
  const cleanedMessages: Message[] = [];
  for (const msg of conversationMessages) {
    const lastMsg = cleanedMessages[cleanedMessages.length - 1];
    if (lastMsg && lastMsg.role === msg.role) {
      // Merge consecutive same-role messages
      const existingText = (lastMsg.content as Array<{ text: string }>).map((c) => c.text).join("\n");
      const newText = (msg.content as Array<{ text: string }>).map((c) => c.text).join("\n");
      lastMsg.content = [{ text: `${existingText}\n\n${newText}` }];
    } else {
      cleanedMessages.push({ ...msg });
    }
  }

  if (cleanedMessages.length === 0) {
    cleanedMessages.push({ role: "user", content: [{ text: "Hello" }] });
  }

  const command = new ConverseCommand({
    modelId,
    system: systemMessages.length > 0 ? systemMessages : undefined,
    messages: cleanedMessages,
    inferenceConfig: {
      maxTokens,
      temperature,
    },
  });

  let response;
  try {
    response = await bedrock.send(command);
  } catch (err: unknown) {
    // If the model ID is invalid, log a helpful message
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("model identifier is invalid") || msg.includes("ValidationException")) {
      console.error(
        `[ai] Invalid model ID "${modelId}". Check your AWS_BEDROCK_MODEL_ID env var. ` +
        `Valid options: us.deepseek.v3-v1:0, anthropic.claude-3-haiku-20240307-v1:0, ` +
        `anthropic.claude-3-5-sonnet-20241022-v2:0, amazon.titan-text-express-v1`
      );
    }
    throw err;
  }

  const outputMessage = response.output?.message;
  const textContent = outputMessage?.content
    ?.filter((c): c is { text: string } => "text" in c)
    .map((c) => c.text)
    .join("") ?? "";

  return {
    content: textContent,
    stopReason: response.stopReason,
    usage: response.usage
      ? { inputTokens: response.usage.inputTokens ?? 0, outputTokens: response.usage.outputTokens ?? 0 }
      : undefined,
  };
}

// ── Convenience: simple prompt → response ───────────────────────────────────

export async function generateText(
  systemPrompt: string,
  userPrompt: string,
  options?: { maxTokens?: number; temperature?: number; model?: string }
): Promise<string> {
  const result = await chatCompletion({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    ...options,
  });
  return result.content;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: unknown }>;
    };
  }>;
}

export async function generateGeminiText(
  systemPrompt: string,
  userPrompt: string,
  options?: { maxTokens?: number; temperature?: number; model?: string; responseMimeType?: string }
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Gemini is not configured. Set GEMINI_API_KEY in the private environment.");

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

  const maxAttempts = 3;
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt - 1)));
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      continue;
    }
    if (response.ok) {
      const result = await response.json() as GeminiResponse;
      const text = result.candidates?.[0]?.content?.parts
        ?.map((part) => part.text)
        .filter((part): part is string => typeof part === "string")
        .join("") ?? "";
      if (!text.trim()) throw new Error("Gemini returned no text for the video edit plan.");
      return text;
    }
    if (response.status === 429 || response.status >= 500) {
      lastError = new Error(`Gemini request failed with HTTP ${response.status}. Check the model and API-key configuration.`);
      continue;
    }
    throw new Error(`Gemini request failed with HTTP ${response.status}. Check the model and API-key configuration.`);
  }
  throw lastError ?? new Error("Gemini request failed after retries.");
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
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Gemini is not configured. Set GEMINI_API_KEY in the private environment.");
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
  if (!start.ok) throw new Error(`Gemini video upload could not be started (HTTP ${start.status}).`);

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
  const apiKey = process.env.GEMINI_API_KEY?.trim();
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
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Gemini is not configured. Set GEMINI_API_KEY in the private environment.");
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

export interface BedrockVideoInput {
  format: VideoFormat;
  bytes?: Uint8Array;
  s3Uri?: string;
}

export async function generateBedrockVideoText(
  systemPrompt: string,
  userPrompt: string,
  videos: BedrockVideoInput[],
  options?: { maxTokens?: number; temperature?: number; model?: string }
): Promise<string> {
  if (videos.length < 1 || videos.length > 5) throw new Error("Video analysis requires between one and five source clips.");
  const content: NonNullable<Message["content"]> = [
    { text: userPrompt },
    ...videos.map((video) => {
      if (video.bytes) {
        return { video: { format: video.format, source: { bytes: video.bytes } } };
      }
      if (video.s3Uri) {
        return { video: { format: video.format, source: { s3Location: { uri: video.s3Uri } } } };
      }
      throw new Error("Bedrock video input is missing a source.");
    }),
  ];

  const response = await getClient().send(new ConverseCommand({
    modelId: options?.model || process.env.AWS_BEDROCK_VIDEO_MODEL_ID || "us.amazon.nova-lite-v1:0",
    system: [{ text: systemPrompt }],
    messages: [{ role: "user", content }],
    inferenceConfig: {
      maxTokens: options?.maxTokens ?? 3000,
      temperature: options?.temperature ?? 0.2,
    },
  }));
  const text = response.output?.message?.content
    ?.filter((block): block is { text: string } => "text" in block)
    .map((block) => block.text)
    .join("") ?? "";
  if (!text.trim()) throw new Error("Bedrock returned no video analysis.");
  return text;
}

// ── Health check ────────────────────────────────────────────────────────────

export async function checkBedrockHealth(): Promise<{ ok: boolean; model: string; error?: string }> {
  try {
    await chatCompletion({
      messages: [
        { role: "system", content: "Reply with just 'OK'." },
        { role: "user", content: "Health check" },
      ],
      maxTokens: 10,
      temperature: 0,
    });
    return { ok: true, model: getModelId() };
  } catch (error) {
    return {
      ok: false,
      model: getModelId(),
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
