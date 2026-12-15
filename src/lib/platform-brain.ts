import { selectAiFilmProvider, type AiFilmProviderTask } from "@/lib/ai-film-quality";

export type PlatformStudio = "VIDEO_EDITOR" | "AI_FILM" | "IMAGE_STUDIO";
export type PlatformBrainTask = "EDIT" | AiFilmProviderTask | "GENERATE_IMAGE";

type Environment = Record<string, string | undefined>;

export type PlatformBrainDecision = {
  version: 1;
  studio: PlatformStudio;
  task: PlatformBrainTask;
  plannerProvider: "OPENROUTER" | "GEMINI" | "NONE";
  mediaProvider: string | null;
  freeFirst: boolean;
  preserveSourceDuration: boolean;
  requiresHumanApproval: boolean;
  requiredChecks: string[];
  providerRoute?: ReturnType<typeof selectAiFilmProvider>;
};

function configured(value: string | undefined) {
  return Boolean(value?.trim() && !/^replace[-_]?me$/i.test(value.trim()));
}

function isShortFormPrompt(prompt: string) {
  return /short[- ]form|reel|shorts|story|tiktok|teaser|trailer|highlight|montage|condense|summarize|shorten|trim/i.test(prompt);
}

export function decidePlatformBrain(input: { studio: PlatformStudio; task: PlatformBrainTask; prompt?: string; env?: Environment; socialShortForm?: boolean }): PlatformBrainDecision {
  const env = input.env ?? process.env;
  const prompt = input.prompt ?? "";
  const freeFirst = env.OPENROUTER_FREE_FIRST?.trim().toLowerCase() !== "false";
  const openRouter = configured(env.OPENROUTER_API_KEY);
  const gemini = configured(env.GEMINI_API_KEY);
  const plannerProvider = openRouter ? "OPENROUTER" : gemini ? "GEMINI" : "NONE";
  const preserveSourceDuration = input.studio === "VIDEO_EDITOR"
    ? !input.socialShortForm && !isShortFormPrompt(prompt) && env.VIDEO_EDITOR_PRESERVE_SOURCE_DURATION?.trim().toLowerCase() !== "false"
    : false;
  const requiredChecks = input.studio === "AI_FILM"
    ? ["story approval", "canonical character and location continuity", "reference assets", "voice consent and lip-sync", "provider capability", "final QC"]
    : input.studio === "IMAGE_STUDIO"
      ? ["prompt policy", "source-reference validation", "provider capability", "output asset validation"]
      : ["source ownership", "duration policy", "transcript and visual context", "plan schema validation", "storage capacity", "render QC"];
  const decision: PlatformBrainDecision = {
    version: 1,
    studio: input.studio,
    task: input.task,
    plannerProvider,
    mediaProvider: input.studio === "IMAGE_STUDIO" ? (openRouter ? "OPENROUTER" : gemini ? "GEMINI" : null) : null,
    freeFirst,
    preserveSourceDuration,
    requiresHumanApproval: input.studio !== "VIDEO_EDITOR" || /consent|likeness|voice|publish|deliver|final/i.test(prompt),
    requiredChecks,
  };
  if (input.studio === "AI_FILM") {
    const providerRoute = selectAiFilmProvider(input.task as AiFilmProviderTask, env);
    decision.providerRoute = providerRoute;
    decision.mediaProvider = providerRoute.activeProvider ?? providerRoute.provider;
  }
  return decision;
}

export function platformBrainBlockers(decision: PlatformBrainDecision) {
  const blockers: string[] = [];
  if (decision.plannerProvider === "NONE") blockers.push("No configured planning provider is available.");
  if (decision.studio === "AI_FILM" && !decision.providerRoute?.adapterReady) blockers.push(decision.providerRoute?.reason ?? "No executable AI-film provider is available.");
  return blockers;
}
