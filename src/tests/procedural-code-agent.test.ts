import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateProceduralCodeDraft } from "@/lib/procedural-code-agent";
import { generateMinimaxM4Text, getMinimaxFilmTextModel } from "@/lib/minimax-m4";

vi.mock("@/lib/minimax-m4", () => ({
  generateMinimaxM4Text: vi.fn(),
  getMinimaxFilmTextModel: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getMinimaxFilmTextModel).mockReturnValue("MiniMax-M4");
  vi.mocked(generateMinimaxM4Text).mockResolvedValue({
    text: '{"name":"scene"}',
    model: "MiniMax-M4",
    usage: { input_tokens: 4, output_tokens: 5 },
  });
});

describe("procedural code agent", () => {
  it("uses low reasoning effort to reserve tokens for the scene bundle", async () => {
    const result = await generateProceduralCodeDraft({
      system: "Return a scene bundle.",
      prompt: "Create a short scene.",
      maxTokens: 32_768,
    });

    expect(result.text).toBe('{"name":"scene"}');
    expect(generateMinimaxM4Text).toHaveBeenCalledWith({
      system: "Return a scene bundle.",
      prompt: "Create a short scene.",
      maxTokens: 32_768,
      effort: "low",
      model: "MiniMax-M4",
    });
  });
});
