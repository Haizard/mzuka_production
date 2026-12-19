"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { buildLivePreviewFilters } from "@/lib/video-edit-live-preview";
import type { PlanVersion } from "@/lib/video-edit-versions";
import type { VideoEditPlan } from "@/lib/video-edit-plan";

export function ProductionToolsPanel({
  editedPlan,
  planVersions,
  onCreateVersion,
  onDeleteVersion,
  onRestoreVersion,
  onScanWatchFolder,
  renderFailures,
  onApplyObjectRemoval,
}: Readonly<{
  editedPlan: VideoEditPlan | null;
  planVersions: PlanVersion[];
  onCreateVersion: (name: string) => void;
  onDeleteVersion: (versionId: string) => void;
  onRestoreVersion: (version: PlanVersion) => void;
  onScanWatchFolder: () => Promise<void>;
  renderFailures: Array<{ message: string; at: string }>;
  onApplyObjectRemoval: (segmentIndex: number, region: { x: number; y: number; width: number; height: number } | null) => void;
}>) {
  const [versionName, setVersionName] = useState("");
  const [scanning, setScanning] = useState(false);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [region, setRegion] = useState({ x: 10, y: 10, width: 120, height: 120 });
  const filters = buildLivePreviewFilters(editedPlan);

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
              <span key={v.id} className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-300">
                <button type="button" onClick={() => onRestoreVersion(v)} className="hover:text-white">
                  {v.name}
                </button>
                <button type="button" onClick={() => onDeleteVersion(v.id)} title="Delete version" className="text-zinc-500 hover:text-red-300">
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Render failures</span>
        {renderFailures.length > 0 ? (
          renderFailures.map((failure, index) => (
            <p key={index} className="text-xs text-red-300">{new Date(failure.at).toLocaleString()}: {failure.message}</p>
          ))
        ) : (
          <p className="text-xs text-zinc-400">No render failure recorded for this job</p>
        )}
      </div>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Object removal (FFmpeg delogo)</span>
        <div className="flex flex-wrap items-end gap-1 text-[10px] text-zinc-400">
          <label className="space-y-0.5">
            <span>Segment</span>
            <input type="number" min={0} max={Math.max(0, (editedPlan?.segments.length ?? 1) - 1)} value={segmentIndex} onChange={(e) => setSegmentIndex(Math.max(0, Number(e.target.value)))} className="block w-16 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-white" />
          </label>
          <label className="space-y-0.5">
            <span>X</span>
            <input type="number" min={1} value={region.x} onChange={(e) => setRegion((r) => ({ ...r, x: Number(e.target.value) }))} className="block w-16 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-white" />
          </label>
          <label className="space-y-0.5">
            <span>Y</span>
            <input type="number" min={1} value={region.y} onChange={(e) => setRegion((r) => ({ ...r, y: Number(e.target.value) }))} className="block w-16 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-white" />
          </label>
          <label className="space-y-0.5">
            <span>Width</span>
            <input type="number" min={2} value={region.width} onChange={(e) => setRegion((r) => ({ ...r, width: Number(e.target.value) }))} className="block w-16 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-white" />
          </label>
          <label className="space-y-0.5">
            <span>Height</span>
            <input type="number" min={2} value={region.height} onChange={(e) => setRegion((r) => ({ ...r, height: Number(e.target.value) }))} className="block w-16 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-white" />
          </label>
          <button type="button" onClick={() => onApplyObjectRemoval(segmentIndex, region)} disabled={!editedPlan} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40">
            Apply removal
          </button>
          <button type="button" onClick={() => onApplyObjectRemoval(segmentIndex, null)} disabled={!editedPlan} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40">
            Clear
          </button>
        </div>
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
