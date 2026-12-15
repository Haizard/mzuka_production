import { setTimeout as delay } from "node:timers/promises";

type VideoRequest = { prompt: string; durationSeconds: number; resolution: "720p" | "1080p" | "4k"; aspectRatio: "16:9" | "9:16"; generateAudio?: boolean };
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

export async function generateRunwayVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const apiKey = process.env.RUNWAY_API_KEY?.trim();
  if (!apiKey) throw new Error("RUNWAY_API_KEY is not configured.");
  const created = await readJson(await fetcher("https://runway.movie/v1/videos/generations", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: process.env.RUNWAY_VIDEO_MODEL_ID?.trim() || "seedance-2.0-fast", prompt: request.prompt, duration: Math.max(2, Math.min(30, request.durationSeconds)), quality: getResolution(request.resolution), aspect_ratio: request.aspectRatio, generate_audio: request.generateAudio ?? true, output_format: "mp4" }) }));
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
      const url = typeof output === "string" ? output : output && typeof output === "object" && "url" in output ? String(output.url) : "";
      if (!url) throw new Error("Runway completed without an output URL.");
      const video = await fetcher(url);
      if (!video.ok) throw new Error(`Runway output download failed (${video.status}).`);
      return { providerJobId: taskId, modelId: String(created.model ?? process.env.RUNWAY_VIDEO_MODEL_ID ?? "seedance-2.0-fast"), bytes: new Uint8Array(await video.arrayBuffer()), usage: status.usage };
    }
  }
  throw new Error("Runway video generation exceeded the 30-minute limit.");
}

export async function generateLumaVideo(request: VideoRequest, fetcher: typeof fetch = fetch): Promise<ProviderResult> {
  const apiKey = (process.env.LUMA_AGENTS_API_KEY || process.env.LUMA_API_KEY)?.trim();
  if (!apiKey) throw new Error("LUMA_AGENTS_API_KEY or LUMA_API_KEY is not configured.");
  const created = await readJson(await fetcher("https://agents.lumalabs.ai/v1/generations", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: process.env.LUMA_VIDEO_MODEL_ID?.trim() || "ray-3.2", type: "video", prompt: request.prompt, aspect_ratio: request.aspectRatio, video: { resolution: getResolution(request.resolution), duration: `${request.durationSeconds <= 5 ? 5 : 10}s` } }) }));
  const generationId = String(created.id ?? "");
  if (!generationId) throw new Error("Luma did not return a generation id.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(5_000);
    const status = await readJson(await fetcher(`https://agents.lumalabs.ai/v1/generations/${encodeURIComponent(generationId)}`, { headers: { Authorization: `Bearer ${apiKey}` } }));
    const state = String(status.state ?? status.status ?? "").toLowerCase();
    if (["failed", "cancelled", "canceled"].includes(state)) throw new Error(`Luma video generation ${state}.`);
    if (["completed", "succeeded", "success"].includes(state)) {
      const output = Array.isArray(status.output) ? status.output[0] : status.output;
      const url = typeof output === "string" ? output : output && typeof output === "object" && "url" in output ? String(output.url) : "";
      if (!url) throw new Error("Luma completed without an output URL.");
      const video = await fetcher(url);
      if (!video.ok) throw new Error(`Luma output download failed (${video.status}).`);
      return { providerJobId: generationId, modelId: String(created.model ?? process.env.LUMA_VIDEO_MODEL_ID ?? "ray-3.2"), bytes: new Uint8Array(await video.arrayBuffer()), usage: status.usage };
    }
  }
  throw new Error("Luma video generation exceeded the 30-minute limit.");
}
