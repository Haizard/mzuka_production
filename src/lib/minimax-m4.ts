import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { getMinimaxApiKey } from "@/lib/minimax-credentials";

export const MINIMAX_M4_PROVIDER = "MINIMAX_M4";
export const DEFAULT_MINIMAX_M4_MODEL = "MiniMax-M4";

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

export async function isMinimaxM4Configured() {
  return Boolean(await getMinimaxApiKey());
}

export async function generateMinimaxM4Text(input: {
  system?: string;
  prompt?: string;
  messages?: MiniMaxM4Message[];
  maxTokens?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
}) {
  const apiKey = await getMinimaxApiKey();
  if (!apiKey) throw new Error("MiniMax M4 is not configured. Set MINIMAX_API_KEY or save a key in Admin > AI providers.");
  const messages = input.messages ?? (input.prompt ? [{ role: "user" as const, content: input.prompt }] : []);
  if (messages.length === 0) throw new Error("MiniMax M4 requires at least one message.");

  const client = new Anthropic({
    apiKey,
    baseURL: getMinimaxM4BaseUrl(),
    timeout: 180_000,
    maxRetries: 1,
  });
  const response = await client.messages.create({
    model: getMinimaxM4Model(),
    max_tokens: input.maxTokens ?? 4096,
    ...(input.system?.trim() ? { system: input.system } : {}),
    output_config: { effort: input.effort ?? "high" },
    messages,
  });
  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
  if (!text.trim()) throw new Error("MiniMax M4 returned no text.");
  return {
    text,
    model: getMinimaxM4Model(),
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
