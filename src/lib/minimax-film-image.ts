import { getMinimaxApiKey } from "@/lib/minimax-credentials";

export const DEFAULT_MINIMAX_FILM_IMAGE_MODEL = "MiniMax-H3-Image";

export function getMinimaxFilmImageModel() {
  return process.env.MINIMAX_FILM_IMAGE_MODEL_ID?.trim().replace(/^(['"])(.*)\1$/, "$2").trim()
    || DEFAULT_MINIMAX_FILM_IMAGE_MODEL;
}

type MiniMaxImageResponse = {
  data?: Array<{ b64_json?: unknown }>;
  error?: { message?: unknown };
  base_resp?: { status_msg?: unknown };
};

function readErrorDetail(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const response = payload as MiniMaxImageResponse;
  if (typeof response.error?.message === "string") return response.error.message;
  if (typeof response.base_resp?.status_msg === "string") return response.base_resp.status_msg;
  return "";
}

export async function generateMinimaxFilmImage(
  prompt: string,
  source?: { bytes: Buffer; mimeType: string },
  fetcher: typeof fetch = fetch,
) {
  const apiKey = await getMinimaxApiKey();
  if (!apiKey) throw new Error("MiniMax is required for AI Film image generation, but no MiniMax API key is configured.");
  if (!prompt.trim()) throw new Error("MiniMax H3 Image requires a non-empty prompt.");
  if (source && !/^image\/(jpeg|png|webp)$/.test(source.mimeType)) {
    throw new Error("MiniMax H3 Image editing accepts JPEG, PNG, or WebP source images.");
  }
  if (source && (!source.bytes.length || source.bytes.length > 20_000_000)) {
    throw new Error("The source image is empty or exceeds the 20 MB editing limit.");
  }

  const isEdit = Boolean(source);
  let requestBody: BodyInit;
  let headers: HeadersInit;
  if (source) {
    const form = new FormData();
    form.set("model", getMinimaxFilmImageModel());
    form.set("prompt", prompt);
    form.set("size", "auto");
    form.set("area", "1K");
    form.set("output_format", "jpeg");
    form.set("response_format", "b64_json");
    const extension = source.mimeType === "image/png" ? "png" : source.mimeType === "image/webp" ? "webp" : "jpg";
    form.set("image[]", new Blob([new Uint8Array(source.bytes)], { type: source.mimeType }), `reference-image.${extension}`);
    requestBody = form;
    headers = { Authorization: `Bearer ${apiKey}` };
  } else {
    requestBody = JSON.stringify({
      model: getMinimaxFilmImageModel(),
      prompt,
      size: "auto",
      area: "1K",
      output_format: "jpeg",
      response_format: "b64_json",
    });
    headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("MiniMax H3 Image request timed out after 600 seconds.")), 600_000);
  timeout.unref?.();
  try {
    const response = await fetcher(`https://api.minimax.io/v1/images/${isEdit ? "edits" : "generations"}`, {
      method: "POST",
      headers,
      body: requestBody,
      signal: controller.signal,
    });
    const responseText = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(responseText);
    } catch {
      throw new Error(`MiniMax H3 Image returned an invalid response (HTTP ${response.status}).`);
    }
    if (!response.ok) {
      const detail = readErrorDetail(payload);
      throw new Error(`MiniMax H3 Image request failed (HTTP ${response.status})${detail ? `: ${detail}` : "."}`);
    }

    const imageData = (payload as MiniMaxImageResponse).data?.[0]?.b64_json;
    if (typeof imageData !== "string") {
      throw new Error("MiniMax H3 Image returned no base64 image data.");
    }
    const bytes = Buffer.from(imageData, "base64");
    if (!bytes.length || bytes.length > 30_000_000) {
      throw new Error("MiniMax H3 Image returned an empty or oversized image.");
    }
    return { bytes, mimeType: "image/jpeg" as const, model: getMinimaxFilmImageModel() };
  } finally {
    clearTimeout(timeout);
  }
}
