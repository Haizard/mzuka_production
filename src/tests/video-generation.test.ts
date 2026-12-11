import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildGeminiVideoRequest,
  downloadGeminiGeneratedVideo,
  parseGeminiVideoInteraction,
  waitForGeminiVideoFile,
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

  it("builds a source-conditioned Omni video edit request", () => {
    const request = buildGeminiVideoRequest({
      prompt: "Replace the background with a softly lit garden while keeping the couple unchanged.",
      durationSeconds: 6,
      aspectRatio: "16:9",
      resolution: "720p",
    }, "gemini-omni-1.2-flash", "https://generativelanguage.googleapis.com/v1beta/files/source-video");
    expect(request.input).toEqual([
      { type: "video", uri: "https://generativelanguage.googleapis.com/v1beta/files/source-video" },
      { type: "text", text: "Replace the background with a softly lit garden while keeping the couple unchanged." },
    ]);
    expect(request.generation_config.video_config.task).toBe("edit");
    expect(request.response_format.duration).toBe("6s");
  });

  it("builds a reference-conditioned request for character continuity", () => {
    const request = buildGeminiVideoRequest({
      prompt: "The same character crosses a rainy street, keeping their face and coat consistent.",
      durationSeconds: 8,
      aspectRatio: "16:9",
      resolution: "720p",
    }, "gemini-omni-1.2-flash", undefined, [{
      name: "files/ref-1",
      uri: "https://generativelanguage.googleapis.com/v1beta/files/ref-1",
      mimeType: "image/jpeg",
      state: "ACTIVE",
    }]);
    expect(request.input).toEqual([
      { type: "image", uri: "https://generativelanguage.googleapis.com/v1beta/files/ref-1", mime_type: "image/jpeg" },
      { type: "text", text: "The same character crosses a rainy street, keeping their face and coat consistent." },
    ]);
    expect(request.generation_config.video_config.task).toBe("reference_to_video");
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

  it("waits for an uploaded source to become active and checks job state between polls", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      file: {
        name: "files/source-123",
        uri: "https://generativelanguage.googleapis.com/v1beta/files/source-123",
        mimeType: "video/mp4",
        state: "ACTIVE",
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const onPoll = vi.fn(async () => {});
    const active = await waitForGeminiVideoFile({
      name: "files/source-123",
      uri: "https://generativelanguage.googleapis.com/v1beta/files/source-123",
      mimeType: "video/mp4",
      state: "PROCESSING",
    }, fetchMock as unknown as typeof fetch, onPoll, 0);
    expect(active.state).toBe("ACTIVE");
    expect(onPoll).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
