"use client";

import {
  VIDEO_SCOPE_COLUMNS,
  VIDEO_SCOPE_ROWS,
  VIDEO_SCOPE_VECTOR_SIZE,
  type VideoScopeBins,
} from "@/lib/video-scopes";

export type ScopeDrawingMode = "waveform" | "parade" | "vectorscope";

function drawWaveformBins(
  context: CanvasRenderingContext2D,
  values: number[],
  offsetX: number,
  columnWidth: number,
  height: number,
  color: string
) {
  const columns = VIDEO_SCOPE_COLUMNS;
  const rows = VIDEO_SCOPE_ROWS;
  let maxCount = 1;
  for (const count of values) if (count > maxCount) maxCount = count;
  context.fillStyle = color;
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      const count = values[column * rows + row] ?? 0;
      if (count === 0) continue;
      const intensity = Math.min(1, count / maxCount);
      context.globalAlpha = 0.15 + intensity * 0.85;
      const px = offsetX + (column / columns) * columnWidth;
      const py = (row / rows) * height;
      context.fillRect(px, py, columnWidth / columns + 0.6, height / rows + 0.6);
    }
  }
  context.globalAlpha = 1;
}

function drawVectorBins(
  context: CanvasRenderingContext2D,
  values: number[],
  width: number,
  height: number
) {
  const size = VIDEO_SCOPE_VECTOR_SIZE;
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

  let maxCount = 1;
  for (const count of values) if (count > maxCount) maxCount = count;
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const count = values[row * size + column] ?? 0;
      if (count === 0) continue;
      const intensity = Math.min(1, count / maxCount);
      context.fillStyle = `rgba(134,239,172,${(0.1 + intensity * 0.9).toFixed(3)})`;
      const px = centerX + ((column - (size - 1) / 2) / ((size - 1) / 2)) * radius;
      const py = centerY + ((row - (size - 1) / 2) / ((size - 1) / 2)) * radius;
      context.fillRect(px, py, 2.2, 2.2);
    }
  }
}

/** Draw a scope mode from precomputed bins on the given canvas. */
export function drawScopeBins(
  canvas: HTMLCanvasElement,
  mode: ScopeDrawingMode,
  bins: VideoScopeBins
) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#09090b";
  context.fillRect(0, 0, width, height);

  if (mode === "vectorscope") {
    drawVectorBins(context, bins.vector, width, height);
  } else if (mode === "parade") {
    const third = width / 3;
    drawWaveformBins(context, bins.r, 0, third, height, "#f87171");
    drawWaveformBins(context, bins.g, third, third, height, "#4ade80");
    drawWaveformBins(context, bins.b, third * 2, third, height, "#60a5fa");
  } else {
    drawWaveformBins(context, bins.luma, 0, width, height, "#a3e635");
  }
}
