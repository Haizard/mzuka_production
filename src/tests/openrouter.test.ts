import { describe, expect, it } from "vitest";
import { generateOpenRouterImage, generateOpenRouterSpeech, generateOpenRouterText } from "@/lib/openrouter";

describe("OpenRouter adapters", () => {
  it("parses unified chat completion text", async () => {
    process.env.OPENROUTER_API_KEY = "test-key";
    const fetcher = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ok: true }) } }] }), { status: 200 });
    await expect(generateOpenRouterText("system", "user", { responseMimeType: "application/json" }, fetcher as typeof fetch)).resolves.toContain("ok");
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
});
