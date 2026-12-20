import { describe, expect, it } from "vitest";
import { buildVideoProviderCapabilityReport, getConfiguredVideoAiProviders } from "@/lib/video-ai-capabilities";

describe("video AI capability routing", () => {
  it("detects configured specialist providers without exposing secrets", () => {
    expect(getConfiguredVideoAiProviders({ GEMINI_API_KEY: "gemini", LUMA_API_KEY: "luma", ELEVENLABS_API_KEY: "eleven" })).toEqual({
      GEMINI: true, OPENROUTER: false, RUNWAY: false, LUMA: true, ELEVENLABS: true, FAL: false,
    });
  });

  it("recommends specialist providers for operations Gemini cannot guarantee", () => {
    const report = buildVideoProviderCapabilityReport({ GEMINI_API_KEY: "gemini" });
    const objectRemoval = report.capabilities.find((item) => item.feature === "OBJECT_REMOVAL");
    const diarization = report.capabilities.find((item) => item.feature === "SPEAKER_DIARIZATION");
    expect(objectRemoval?.currentImplementation).toBe("PROVIDER_REQUIRED");
    expect(objectRemoval?.recommendedProviders).toContain("Runway Inpainting");
    expect(diarization?.recommendedProviders).toContain("ElevenLabs Scribe v3");
    expect(report.analysisCost).toBe("free");
    expect(JSON.stringify(report)).not.toContain("gemini-key-value");
  });

  it("marks Gemini configured from admin settings without env key", () => {
    const report = buildVideoProviderCapabilityReport({}, { geminiConfigured: true, geminiSource: "admin" });
    expect(report.configuredProviders.GEMINI).toBe(true);
    expect(report.providerSources?.GEMINI).toBe("admin");
    expect(report.analysisCost).toBe("free");
  });
});
