import { describe, expect, it } from "vitest";
import { isElevenLabsConfigured } from "@/lib/specialist-ai-providers";

describe("specialist provider configuration", () => {
  it("requires a real ElevenLabs key", () => {
    const previous = process.env.ELEVENLABS_API_KEY;
    process.env.ELEVENLABS_API_KEY = "replace-me";
    expect(isElevenLabsConfigured()).toBe(false);
    process.env.ELEVENLABS_API_KEY = "test-key";
    expect(isElevenLabsConfigured()).toBe(true);
    if (previous === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = previous;
  });
});
