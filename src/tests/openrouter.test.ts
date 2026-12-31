import { describe, expect, it } from "vitest";
import { generateOpenRouterImage, generateOpenRouterSpeech, generateOpenRouterText, generateOpenRouterVideo, resolveOpenRouterVideoRequest } from "@/lib/openrouter";

describe("OpenRouter adapters", () => {
  it("parses unified chat completion text", async () => {
    process.env.OPENROUTER_API_KEY = "test-key";
    process.env.OPENROUTER_FREE_FIRST = "true";
    let calls = 0;
    const fetcher = async () => { calls += 1; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ok: true }) } }] }), { status: 200 }); };
    await expect(generateOpenRouterText("system", "user", { responseMimeType: "application/json" }, fetcher as typeof fetch)).resolves.toContain("ok");
    expect(calls).toBe(1);
  });

  it("uses an available paid model by default instead of the retired Qwen model", async () => {
    const envNames = [
      "OPENROUTER_TEXT_MODEL_ID",
      "OPENROUTER_TEXT_PAID_MODEL_IDS",
      "OPENROUTER_TEXT_FREE_MODEL_IDS",
      "OPENROUTER_TEXT_FREE_MODEL_ID",
      "OPENROUTER_FREE_FIRST",
    ] as const;
    const previous = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
    process.env.OPENROUTER_API_KEY = "test-key";
    for (const name of envNames) delete process.env[name];
    const models: string[] = [];
    const fetcher = async (_url: string, init?: RequestInit) => {
      models.push(String(JSON.parse(String(init?.body)).model));
      return new Response(JSON.stringify({ choices: [{ message: { content: "available" } }] }), { status: 200 });
    };
    try {
      await expect(generateOpenRouterText("system", "user", { preferPaid: true }, fetcher as typeof fetch)).resolves.toBe("available");
      expect(models).toEqual(["openai/gpt-4o-mini"]);
    } finally {
      for (const name of envNames) {
        if (previous[name] === undefined) delete process.env[name];
        else process.env[name] = previous[name];
      }
    }
  });

  it("times out a hung text model and falls through to the next model", async () => {
    const envNames = ["OPENROUTER_TEXT_REQUEST_TIMEOUT_MS", "OPENROUTER_TEXT_TOTAL_TIMEOUT_MS", "OPENROUTER_TEXT_MODEL_ID", "OPENROUTER_FREE_FIRST"] as const;
    const previous = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
    process.env.OPENROUTER_API_KEY = "test-key";
    process.env.OPENROUTER_TEXT_REQUEST_TIMEOUT_MS = "25";
    process.env.OPENROUTER_TEXT_TOTAL_TIMEOUT_MS = "200";
    process.env.OPENROUTER_TEXT_MODEL_ID = "test/hung-model";
    process.env.OPENROUTER_FREE_FIRST = "false";
    const models: string[] = [];
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      const model = String(JSON.parse(String(init?.body)).model);
      models.push(model);
      if (model === "test/hung-model") {
        return await new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener("abort", () => reject(signal.reason ?? new Error("aborted")));
          if (signal?.aborted) reject(signal.reason ?? new Error("aborted"));
        });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: "recovered" } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      await expect(generateOpenRouterText("system", "user", { preferPaid: true }, fetcher)).resolves.toBe("recovered");
      expect(models[0]).toBe("test/hung-model");
      expect(models.length).toBeGreaterThan(1);
    } finally {
      for (const name of envNames) {
        if (previous[name] === undefined) delete process.env[name];
        else process.env[name] = previous[name];
      }
    }
  });

  it("parses a base64 image result", async () => {
    process.env.OPENROUTER_API_KEY = "test-key";
    const fetcher = async () => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from([1, 2, 3]).toString("base64") }] }), { status: 200 });
    const result = await generateOpenRouterImage("a cinematic test image", fetcher as typeof fetch);
    expect(result.mimeType).toBe("image/png");
    expect(result.bytes.length).toBe(3);
  });

  it("accepts an audio byte stream from the speech endpoint", async () => {
    process.env.OPENROUTER_API_KEY = "test-key";
    const fetcher = async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/wav" } });
    const result = await generateOpenRouterSpeech({ text: "Hello from Mzuka", voice: "Kore" }, fetcher as typeof fetch);
    expect(result.mimeType).toBe("audio/wav");
    expect(result.bytes.length).toBe(3);
  });

  it("tries free speech models before the paid fallback", async () => {
    process.env.OPENROUTER_FREE_FIRST = "true";
    process.env.OPENROUTER_TTS_FREE_MODEL_IDS = "fish-audio/s3-pro:free,heygen/heygen-voice-1-turbo:free";
    const models: string[] = [];
    const fetcher = async (_url: string, init?: RequestInit) => {
      models.push(String(JSON.parse(String(init?.body)).model));
      if (models.length === 1) return new Response("rate limited", { status: 429 });
      return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/wav" } });
    };
    await generateOpenRouterSpeech({ text: "Hello" }, fetcher as typeof fetch);
    expect(models).toEqual(["fish-audio/s3-pro:free", "heygen/heygen-voice-1-turbo:free"]);
  });

  it("adapts OpenRouter video requests to model capabilities and first-frame conditioning", () => {
    const model = {
      id: "google/veo-3.1-lite",
      supported_durations: [8, 4, 6],
      supported_resolutions: ["720p", "1080p"],
      supported_aspect_ratios: ["16:9", "9:16"],
      supported_frame_images: ["first_frame", "last_frame"],
      generate_audio: true,
    };
    const payload = resolveOpenRouterVideoRequest("google/veo-3.1-lite", {
      prompt: "A cinematic shot",
      durationSeconds: 5,
      resolution: "4k",
      aspectRatio: "16:9",
      imageUrl: "data:image/png;base64,AAAA",
    }, model);
    expect(payload).toEqual({
      model: "google/veo-3.1-lite",
      prompt: "A cinematic shot",
      duration: 6,
      resolution: "1080p",
      aspect_ratio: "16:9",
      generate_audio: false,
      frame_images: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" }, frame_type: "first_frame" }],
    });

    const noFrameModel = { ...model, id: "meta/muse-video-2", supported_frame_images: [] };
    const withoutFrame = resolveOpenRouterVideoRequest("meta/muse-video-2", {
      prompt: "A cinematic shot",
      durationSeconds: 5,
      resolution: "720p",
      aspectRatio: "16:9",
      imageUrl: "data:image/png;base64,AAAA",
    }, noFrameModel);
    expect(withoutFrame.frame_images).toBeUndefined();
  });

  it("submits OpenRouter video with keyframe conditioning and authenticated download", async () => {
    process.env.OPENROUTER_API_KEY = "test-key";
    process.env.OPENROUTER_VIDEO_MODEL_ID = "google/veo-3.1-lite";
    process.env.OPENROUTER_VIDEO_POLL_INTERVAL_MS = "1";
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/videos/models")) {
        return new Response(JSON.stringify({ data: [{
          id: "google/veo-3.1-lite",
          supported_durations: [4, 6, 8],
          supported_resolutions: ["720p", "1080p"],
          supported_aspect_ratios: ["16:9", "9:16"],
          supported_frame_images: ["first_frame", "last_frame"],
          generate_audio: true,
        }] }), { status: 200 });
      }
      if (url.endsWith("/videos")) return new Response(JSON.stringify({ id: "vid-1", polling_url: "https://openrouter.ai/api/v1/videos/vid-1", status: "pending" }), { status: 202 });
      if (url.endsWith("/videos/vid-1")) {
        return new Response(JSON.stringify({ status: "completed", unsigned_urls: ["https://openrouter.ai/api/v1/videos/vid-1/content?index=0"], usage: { cost: 0.24 } }), { status: 200 });
      }
      if (url.includes("/content?index=0")) return new Response(new Uint8Array([9, 8, 7]), { status: 200 });
      return new Response("not found", { status: 404 });
    };
    const result = await generateOpenRouterVideo({
      prompt: "A cinematic shot",
      durationSeconds: 5,
      resolution: "1080p",
      aspectRatio: "16:9",
      imageUrl: "data:image/png;base64,AAAA",
    }, fetcher as typeof fetch);
    expect(Array.from(result.bytes)).toEqual([9, 8, 7]);
    expect(result.modelId).toBe("google/veo-3.1-lite");
    const createCall = calls.find((call) => call.url.endsWith("/videos"));
    const body = JSON.parse(String(createCall?.init?.body));
    expect(body).toEqual(expect.objectContaining({ model: "google/veo-3.1-lite", duration: 6, resolution: "1080p", generate_audio: false }));
    expect(body.frame_images).toEqual([{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" }, frame_type: "first_frame" }]);
    const downloadCall = calls.find((call) => call.url.includes("/content?index=0"));
    expect(downloadCall?.init?.headers).toEqual(expect.objectContaining({ Authorization: "Bearer test-key" }));
    expect(result.usage).toEqual(expect.objectContaining({ cost: 0.24 }));
  });
});
