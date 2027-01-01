import { setTimeout as delay } from "node:timers/promises";
import { getMinimaxApiKey } from "@/lib/minimax-credentials";

export type AiFilmVideoRequest = { prompt: string; durationSeconds: number; resolution: "720p" | "1080p" | "4k"; aspectRatio: "16:9" | "9:16"; generateAudio?: boolean; imageUrl?: string };
type VideoRequest = AiFilmVideoRequest;
type ProviderResult = { providerJobId: string; modelId: string; bytes: Uint8Array; usage?: unknown };
type MinimaxVideoOptions = { apiKey?: string; pollIntervalMs?: number; timeoutMs?: number };

// Current fal.ai video models (Kling 2.1 endpoints are deprecated upstream).
export const DEFAULT_FAL_TEXT_TO_VIDEO_MODEL_ID = "kling/v4/text-to-video";
export const DEFAULT_FAL_IMAGE_TO_VIDEO_MODEL_ID = "kling/v4/image-to-video";
export const DEFAULT_MINIMAX_VIDEO_MODEL_ID = "MiniMax-H3";

function unquoteEnvValue(value: string | undefined) {
  return value?.trim().replace(/^(['"])(.*)\1$/, "$2").trim();
}

export function getFalTextToVideoModelId(env: Record<string, string | undefined> = process.env) {
  return env.FAL_VIDEO_MODEL_ID?.trim() || DEFAULT_FAL_TEXT_TO_VIDEO_MODEL_ID;
}

export function getFalImageToVideoModelId(env: Record<string, string | undefined> = process.env) {
  const explicit = env.FAL_IMAGE_TO_VIDEO_MODEL_ID?.trim();
  if (explicit) return explicit;
  const configured = env.FAL_VIDEO_MODEL_ID?.trim();
  if (!configured) return DEFAULT_FAL_IMAGE_TO_VIDEO_MODEL_ID;
  if (configured.includes("/text-to-video")) return configured.replace("/text-to-video", "/image-to-video");
  if (configured.includes("/image-to-video")) return configured;
  return DEFAULT_FAL_IMAGE_TO_VIDEO_MODEL_ID;
}

export function getMinimaxVideoModelId(env: Record<string, string | undefined> = process.env) {
  return unquoteEnvValue(env.MINIMAX_VIDEO_MODEL_ID) || DEFAULT_MINIMAX_VIDEO_MODEL_ID;
}

export function getMinimaxVideoBaseUrl(env: Record<string, string | undefined> = process.env) {
  return (unquoteEnvValue(env.MINIMAX_VIDEO_API_BASE_URL) || "https://api.minimax.io").replace(/\/$/, "");
}

export function getAiFilmVideoModelId(provider: string, options: { hasImage?: boolean; env?: Record<string, string | undefined> } = {}) {
  const env = options.env ?? process.env;
  switch (provider.toUpperCase()) {
    case "OPENROUTER": return env.OPENROUTER_VIDEO_MODEL_ID?.trim() || "google/veo-3.1-lite";
    case "RUNWAY": return env.RUNWAY_VIDEO_MODEL_ID?.trim() || "seedance-2.0-fast";
    case "LUMA": return env.LUMA_VIDEO_MODEL_ID?.trim() || "ray-3.2";
    case "FAL": return options.hasImage ? getFalImageToVideoModelId(env) : getFalTextToVideoModelId(env);
    case "MINIMAX": return getMinimaxVideoModelId(env);
    case "BYTEPLUS": return env.BYTEPLUS_VIDEO_MODEL_ID?.trim() || "seedance-1-0-pro";
    case "COMFYUI": return env.COMFYUI_VIDEO_WORKFLOW_ID?.trim() || "text-to-video";
    default: return env.GEMINI_VIDEO_MODEL_ID?.trim() || "gemini-omni-1.2-flash";
  }
}

function getResolution(resolution: VideoRequest["resolution"]) {
  return resolution === "4k" ? "1080p" : resolution;
}

function getMinimaxResolution(modelId: string, resolution: VideoRequest["resolution"]) {
  const model = modelId.toLowerCase();
  if (model.includes("h3-max")) {
    if (resolution === "1080p" || resolution === "4k") return "1080P";
    return resolution === "720p" ? "768P" : "480P";
  }
  if (model.includes("highspeed") || model.includes("lite") || model.includes("north") || model.includes("-nc")) {
    return resolution === "720p" ? "768P" : "480P";
  }
  if (model.includes("-mg")) {
    return resolution === "720p" ? "768P" : "2K";
  }
  // MiniMax-H3: 480P / 768P / 2K. Prefer 2K for a 1080p or 4k film target.
  if (resolution === "720p") return "768P";
  return "2K";
}

function clampMinimaxDuration(modelId: string, durationSeconds: number) {
  const min = modelId.toLowerCase().includes("h3-max") ? 5 : 4;
  return Math.max(min, Math.min(15, Math.round(durationSeconds)));
}

export function buildMinimaxVideoRequest(input: { modelId: string; request: VideoRequest; imageUrl?: string }): Record<string, unknown> {
  const { modelId, request, imageUrl } = input;
  const useImage = Boolean(imageUrl);
  const content: Array<Record<string, unknown>> = [{ type: "text", text: request.prompt }];
  if (useImage) {
    content.push({
      type: "image_url",
      image_url: { url: imageUrl },
      role: "first_frame",
    });
  }
  return {
    model: modelId,
    content,
    resolution: getMinimaxResolution(modelId, request.resolution),
    duration: clampMinimaxDuration(modelId, request.durationSeconds),
    ratio: useImage ? "adaptive" : request.aspectRatio,
    // Shot masters are silent; dialogue, music and ambience are assembled later.
    generate_audio: false,
  };
}

function readMinimaxErrorDetail(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, any>;
  const detail = record.error && typeof record.error === "object" ? record.error : record;
  const message = typeof detail.message === "string" ? detail.message : typeof record.base_resp?.status_msg === "string" ? record.base_resp.status_msg : "";
  const code = detail.code ?? record.base_resp?.status_code;
  const codeText = code !== undefined && code !== null && code !== 0 && String(code) !== "200" ? String(code) : "";
  if (message) {
    if (codeText && !message.includes(codeText)) return `${message} (${codeText})`;
    return message;
  }
  return codeText;
}

function minimaxPlanTierMessage(status: number | string, detail: string) {
  return `MiniMax video is not included in this MiniMax plan/key (HTTP ${status})${detail ? `: ${detail}` : "."} The M Plan/Token Plan key does not have video access; upgrade to a plan tier that includes MiniMax-H3 video (Explore or higher) or use a pay-as-you-go API key from platform.minimax.io.`;
}

function minimaxHttpError(status: number, detail: string) {
  const suffix = detail ? `: ${detail}` : ".";
  if (/2068|plan tier does not support/i.test(detail)) {
    return minimaxPlanTierMessage(status, detail);
  }
  if (/2069|no longer available/i.test(detail)) {
    return `MiniMax video model is no longer available (HTTP ${status})${suffix} Set MINIMAX_VIDEO_MODEL_ID to an available model such as MiniMax-H3.`;
  }
  if (status === 401 || status === 403 || /1004|2049|invalid api key|not authorized/i.test(detail)) {
    return `MiniMax H3 video authentication failed (HTTP ${status})${suffix} Check MINIMAX_API_KEY and confirm the key has MiniMax-H3 video access.`;
  }
  if (/insufficient[_ ]balance|1008/i.test(detail)) {
    return `MiniMax H3 video requires pay-as-you-go balance (HTTP ${status})${suffix} Add balance to the MiniMax account (MiniMax-H3 768P ~$0.08/s, 2K ~$0.13/s).`;
  }
  if (status === 422 || /2013|invalid parameters/i.test(detail)) {
    return `MiniMax H3 video rejected the prompt/input (HTTP ${status})${suffix}`;
  }
  if (status === 429 || /1002|rate limit/i.test(detail)) {
    return `MiniMax H3 video rate limit reached (HTTP ${status})${suffix}`;
  }
  return `MiniMax H3 video request failed (HTTP ${status})${suffix}`;
}

async function readMinimaxJson(response: Response) {
  const body = await response.text();
  let payload: unknown = null;
  try { payload = body ? JSON.parse(body) : null; } catch { payload = body; }
  if (!response.ok) {
    const detail = readMinimaxErrorDetail(payload) || (typeof payload === "string" ? payload.slice(0, 500) : "");
    throw new Error(minimaxHttpError(response.status, detail));
  }
  if (!payload || typeof payload !== "object") throw new Error("MiniMax H3 video returned an invalid JSON response.");
  return payload as Record<string, unknown>;
}

export async function generateMinimaxVideo(
  request: VideoRequest,
  fetcher: typeof fetch = fetch,
  options: MinimaxVideoOptions = {},
): Promise<ProviderResult> {
  const apiKey = options.apiKey?.trim() || await getMinimaxApiKey();
  if (!apiKey) {
    throw new Error("MiniMax H3 video generation requires MINIMAX_API_KEY or a saved MiniMax key in Admin > AI providers.");
  }
  if (!request.prompt?.trim()) throw new Error("MiniMax H3 video requires a non-empty prompt.");
  const base = getMinimaxVideoBaseUrl();
  const modelId = getMinimaxVideoModelId();
  const body = buildMinimaxVideoRequest({ modelId, request, imageUrl: request.imageUrl });
  const headers = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  const createController = new AbortController();
  const createTimeout = setTimeout(() => createController.abort(new Error("MiniMax H3 video create request timed out.")), 120_000);
  createTimeout.unref?.();
  let created: Record<string, unknown>;
  try {
    created = await readMinimaxJson(await fetcher(`${base}/v2/video_generation`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: createController.signal,
    }));
  } finally {
    clearTimeout(createTimeout);
  }
  const taskId = String(created.task_id ?? (created.task as Record<string, unknown> | undefined)?.id ?? "");
  if (!taskId) throw new Error("MiniMax H3 video did not return a task_id.");

  const pollIntervalMs = Math.max(1, options.pollIntervalMs ?? 10_000);
  const deadline = Date.now() + (options.timeoutMs ?? 30 * 60_000);
  let lastStatus = "queued";
  while (Date.now() < deadline) {
    await delay(pollIntervalMs);
    const payload = await readMinimaxJson(await fetcher(`${base}/v2/query/video_generation/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    }));
    const task = (payload.task && typeof payload.task === "object" ? payload.task : payload) as Record<string, unknown>;
    const status = String(task.status ?? "").toLowerCase();
    lastStatus = status || lastStatus;
    if (status === "failed" || status === "cancelled" || status === "canceled") {
      const failureDetail = readMinimaxErrorDetail({ error: task.error ?? task });
      if (/2068|plan tier does not support/i.test(failureDetail)) {
        throw new Error(minimaxPlanTierMessage(status, failureDetail));
      }
      if (/insufficient[_ ]balance|1008/i.test(failureDetail)) {
        throw new Error(`MiniMax H3 video requires pay-as-you-go balance (${status})${failureDetail ? `: ${failureDetail}` : "."} Add balance to the MiniMax account (768P ~$0.08/s, 2K ~$0.13/s).`);
      }
      throw new Error(`MiniMax H3 video generation ${status}${failureDetail ? `: ${failureDetail}` : "."}`);
    }
    if (status === "succeeded" || status === "success" || status === "completed") {
      const content = task.content && typeof task.content === "object" ? task.content as Record<string, unknown> : {};
      const url = typeof content.url === "string" ? content.url : "";
      if (!url) throw new Error("MiniMax H3 video completed without a content URL.");
      const downloaded = await fetcher(url);
      if (!downloaded.ok) throw new Error(`MiniMax H3 output download failed (${downloaded.status}).`);
      const bytes = new Uint8Array(await downloaded.arrayBuffer());
      if (!bytes.length) throw new Error("MiniMax H3 returned an empty video.");
      return {
        providerJobId: taskId,
        modelId: String(task.model ?? modelId),
        bytes,
        usage: task.usage ?? null,
      };
    }
  }
  throw new Error(`MiniMax H3 video generation exceeded the ${Math.round((options.timeoutMs ?? 30 * 60_000) / 60_000)}-minute limit (last status: ${lastStatus}).`);
}

/**
 * Builds a fal.ai request body that matches each model's real schema. Sending
 * fields such as `aspect_ratio` to endpoints that do not accept them (Kling 4
 * image-to-video, for example) causes avoidable 422 failures.
 */
export function buildFalVideoRequest(input: { modelId: string; request: VideoRequest; imageUrl?: string }): Record<string, unknown> {
  const { modelId, request, imageUrl } = input;
  const useImage = Boolean(imageUrl);
  const durationSeconds = Math.max(5, Math.min(10, Math.round(request.durationSeconds)));
  const resolution = request.resolution;
  const model = modelId.toLowerCase();

  if (model.startsWith("wan/") && model.includes("image-to-video")) {
    if (!useImage) throw new Error("Wan image-to-video requires a keyframe image_url.");
    const body: Record<string, unknown> = {
      prompt: request.prompt,
      image_url: imageUrl,
      resolution: resolution === "4k" ? "1080p" : resolution,
      duration: String(durationSeconds),
      generate_audio: false,
      enable_prompt_expansion: false,
      multi_shots: false,
      enable_safety_checker: true,
    };
    return body;
  }
  if (model.startsWith("kling/v4/")) {
    const body: Record<string, unknown> = { prompt: request.prompt, duration: durationSeconds, resolution };
    if (useImage) body.start_image_url = imageUrl;
    else body.aspect_ratio = request.aspectRatio;
    return body;
  }
  if (model.startsWith("alibaba/wan-3.0-prime/")) {
    const body: Record<string, unknown> = {
      prompt: request.prompt,
      duration: durationSeconds,
      resolution: resolution === "4k" ? "1080p" : resolution,
      aspect_ratio: useImage ? "adaptive" : request.aspectRatio,
    };
    if (useImage) body.start_image_url = imageUrl;
    return body;
  }
  if (model.startsWith("minimax/h3-max")) {
    const mappedResolution = resolution === "1080p" || resolution === "4k" ? "1080P" : resolution === "720p" ? "768P" : "480P";
    const body: Record<string, unknown> = { prompt: request.prompt, duration: durationSeconds, resolution: mappedResolution };
    if (useImage) body.image_url = imageUrl;
    else body.aspect_ratio = request.aspectRatio;
    return body;
  }
  if (model.startsWith("bytedance/seedance-2.5/")) {
    const body: Record<string, unknown> = { prompt: request.prompt, duration: String(durationSeconds), resolution, generate_audio: false };
    if (useImage) {
      body.image_url = imageUrl;
      body.aspect_ratio = "auto";
    } else {
      body.aspect_ratio = request.aspectRatio;
    }
    return body;
  }
  if (model.startsWith("fal-ai/kling-video/")) {
    const body: Record<string, unknown> = { prompt: request.prompt, duration: durationSeconds >= 8 ? "10" : "5" };
    if (useImage) body.image_url = imageUrl;
    else body.aspect_ratio = request.aspectRatio;
    return body;
  }

  // Generic fal.ai video contract for custom/unknown endpoint overrides.
  const body: Record<string, unknown> = {
    prompt: request.prompt,
    duration: String(durationSeconds),
    aspect_ratio: request.aspectRatio,
  };
  if (useImage) body.image_url = imageUrl;
  else body.resolution = getResolution(request.resolution);
  return body;
}

async function readJson(response: Response) {
  const body = await response.text();
  let payload: unknown = null;
  try { payload = body ? JSON.parse(body) : null; } catch { payload = body; }
  if (!response.ok) {
    const message = typeof payload === "object" && payload && "error" in payload ? JSON.stringify(payload) : body;
    throw new Error(`AI provider request failed (${response.status}): ${message.slice(0, 1000)}`);
  }
  return payload as Record<string, unknown>;
}

async function downloadBytes(url: string, fetcher: typeof fetch, label: string) {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`${label} output download failed (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

function pickUrl(value: unknown): string {
  if (typeof value === "string" && /^https?:\/\//.test(value)) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = pickUrl(item);
      if (url) return url;
    }
    return "";
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of ["url", "video_url", "output_url", "file_url"]) {
      const v = obj[key];
      if (typeof v === "string" && /^https?:\/\//.test(v)) return v;
    }
    if (Array.isArray(obj.output)) return pickUrl(obj.output[0]);
    if (obj.video) return pickUrl(obj.video);
    if (obj.data) return pickUrl(obj.data);
  }
  return "";
}

export async function generateRunwayVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const apiKey = process.env.RUNWAY_API_KEY?.trim();
  if (!apiKey) throw new Error("RUNWAY_API_KEY is not configured.");
  const modelId = process.env.RUNWAY_VIDEO_MODEL_ID?.trim() || "seedance-2.0-fast";
  const created = await readJson(await fetcher("https://runway.movie/v1/videos/generations", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: modelId, prompt: request.prompt, duration: Math.max(2, Math.min(30, request.durationSeconds)), quality: getResolution(request.resolution), aspect_ratio: request.aspectRatio, generate_audio: request.generateAudio ?? true, output_format: "mp4" }) }));
  const taskId = String(created.task_id ?? created.id ?? "");
  if (!taskId) throw new Error("Runway did not return a task id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const status = await readJson(await fetcher(`https://runway.movie/v1/tasks/${encodeURIComponent(taskId)}`, { headers: { Authorization: `Bearer ${apiKey}` } }));
    const state = String(status.status ?? status.state ?? "").toLowerCase();
    if (["failed", "cancelled", "canceled"].includes(state)) throw new Error(`Runway video generation ${state}.`);
    if (["completed", "succeeded", "success"].includes(state)) {
      const output = Array.isArray(status.output) ? status.output[0] : status.output;
      const url = pickUrl(output) || pickUrl(status);
      if (!url) throw new Error("Runway completed without an output URL.");
      return { providerJobId: taskId, modelId: String(created.model ?? modelId), bytes: await downloadBytes(url, fetcher, "Runway"), usage: status.usage };
    }
  }
  throw new Error("Runway video generation exceeded the 30-minute limit.");
}

export async function generateLumaVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const apiKey = (process.env.LUMA_AGENTS_API_KEY || process.env.LUMA_API_KEY)?.trim();
  if (!apiKey) throw new Error("LUMA_AGENTS_API_KEY or LUMA_API_KEY is not configured.");
  const modelId = process.env.LUMA_VIDEO_MODEL_ID?.trim() || "ray-3.2";
  const created = await readJson(await fetcher("https://agents.lumalabs.ai/v1/generations", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: modelId, type: "video", prompt: request.prompt, aspect_ratio: request.aspectRatio, video: { resolution: getResolution(request.resolution), duration: `${request.durationSeconds <= 5 ? 5 : 10}s` } }) }));
  const generationId = String(created.id ?? "");
  if (!generationId) throw new Error("Luma did not return a generation id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const status = await readJson(await fetcher(`https://agents.lumalabs.ai/v1/generations/${encodeURIComponent(generationId)}`, { headers: { Authorization: `Bearer ${apiKey}` } }));
    const state = String(status.state ?? status.status ?? "").toLowerCase();
    if (["failed", "cancelled", "canceled"].includes(state)) throw new Error(`Luma video generation ${state}.`);
    if (["completed", "succeeded", "success"].includes(state)) {
      const url = pickUrl(status.output ?? status);
      if (!url) throw new Error("Luma completed without an output URL.");
      return { providerJobId: generationId, modelId: String(created.model ?? modelId), bytes: await downloadBytes(url, fetcher, "Luma"), usage: status.usage };
    }
  }
  throw new Error("Luma video generation exceeded the 30-minute limit.");
}

export async function generateFalVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const apiKey = (process.env.FAL_KEY || process.env.FAL_API_KEY)?.trim();
  if (!apiKey) throw new Error("FAL_KEY is not configured.");
  const configuredModelId = getFalTextToVideoModelId();
  const imageModelId = getFalImageToVideoModelId();
  const useImage = Boolean(request.imageUrl && imageModelId);
  const modelId = useImage ? imageModelId : configuredModelId;
  const base = (process.env.FAL_API_BASE?.trim() || "https://queue.fal.run").replace(/\/$/, "");
  const body = buildFalVideoRequest({ modelId, request, imageUrl: useImage ? request.imageUrl : undefined });
  const submit = await readJson(await fetcher(`${base}/${modelId}`, {
    method: "POST",
    headers: { Authorization: `Key ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
  const requestId = String(submit.request_id ?? submit.requestId ?? submit.id ?? "");
  const statusUrl = String(submit.status_url ?? submit.statusUrl ?? (requestId ? `${base}/${modelId}/requests/${encodeURIComponent(requestId)}/status` : ""));
  const responseUrl = String(submit.response_url ?? submit.responseUrl ?? (requestId ? `${base}/${modelId}/requests/${encodeURIComponent(requestId)}` : ""));
  if (!requestId || !statusUrl || !responseUrl) throw new Error("fal.ai did not return a request id/status URL.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const status = await readJson(await fetcher(statusUrl, { headers: { Authorization: `Key ${apiKey}` } }));
    const state = String(status.status ?? status.state ?? "").toLowerCase();
    if (["failed", "error", "cancelled", "canceled"].includes(state)) throw new Error(`fal.ai video generation ${state}.`);
    if (["completed", "succeeded", "success", "ok"].includes(state)) {
      const result = await readJson(await fetcher(responseUrl, { headers: { Authorization: `Key ${apiKey}` } }));
      const url = pickUrl(result.video ?? result.output ?? result.data ?? result);
      if (!url) throw new Error("fal.ai completed without an output URL.");
      return { providerJobId: requestId, modelId, bytes: await downloadBytes(url, fetcher, "fal.ai"), usage: result.usage ?? status.metrics };
    }
  }
  throw new Error("fal.ai video generation exceeded the 30-minute limit.");
}

export async function generateBytePlusVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const apiKey = (process.env.BYTEPLUS_API_KEY || process.env.ARK_API_KEY)?.trim();
  if (!apiKey) throw new Error("BYTEPLUS_API_KEY is not configured.");
  const modelId = process.env.BYTEPLUS_VIDEO_MODEL_ID?.trim() || "seedance-1-0-pro";
  const base = (process.env.BYTEPLUS_API_BASE?.trim() || process.env.ARK_API_BASE?.trim() || "https://ark.ap-southeast.bytepluses.com/api/v3").replace(/\/$/, "");
  const created = await readJson(await fetcher(`${base}/contents/generations/tasks`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: modelId, content: [{ type: "text", text: request.prompt }], ratio: request.aspectRatio, duration: Math.max(5, Math.min(10, request.durationSeconds)), resolution: getResolution(request.resolution) }),
  }));
  const taskId = String(created.id ?? created.task_id ?? (created.data as Record<string, unknown> | undefined)?.id ?? "");
  if (!taskId) throw new Error("BytePlus did not return a task id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const status = await readJson(await fetcher(`${base}/contents/generations/tasks/${encodeURIComponent(taskId)}`, { headers: { Authorization: `Bearer ${apiKey}` } }));
    const state = String(status.status ?? (status.data as Record<string, unknown> | undefined)?.status ?? "").toLowerCase();
    if (["failed", "error", "cancelled", "canceled"].includes(state)) throw new Error(`BytePlus video generation ${state}.`);
    if (["completed", "succeeded", "success"].includes(state)) {
      const url = pickUrl(status.output ?? status.result ?? (status.data as Record<string, unknown> | undefined)?.output ?? (status.data as Record<string, unknown> | undefined)?.result ?? status);
      if (!url) throw new Error("BytePlus completed without an output URL.");
      return { providerJobId: taskId, modelId, bytes: await downloadBytes(url, fetcher, "BytePlus"), usage: status.usage ?? (status.data as Record<string, unknown> | undefined)?.usage };
    }
  }
  throw new Error("BytePlus video generation exceeded the 30-minute limit.");
}

export async function generateComfyUiVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const base = process.env.COMFYUI_BASE_URL?.trim()?.replace(/\/$/, "");
  if (!base) throw new Error("COMFYUI_BASE_URL is not configured.");
  const modelId = process.env.COMFYUI_VIDEO_WORKFLOW_ID?.trim() || "text-to-video";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const apiKey = process.env.COMFYUI_API_KEY?.trim();
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const prompt = {
    prompt: {
      "1": { class_type: "MzukaAIFilmPrompt", inputs: { prompt: request.prompt, duration_seconds: request.durationSeconds, resolution: getResolution(request.resolution), aspect_ratio: request.aspectRatio } },
    },
    client_id: `mzuka-${Date.now()}`,
  };
  const created = await readJson(await fetcher(`${base}/prompt`, { method: "POST", headers, body: JSON.stringify(prompt) }));
  const promptId = String(created.prompt_id ?? created.id ?? "");
  if (!promptId) throw new Error("ComfyUI did not return a prompt id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const history = await readJson(await fetcher(`${base}/history/${encodeURIComponent(promptId)}`, { headers }));
    const entry = (history[promptId] as Record<string, unknown>) ?? history;
    const status = entry?.status as Record<string, unknown> | undefined;
    if (status?.completed === true || status?.status_str === "success") {
      const outputs = (entry?.outputs as Record<string, any>) ?? {};
      let url = "";
      for (const node of Object.values(outputs)) {
        const files = [...(node?.videos ?? []), ...(node?.gifs ?? []), ...(node?.images ?? [])];
        const file = files.find((f: any) => typeof f?.filename === "string");
        if (file?.filename) {
          const params = new URLSearchParams({ filename: String(file.filename), subfolder: String(file.subfolder ?? ""), type: String(file.type ?? "output") });
          url = `${base}/view?${params.toString()}`;
          break;
        }
      }
      if (!url) throw new Error("ComfyUI completed without an output file.");
      return { providerJobId: promptId, modelId, bytes: await downloadBytes(url, fetcher, "ComfyUI"), usage: status };
    }
    if (status?.status_str === "error") throw new Error("ComfyUI video generation failed.");
  }
  throw new Error("ComfyUI video generation exceeded the 30-minute limit.");
}

export async function generateAiFilmProviderVideo(provider: string, request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  switch (provider) {
    case "MINIMAX": return generateMinimaxVideo(request, fetcher);
    case "RUNWAY": return generateRunwayVideo(request, fetcher);
    case "LUMA": return generateLumaVideo(request, fetcher);
    case "FAL": return generateFalVideo(request, fetcher);
    case "BYTEPLUS": return generateBytePlusVideo(request, fetcher);
    case "COMFYUI": return generateComfyUiVideo(request, fetcher);
    default: throw new Error(`No video adapter implemented for provider ${provider}.`);
  }
}
