"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import Image from "next/image";

interface Storyboard {
  durationSeconds: number;
  frameTimes: number[];
  imageDataUrl: string;
  waveformDataUrl: string | null;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
}

export function SourceStoryboard({ assetId, filename }: { assetId: string; filename: string }) {
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/admin/video-editor/sources/${encodeURIComponent(assetId)}/storyboard`, {
      signal: controller.signal,
    }).then(async (response) => {
      const result = await response.json() as Storyboard | { error?: string };
      if (!response.ok) {
        throw new Error("error" in result && result.error ? result.error : "Could not load storyboard.");
      }
      setStoryboard(result as Storyboard);
    }).catch((fetchError: unknown) => {
      if (controller.signal.aborted) return;
      setError(fetchError instanceof Error ? fetchError.message : "Could not load storyboard.");
    });
    return () => controller.abort();
  }, [assetId]);

  if (error) {
    return <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>;
  }
  if (!storyboard) {
    return (
      <p className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Generating private storyboard locally…
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <Image
        src={storyboard.imageDataUrl}
        alt={`Local storyboard for ${filename}`}
        width={960}
        height={136}
        unoptimized
        className="w-full rounded-md bg-black"
      />
      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span>{formatTime(storyboard.durationSeconds)} total</span>
        <span>Frames: {storyboard.frameTimes.map(formatTime).join(" · ")}</span>
      </div>
      {storyboard.waveformDataUrl ? (
        <Image
          src={storyboard.waveformDataUrl}
          alt={`Audio waveform for ${filename}`}
          width={960}
          height={120}
          unoptimized
          className="w-full rounded-md bg-zinc-950"
        />
      ) : (
        <p className="text-[11px] text-zinc-500">No audio waveform in this source.</p>
      )}
      <video
        controls
        preload="metadata"
        src={`/api/admin/video-editor/sources/${encodeURIComponent(assetId)}`}
        aria-label={`Preview source video ${filename}`}
        className="aspect-video w-full rounded-md bg-black"
      />
    </div>
  );
}
