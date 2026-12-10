import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildGeminiVideoRequest,
  downloadGeminiGeneratedVideo,
  parseGeminiVideoInteraction,
} from "@/lib/video-generation";

afterEach(() => vi.unstubAllEnvs());

describe("Gemini video generation integration", () => {
  it("builds an asynchronous Omni text-to-video request with explicit output settings", () => {
    expect(buildGeminiVideoRequest({
      prompt: "A slow cinematic push-in across a lake at dawn.",
      durationSeconds: 8,
      aspectRatio: "9:16",
      resolution: "720p",
    })).toEqual({
      model: "gemini-omni-1.2-flash",
      input: "A slow cinematic push-in across a lake at dawn.",
      generation_config: { video_config: { task: "text_to_video" } },
      response_format: { type: "video", duration: "8s", resolution: "720p", aspect_ratio: "9:16" },
      background: true,
      store: true,
    });
  });

  it("extracts an MP4 returned by a completed interaction", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const interaction = parseGeminiVideoInteraction({
      id: "interaction-1",
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: Buffer.from("fake-mp4").toString("base64") }] }],
    });
    await expect(downloadGeminiGeneratedVideo(interaction)).resolves.toEqual(Buffer.from("fake-mp4"));
  });

  it("rejects generated file URLs outside the Gemini file endpoint", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const interaction = parseGeminiVideoInteraction({
      id: "interaction-2",
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", uri: "https://example.com/video.mp4" }] }],
    });
    await expect(downloadGeminiGeneratedVideo(interaction)).rejects.toThrow(/unsupported generated video location/);
  });
});
