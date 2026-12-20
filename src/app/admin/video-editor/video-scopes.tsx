"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  analyzeVideoScopeFrame,
  VIDEO_SCOPE_SAMPLE_HEIGHT,
  VIDEO_SCOPE_SAMPLE_WIDTH,
} from "@/lib/video-scopes";
import { drawScopeBins, type ScopeDrawingMode } from "./scope-canvas";

type ScopeMode = "off" | ScopeDrawingMode;

const MODES: Array<{ value: ScopeMode; label: string }> = [
  { value: "off", label: "Off" },
  { value: "waveform", label: "Waveform" },
  { value: "parade", label: "RGB parade" },
  { value: "vectorscope", label: "Vectorscope" },
];

export function VideoScopes({ mediaRef }: { mediaRef: RefObject<HTMLVideoElement | null> }) {
  const [mode, setMode] = useState<ScopeMode>("off");
  const [status, setStatus] = useState<"idle" | "live" | "unavailable">("idle");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sampleRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mode === "off") {
      setStatus("idle");
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!canvas.getContext("2d")) return;

    if (!sampleRef.current) {
      const sample = document.createElement("canvas");
      sample.width = VIDEO_SCOPE_SAMPLE_WIDTH;
      sample.height = VIDEO_SCOPE_SAMPLE_HEIGHT;
      sampleRef.current = sample;
    }
    const sample = sampleRef.current;
    const sampleContext = sample.getContext("2d", { willReadFrequently: true });
    if (!sampleContext) return;

    const render = () => {
      const video = mediaRef.current;
      if (!video || video.readyState < 2) return;
      try {
        sampleContext.drawImage(video, 0, 0, VIDEO_SCOPE_SAMPLE_WIDTH, VIDEO_SCOPE_SAMPLE_HEIGHT);
        const { data } = sampleContext.getImageData(0, 0, VIDEO_SCOPE_SAMPLE_WIDTH, VIDEO_SCOPE_SAMPLE_HEIGHT);
        const { bins } = analyzeVideoScopeFrame(data, VIDEO_SCOPE_SAMPLE_WIDTH, VIDEO_SCOPE_SAMPLE_HEIGHT);
        drawScopeBins(canvas, mode, bins);
        setStatus("live");
      } catch {
        setStatus("unavailable");
      }
    };

    const timer = window.setInterval(render, 150);
    render();
    return () => window.clearInterval(timer);
  }, [mode, mediaRef]);

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-zinc-500">
        <span>VIDEO SCOPES · preview estimate</span>
        <div className="flex flex-wrap gap-1">
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setMode(option.value)}
              aria-pressed={mode === option.value}
              className={`rounded-sm border px-1.5 py-0.5 ${
                mode === option.value
                  ? "border-amber-500 text-amber-400"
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
        aria-label="Video scopes"
        className="aspect-video w-full rounded-sm border border-black bg-black"
        style={{ display: mode === "off" ? "none" : "block" }}
      />
      {mode !== "off" && status !== "live" && (
        <p className="font-mono text-[10px] text-zinc-600">
          {status === "unavailable"
            ? "Scopes unavailable for this source (cross-origin media)."
            : "Play the program monitor to populate the scopes."}
        </p>
      )}
      <p className="font-mono text-[9px] text-zinc-600">
        Live scopes come from the browser preview. The rendered-file scopes in Automatic render checks are the delivery proof.
      </p>
    </div>
  );
}
