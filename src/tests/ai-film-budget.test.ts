import { describe, expect, it } from "vitest";
import {
  aiFilmProviderPolicyError,
  computeAiFilmSpend,
  estimateAiFilmShotCostUsd,
  evaluateAiFilmBudget,
  isAiFilmBudgetErrorMessage,
  isAiFilmProviderAllowed,
  normalizeAiFilmProviderList,
  resolveAiFilmBudgetControls,
} from "@/lib/ai-film-budget";

const NOW = new Date("2026-12-23T12:00:00.000Z");

describe("AI film budget controls", () => {
  it("resolves project, episode, and environment defaults in priority order", () => {
    const env = { AI_FILM_MAX_TAKES_PER_SHOT: "7", AI_FILM_MAX_JOB_ATTEMPTS: "4", AI_FILM_ALLOWED_VIDEO_PROVIDERS: "FAL,GEMINI" };
    const project = {
      budgetUsd: "120.5",
      episodeBudgetUsd: 25,
      maxTakesPerShot: 4,
      maxJobAttempts: 3,
      allowedVideoProviders: ["FAL", "OPENROUTER"],
      budgetAlertPct: 75,
    };
    const envOnly = resolveAiFilmBudgetControls({ project: null, episode: null, env });
    expect(envOnly.maxTakesPerShot).toBe(7);
    expect(envOnly.maxJobAttempts).toBe(4);
    expect(envOnly.allowedVideoProviders).toEqual(["FAL", "GEMINI"]);

    const projectControls = resolveAiFilmBudgetControls({ project, episode: null, env });
    expect(projectControls.projectBudgetUsd).toBe(120.5);
    expect(projectControls.episodeBudgetUsd).toBe(25);
    expect(projectControls.maxTakesPerShot).toBe(4);
    expect(projectControls.alertThresholdPct).toBe(75);

    const episodeControls = resolveAiFilmBudgetControls({
      project,
      episode: { id: "ep1", budgetUsd: 12, maxTakesPerShot: 2, maxJobAttempts: 2, allowedVideoProviders: ["RUNWAY"], budgetAlertPct: 60 },
      env,
    });
    expect(episodeControls.episodeBudgetUsd).toBe(12);
    expect(episodeControls.maxTakesPerShot).toBe(2);
    expect(episodeControls.maxJobAttempts).toBe(2);
    expect(episodeControls.allowedVideoProviders).toEqual(["RUNWAY"]);
    expect(episodeControls.alertThresholdPct).toBe(60);
  });

  it("normalizes provider lists and enforces the allowlist", () => {
    expect(normalizeAiFilmProviderList(" fal, FAL ,gemini,, ")).toEqual(["FAL", "GEMINI"]);
    expect(isAiFilmProviderAllowed({ allowedVideoProviders: [] }, "RUNWAY")).toBe(true);
    expect(isAiFilmProviderAllowed({ allowedVideoProviders: ["FAL"] }, "fal")).toBe(true);
    expect(isAiFilmProviderAllowed({ allowedVideoProviders: ["FAL"] }, "GEMINI")).toBe(false);
    expect(aiFilmProviderPolicyError({ allowedVideoProviders: ["FAL"] }, "GEMINI")).toContain("not allowed");
    expect(aiFilmProviderPolicyError({ allowedVideoProviders: ["FAL"] }, "FAL")).toBeNull();
  });

  it("computes spend from actual or estimated job costs and separates reserved work", () => {
    const spend = computeAiFilmSpend([
      { id: "a", episodeId: "e1", status: "COMPLETED", estimatedCostUsd: 0.5, actualCostUsd: 0.42 },
      { id: "b", episodeId: "e1", status: "QUEUED", estimatedCostUsd: 0.3 },
      { id: "c", episodeId: "e2", status: "PROCESSING", estimatedCostUsd: 0.2, actualCostUsd: null },
      { id: "d", episodeId: "e1", status: "FAILED", estimatedCostUsd: 5 },
      { id: "e", episodeId: "e2", status: "CANCELLED", estimatedCostUsd: 5 },
    ]);
    expect(spend.spentUsd).toBe(0.42);
    expect(spend.reservedUsd).toBe(0.5);
    expect(spend.committedUsd).toBe(0.92);
    expect(spend.byEpisodeUsd.e1).toBeCloseTo(0.72, 4);
    expect(spend.byEpisodeUsd.e2).toBeCloseTo(0.2, 4);

    const withoutQueued = computeAiFilmSpend([{ id: "x", episodeId: "e1", status: "COMPLETED", estimatedCostUsd: 1 }], { excludeJobId: "x" });
    expect(withoutQueued.committedUsd).toBe(0);
  });

  it("marks project and episode caps OK, WARNING, or EXCEEDED", () => {
    const project = { budgetUsd: 10, episodeBudgetUsd: 5, budgetAlertPct: 80 };
    const ok = evaluateAiFilmBudget({
      project,
      episode: { id: "e1", episodeNumber: 1 },
      jobs: [{ id: "j", episodeId: "e1", status: "COMPLETED", estimatedCostUsd: 2 }],
    });
    expect(ok.status).toBe("OK");
    expect(ok.allowed).toBe(true);

    const projectWarning = evaluateAiFilmBudget({
      project,
      jobs: [{ id: "j", episodeId: "e1", status: "COMPLETED", estimatedCostUsd: 8.5 }],
    });
    expect(projectWarning.status).toBe("WARNING");
    expect(projectWarning.allowed).toBe(true);
    expect(projectWarning.warnings.join(" ")).toMatch(/Project AI budget is at/);

    const warning = evaluateAiFilmBudget({
      project,
      episode: { id: "e1", episodeNumber: 1 },
      jobs: [{ id: "j", episodeId: "e1", status: "COMPLETED", estimatedCostUsd: 4.1 }],
    });
    expect(warning.status).toBe("WARNING");
    expect(warning.allowed).toBe(true);
    expect(warning.warnings.join(" ")).toMatch(/Episode AI budget is at/);

    const exceeded = evaluateAiFilmBudget({
      project,
      episode: { id: "e1", episodeNumber: 1 },
      jobs: [{ id: "j", episodeId: "e1", status: "COMPLETED", estimatedCostUsd: 5 }],
      additionalEstimatedUsd: 0.2,
    });
    expect(exceeded.status).toBe("EXCEEDED");
    expect(exceeded.allowed).toBe(false);
    expect(exceeded.blockers.join(" ")).toMatch(/Insufficient episode AI budget/);
  });

  it("estimates shot cost, supports env override, and detects budget failure messages", () => {
    expect(estimateAiFilmShotCostUsd("FAL", 8)).toBeCloseTo(0.72, 4);
    expect(estimateAiFilmShotCostUsd("FAL", 8, { AI_FILM_SHOT_COST_PER_SECOND_USD: "0.5" })).toBe(4);
    expect(estimateAiFilmShotCostUsd("OPENROUTER", 8, { OPENROUTER_VIDEO_MODEL_ID: "google/veo-3.1-lite" })).toBeCloseTo(0.4, 4);
    expect(estimateAiFilmShotCostUsd("OPENROUTER", 8, { OPENROUTER_VIDEO_MODEL_ID: "unknown/custom-model" })).toBeCloseTo(0.48, 4);
    expect(isAiFilmBudgetErrorMessage("Insufficient episode AI budget for Episode 1: $6.00 committed against a $5.00 cap.")).toBe(true);
    expect(isAiFilmBudgetErrorMessage("Budget guard: max takes per shot reached (5).")).toBe(true);
    expect(isAiFilmBudgetErrorMessage("Provider GEMINI is not allowed for this film project/episode.")).toBe(true);
    expect(isAiFilmBudgetErrorMessage("HTTP 503 temporary outage")).toBe(false);
    expect(NOW.getTime()).toBeGreaterThan(0);
  });
});
