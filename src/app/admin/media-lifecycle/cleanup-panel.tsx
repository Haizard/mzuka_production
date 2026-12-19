"use client";

import { useState } from "react";
import { runStorageCleanupAction, type CleanupCandidate } from "@/app/admin/galleries/media-lifecycle-actions";

export default function CleanupPanel() {
  const [dryRun, setDryRun] = useState(true);
  const [result, setResult] = useState<{ candidateCount: number; totalBytes: number; candidates: CleanupCandidate[] } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const r = await runStorageCleanupAction(dryRun);
      setResult({ candidateCount: r.candidateCount, totalBytes: r.totalBytes, candidates: r.candidates });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-white/10 bg-[var(--surface)] p-4 space-y-3">
      <h3 className="text-sm font-semibold text-white">Storage cleanup</h3>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-zinc-300">
          <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
          Dry run (no deletes)
        </label>
        <button
          onClick={run}
          disabled={busy}
          className="rounded border border-white/20 px-3 py-1 text-xs text-white disabled:opacity-50"
        >
          {busy ? "Running…" : "Run cleanup"}
        </button>
      </div>
      {result && (
        <div className="text-xs text-zinc-300">
          <p>{result.candidateCount} candidates, {result.totalBytes} bytes.</p>
          {result.candidates.length > 0 && (
            <ul className="mt-2 max-h-48 overflow-auto space-y-1">
              {result.candidates.map((c) => (
                <li key={c.key} className="text-zinc-400">{c.key} — {c.size} B</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
