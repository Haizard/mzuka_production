"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Film, Image as ImageIcon, LoaderCircle } from "lucide-react";
import type { VideoEditPlan } from "@/lib/video-edit-plan";
import {
  CAPTION_DELIVERY_LABELS,
  EXPORT_PRESET_LIST,
  getCaptionDeliveryFile,
  getExportPreset,
  getPresetDisplaySize,
  getPresetListedFiles,
  type VideoCaptionDeliveryMode,
  type VideoExportPresetId,
} from "@/lib/video-export-presets";
import {
  createExportPresetJobAction,
  getVideoDeliveryPackageAction,
} from "./actions";

interface DeliveryPackageView {
  id: string;
  jobId: string;
  presetId: string;
  status: "READY" | "BLOCKED";
  reason: string | null;
  manifest: unknown;
  qc: unknown;
  files: Array<{ name: string; mimeType: string; sizeBytes: number; sha256: string | null }>;
  createdAt: string;
}

interface ExportPresetsPanelProps {
  jobId: string;
  status: string;
  plan: VideoEditPlan | null;
  canManage: boolean;
  monitorTimeSeconds?: () => number;
  onQueued?: (jobId: string) => void;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "size unknown";
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

function formatLimit(seconds: number): string {
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`;
  return `${seconds} s`;
}

export function ExportPresetsPanel({
  jobId,
  status,
  plan,
  canManage,
  monitorTimeSeconds,
  onQueued,
}: ExportPresetsPanelProps) {
  const [presetId, setPresetId] = useState<VideoExportPresetId>("youtube_1080p");
  const preset = getExportPreset(presetId) ?? EXPORT_PRESET_LIST[0]!;
  const [captionMode, setCaptionMode] = useState<VideoCaptionDeliveryMode>(preset.captionMode);
  const [posterTime, setPosterTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deliveryPackage, setDeliveryPackage] = useState<DeliveryPackageView | null>(null);
  const [packageLoading, setPackageLoading] = useState(false);
  const [packageError, setPackageError] = useState<string | null>(null);

  const loadPackage = useCallback(async () => {
    setPackageLoading(true);
    const result = await getVideoDeliveryPackageAction(jobId);
    setPackageLoading(false);
    if (!result.success) {
      setPackageError(result.error);
      setDeliveryPackage(null);
      return;
    }
    setPackageError(null);
    setDeliveryPackage(result.deliveryPackage as DeliveryPackageView | null);
  }, [jobId]);

  useEffect(() => {
    setNotice(null);
    setError(null);
    setDeliveryPackage(null);
    setPackageError(null);
    void loadPackage();
  }, [loadPackage]);

  const choosePreset = (nextId: VideoExportPresetId) => {
    setPresetId(nextId);
    const next = getExportPreset(nextId);
    if (next) setCaptionMode(next.captionMode);
    setNotice(null);
    setError(null);
  };

  const pickMonitorTime = () => {
    if (!monitorTimeSeconds) return;
    const seconds = monitorTimeSeconds();
    if (Number.isFinite(seconds) && seconds >= 0) {
      setPosterTime(Math.round(seconds * 100) / 100 >= 0 ? (Math.round(seconds * 100) / 100).toFixed(2) : "0");
    }
  };

  const queueExport = async () => {
    if (!plan || !canManage) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const parsedPoster = posterTime.trim() === "" ? undefined : Number(posterTime);
    if (parsedPoster !== undefined && (!Number.isFinite(parsedPoster) || parsedPoster < 0)) {
      setError("Cover frame time must be a number of seconds, 0 or more.");
      setBusy(false);
      return;
    }
    try {
      const result = await createExportPresetJobAction({
        jobId,
        plan,
        presetId,
        captionMode,
        ...(parsedPoster !== undefined ? { posterFrameSeconds: parsedPoster } : {}),
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setNotice(`Queued a ${preset.label} export as job ${result.jobId}. The new job renders on the worker and needs its own review.`);
      onQueued?.(result.jobId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not queue the export preset job.");
    } finally {
      setBusy(false);
    }
  };

  const listedFiles = getPresetListedFiles(preset, captionMode);
  const captionFile = getCaptionDeliveryFile(captionMode);
  const canExport = Boolean(plan) && canManage && ["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW", "APPROVED"].includes(status);
  const qcChecks = deliveryPackage?.qc && typeof deliveryPackage.qc === "object" && Array.isArray((deliveryPackage.qc as { checks?: unknown }).checks)
    ? (deliveryPackage.qc as { checks: Array<{ label: string; status: string; detail: string }> }).checks
    : [];

  return (
    <div className="ve-panel space-y-4 rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900 to-zinc-950 p-5 shadow-xl shadow-black/20">
      <div>
        <h3 className="text-sm font-medium text-white">Platform export presets</h3>
        <p className="mt-1 text-xs text-zinc-400">
          Queue a render with fixed platform settings. Each preset sets frame size, codec, bit rate, audio, loudness,
          caption delivery and a length limit. The finished job gets a delivery package with video, captions, cover
          frame, manifest and checksum.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {EXPORT_PRESET_LIST.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => choosePreset(item.id as VideoExportPresetId)}
            aria-pressed={presetId === item.id}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
              presetId === item.id
                ? "border-amber-500 bg-amber-950/30 text-amber-100"
                : "border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700"
            }`}
          >
            <span className="block font-medium text-white">{item.label}</span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              {getPresetDisplaySize(item)} · {item.codec.toUpperCase()} · {formatLimit(item.maxDurationSeconds)}
            </span>
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-xs text-zinc-300">
        <p>{preset.description}</p>
        <p className="mt-1 text-zinc-400">
          Loudness: {preset.loudnessTarget ? `${preset.loudnessTarget.lufs} LUFS, ${preset.loudnessTarget.truePeakDb} dBTP` : "keeps the edit target"}.
          {preset.requires4kSource ? " Needs a 4K source." : ""} Values checked {preset.checkedDate}.{" "}
          <a href={preset.sourceUrl} target="_blank" rel="noreferrer" className="text-sky-300 underline">
            Platform help
          </a>
        </p>
        <p className="mt-1 text-[11px] text-zinc-500">{preset.notes}</p>
      </div>

      {canExport && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="text-zinc-300">Captions</span>
              <select
                value={captionMode}
                onChange={(event) => setCaptionMode(event.target.value as VideoCaptionDeliveryMode)}
                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-200 outline-none focus:border-amber-500"
              >
                {preset.captionOptions.map((mode) => (
                  <option key={mode} value={mode}>{CAPTION_DELIVERY_LABELS[mode]}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="flex items-center gap-1 text-zinc-300">
                <ImageIcon className="h-3.5 w-3.5" /> Cover frame time (seconds)
              </span>
              <div className="flex gap-2">
                <input
                  value={posterTime}
                  onChange={(event) => setPosterTime(event.target.value)}
                  inputMode="decimal"
                  placeholder="Auto (about 1 s)"
                  className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-amber-500"
                />
                {monitorTimeSeconds && (
                  <button
                    type="button"
                    onClick={pickMonitorTime}
                    className="shrink-0 rounded border border-zinc-700 px-2 py-1.5 text-zinc-200 hover:bg-zinc-800"
                  >
                    Use monitor time
                  </button>
                )}
              </div>
            </label>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-300">
            <p className="font-medium text-zinc-200">Package preview</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-zinc-400">
              {listedFiles.map((name) => <li key={name}>{name}</li>)}
            </ul>
            <p className="mt-2 text-zinc-400">
              QC gate: length {formatLimit(preset.maxDurationSeconds)}, loudness within ±1 LU
              {preset.loudnessTarget ? ` of ${preset.loudnessTarget.lufs} LUFS` : ""}, true peak limit, no black interval
              of 1.5 s or more, audio stream present, caption timing inside the video. Hard failures block the package.
            </p>
            {captionFile && (plan?.captions?.length ?? 0) === 0 && (
              <p className="mt-1 text-amber-300">This edit has no caption cues, so {captionFile.name} will be skipped.</p>
            )}
            {captionMode === "burn-in" && (plan?.captions?.length ?? 0) === 0 && (
              <p className="mt-1 text-amber-300">This edit has no caption cues, so nothing will burn into the picture.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void queueExport()}
              disabled={busy || !plan}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-600/70 px-3 py-2 text-sm font-medium text-amber-200 disabled:opacity-40"
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
              Export for {preset.platform}
            </button>
            <span className="text-[11px] text-zinc-500">
              Queues a new job from this timeline. The current job is not changed.
            </span>
          </div>
        </>
      )}

      {!canManage && (
        <p className="text-xs text-zinc-500">Only staff with edit approval can queue preset exports.</p>
      )}

      {notice && (
        <p role="status" className="rounded-lg border border-emerald-900/70 bg-emerald-950/30 p-3 text-xs text-emerald-300">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-900/70 bg-red-950/30 p-3 text-xs text-red-300">
          {error}
        </p>
      )}

      <div className="border-t border-zinc-800 pt-3">
        <h4 className="text-xs font-medium text-white">Saved delivery package</h4>
        {packageLoading && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-400">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Checking this job for a package…
          </p>
        )}
        {packageError && <p role="alert" className="mt-2 text-xs text-red-300">{packageError}</p>}
        {!packageLoading && !packageError && !deliveryPackage && (
          <p className="mt-2 text-xs text-zinc-500">
            This job has no delivery package. Queue a platform export preset to create one.
          </p>
        )}
        {deliveryPackage && (
          <div className="mt-2 space-y-2 text-xs">
            <p className={`flex items-center gap-1.5 ${deliveryPackage.status === "READY" ? "text-emerald-300" : "text-red-300"}`}>
              {deliveryPackage.status === "READY"
                ? <CheckCircle2 className="h-3.5 w-3.5" />
                : <AlertTriangle className="h-3.5 w-3.5" />}
              {deliveryPackage.status === "READY"
                ? "Package ready. QC passed."
                : `Package blocked: ${deliveryPackage.reason ?? "QC failed."}`}
            </p>
            {deliveryPackage.status === "READY" && (
              <ul className="space-y-1">
                {deliveryPackage.files.map((file) => (
                  <li key={file.name} className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950/60 px-2.5 py-1.5">
                    <span className="text-zinc-200">
                      {file.name}
                      <span className="ml-2 text-[11px] text-zinc-500">{formatSize(file.sizeBytes)}</span>
                    </span>
                    <a
                      href={`/api/admin/video-editor/jobs/${jobId}/package/${encodeURIComponent(file.name)}`}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
                    >
                      <Download className="h-3 w-3" /> Download
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {qcChecks.length > 0 && (
              <details className="rounded border border-zinc-800 bg-zinc-950/60 p-2" open={deliveryPackage.status === "BLOCKED"}>
                <summary className="cursor-pointer text-zinc-300">QC checks ({qcChecks.length})</summary>
                <ul className="mt-1 space-y-1">
                  {qcChecks.map((check, index) => (
                    <li key={`${check.label}-${index}`} className={check.status === "BLOCK" ? "text-red-300" : check.status === "WARN" ? "text-amber-300" : "text-zinc-400"}>
                      <span className="font-medium">[{check.status}] {check.label}:</span> {check.detail}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
