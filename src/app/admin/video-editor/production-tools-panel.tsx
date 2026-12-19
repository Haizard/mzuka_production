"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { buildLivePreviewFilters } from "@/lib/video-edit-live-preview";
import { getRenderFailures } from "@/lib/video-edit-telemetry";
import type { PlanVersion } from "@/lib/video-edit-versions";
import type { VideoEditPlan } from "@/lib/video-edit-plan";

export function ProductionToolsPanel({
  editedPlan,
  planVersions,
  onCreateVersion,
  onRestoreVersion,
  onScanWatchFolder,
}: Readonly<{
  editedPlan: VideoEditPlan | null;
  planVersions: PlanVersion[];
  onCreateVersion: (name: string) => void;
  onRestoreVersion: (version: PlanVersion) => void;
  onScanWatchFolder: () => Promise<void>;
}>) {
  const [versionName, setVersionName] = useState("");
  const [scanning, setScanning] = useState(false);
  const filters = buildLivePreviewFilters(editedPlan);
  const failures = getRenderFailures();

  return (
    <div className="space-y-3 rounded border border-zinc-800 bg-zinc-950/40 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Production tools</h3>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Live preview filters</span>
        <p className="text-xs text-zinc-300">{filters.length ? filters.join(" · ") : "No filters applied"}</p>
      </div>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Version history</span>
        <div className="flex gap-2">
          <input
            value={versionName}
            onChange={(e) => setVersionName(e.target.value)}
            placeholder="Version name"
            className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => {
              onCreateVersion(versionName || `Version ${planVersions.length + 1}`);
              setVersionName("");
            }}
            disabled={!editedPlan}
            className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            Save
          </button>
        </div>
        {planVersions.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {planVersions.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onRestoreVersion(v)}
                className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
              >
                {v.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Render failures</span>
        <p className="text-xs text-zinc-400">{failures.length} recorded this session</p>
      </div>

      <button
        type="button"
        onClick={async () => {
          setScanning(true);
          try {
            await onScanWatchFolder();
          } finally {
            setScanning(false);
          }
        }}
        className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
      >
        {scanning ? <LoaderCircle className="h-3 w-3 animate-spin" /> : null}
        Scan watch folder
      </button>
    </div>
  );
}
