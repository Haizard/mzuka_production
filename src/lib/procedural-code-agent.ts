import { generateMinimaxM4Text, getMinimaxFilmTextModel } from "@/lib/minimax-m4";

export type ProceduralCodeAgentInput = {
  system: string;
  prompt: string;
  maxTokens?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
};

export type ProceduralCodeAgentResponse = {
  text: string;
  provider: string;
  model: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
};

export interface ProceduralCodeAgent {
  generate(input: ProceduralCodeAgentInput): Promise<ProceduralCodeAgentResponse>;
}

const minimaxM4CodeAgent: ProceduralCodeAgent = {
  async generate(input) {
    const response = await generateMinimaxM4Text({ ...input, model: getMinimaxFilmTextModel("procedural") });
    return {
      text: response.text,
      provider: "MINIMAX_M4",
      model: response.model,
      usage: {
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
      },
    };
  },
};

export function generateProceduralCodeDraft(input: ProceduralCodeAgentInput) {
  return minimaxM4CodeAgent.generate(input);
}
