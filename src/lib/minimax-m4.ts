import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { getMinimaxApiKey } from "@/lib/minimax-credentials";

export const MINIMAX_M4_PROVIDER = "MINIMAX_M4";
export const DEFAULT_MINIMAX_M4_MODEL = "MiniMax-M4";
export const DEFAULT_MINIMAX_FILM_EPISODE_MODEL = "MiniMax-M3.1-Flash";
export const DEFAULT_MINIMAX_FILM_PROCEDURAL_MODEL = "MiniMax-M3.1-Flash";

export type MiniMaxFilmTextTask = "story" | "episode" | "procedural";

export type MiniMaxM4Message = {
  role: "user" | "assistant";
  content: string;
};

function unquoteEnvValue(value: string | undefined) {
  return value?.trim().replace(/^(['"])(.*)\1$/, "$2").trim();
}

export function getMinimaxM4BaseUrl() {
  const configured = unquoteEnvValue(process.env.MINIMAX_API_BASE_URL);
  return (configured || "https://api.minimax.io/anthropic").replace(/\/$/, "");
}

export function getMinimaxM4Model() {
  return unquoteEnvValue(process.env.MINIMAX_M4_MODEL_ID) || DEFAULT_MINIMAX_M4_MODEL;
}

export function getMinimaxFilmTextModel(task: MiniMaxFilmTextTask) {
  const envName = {
    story: "MINIMAX_FILM_STORY_MODEL_ID",
    episode: "MINIMAX_FILM_EPISODE_MODEL_ID",
    procedural: "MINIMAX_FILM_PROCEDURAL_MODEL_ID",
  }[task];
  const configured = unquoteEnvValue(process.env[envName]);
  if (configured) return configured;
  if (task === "episode") return DEFAULT_MINIMAX_FILM_EPISODE_MODEL;
  if (task === "procedural") return DEFAULT_MINIMAX_FILM_PROCEDURAL_MODEL;
  return getMinimaxM4Model();
}

export async function isMinimaxM4Configured() {
  return Boolean(await getMinimaxApiKey());
}

export async function generateMinimaxM4Text(input: {
  system?: string;
  prompt?: string;
  messages?: MiniMaxM4Message[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
}) {
  const apiKey = await getMinimaxApiKey();
  if (!apiKey) throw new Error("MiniMax text generation is not configured. Set MINIMAX_API_KEY or save a key in Admin > AI providers.");
  const messages = input.messages ?? (input.prompt ? [{ role: "user" as const, content: input.prompt }] : []);
  if (messages.length === 0) throw new Error("MiniMax text generation requires at least one message.");
  const model = input.model?.trim() || getMinimaxM4Model();

  const client = new Anthropic({
    apiKey,
    baseURL: getMinimaxM4BaseUrl(),
    timeout: input.timeoutMs ?? 180_000,
    maxRetries: input.maxRetries ?? 1,
  });
  const response = await client.messages.create({
    model,
    max_tokens: input.maxTokens ?? 4096,
    ...(input.system?.trim() ? { system: input.system } : {}),
    output_config: { effort: input.effort ?? "high" },
    messages,
  });
  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
  if (!text.trim()) {
    const details = [
      response.stop_reason ? `stop reason: ${response.stop_reason}` : null,
      `output tokens: ${response.usage.output_tokens}`,
    ].filter(Boolean).join(", ");
    throw new Error(`${model} returned no text${details ? ` (${details})` : ""}.`);
  }
  return {
    text,
    model,
    usage: response.usage,
  };
}

export async function validateMinimaxApiKey(apiKey: string) {
  const baseUrl = getMinimaxM4BaseUrl();
  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: getMinimaxM4Model(),
      max_tokens: 8,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Reply with OK." }],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return { success: true as const };
  if (response.status === 401 || response.status === 403) {
    return { success: false as const, error: "MiniMax rejected this API key or it lacks access to MiniMax-M4." };
  }
  if (response.status === 429) {
    return { success: false as const, error: "MiniMax rate-limited the key check. Wait briefly and try again." };
  }
  return { success: false as const, error: `MiniMax key validation failed (HTTP ${response.status}).` };
}

export const ProceduralSceneBundleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  durationSeconds: z.number().finite().min(1).max(60),
  fps: z.literal(24),
  width: z.number().int().min(320).max(3840),
  height: z.number().int().min(320).max(2160),
  entrypoint: z.literal("scene.js"),
  files: z.object({
    "scene.js": z.string().trim().min(1).max(128 * 1024),
  }).strict(),
  assets: z.array(z.object({
    name: z.string().trim().min(1).max(160),
    kind: z.enum(["font", "image", "audio", "model", "data"]),
    provenance: z.string().trim().min(1).max(500),
  }).strict()).max(0, "External assets are not enabled for procedural scene rendering."),
  manifest: z.object({
    renderer: z.literal("three"),
    quality: z.enum(["preview", "final"]),
    deterministicSeed: z.number().int().min(0).max(2147483647),
  }).strict(),
}).strict();

export type ProceduralSceneBundle = z.infer<typeof ProceduralSceneBundleSchema>;

/**
 * Extracts the first complete JSON object from model text. Tolerates markdown fences,
 * prose before/after the object, and trailing text after the closing brace.
 */
export function extractJsonObjectText(text: string): string {
  const start = text.indexOf("{");
  if (start === -1) return text.trim();
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return text.slice(start).trim();
}

/**
 * Repairs common model JSON mistakes inside strings: invalid escapes such as `\d` or `\'`,
 * and raw control characters. Valid escapes are left unchanged.
 */
export function repairJsonStringEscapes(text: string): string {
  const validSimpleEscapes = new Set(['"', "\\", "/", "b", "f", "n", "r", "t"]);
  let output = "";
  let inString = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (!inString) {
      if (char === '"') inString = true;
      output += char;
      continue;
    }
    if (char === '"') {
      inString = false;
      output += char;
      continue;
    }
    if (char === "\\") {
      const next = text[index + 1];
      if (next === undefined) {
        output += "\\\\";
        continue;
      }
      if (validSimpleEscapes.has(next)) {
        output += char + next;
        index += 1;
        continue;
      }
      if (next === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(index + 2, index + 6))) {
        output += char + next;
        index += 1;
        continue;
      }
      output += "\\\\";
      continue;
    }
    if (char === "\n") { output += "\\n"; continue; }
    if (char === "\r") { output += "\\r"; continue; }
    if (char === "\t") { output += "\\t"; continue; }
    output += char;
  }
  return output;
}
