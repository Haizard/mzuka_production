"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { buildLivePreviewFilters } from "@/lib/video-edit-live-preview";
import type { PlanVersion } from "@/lib/video-edit-versions";
import type { VideoEditPlan } from "@/lib/video-edit-plan";
import { exportVideoEditProjectAction, importVideoEditProjectPlanAction, publishVideoEditJobAction } from "./actions";

export function ProductionToolsPanel({
  editedPlan,
  planVersions,
  onCreateVersion,
  onDeleteVersion,
  onRestoreVersion,
  onScanWatchFolder,
  renderFailures,
  onApplyObjectRemoval,
  jobId,
  onImportedPlan,
}: Readonly<{
  editedPlan: VideoEditPlan | null;
  planVersions: PlanVersion[];
  onCreateVersion: (name: string) => void;
  onDeleteVersion: (versionId: string) => void;
  onRestoreVersion: (version: PlanVersion) => void;
  onScanWatchFolder: () => Promise<void>;
  renderFailures: Array<{ message: string; at: string }>;
  onApplyObjectRemoval: (segmentIndex: number, region: { x: number; y: number; width: number; height: number } | null) => void;
  jobId?: string | null;
  onImportedPlan?: (plan: VideoEditPlan) => void;
}>) {
  const [versionName, setVersionName] = useState("");
  const [scanning, setScanning] = useState(false);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [region, setRegion] = useState({ x: 10, y: 10, width: 120, height: 120 });
  const [syncBusy, setSyncBusy] = useState<"export" | "import" | "publish" | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [publishPlatform, setPublishPlatform] = useState("instagram");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const filters = buildLivePreviewFilters(editedPlan);

  const handleExportProject = async () => {
    if (!jobId) return;
    setSyncBusy("export"); setSyncMessage(null);
    try {
      const result = await exportVideoEditProjectAction(jobId);
      if (!result.success) { setSyncMessage(result.error); return; }
      const blob = new Blob([JSON.stringify(result.project, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `video-edit-project-${jobId}.json`; a.click();
      URL.revokeObjectURL(url);
      setSyncMessage("Project JSON exported.");
    } finally { setSyncBusy(null); }
  };

  const handleImportProject = async (file: File) => {
    if (!jobId) return;
    setSyncBusy("import"); setSyncMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { plan?: unknown };
      const plan = parsed?.plan ?? parsed;
      const result = await importVideoEditProjectPlanAction({ jobId, plan });
      if (!result.success) { setSyncMessage(result.error); return; }
      if (plan && typeof plan === "object" && onImportedPlan) onImportedPlan(plan as VideoEditPlan);
      setSyncMessage("Project plan imported. Review before rendering.");
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "Import failed.");
    } finally { setSyncBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };

  const handlePublish = async () => {
    if (!jobId) return;
    setSyncBusy("publish"); setSyncMessage(null);
    try {
      const result = await publishVideoEditJobAction({ jobId, platforms: [publishPlatform] as any });
      if (!result.success) { setSyncMessage(result.error); return; }
      setSyncMessage(`Publish queued for ${publishPlatform}.`);
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "Publish failed.");
    } finally { setSyncBusy(null); }
  };

  return (
    <div className="space-y-3 rounded border border-zinc-800 bg-zinc-950/40 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Production tools</h3>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Live preview filters</span>
        <p className="text-xs text-zinc-300">{filters.length ? filters.join(" ? ") : "No filters applied"}</p>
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
                  ?
                </button>
              </span>
            ))}
          </div>
        )}
        <p className="text-[10px] text-zinc-500">Tip: restore a version, then save a new version to branch.</p>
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

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Project sync (manual)</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void handleExportProject()} disabled={!jobId || syncBusy !== null} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40">{syncBusy === "export" ? "Exporting?" : "Export project JSON"}</button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={!jobId || syncBusy !== null} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40">{syncBusy === "import" ? "Importing?" : "Import project JSON"}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportProject(f); }} />
        </div>
      </div>

      <div className="space-y-1">
        <span className="text-[10px] uppercase text-zinc-500">Publish to social (queued)</span>
        <div className="flex flex-wrap gap-2">
          <select value={publishPlatform} onChange={(e) => setPublishPlatform(e.target.value)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white">
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="youtube">YouTube</option>
            <option value="vimeo">Vimeo</option>
          </select>
          <button type="button" onClick={() => void handlePublish()} disabled={!jobId || syncBusy !== null} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40">{syncBusy === "publish" ? "Queuing?" : "Queue publish"}</button>
        </div>
        {syncMessage && <p className="text-[11px] text-zinc-400">{syncMessage}</p>}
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
