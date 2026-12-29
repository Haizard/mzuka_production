import { afterEach, describe, expect, it, vi } from "vitest";
import { generateGeminiText } from "@/lib/ai-client";

vi.mock("@/lib/gemini-credentials", () => ({
  getGeminiApiKey: vi.fn(async () => process.env.GEMINI_API_KEY?.trim() || null),
}));

describe("Gemini text generation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends text-only edit instructions and returns the model response", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-api-key");
    vi.stubEnv("GEMINI_MODEL_ID", "gemini-test");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"title":"Highlights"}' }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await generateGeminiText(
      "Return a JSON edit plan.",
      '{"editRequest":"Keep the ceremony highlights","sourceClips":[{"clipNumber":1,"durationSeconds":12}]}',
      { maxTokens: 1200, temperature: 0.2 }
    );

    expect(response).toBe('{"title":"Highlights"}');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/models/gemini-test:generateContent");
    expect(String(url)).not.toContain("test-api-key");
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-api-key");
    const body = JSON.parse(String(init?.body)) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
      generationConfig: { maxOutputTokens: number; temperature: number };
    };
    expect(body.contents[0]?.parts[0]?.text).toContain("durationSeconds");
    expect(body.contents[0]?.parts[0]?.text).not.toContain("videoBytes");
    expect(body.generationConfig).toEqual({ maxOutputTokens: 1200, temperature: 0.2 });
  });

  it("fails explicitly when the Gemini key is missing or the API rejects a request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(generateGeminiText("system", "prompt")).rejects.toThrow(/GEMINI_API_KEY/);

    vi.stubEnv("GEMINI_API_KEY", "test-api-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
    await expect(generateGeminiText("system", "prompt")).rejects.toThrow(/HTTP 403/);
  });
});
