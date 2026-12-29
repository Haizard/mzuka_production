import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatCompletion, generatePlannerTextWithFallback, isTextPlannerConfigured } from "@/lib/ai-client";
import { generateMinimaxM4Text, isMinimaxM4Configured } from "@/lib/minimax-m4";
import { generateOpenRouterText, isOpenRouterConfigured } from "@/lib/openrouter";

vi.mock("@/lib/minimax-m4", () => ({
  generateMinimaxM4Text: vi.fn(),
  isMinimaxM4Configured: vi.fn(),
}));

vi.mock("@/lib/openrouter", () => ({
  generateOpenRouterText: vi.fn(),
  isOpenRouterConfigured: vi.fn(),
}));

vi.mock("@/lib/gemini-credentials", () => ({
  getGeminiApiKey: vi.fn(async () => null),
}));

const minimaxResponse = {
  text: "MiniMax response",
  model: "MiniMax-M4",
  usage: { input_tokens: 12, output_tokens: 8 },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.mocked(isMinimaxM4Configured).mockResolvedValue(true);
  vi.mocked(generateMinimaxM4Text).mockResolvedValue(minimaxResponse);
  vi.mocked(isOpenRouterConfigured).mockReturnValue(false);
  vi.mocked(generateOpenRouterText).mockResolvedValue("OpenRouter response");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("MiniMax-first text generation", () => {
  it("uses MiniMax M4 before any planner fallback", async () => {
    const result = await generatePlannerTextWithFallback("Plan a story.", "A story idea.", {
      maxTokens: 12000,
      responseMimeType: "application/json",
    });

    expect(result).toBe("MiniMax response");
    expect(generateMinimaxM4Text).toHaveBeenCalledWith(expect.objectContaining({
      system: expect.stringContaining("Return only valid JSON"),
      prompt: "A story idea.",
      maxTokens: 12000,
      effort: "medium",
    }));
    expect(generateOpenRouterText).not.toHaveBeenCalled();
  });

  it("preserves chat roles and returns MiniMax usage", async () => {
    const result = await chatCompletion({
      messages: [
        { role: "system", content: "Be helpful." },
        { role: "user", content: "First question." },
        { role: "assistant", content: "First answer." },
        { role: "user", content: "Follow-up." },
      ],
    });

    expect(result).toEqual({
      content: "MiniMax response",
      usage: { inputTokens: 12, outputTokens: 8 },
    });
    expect(generateMinimaxM4Text).toHaveBeenCalledWith(expect.objectContaining({
      system: "Be helpful.",
      messages: [
        { role: "user", content: "First question." },
        { role: "assistant", content: "First answer." },
        { role: "user", content: "Follow-up." },
      ],
    }));
  });

  it("falls back to OpenRouter when the configured MiniMax call fails", async () => {
    vi.mocked(generateMinimaxM4Text).mockRejectedValueOnce(new Error("MiniMax unavailable"));
    vi.mocked(isOpenRouterConfigured).mockReturnValue(true);

    const result = await generatePlannerTextWithFallback("System.", "Prompt.");

    expect(result).toBe("OpenRouter response");
    expect(generateMinimaxM4Text).toHaveBeenCalledOnce();
    expect(generateOpenRouterText).toHaveBeenCalledOnce();
  });

  it("does not switch providers for MiniMax-only AI Film planning", async () => {
    const result = await generatePlannerTextWithFallback("Episode planner.", "Episode details.", {
      maxTokens: 10000,
      responseMimeType: "application/json",
      model: "MiniMax-M3.1-Flash",
      effort: "low",
      minimaxOnly: true,
    });

    expect(result).toBe("MiniMax response");
    expect(generateMinimaxM4Text).toHaveBeenCalledWith(expect.objectContaining({
      model: "MiniMax-M3.1-Flash",
      effort: "low",
    }));
    expect(generateOpenRouterText).not.toHaveBeenCalled();
  });

  it("surfaces MiniMax errors without using external text fallbacks for AI Film", async () => {
    vi.mocked(generateMinimaxM4Text).mockRejectedValueOnce(new Error("MiniMax unavailable"));
    vi.mocked(isOpenRouterConfigured).mockReturnValue(true);

    await expect(generatePlannerTextWithFallback("Episode planner.", "Episode details.", {
      minimaxOnly: true,
    })).rejects.toThrow("MiniMax unavailable");
    expect(generateOpenRouterText).not.toHaveBeenCalled();
  });

  it("counts an available MiniMax key as a configured text planner", async () => {
    await expect(isTextPlannerConfigured()).resolves.toBe(true);
  });
});
