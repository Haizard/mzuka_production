import { setTimeout as delay } from "node:timers/promises";

type VideoRequest = { prompt: string; durationSeconds: number; resolution: "720p" | "1080p" | "4k"; aspectRatio: "16:9" | "9:16"; generateAudio?: boolean; imageUrl?: string };
type ProviderResult = { providerJobId: string; modelId: string; bytes: Uint8Array; usage?: unknown };

function getResolution(resolution: VideoRequest["resolution"]) {
  return resolution === "4k" ? "1080p" : resolution;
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
  const configuredModelId = process.env.FAL_VIDEO_MODEL_ID?.trim() || "fal-ai/kling-video/v2.1/master/text-to-video";
  const imageModelId = process.env.FAL_IMAGE_TO_VIDEO_MODEL_ID?.trim()
    || (configuredModelId.includes("/text-to-video") ? configuredModelId.replace("/text-to-video", "/image-to-video") : "");
  const useImage = Boolean(request.imageUrl && imageModelId);
  const modelId = useImage ? imageModelId : configuredModelId;
  const base = (process.env.FAL_API_BASE?.trim() || "https://queue.fal.run").replace(/\/$/, "");
  const body: Record<string, unknown> = {
    prompt: request.prompt,
    duration: String(Math.max(5, Math.min(10, request.durationSeconds))),
    aspect_ratio: request.aspectRatio,
  };
  if (useImage) body.image_url = request.imageUrl;
  else body.resolution = getResolution(request.resolution);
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
    case "RUNWAY": return generateRunwayVideo(request, fetcher);
    case "LUMA": return generateLumaVideo(request, fetcher);
    case "FAL": return generateFalVideo(request, fetcher);
    case "BYTEPLUS": return generateBytePlusVideo(request, fetcher);
    case "COMFYUI": return generateComfyUiVideo(request, fetcher);
    default: throw new Error(`No video adapter implemented for provider ${provider}.`);
  }
}
