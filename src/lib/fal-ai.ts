import { setTimeout as delay } from "node:timers/promises";

type FalSubmit = Record<string, unknown>;
type FalResult = { requestId: string; modelId: string; data: Record<string, unknown> };

function falKey() {
  return (process.env.FAL_KEY || process.env.FAL_API_KEY)?.trim() || "";
}

export function isFalConfigured() {
  return Boolean(falKey());
}

async function readJson(response: Response) {
  const body = await response.text();
  let payload: unknown = null;
  try { payload = body ? JSON.parse(body) : null; } catch { payload = body; }
  if (!response.ok) {
    const message = typeof payload === "object" && payload && "error" in payload ? JSON.stringify(payload) : body;
    throw new Error(`fal.ai request failed (${response.status}): ${message.slice(0, 1000)}`);
  }
  return (payload ?? {}) as Record<string, unknown>;
}

export async function runFalModel(modelId: string, input: FalSubmit, fetcher: typeof fetch = fetch): Promise<FalResult> {
  const apiKey = falKey();
  if (!apiKey) throw new Error("FAL_KEY is not configured.");
  const base = (process.env.FAL_API_BASE?.trim() || "https://queue.fal.run").replace(/\/$/, "");
  const submit = await readJson(await fetcher(`${base}/${modelId}`, {
    method: "POST",
    headers: { Authorization: `Key ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }));
  const requestId = String(submit.request_id ?? submit.requestId ?? submit.id ?? "");
  const statusUrl = String(submit.status_url ?? submit.statusUrl ?? (requestId ? `${base}/${modelId}/requests/${encodeURIComponent(requestId)}/status` : ""));
  const responseUrl = String(submit.response_url ?? submit.responseUrl ?? (requestId ? `${base}/${modelId}/requests/${encodeURIComponent(requestId)}` : ""));
  if (!requestId || !statusUrl || !responseUrl) throw new Error("fal.ai did not return a request id/status URL.");
  const deadline = Date.now() + 30 * 60_000;
  while (Date.now() < deadline) {
    await delay(4_000);
    const status = await readJson(await fetcher(statusUrl, { headers: { Authorization: `Key ${apiKey}` } }));
    const state = String(status.status ?? status.state ?? "").toLowerCase();
    if (["failed", "error", "cancelled", "canceled"].includes(state)) {
      const detail = typeof status.error === "string" ? status.error : JSON.stringify(status.error ?? status).slice(0, 500);
      throw new Error(`fal.ai ${modelId} ${state}${detail ? `: ${detail}` : ""}`);
    }
    if (["completed", "succeeded", "success", "ok"].includes(state)) {
      const result = await readJson(await fetcher(responseUrl, { headers: { Authorization: `Key ${apiKey}` } }));
      return { requestId, modelId, data: result };
    }
  }
  throw new Error(`fal.ai ${modelId} exceeded the 30-minute limit.`);
}

export async function downloadFalUrl(url: string, fetcher: typeof fetch = fetch) {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`fal.ai output download failed (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

export function pickFalImageUrl(data: Record<string, unknown>): string {
  const images = Array.isArray(data.images) ? data.images : [];
  const first = images[0] as Record<string, unknown> | undefined;
  const url = typeof first?.url === "string" ? first.url : typeof data.image === "object" && data.image && typeof (data.image as any).url === "string" ? (data.image as any).url : "";
  if (!url) throw new Error("fal.ai image generation completed without an image URL.");
  return url;
}

export function pickFalVideoUrl(data: Record<string, unknown>): string {
  const video = data.video as Record<string, unknown> | undefined;
  const url = typeof video?.url === "string" ? video.url
    : typeof data.video_url === "string" ? data.video_url
    : typeof data.output_url === "string" ? data.output_url
    : Array.isArray(data.output) && typeof data.output[0] === "string" ? data.output[0] as string
    : "";
  if (!url) throw new Error("fal.ai video generation completed without a video URL.");
  return url;
}
