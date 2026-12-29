import { afterEach, describe, expect, it, vi } from "vitest";
import { generateMinimaxFilmImage, getMinimaxFilmImageModel } from "@/lib/minimax-film-image";

vi.mock("@/lib/minimax-credentials", () => ({
  getMinimaxApiKey: vi.fn(async () => "test-minimax-key"),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("MiniMax H3 Film image provider", () => {
  it("creates H3 images through MiniMax without external image providers", async () => {
    const bytes = Buffer.from([1, 2, 3]);
    let request: { url: string; init?: RequestInit } | undefined;
    const fetcher: typeof fetch = async (input, init) => {
      request = { url: String(input), init: { ...init, signal: undefined } };
      return new Response(JSON.stringify({ data: [{ b64_json: bytes.toString("base64") }] }), { status: 200 });
    };

    const result = await generateMinimaxFilmImage("A cinematic village at dawn.", undefined, fetcher);

    expect(request?.url).toBe("https://api.minimax.io/v1/images/generations");
    expect(request?.init).toEqual(expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ Authorization: "Bearer test-minimax-key" }),
    }));
    expect(JSON.parse(String(request?.init?.body))).toMatchObject({
      model: "MiniMax-H3-Image",
      area: "1K",
      response_format: "b64_json",
    });
    expect(result).toEqual({ bytes, mimeType: "image/jpeg", model: "MiniMax-H3-Image" });
  });

  it("sends source edits as multipart without manually setting content type", async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    const fetcher: typeof fetch = async (input, init) => {
      request = { url: String(input), init: { ...init, signal: undefined } };
      return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from([1]).toString("base64") }] }), { status: 200 });
    };

    await generateMinimaxFilmImage("Keep the character's appearance.", {
      bytes: Buffer.from([5, 6]),
      mimeType: "image/png",
    }, fetcher);

    expect(request?.url).toBe("https://api.minimax.io/v1/images/edits");
    expect(request?.init?.headers).toEqual({ Authorization: "Bearer test-minimax-key" });
    const body = request?.init?.body as FormData;
    expect(body.get("model")).toBe("MiniMax-H3-Image");
    expect(body.get("prompt")).toBe("Keep the character's appearance.");
    expect(body.get("image[]")).toBeInstanceOf(Blob);
  });

  it("surfaces balance and quota errors without hiding them", async () => {
    const fetcher: typeof fetch = async () => new Response(JSON.stringify({
      error: { message: "insufficient balance (1008)" },
    }), { status: 402 });

    await expect(generateMinimaxFilmImage("A cinematic village.", undefined, fetcher))
      .rejects.toThrow("MiniMax H3 Image request failed (HTTP 402): insufficient balance (1008)");
  });

  it("allows an explicit image-model override", () => {
    vi.stubEnv("MINIMAX_FILM_IMAGE_MODEL_ID", '"MiniMax-H3-Image-Highspeed"');
    expect(getMinimaxFilmImageModel()).toBe("MiniMax-H3-Image-Highspeed");
  });
});
