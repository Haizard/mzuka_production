"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, ScanSearch } from "lucide-react";
import Image from "next/image";

interface Storyboard {
  durationSeconds: number;
  frameTimes: number[];
  sceneTimes: number[];
  imageDataUrl: string;
  waveformDataUrl: string | null;
}

function isStoryboard(value: unknown): value is Storyboard {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return typeof result.durationSeconds === "number" &&
    Array.isArray(result.frameTimes) &&
    result.frameTimes.every((time) => typeof time === "number") &&
    Array.isArray(result.sceneTimes) &&
    result.sceneTimes.every((time) => typeof time === "number") &&
    typeof result.imageDataUrl === "string" &&
    (typeof result.waveformDataUrl === "string" || result.waveformDataUrl === null);
}

function formatTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = (seconds % 60).toFixed(1).padStart(4, "0");
  return hours > 0
    ? `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${remainder}`
    : `${minutes}:${remainder}`;
}

export function SourceStoryboard({ assetId, filename, seekTargetSeconds }: { assetId: string; filename: string; seekTargetSeconds?: number | null }) {
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  useEffect(() => {
    if (seekTargetSeconds === null || seekTargetSeconds === undefined) return;
    const video = videoRef.current;
    if (!video) return;
    const seek = () => { video.currentTime = Math.max(0, seekTargetSeconds); };
    if (video.readyState >= 1) seek();
    else video.addEventListener("loadedmetadata", seek, { once: true });
    return () => video.removeEventListener("loadedmetadata", seek);
  }, [assetId, seekTargetSeconds]);

  const generateStoryboard = async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setError(null);
    setIsGenerating(true);

    try {
      const response = await fetch(`/api/admin/video-editor/sources/${encodeURIComponent(assetId)}/storyboard`, {
        signal: controller.signal,
      });
      const payload = await response.json() as unknown;
      if (!response.ok) {
        const message = payload && typeof payload === "object" && "error" in payload &&
          typeof payload.error === "string"
          ? payload.error
          : "Could not generate the local storyboard.";
        throw new Error(message);
      }
      if (!isStoryboard(payload)) {
        throw new Error("The storyboard service returned an invalid response.");
      }
      setStoryboard(payload);
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(requestError instanceof Error ? requestError.message : "Could not generate the local storyboard.");
      }
    } finally {
      if (!controller.signal.aborted) setIsGenerating(false);
    }
  };

  const seekTo = (time: number) => {
    if (videoRef.current) videoRef.current.currentTime = time;
  };

  return (
    <div className="space-y-2">
      <video
        ref={videoRef}
        controls
        preload="metadata"
        src={`/api/admin/video-editor/sources/${encodeURIComponent(assetId)}`}
        aria-label={`Preview source video ${filename}`}
        className="aspect-video w-full rounded-sm bg-black"
      />

      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span className="min-w-0 truncate" title={filename}>{filename}</span>
        <span className="shrink-0">Private source</span>
      </div>

      {!storyboard ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void generateStoryboard()}
            disabled={isGenerating}
            className="inline-flex items-center gap-1.5 rounded-sm border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-amber-500/60 disabled:opacity-50"
          >
            {isGenerating ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
            {isGenerating ? "Analyzing scenes locally…" : "Generate local storyboard"}
          </button>
          <p className="text-[10px] text-zinc-600">
            Scene changes and waveform are processed on this server; source media is not sent to an AI provider.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <Image
            src={storyboard.imageDataUrl}
            alt={`Local storyboard for ${filename}`}
            width={Math.max(240, storyboard.frameTimes.length * 240)}
            height={136}
            unoptimized
            className="w-full rounded-sm bg-black"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] uppercase tracking-wide text-zinc-500">Scenes</span>
            {storyboard.sceneTimes.length > 0 ? storyboard.sceneTimes.map((time) => (
              <button
                key={time}
                type="button"
                onClick={() => seekTo(time)}
                className="rounded-sm border border-zinc-700 px-1.5 py-1 font-mono text-[10px] text-sky-300 hover:bg-zinc-800"
                aria-label={`Seek source video to detected scene at ${formatTime(time)}`}
              >
                {formatTime(time)}
              </button>
            )) : (
              <span className="text-[10px] text-zinc-600">No clear cuts detected</span>
            )}
          </div>
          {storyboard.waveformDataUrl ? (
            <Image
              src={storyboard.waveformDataUrl}
              alt={`Local audio waveform for ${filename}`}
              width={960}
              height={120}
              unoptimized
              className="w-full rounded-sm bg-zinc-950"
            />
          ) : (
            <p className="text-[10px] text-zinc-600">No audio waveform in this source.</p>
          )}
          <p className="text-right text-[10px] text-zinc-600">
            {formatTime(storyboard.durationSeconds)} · {storyboard.frameTimes.length} representative frames
          </p>
        </div>
      )}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </div>
  );
}
