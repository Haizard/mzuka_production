"use client";

import { useEffect, useRef, useState } from "react";
import type { VideoScopeReport } from "@/lib/video-scopes";
import { drawScopeBins, type ScopeDrawingMode } from "./scope-canvas";

const MODES: Array<{ value: ScopeDrawingMode; label: string }> = [
  { value: "waveform", label: "Waveform" },
  { value: "parade", label: "RGB parade" },
  { value: "vectorscope", label: "Vectorscope" },
];

export function RenderedScopes({ scopes }: { scopes: VideoScopeReport }) {
  const [mode, setMode] = useState<ScopeDrawingMode>("waveform");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawScopeBins(canvas, mode, scopes.summary.bins);
  }, [mode, scopes]);

  const summary = scopes.summary;
  return (
    <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-zinc-500">
        <span>RENDERED FILE SCOPES · {scopes.sampledFrames} sampled frames</span>
        <div className="flex flex-wrap gap-1">
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setMode(option.value)}
              aria-pressed={mode === option.value}
              className={`rounded-sm border px-1.5 py-0.5 ${
                mode === option.value
                  ? "border-emerald-500 text-emerald-400"
                  : "border-zinc-700 text-zinc-400 hover:bg-zinc-800"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={320}
        height={180}
        aria-label="Rendered file scopes"
        className="aspect-video w-full rounded-sm border border-black bg-black"
      />
      <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-zinc-400 sm:grid-cols-4">
        <span>Mean luma {(summary.meanLuma * 100).toFixed(1)}%</span>
        <span>Highlights clipped {summary.clippedHighlightsPct.toFixed(1)}%</span>
        <span>Blacks crushed {summary.crushedBlacksPct.toFixed(1)}%</span>
        <span>Colour clipped {summary.outOfGamutPct.toFixed(1)}%</span>
      </div>
      <p className="font-mono text-[9px] text-zinc-600">
        Measured on the encoded output file. This is the trusted scope reading; the live monitor scopes are a preview estimate.
      </p>
    </div>
  );
}
