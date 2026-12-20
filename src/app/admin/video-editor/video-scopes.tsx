"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

type ScopeMode = "off" | "waveform" | "parade" | "vectorscope";

const MODES: Array<{ value: ScopeMode; label: string }> = [
  { value: "off", label: "Off" },
  { value: "waveform", label: "Waveform" },
  { value: "parade", label: "RGB parade" },
  { value: "vectorscope", label: "Vectorscope" },
];

const SAMPLE_WIDTH = 192;
const SAMPLE_HEIGHT = 108;

function drawWaveform(
  context: CanvasRenderingContext2D,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  channel: "luma" | "r" | "g" | "b",
  offsetX: number,
  columnWidth: number
) {
  const columns = 128;
  const bins = new Float32Array(columns * 128);
  const stride = SAMPLE_WIDTH * 4;

  for (let y = 0; y < SAMPLE_HEIGHT; y += 1) {
    for (let x = 0; x < SAMPLE_WIDTH; x += 1) {
      const index = y * stride + x * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const value = channel === "luma"
        ? 0.2126 * red + 0.7152 * green + 0.0722 * blue
        : channel === "r" ? red : channel === "g" ? green : blue;
      const column = Math.min(columns - 1, Math.floor((x / SAMPLE_WIDTH) * columns));
      const row = Math.min(127, Math.floor(((255 - value) / 255) * 127));
      bins[column * 128 + row] += 1;
    }
  }

  const color = channel === "luma" ? "#a3e635" : channel === "r" ? "#f87171" : channel === "g" ? "#4ade80" : "#60a5fa";
  context.fillStyle = color;
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < 128; row += 1) {
      const count = bins[column * 128 + row];
      if (count === 0) continue;
      const intensity = Math.min(1, count / 40);
      context.globalAlpha = 0.15 + intensity * 0.85;
      const px = offsetX + (column / columns) * columnWidth;
      const py = (row / 128) * height;
      context.fillRect(px, py, columnWidth / columns + 0.6, height / 128 + 0.6);
    }
  }
  context.globalAlpha = 1;
}

function drawVectorscope(
  context: CanvasRenderingContext2D,
  data: Uint8ClampedArray,
  width: number,
  height: number
) {
  const buckets = new Uint16Array(96 * 96);
  const stride = SAMPLE_WIDTH * 4;
  for (let index = 0; index < data.length; index += 4) {
    const red = data[index] / 255;
    const green = data[index + 1] / 255;
    const blue = data[index + 2] / 255;
    const y = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    const cb = (blue - y) * 0.5389;
    const cr = (red - y) * 0.6350;
    const x = Math.round((cb + 0.5) * 95);
    const py = Math.round((0.5 - cr) * 95);
    if (x >= 0 && x < 96 && py >= 0 && py < 96) buckets[py * 96 + x] += 1;
  }
  void stride;

  const radius = Math.min(width, height) / 2 - 4;
  const centerX = width / 2;
  const centerY = height / 2;
  context.strokeStyle = "rgba(113,113,122,0.55)";
  context.lineWidth = 1;
  context.beginPath();
  context.arc(centerX, centerY, radius, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.moveTo(centerX - radius, centerY);
  context.lineTo(centerX + radius, centerY);
  context.moveTo(centerX, centerY - radius);
  context.lineTo(centerX, centerY + radius);
  context.stroke();

  for (let row = 0; row < 96; row += 1) {
    for (let column = 0; column < 96; column += 1) {
      const count = buckets[row * 96 + column];
      if (count === 0) continue;
      const intensity = Math.min(1, count / 18);
      context.fillStyle = `rgba(134,239,172,${(0.1 + intensity * 0.9).toFixed(3)})`;
      const px = centerX + ((column - 48) / 48) * radius;
      const py = centerY + ((row - 48) / 48) * radius;
      context.fillRect(px, py, 2.2, 2.2);
    }
  }
}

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
    const context = canvas.getContext("2d");
    if (!context) return;

    if (!sampleRef.current) {
      const sample = document.createElement("canvas");
      sample.width = SAMPLE_WIDTH;
      sample.height = SAMPLE_HEIGHT;
      sampleRef.current = sample;
    }
    const sample = sampleRef.current;
    const sampleContext = sample.getContext("2d", { willReadFrequently: true });
    if (!sampleContext) return;

    let frame = 0;
    const render = () => {
      const video = mediaRef.current;
      if (!video || video.readyState < 2) return;
      try {
        sampleContext.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        const { data } = sampleContext.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        const { width, height } = canvas;
        context.clearRect(0, 0, width, height);
        context.fillStyle = "#09090b";
        context.fillRect(0, 0, width, height);

        if (mode === "vectorscope") {
          drawVectorscope(context, data, width, height);
        } else if (mode === "parade") {
          const third = width / 3;
          drawWaveform(context, data, height, height, "r", 0, third);
          drawWaveform(context, data, height, height, "g", third, third);
          drawWaveform(context, data, height, height, "b", third * 2, third);
        } else {
          drawWaveform(context, data, height, height, "luma", 0, width);
        }
        setStatus("live");
      } catch {
        setStatus("unavailable");
      }
    };

    const timer = window.setInterval(() => {
      frame += 1;
      void frame;
      render();
    }, 150);
    render();
    return () => window.clearInterval(timer);
  }, [mode, mediaRef]);

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-zinc-500">
        <span>VIDEO SCOPES</span>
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
          {status === "unavailable" ? "Scopes unavailable for this source (cross-origin media)." : "Play the program monitor to populate the scopes."}
        </p>
      )}
    </div>
  );
}
