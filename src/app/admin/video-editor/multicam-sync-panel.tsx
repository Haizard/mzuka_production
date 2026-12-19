"use client";

import { useState } from "react";
import { analyzeMulticamSyncAction } from "./actions";

interface SyncTargetRow {
  clipNumber: number;
  offsetSeconds: number | null;
  confidence: number;
  method: "waveform" | "transcript" | "none";
  driftSeconds?: number;
  stretchFactor?: number;
  warning?: string;
}

interface SyncReportView {
  referenceClipNumber: number;
  targets: SyncTargetRow[];
  warnings: string[];
}

function confidenceLabel(confidence: number) {
  if (confidence >= 0.5) return "high";
  if (confidence >= 0.25) return "medium";
  return "low";
}

export function MulticamSyncPanel(props: {
  jobId: string;
  clipNumbers: number[];
  onApply: (offsets: Record<number, number | null>) => void;
}) {
  const [referenceClipNumber, setReferenceClipNumber] = useState(props.clipNumbers[0] ?? 1);
  const [report, setReport] = useState<SyncReportView | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (props.clipNumbers.length < 2) return null;

  const run = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await analyzeMulticamSyncAction({ jobId: props.jobId, referenceClipNumber });
      if (!result.success) {
        setNotice(result.error);
        return;
      }
      setReport(result.report as SyncReportView);
      setNotice("Sync analysis is ready. Check the offsets before you apply them.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not analyze audio sync.");
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!report) return;
    const offsets: Record<number, number | null> = {};
    for (const target of report.targets) offsets[target.clipNumber] = target.offsetSeconds;
    props.onApply(offsets);
    setNotice("Applied synced offsets to track clips. Check the timeline before saving.");
  };

  return (
    <div className="space-y-2 rounded border border-sky-900/60 bg-sky-950/10 p-2 text-[11px] text-sky-100">
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-0.5 text-[10px] text-sky-200">
          <span>Sync reference angle</span>
          <select
            value={referenceClipNumber}
            onChange={(event) => setReferenceClipNumber(Number(event.target.value))}
            className="block rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-white"
          >
            {props.clipNumbers.map((clipNumber) => (
              <option key={clipNumber} value={clipNumber}>Angle {clipNumber}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          className="rounded border border-sky-700 px-2 py-1 text-[11px] text-sky-100 hover:bg-sky-950 disabled:opacity-40"
        >
          {busy ? "Analyzing audio…" : "Sync angles"}
        </button>
        {report && (
          <button
            type="button"
            onClick={apply}
            className="rounded border border-emerald-700 px-2 py-1 text-[11px] text-emerald-200 hover:bg-emerald-950"
          >
            Apply to timeline
          </button>
        )}
      </div>
      {report && (
        <ul className="space-y-1">
          {report.targets.map((target) => (
            <li key={target.clipNumber} className="rounded border border-zinc-800 bg-zinc-950/60 px-2 py-1">
              {target.offsetSeconds === null
                ? `Angle ${target.clipNumber}: cannot sync`
                : `Angle ${target.clipNumber}: synced ${target.offsetSeconds >= 0 ? "+" : ""}${(target.offsetSeconds * 1000).toFixed(0)} ms (${confidenceLabel(target.confidence)} confidence, ${target.method})`}
              {target.warning && <span className="block text-amber-300">{target.warning}</span>}
            </li>
          ))}
        </ul>
      )}
      {notice && <p role="status" className="text-[10px] text-sky-200">{notice}</p>}
      <p className="text-[10px] text-zinc-500">
        Sync is a staff action. Waveform sync fails when clips are from different events or have strong background music. Check drift on long takes.
      </p>
    </div>
  );
}
