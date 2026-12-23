"use client";

import { useState } from "react";
import { updateAiFilmBudgetControlsAction } from "./actions";
import { AI_FILM_VIDEO_PROVIDER_OPTIONS } from "@/lib/ai-film-budget";

type CapSummary = {
  capUsd: number | null;
  committedUsd: number;
  percent: number | null;
  status: string;
};

type BudgetSummary = {
  status: string;
  allowed: boolean;
  blockers: string[];
  warnings: string[];
  controls: {
    projectBudgetUsd: number | null;
    episodeBudgetUsd: number | null;
    maxTakesPerShot: number;
    maxJobAttempts: number;
    allowedVideoProviders: string[];
    alertThresholdPct: number;
  };
  spend: { spentUsd: number; reservedUsd: number; committedUsd: number; byEpisodeUsd: Record<string, number> };
  project: CapSummary;
  episode: CapSummary;
};

type EpisodeBudgetRow = {
  id: string;
  episodeNumber: number;
  title: string;
  budgetUsd: number | null;
  maxTakesPerShot: number | null;
  maxJobAttempts: number | null;
  allowedVideoProviders: string[];
  budgetAlertPct: number | null;
  budget: BudgetSummary;
};

type EpisodeOverrideDraft = {
  budgetUsd: string;
  maxTakesPerShot: string;
  maxJobAttempts: string;
  budgetAlertPct: string;
  providers: string[];
};

type Props = {
  projectId: string;
  budgetUsd: number | null;
  episodeBudgetUsd: number | null;
  maxTakesPerShot: number | null;
  maxJobAttempts: number | null;
  allowedVideoProviders: string[];
  budgetAlertPct: number;
  budget: BudgetSummary;
  episodes: EpisodeBudgetRow[];
  disabled?: boolean;
  onSaved: () => void | Promise<void>;
};

function nullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function nullableInt(value: string): number | null {
  const parsed = nullableNumber(value);
  return parsed === null ? null : Math.round(parsed);
}

function usd(value: number | null | undefined) {
  return value === null || value === undefined ? "no cap" : `$${Number(value).toFixed(2)}`;
}

function statusClass(status: string) {
  if (status === "EXCEEDED") return "border-red-800/70 bg-red-950/20 text-red-200";
  if (status === "WARNING") return "border-amber-800/70 bg-amber-950/20 text-amber-200";
  return "border-emerald-900/60 bg-emerald-950/15 text-emerald-200";
}

function ProviderChecks({ selected, disabled, onToggle }: { selected: string[]; disabled: boolean; onToggle: (provider: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {AI_FILM_VIDEO_PROVIDER_OPTIONS.map((provider) => (
        <label key={provider} className="inline-flex items-center gap-1.5 rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-300">
          <input type="checkbox" checked={selected.includes(provider)} disabled={disabled} onChange={() => onToggle(provider)} className="accent-amber-400" />
          {provider}
        </label>
      ))}
    </div>
  );
}

function SummaryRow({ label, summary, details }: { label: string; summary: CapSummary; details: string }) {
  return (
    <div className={`rounded-lg border p-3 text-[11px] ${statusClass(summary.status)}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span>{summary.status}{summary.percent !== null ? ` · ${summary.percent}%` : ""}</span>
      </div>
      <p className="mt-1 opacity-85">{usd(summary.committedUsd)} committed / {usd(summary.capUsd)} · {details}</p>
    </div>
  );
}

export function FilmBudgetControlsPanel(props: Props) {
  const [budgetUsd, setBudgetUsd] = useState(props.budgetUsd?.toString() ?? "");
  const [episodeBudgetUsd, setEpisodeBudgetUsd] = useState(props.episodeBudgetUsd?.toString() ?? "");
  const [maxTakesPerShot, setMaxTakesPerShot] = useState(props.maxTakesPerShot?.toString() ?? "");
  const [maxJobAttempts, setMaxJobAttempts] = useState(props.maxJobAttempts?.toString() ?? "");
  const [budgetAlertPct, setBudgetAlertPct] = useState(String(props.budgetAlertPct ?? 80));
  const [providers, setProviders] = useState<string[]>(props.allowedVideoProviders ?? []);
  const [overrides, setOverrides] = useState<Record<string, EpisodeOverrideDraft>>(() => Object.fromEntries(props.episodes.map((episode) => [
    episode.id,
    {
      budgetUsd: episode.budgetUsd?.toString() ?? "",
      maxTakesPerShot: episode.maxTakesPerShot?.toString() ?? "",
      maxJobAttempts: episode.maxJobAttempts?.toString() ?? "",
      budgetAlertPct: episode.budgetAlertPct?.toString() ?? "",
      providers: episode.allowedVideoProviders ?? [],
    },
  ])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const disabled = Boolean(props.disabled) || saving;

  const toggle = (list: string[], provider: string) => list.includes(provider) ? list.filter((item) => item !== provider) : [...list, provider];
  const updateOverride = (episodeId: string, patch: Partial<EpisodeOverrideDraft>) => {
    setOverrides((current) => ({ ...current, [episodeId]: { ...current[episodeId]!, ...patch } }));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const parsedAlert = nullableInt(budgetAlertPct);
      const result = await updateAiFilmBudgetControlsAction({
        projectId: props.projectId,
        budgetUsd: nullableNumber(budgetUsd),
        episodeBudgetUsd: nullableNumber(episodeBudgetUsd),
        maxTakesPerShot: nullableInt(maxTakesPerShot),
        maxJobAttempts: nullableInt(maxJobAttempts),
        allowedVideoProviders: providers,
        budgetAlertPct: parsedAlert === null ? 80 : parsedAlert,
        episodeOverrides: props.episodes.map((episode) => {
          const draft = overrides[episode.id];
          return {
            episodeId: episode.id,
            budgetUsd: nullableNumber(draft?.budgetUsd ?? ""),
            maxTakesPerShot: nullableInt(draft?.maxTakesPerShot ?? ""),
            maxJobAttempts: nullableInt(draft?.maxJobAttempts ?? ""),
            budgetAlertPct: nullableInt(draft?.budgetAlertPct ?? ""),
            allowedVideoProviders: draft?.providers ?? [],
          };
        }),
      });
      if (!result.success) {
        setError(result.error ?? "Budget controls could not be saved.");
        return;
      }
      setNotice("AI film budget controls saved.");
      await props.onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Budget controls could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4 rounded-xl border border-amber-900/60 bg-amber-950/10 p-5">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">Cost controls</p>
        <h2 className="mt-1 text-lg font-semibold text-white">Production budget controls</h2>
        <p className="mt-1 text-xs text-zinc-400">Set project and per-episode spend caps, take/attempt limits, and allowed video providers. Caps are enforced before and during worker generation. Blank overrides inherit the project or environment default.</p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <SummaryRow
          label="Project budget"
          summary={props.budget.project}
          details={`spent ${usd(props.budget.spend.spentUsd)}, reserved ${usd(props.budget.spend.reservedUsd)} · ${props.budget.controls.maxTakesPerShot} takes/shot · ${props.budget.controls.maxJobAttempts} attempts/job`}
        />
        <SummaryRow
          label="Episode budget (default)"
          summary={props.budget.episode}
          details={`alert threshold ${props.budget.controls.alertThresholdPct}%`}
        />
      </div>
      {(props.budget.blockers.length > 0 || props.budget.warnings.length > 0) && (
        <ul className="space-y-1 text-[11px]">
          {props.budget.blockers.map((blocker) => <li key={blocker} className="rounded border border-red-800/70 bg-red-950/20 p-2 text-red-200">{blocker}</li>)}
          {props.budget.warnings.map((warning) => <li key={warning} className="rounded border border-amber-800/70 bg-amber-950/20 p-2 text-amber-200">{warning}</li>)}
        </ul>
      )}

      <div className="grid gap-3 rounded-lg border border-zinc-800 bg-black/20 p-3 md:grid-cols-3">
        <label className="text-[11px] text-zinc-400">Total project cap (USD)
          <input type="number" min={0} step="0.01" value={budgetUsd} onChange={(event) => setBudgetUsd(event.target.value)} placeholder="No cap" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" />
        </label>
        <label className="text-[11px] text-zinc-400">Default cap per episode (USD)
          <input type="number" min={0} step="0.01" value={episodeBudgetUsd} onChange={(event) => setEpisodeBudgetUsd(event.target.value)} placeholder="No cap" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" />
        </label>
        <label className="text-[11px] text-zinc-400">Alert threshold (%)
          <input type="number" min={1} max={100} step={1} value={budgetAlertPct} onChange={(event) => setBudgetAlertPct(event.target.value)} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" />
        </label>
        <label className="text-[11px] text-zinc-400">Max takes per shot
          <input type="number" min={1} max={20} step={1} value={maxTakesPerShot} onChange={(event) => setMaxTakesPerShot(event.target.value)} placeholder="Env default" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" />
        </label>
        <label className="text-[11px] text-zinc-400">Max attempts per job
          <input type="number" min={1} max={10} step={1} value={maxJobAttempts} onChange={(event) => setMaxJobAttempts(event.target.value)} placeholder="Env default (3)" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white" />
        </label>
        <div className="text-[11px] text-zinc-400 md:col-span-3">
          <p>Allowed video providers <span className="text-zinc-600">(none selected = all configured providers)</span></p>
          <div className="mt-1.5"><ProviderChecks selected={providers} disabled={disabled} onToggle={(provider) => setProviders((current) => toggle(current, provider))} /></div>
        </div>
      </div>

      {props.episodes.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Episode overrides</h3>
          {props.episodes.map((episode) => {
            const draft = overrides[episode.id] ?? { budgetUsd: "", maxTakesPerShot: "", maxJobAttempts: "", budgetAlertPct: "", providers: [] };
            return (
              <div key={episode.id} className="space-y-2 rounded-lg border border-zinc-800 bg-black/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-200">Episode {episode.episodeNumber} · {episode.title}</p>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] ${statusClass(episode.budget.status)}`}>{episode.budget.status}{episode.budget.episode.percent !== null ? ` · ${episode.budget.episode.percent}%` : ""}</span>
                </div>
                <p className="text-[10px] text-zinc-500">
                  Effective: {usd(episode.budget.controls.episodeBudgetUsd)} cap · {usd(episode.budget.spend.byEpisodeUsd?.[episode.id])} committed · {episode.budget.controls.maxTakesPerShot} takes/shot · {episode.budget.controls.maxJobAttempts} attempts/job · providers {episode.budget.controls.allowedVideoProviders.join(", ") || "all"}
                </p>
                <div className="grid gap-2 sm:grid-cols-4">
                  <label className="text-[10px] text-zinc-500">Episode cap (USD)
                    <input type="number" min={0} step="0.01" value={draft.budgetUsd} onChange={(event) => updateOverride(episode.id, { budgetUsd: event.target.value })} placeholder="Inherit" disabled={disabled} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white" />
                  </label>
                  <label className="text-[10px] text-zinc-500">Max takes/shot
                    <input type="number" min={1} max={20} step={1} value={draft.maxTakesPerShot} onChange={(event) => updateOverride(episode.id, { maxTakesPerShot: event.target.value })} placeholder="Inherit" disabled={disabled} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white" />
                  </label>
                  <label className="text-[10px] text-zinc-500">Max attempts/job
                    <input type="number" min={1} max={10} step={1} value={draft.maxJobAttempts} onChange={(event) => updateOverride(episode.id, { maxJobAttempts: event.target.value })} placeholder="Inherit" disabled={disabled} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white" />
                  </label>
                  <label className="text-[10px] text-zinc-500">Alert %
                    <input type="number" min={1} max={100} step={1} value={draft.budgetAlertPct} onChange={(event) => updateOverride(episode.id, { budgetAlertPct: event.target.value })} placeholder="Inherit" disabled={disabled} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white" />
                  </label>
                </div>
                <div>
                  <p className="text-[10px] text-zinc-500">Episode provider allowlist <span className="text-zinc-600">(none = inherit)</span></p>
                  <div className="mt-1"><ProviderChecks selected={draft.providers} disabled={disabled} onToggle={(provider) => updateOverride(episode.id, { providers: toggle(draft.providers, provider) })} /></div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && <p role="alert" className="rounded border border-red-800 bg-red-950/30 p-2 text-xs text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded border border-emerald-800 bg-emerald-950/30 p-2 text-xs text-emerald-200">{notice}</p>}
      <button type="button" disabled={disabled} onClick={() => void save()} className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-black disabled:opacity-40">
        {saving ? "Saving budget controls…" : "Save budget controls"}
      </button>
    </section>
  );
}
