"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { ColourMatchDeltas } from "@/lib/video-edit-colour-match";

export type ColourMatchJobReport = {
  referenceClipNumber: number;
  strength: number;
  createdAt: string;
  results: Array<{
    clipNumber: number;
    deltas: ColourMatchDeltas | null;
    confidence: number;
    warnings: string[];
    applied: boolean;
  }>;
};

export function ColourMatchPanel({
  jobId,
  clipCount,
  onApply,
  onPlanUpdated,
  savedReport,
}: Readonly<{
  jobId: string;
  clipCount: number;
  onApply: (targetClipNumber: number, deltas: ColourMatchDeltas) => void;
  onPlanUpdated?: (plan: unknown) => void;
  savedReport?: ColourMatchJobReport | null;
}>) {
  const [reference, setReference] = useState(savedReport?.referenceClipNumber ?? 1);
  const [targets, setTargets] = useState<number[]>([]);
  const [strength, setStrength] = useState(savedReport?.strength ?? 1);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [report, setReport] = useState<ColourMatchJobReport | null>(savedReport ?? null);

  const toggleTarget = (n: number) => {
    setTargets((current) => current.includes(n) ? current.filter((x) => x !== n) : [...current, n]);
  };

  const run = async () => {
    if (targets.length === 0) {
      setMessage("Pick at least one target clip.");
      return;
    }
    setRunning(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/video-editor/colour-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          referenceClipNumber: reference,
          targetClipNumbers: targets,
          strength,
        }),
      });
      const payload = await response.json().catch(() => null) as {
        results?: ColourMatchJobReport["results"];
        report?: ColourMatchJobReport;
        plan?: unknown;
        error?: string;
      } | null;
      if (!response.ok) {
        setMessage(payload?.error ?? "Colour match failed.");
        return;
      }
      if (payload?.plan && onPlanUpdated) {
        onPlanUpdated(payload.plan);
      } else {
        for (const result of payload?.results ?? []) {
          if (result.applied && result.deltas) onApply(result.clipNumber, result.deltas);
        }
      }
      const appliedCount = (payload?.results ?? []).filter((r) => r.applied && r.deltas).length;
      if (payload?.report) setReport(payload.report);
      const warnings = (payload?.results ?? []).flatMap((r) => r.warnings);
      setMessage(`Applied to ${appliedCount} clip(s).${warnings.length ? " " + warnings.join(" ") : ""}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Colour match failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/40 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Colour match</h3>
      <div className="flex items-center gap-2 text-xs text-zinc-300">
        <span>Reference:</span>
        <select value={reference} onChange={(e) => setReference(Number(e.target.value))} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-white">
          {Array.from({ length: clipCount }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>Clip {n}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: clipCount }, (_, i) => i + 1).map((n) => (
          <label key={n} className="flex items-center gap-1 text-xs text-zinc-300">
            <input type="checkbox" checked={targets.includes(n)} onChange={() => toggleTarget(n)} />
            Clip {n}
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs text-zinc-300">
        <span>Strength</span>
        <input type="range" min={0} max={1} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} className="flex-1" />
        <span>{strength.toFixed(2)}</span>
      </div>
      <button
        type="button"
        onClick={() => void run()}
        disabled={running || targets.length === 0}
        className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
      >
        {running ? <LoaderCircle className="h-3 w-3 animate-spin" /> : null}
        Match cameras
      </button>
      {message && <p className="text-[10px] text-zinc-400">{message}</p>}
      {report && (
        <div className="space-y-1 rounded border border-zinc-800 bg-zinc-900/40 p-2 text-[10px] text-zinc-400">
          <p className="uppercase tracking-wide text-zinc-500">
            Saved report — reference clip {report.referenceClipNumber}, strength {report.strength.toFixed(2)}, {new Date(report.createdAt).toLocaleString()}
          </p>
          {report.results.length === 0 && <p>No target clips were matched.</p>}
          {report.results.map((result, index) => (
            <div key={`${result.clipNumber}-${index}`} className="border-t border-zinc-800 pt-1">
              <p className="text-zinc-300">
                Clip {result.clipNumber} — {result.applied ? "applied" : "not applied"}, confidence {(result.confidence * 100).toFixed(0)}%
              </p>
              {result.deltas && (
                <p className="font-mono">
                  exp {result.deltas.exposure.toFixed(3)}, temp {result.deltas.temperature.toFixed(1)}, tint {result.deltas.tint.toFixed(1)}, con {result.deltas.contrast.toFixed(3)}, sat {result.deltas.saturation.toFixed(3)}, white {result.deltas.whites.toFixed(3)}, black {result.deltas.blacks.toFixed(3)}
                </p>
              )}
              {result.warnings.length > 0 && <p className="text-amber-400">{result.warnings.join(" ")}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
