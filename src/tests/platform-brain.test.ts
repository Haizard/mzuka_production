import { describe, expect, it } from "vitest";
import { decidePlatformBrain, platformBrainBlockers } from "@/lib/platform-brain";

describe("platform brain", () => {
  it("selects OpenRouter internally and preserves normal edit duration", () => {
    const decision = decidePlatformBrain({ studio: "VIDEO_EDITOR", task: "EDIT", prompt: "Improve the audio and add captions.", env: { OPENROUTER_API_KEY: "configured", VIDEO_EDITOR_PRESERVE_SOURCE_DURATION: "true" } });
    expect(decision.plannerProvider).toBe("OPENROUTER");
    expect(decision.preserveSourceDuration).toBe(true);
    expect(platformBrainBlockers(decision)).toEqual([]);
  });

  it("allows an intentional short-form request to shorten footage", () => {
    const decision = decidePlatformBrain({ studio: "VIDEO_EDITOR", task: "EDIT", prompt: "Create a 30-second Reel highlight.", env: { OPENROUTER_API_KEY: "configured" } });
    expect(decision.preserveSourceDuration).toBe(false);
  });

  it("routes AI-film media through the executable provider adapter", () => {
    const decision = decidePlatformBrain({ studio: "AI_FILM", task: "SHOT_VIDEO", prompt: "A continuous cinematic shot.", env: { OPENROUTER_API_KEY: "configured" } });
    expect(decision.providerRoute?.activeProvider).toBe("OPENROUTER");
    expect(decision.requiresHumanApproval).toBe(true);
  });
});
