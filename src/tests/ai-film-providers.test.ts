import { describe, expect, it } from "vitest";
import { generateLumaVideo, generateRunwayVideo } from "@/lib/ai-film-providers";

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
});
