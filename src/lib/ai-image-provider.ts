import { fetchGeminiWithRetry, geminiHttpError } from "@/lib/ai-client";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import { PHOTO_STUDIO_PRODUCTION_SKILL } from "@/lib/ai-studio-production-skills";
import { generateOpenRouterImage, isOpenRouterConfigured } from "@/lib/openrouter";

const GeminiImageResponse = {
  parse(value: unknown): { bytes: Buffer; mimeType: string } {
    const root = value as { output_image?: { data?: string; mime_type?: string } };
    const image = root.output_image;
    if (image?.data && (!image.mime_type || ["image/png", "image/jpeg", "image/webp"].includes(image.mime_type))) {
      const bytes = Buffer.from(image.data, "base64");
      if (bytes.length > 0 && bytes.length <= 20_000_000) return { bytes, mimeType: image.mime_type || "image/png" };
    }
    throw new Error("Gemini returned no supported image. Try a different prompt or model.");
  },
};

export async function generateGeminiImage(prompt: string, source?: { bytes: Buffer; mimeType: string }) {
  const apiKey = await getGeminiApiKey();
  if (!apiKey && isOpenRouterConfigured()) return generateOpenRouterImage(prompt);
  if (!apiKey) throw new Error("Configure Gemini or OpenRouter to generate images.");
  const model = process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3";
  const taskPrompt = [
    PHOTO_STUDIO_PRODUCTION_SKILL,
    source
      ? "TASK MODE: edit the supplied source. Preserve identity and every unrequested visual detail; make only the requested change."
      : "TASK MODE: create a new production-ready image matching the brief.",
    `USER BRIEF (creative direction): ${prompt}`,
  ].join("\n\n");
  const input: Array<Record<string, unknown>> = [{ type: "text", text: taskPrompt }];
  if (source) {
    if (!/^image\/(jpeg|png|webp)$/.test(source.mimeType)) throw new Error("Photo editing accepts JPEG, PNG, or WebP source images.");
    if (!source.bytes.length || source.bytes.length > 20_000_000) throw new Error("The source image is empty or exceeds the 20 MB editing limit.");
    input.push({ type: "image", mime_type: source.mimeType, data: source.bytes.toString("base64") });
  }
  const response = await fetchGeminiWithRetry("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey, "Api-Revision": "2026-05-20" },
    body: JSON.stringify({ model, input }),
  });
  if (!response.ok) {
    const error = new Error(geminiHttpError(response.status, (await response.text()).slice(0, 500)));
    if (isOpenRouterConfigured() && !source) return generateOpenRouterImage(prompt);
    throw error;
  }
  const image = GeminiImageResponse.parse(await response.json());
  return { ...image, model };
}
