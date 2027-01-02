import { afterEach, describe, expect, it, vi } from "vitest";
import { buildFalVideoRequest, buildMinimaxVideoRequest, generateLumaVideo, generateMinimaxVideo, generateRunwayVideo, getFalImageToVideoModelId } from "@/lib/ai-film-providers";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const request = { prompt: "A character walks through a moonlit forest", durationSeconds: 5, resolution: "720p" as const, aspectRatio: "16:9" as const };

describe("AI film provider adapters", () => {
  it("submits, polls, and downloads a Runway result", async () => {
    process.env.RUNWAY_API_KEY = "test-key";
    const calls: string[] = [];
    const fetcher = async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (calls.length === 1) return new Response(JSON.stringify({ task_id: "runway-1", model: "seedance-2.0-fast" }), { status: 200 });
      if (calls.length === 2) return new Response(JSON.stringify({ status: "completed", output: [{ url: "https://cdn.example/video.mp4" }] }), { status: 200 });
      return new Response(new Uint8Array([0, 1, 2, 3]), { status: 200 });
    };
    const promise = generateRunwayVideo(request, fetcher as typeof fetch);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await promise).providerJobId).toBe("runway-1");
    expect(calls).toHaveLength(3);
  });

  it("builds MiniMax H3 requests for text-to-video and first-frame image-to-video", () => {
    const textOnly = buildMinimaxVideoRequest({
      modelId: "MiniMax-H3",
      request: { prompt: "A moonlit sword duel.", durationSeconds: 7, resolution: "1080p", aspectRatio: "16:9", generateAudio: true },
    });
    expect(textOnly).toEqual(expect.objectContaining({
      model: "MiniMax-H3",
      resolution: "2K",
      duration: 7,
      ratio: "16:9",
      generate_audio: false,
    }));
    expect(textOnly.content).toEqual([{ type: "text", text: "A moonlit sword duel." }]);

    const withImage = buildMinimaxVideoRequest({
      modelId: "MiniMax-H3",
      request: { prompt: "She turns toward the camera.", durationSeconds: 4, resolution: "720p", aspectRatio: "9:16", imageUrl: "data:image/jpeg;base64,abc" },
      imageUrl: "data:image/jpeg;base64,abc",
    });
    expect(withImage).toEqual(expect.objectContaining({ resolution: "768P", duration: 4, ratio: "adaptive" }));
    expect(withImage.content).toEqual([
      { type: "text", text: "She turns toward the camera." },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,abc" }, role: "first_frame" },
    ]);
  });

  it("submits, polls, and downloads a MiniMax H3 result", async () => {
    vi.stubEnv("MINIMAX_VIDEO_MODEL_ID", "MiniMax-H3");
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      if (calls.length === 1) return new Response(JSON.stringify({ task_id: "mm-1" }), { status: 200 });
      if (calls.length === 2) return new Response(JSON.stringify({ task: { id: "mm-1", model: "MiniMax-H3", status: "running" } }), { status: 200 });
      if (calls.length === 3) return new Response(JSON.stringify({ task: { id: "mm-1", model: "MiniMax-H3", status: "succeeded", content: { url: "https://cdn.example/mm.mp4" }, usage: { video_seconds: 5 } } }), { status: 200 });
      return new Response(new Uint8Array([7, 8, 9]), { status: 200 });
    };
    const result = await generateMinimaxVideo(
      { prompt: "A cinematic donghua sword master on a cliff.", durationSeconds: 5, resolution: "1080p", aspectRatio: "16:9", imageUrl: "data:image/png;base64,AAAA" },
      fetcher as typeof fetch,
      { apiKey: "test-key", pollIntervalMs: 1, timeoutMs: 5000 },
    );
    expect(result.providerJobId).toBe("mm-1");
    expect(result.modelId).toBe("MiniMax-H3");
    expect(Array.from(result.bytes)).toEqual([7, 8, 9]);
    expect(calls.map((call) => call.url)).toEqual([
      "https://api.minimax.io/v2/video_generation",
      "https://api.minimax.io/v2/query/video_generation/mm-1",
      "https://api.minimax.io/v2/query/video_generation/mm-1",
      "https://cdn.example/mm.mp4",
    ]);
    expect(calls[0]?.init?.headers).toEqual(expect.objectContaining({ Authorization: "Bearer test-key" }));
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      model: "MiniMax-H3",
      content: [
        { type: "text", text: "A cinematic donghua sword master on a cliff." },
        { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" }, role: "first_frame" },
      ],
      resolution: "2K",
      duration: 5,
      ratio: "adaptive",
      generate_audio: false,
    });
  });

  it("maps MiniMax balance and auth failures to actionable errors", async () => {
    const balanceFetch = async () => new Response(JSON.stringify({ error: { code: "1008", message: "insufficient balance" } }), { status: 402 });
    await expect(generateMinimaxVideo(request, balanceFetch as typeof fetch, { apiKey: "test-key", pollIntervalMs: 1, timeoutMs: 100 }))
      .rejects.toThrow(/pay-as-you-go balance.*insufficient balance \(1008\)/i);

    const authFetch = async () => new Response(JSON.stringify({ error: { message: "invalid api key" } }), { status: 401 });
    await expect(generateMinimaxVideo(request, authFetch as typeof fetch, { apiKey: "test-key", pollIntervalMs: 1, timeoutMs: 100 }))
      .rejects.toThrow(/authentication failed \(HTTP 401\)/i);

    const planFetch = async () => new Response(JSON.stringify({
      type: "error",
      error: {
        type: "insufficient_balance_error",
        message: "The current Token Plan tier does not support this model. Please upgrade your plan to use it. (2068)",
        http_code: "402",
      },
    }), { status: 402 });
    const planError = await generateMinimaxVideo(request, planFetch as typeof fetch, { apiKey: "test-key", pollIntervalMs: 1, timeoutMs: 100 })
      .then(() => null)
      .catch((error: unknown) => error instanceof Error ? error.message : String(error));
    expect(planError).toMatch(/not included in this MiniMax plan\/key/i);
    expect(planError).toMatch(/Explore or higher/i);
    expect(planError).not.toMatch(/requires pay-as-you-go balance/i);
  });

  it("submits, polls, and downloads a Luma result", async () => {
    process.env.LUMA_AGENTS_API_KEY = "test-key";
    const calls: string[] = [];
    const fetcher = async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (calls.length === 1) return new Response(JSON.stringify({ id: "luma-1", model: "ray-3.2" }), { status: 201 });
      if (calls.length === 2) return new Response(JSON.stringify({ state: "completed", output: [{ url: "https://cdn.example/video.mp4" }] }), { status: 200 });
      return new Response(new Uint8Array([4, 5, 6]), { status: 200 });
    };
    const promise = generateLumaVideo(request, fetcher as typeof fetch);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await promise).providerJobId).toBe("luma-1");
    expect(calls).toHaveLength(3);
  });

  it("locks the Wan Flash endpoint and the 720p silent 5-second request body", () => {
    vi.stubEnv("FAL_IMAGE_TO_VIDEO_MODEL_ID", "kling/v4/image-to-video");
    expect(getFalImageToVideoModelId()).toBe("wan/v2.6/image-to-video/flash");
    const body = buildFalVideoRequest({
      modelId: "wan/v2.6/image-to-video/flash",
      request: { prompt: "A character runs.", durationSeconds: 10, resolution: "1080p", aspectRatio: "16:9", imageUrl: "data:image/jpeg;base64,abc" },
      imageUrl: "data:image/jpeg;base64,abc",
    });
    expect(body).toEqual(expect.objectContaining({
      resolution: "720p",
      duration: "5",
      generate_audio: false,
      enable_prompt_expansion: false,
      multi_shots: false,
    }));
    expect(body).not.toHaveProperty("audio_url");
  });
});
