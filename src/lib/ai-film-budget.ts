export const AI_FILM_VIDEO_PROVIDER_OPTIONS = [
  "MINIMAX",
  "FAL",
  "OPENROUTER",
  "GEMINI",
  "RUNWAY",
  "LUMA",
  "BYTEPLUS",
  "COMFYUI",
  "MINIMAX_M4",
] as const;

export type AiFilmVideoProvider = (typeof AI_FILM_VIDEO_PROVIDER_OPTIONS)[number];

export type AiFilmBudgetProjectLike = {
  budgetUsd?: unknown;
  episodeBudgetUsd?: unknown;
  maxTakesPerShot?: number | null;
  maxJobAttempts?: number | null;
  allowedVideoProviders?: string[] | null;
  budgetAlertPct?: number | null;
};

export type AiFilmBudgetEpisodeLike = {
  id?: string;
  episodeNumber?: number | null;
  budgetUsd?: unknown;
  maxTakesPerShot?: number | null;
  maxJobAttempts?: number | null;
  allowedVideoProviders?: string[] | null;
  budgetAlertPct?: number | null;
};

export type AiFilmBudgetJobLike = {
  id?: string;
  task?: string | null;
  status?: string | null;
  episodeId?: string | null;
  provider?: string | null;
  modelId?: string | null;
  estimatedCostUsd?: unknown;
  actualCostUsd?: unknown;
};

export type ResolvedAiFilmBudgetControls = {
  projectBudgetUsd: number | null;
  episodeBudgetUsd: number | null;
  maxTakesPerShot: number;
  maxJobAttempts: number;
  allowedVideoProviders: string[];
  alertThresholdPct: number;
};

function roundUsd(value: number) {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
}

export function optionalUsd(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? roundUsd(parsed) : null;
}

export function normalizeAiFilmProviderList(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const provider = entry.trim().toUpperCase();
    if (provider) seen.add(provider);
  }
  return [...seen];
}

export function resolveAiFilmBudgetControls(input: {
  project?: AiFilmBudgetProjectLike | null;
  episode?: AiFilmBudgetEpisodeLike | null;
  env?: Record<string, string | undefined>;
}): ResolvedAiFilmBudgetControls {
  const env = input.env ?? process.env;
  const project = input.project ?? null;
  const episode = input.episode ?? null;
  const envMaxTakes = toPositiveInt(env.AI_FILM_MAX_TAKES_PER_SHOT ?? env.AI_FILM_MAX_SHOT_RETRIES, 5);
  const envMaxAttempts = toPositiveInt(env.AI_FILM_MAX_JOB_ATTEMPTS, 3);
  const envAlertPct = Math.min(100, Math.max(1, toPositiveInt(env.AI_FILM_BUDGET_ALERT_PCT, 80)));

  const episodeMaxTakes = toPositiveInt(episode?.maxTakesPerShot, 0);
  const projectMaxTakes = toPositiveInt(project?.maxTakesPerShot, 0);
  const episodeMaxAttempts = toPositiveInt(episode?.maxJobAttempts, 0);
  const projectMaxAttempts = toPositiveInt(project?.maxJobAttempts, 0);

  const episodeProviders = normalizeAiFilmProviderList(episode?.allowedVideoProviders);
  const projectProviders = normalizeAiFilmProviderList(project?.allowedVideoProviders);
  const envProviders = normalizeAiFilmProviderList(env.AI_FILM_ALLOWED_VIDEO_PROVIDERS);

  const alertPct = Math.min(
    100,
    Math.max(
      1,
      toPositiveInt(
        episode?.budgetAlertPct ?? project?.budgetAlertPct ?? envAlertPct,
        envAlertPct,
      ),
    ),
  );

  return {
    projectBudgetUsd: optionalUsd(project?.budgetUsd),
    episodeBudgetUsd: optionalUsd(episode?.budgetUsd) ?? optionalUsd(project?.episodeBudgetUsd),
    maxTakesPerShot: episodeMaxTakes || projectMaxTakes || envMaxTakes,
    maxJobAttempts: episodeMaxAttempts || projectMaxAttempts || envMaxAttempts,
    allowedVideoProviders: episodeProviders.length > 0 ? episodeProviders : projectProviders.length > 0 ? projectProviders : envProviders,
    alertThresholdPct: alertPct,
  };
}

const PROVIDER_COST_PER_SECOND_USD: Record<string, number> = {
  MINIMAX: 0.13,
  FAL: 0.09,
  OPENROUTER: 0.06,
  GEMINI: 0.08,
  RUNWAY: 0.12,
  LUMA: 0.1,
  BYTEPLUS: 0.05,
  COMFYUI: 0.01,
  MINIMAX_M4: 0.02,
};

// Published OpenRouter video per-second rates (USD) at the shot master's
// default 1080p/no-audio target. Unknown/custom models fall back to the
// conservative provider default above.
const OPENROUTER_MODEL_COST_PER_SECOND_USD: Record<string, number> = {
  "google/veo-3.1-lite": 0.05,
  "google/veo-3.1-fast": 0.1,
  "google/veo-3.1": 0.2,
  "x-ai/grok-imagine-video-1.5-lite": 0.14,
  "x-ai/grok-imagine-video-1.5": 0.25,
  "x-ai/grok-imagine-video": 0.07,
  "minimax/hailuo-3": 0.13,
  "minimax/hailuo-3-max": 0.08,
  "alibaba/wan-3.0": 0.2,
  "alibaba/wan-3.0-prime": 0.28,
  "bytedance/seedance-2.5": 0.05,
  "bytedance/seedance-2.0": 0.05,
  "google/gemini-omni-1.2-flash": 0.1,
};

function aiFilmProviderRatePerSecond(provider: string, env: Record<string, string | undefined>) {
  if (provider === "OPENROUTER") {
    const modelId = env.OPENROUTER_VIDEO_MODEL_ID?.trim();
    if (modelId && OPENROUTER_MODEL_COST_PER_SECOND_USD[modelId] !== undefined) return OPENROUTER_MODEL_COST_PER_SECOND_USD[modelId]!;
  }
  return PROVIDER_COST_PER_SECOND_USD[provider] ?? 0.08;
}

export function estimateAiFilmShotCostUsd(
  provider: string | null | undefined,
  durationSeconds: number,
  env: Record<string, string | undefined> = process.env,
): number {
  const override = Number(env.AI_FILM_SHOT_COST_PER_SECOND_USD);
  const normalizedProvider = String(provider ?? "").trim().toUpperCase();
  const rate = Number.isFinite(override) && override >= 0
    ? override
    : aiFilmProviderRatePerSecond(normalizedProvider, env);
  const seconds = Number.isFinite(Number(durationSeconds)) ? Math.max(0, Number(durationSeconds)) : 0;
  return roundUsd(rate * seconds);
}

export function isAiFilmProviderAllowed(
  controls: Pick<ResolvedAiFilmBudgetControls, "allowedVideoProviders">,
  provider: string | null | undefined,
): boolean {
  const normalized = String(provider ?? "").trim().toUpperCase();
  if (!normalized) return true;
  return controls.allowedVideoProviders.length === 0 || controls.allowedVideoProviders.includes(normalized);
}

export function aiFilmProviderPolicyError(
  controls: Pick<ResolvedAiFilmBudgetControls, "allowedVideoProviders">,
  provider: string | null | undefined,
): string | null {
  if (isAiFilmProviderAllowed(controls, provider)) return null;
  const normalized = String(provider ?? "").trim().toUpperCase();
  return `Provider ${normalized} is not allowed for this film project/episode. Allowed video providers: ${controls.allowedVideoProviders.join(", ")}.`;
}

function jobCostUsd(job: AiFilmBudgetJobLike): number {
  const actual = optionalUsd(job.actualCostUsd);
  if (actual !== null && actual > 0) return actual;
  return optionalUsd(job.estimatedCostUsd) ?? 0;
}

export function computeAiFilmSpend(
  jobs: AiFilmBudgetJobLike[],
  options: { excludeJobId?: string } = {},
) {
  let spentUsd = 0;
  let reservedUsd = 0;
  const byEpisodeUsd: Record<string, number> = {};
  for (const job of jobs) {
    if (options.excludeJobId && job.id === options.excludeJobId) continue;
    const status = String(job.status ?? "").toUpperCase();
    if (status === "FAILED" || status === "CANCELLED") continue;
    const cost = jobCostUsd(job);
    if (cost <= 0) continue;
    const bucket = job.episodeId ?? "__project__";
    if (status === "QUEUED" || status === "PROCESSING") reservedUsd += cost;
    else spentUsd += cost;
    byEpisodeUsd[bucket] = roundUsd((byEpisodeUsd[bucket] ?? 0) + cost);
  }
  return {
    spentUsd: roundUsd(spentUsd),
    reservedUsd: roundUsd(reservedUsd),
    committedUsd: roundUsd(spentUsd + reservedUsd),
    byEpisodeUsd,
  };
}

type BudgetCapState = {
  capUsd: number | null;
  committedUsd: number;
  percent: number | null;
  status: "OK" | "WARNING" | "EXCEEDED";
};

function evaluateCap(committedUsd: number, capUsd: number | null, alertThresholdPct: number): BudgetCapState {
  const committed = roundUsd(committedUsd);
  if (capUsd === null) {
    return { capUsd: null, committedUsd: committed, percent: null, status: "OK" };
  }
  const percent = capUsd > 0 ? Math.round((committed / capUsd) * 1000) / 10 : committed > 0 ? 100 : 0;
  if (committed > capUsd + 1e-9) return { capUsd, committedUsd: committed, percent, status: "EXCEEDED" };
  if (percent >= alertThresholdPct) return { capUsd, committedUsd: committed, percent, status: "WARNING" };
  return { capUsd, committedUsd: committed, percent, status: "OK" };
}

export function evaluateAiFilmBudget(input: {
  project?: AiFilmBudgetProjectLike | null;
  episode?: AiFilmBudgetEpisodeLike | null;
  jobs: AiFilmBudgetJobLike[];
  additionalEstimatedUsd?: number;
  excludeJobId?: string;
  env?: Record<string, string | undefined>;
}) {
  const controls = resolveAiFilmBudgetControls({
    project: input.project,
    episode: input.episode,
    env: input.env,
  });
  const spend = computeAiFilmSpend(input.jobs, { excludeJobId: input.excludeJobId });
  const additional = Math.max(0, Number(input.additionalEstimatedUsd) || 0);
  const projectCommitted = roundUsd(spend.committedUsd + additional);
  const episodeBucketKey = input.episode?.id ?? null;
  const episodeSpend = episodeBucketKey ? spend.byEpisodeUsd[episodeBucketKey] ?? 0 : 0;
  const episodeCommitted = roundUsd(episodeSpend + additional);

  const projectState = evaluateCap(projectCommitted, controls.projectBudgetUsd, controls.alertThresholdPct);
  const episodeState = evaluateCap(episodeCommitted, controls.episodeBudgetUsd, controls.alertThresholdPct);

  const blockers: string[] = [];
  const warnings: string[] = [];
  if (projectState.status === "EXCEEDED" && controls.projectBudgetUsd !== null) {
    blockers.push(`Insufficient project AI budget: $${projectCommitted.toFixed(2)} committed against a $${controls.projectBudgetUsd.toFixed(2)} cap. Raise the project budget or reduce queued work.`);
  } else if (projectState.status === "WARNING" && controls.projectBudgetUsd !== null) {
    warnings.push(`Project AI budget is at ${projectState.percent}% ($${projectCommitted.toFixed(2)} of $${controls.projectBudgetUsd.toFixed(2)}).`);
  }
  if (episodeState.status === "EXCEEDED" && controls.episodeBudgetUsd !== null) {
    blockers.push(`Insufficient episode AI budget${input.episode?.episodeNumber ? ` for Episode ${input.episode.episodeNumber}` : ""}: $${episodeCommitted.toFixed(2)} committed against a $${controls.episodeBudgetUsd.toFixed(2)} cap.`);
  } else if (episodeState.status === "WARNING" && controls.episodeBudgetUsd !== null) {
    warnings.push(`Episode AI budget is at ${episodeState.percent}% ($${episodeCommitted.toFixed(2)} of $${controls.episodeBudgetUsd.toFixed(2)}).`);
  }

  const status: "OK" | "WARNING" | "EXCEEDED" =
    projectState.status === "EXCEEDED" || episodeState.status === "EXCEEDED"
      ? "EXCEEDED"
      : projectState.status === "WARNING" || episodeState.status === "WARNING"
        ? "WARNING"
        : "OK";

  return {
    controls,
    spend,
    project: projectState,
    episode: episodeState,
    status,
    allowed: blockers.length === 0,
    blockers,
    warnings,
  };
}

export function isAiFilmBudgetErrorMessage(message: unknown): boolean {
  const text = message instanceof Error ? message.message : String(message ?? "");
  return /Insufficient (project|episode) AI budget|budget guard|max takes per shot|is not allowed for this film project|not an allowed video provider/i.test(text);
}
