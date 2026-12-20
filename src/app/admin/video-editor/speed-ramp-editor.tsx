"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  SPEED_CURVE_MAX_POINTS,
  SPEED_CURVE_MAX_SPEED,
  SPEED_CURVE_MIN_SPEED,
  type VideoEditSpeedCurve,
  type VideoEditSpeedPoint,
} from "@/lib/video-edit-speed";

type SpeedRampEditorProps = {
  curve: VideoEditSpeedCurve | undefined;
  /** Length of the clip's selected source range, in seconds. */
  sourceDuration: number;
  disabled?: boolean;
  onChange: (curve: VideoEditSpeedCurve | undefined) => void;
};

const WIDTH = 320;
const HEIGHT = 96;
const PAD_X = 8;
const PAD_Y = 10;

function clampSpeed(speed: number) {
  return Math.max(SPEED_CURVE_MIN_SPEED, Math.min(SPEED_CURVE_MAX_SPEED, Number(speed.toFixed(2))));
}

function clampTime(timeSeconds: number, sourceDuration: number) {
  return Math.max(0, Math.min(sourceDuration, Number(timeSeconds.toFixed(3))));
}

function toX(timeSeconds: number, sourceDuration: number) {
  const usable = WIDTH - PAD_X * 2;
  return PAD_X + (sourceDuration > 0 ? (timeSeconds / sourceDuration) * usable : 0);
}

function toY(speed: number) {
  const usable = HEIGHT - PAD_Y * 2;
  const ratio = (clampSpeed(speed) - SPEED_CURVE_MIN_SPEED) / (SPEED_CURVE_MAX_SPEED - SPEED_CURVE_MIN_SPEED);
  return HEIGHT - PAD_Y - ratio * usable;
}

function fromEvent(event: { clientX: number; clientY: number }, element: Element, sourceDuration: number) {
  const bounds = element.getBoundingClientRect();
  const ratioX = Math.max(0, Math.min(1, (event.clientX - bounds.left) / Math.max(1, bounds.width)));
  const ratioY = Math.max(0, Math.min(1, (event.clientY - bounds.top) / Math.max(1, bounds.height)));
  const usableX = 1 - (PAD_X * 2) / WIDTH;
  const normalizedX = Math.max(0, Math.min(1, (ratioX - PAD_X / WIDTH) / usableX));
  const usableY = 1 - (PAD_Y * 2) / HEIGHT;
  const normalizedY = Math.max(0, Math.min(1, (ratioY - PAD_Y / HEIGHT) / usableY));
  return {
    timeSeconds: clampTime(normalizedX * sourceDuration, sourceDuration),
    speed: clampSpeed(
      SPEED_CURVE_MAX_SPEED - normalizedY * (SPEED_CURVE_MAX_SPEED - SPEED_CURVE_MIN_SPEED)
    ),
  };
}

function sortPoints(points: VideoEditSpeedPoint[]) {
  return [...points].sort((left, right) => left.timeSeconds - right.timeSeconds);
}

export function SpeedRampEditor({ curve, sourceDuration, disabled, onChange }: SpeedRampEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const updatePoints = (points: VideoEditSpeedPoint[], patch: Partial<VideoEditSpeedCurve> = {}) => {
    onChange({
      points: sortPoints(points),
      easing: curve?.easing ?? "linear",
      interpolation: curve?.interpolation ?? "nearest",
      ...patch,
    });
  };

  const addRamp = (points?: VideoEditSpeedPoint[], patch: Partial<VideoEditSpeedCurve> = {}) => {
    const duration = Math.max(0.1, sourceDuration);
    const initial = points ?? [
      { timeSeconds: 0, speed: 1 },
      { timeSeconds: Number(duration.toFixed(3)), speed: 1 },
    ];
    onChange({
      points: sortPoints(initial.map((point) => ({
        timeSeconds: clampTime(point.timeSeconds, duration),
        speed: clampSpeed(point.speed),
      }))),
      easing: "linear",
      interpolation: "nearest",
      ...patch,
    });
  };

  const handleChartClick = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled || !curve || dragIndex !== null) return;
    if (curve.points.length >= SPEED_CURVE_MAX_POINTS) return;
    const point = fromEvent(event, event.currentTarget, sourceDuration);
    updatePoints([...curve.points, point]);
  };

  const handlePointDown = (event: ReactPointerEvent<SVGCircleElement>, index: number) => {
    if (disabled || !curve) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragIndex(index);
  };

  const handlePointMove = (event: ReactPointerEvent<SVGCircleElement>, index: number) => {
    if (dragIndex !== index || !curve || !svgRef.current) return;
    event.stopPropagation();
    const point = fromEvent(event, svgRef.current, sourceDuration);
    const points = curve.points.map((entry, pointIndex) => pointIndex === index ? point : entry);
    updatePoints(points);
  };

  const handlePointUp = (event: ReactPointerEvent<SVGCircleElement>) => {
    event.stopPropagation();
    setDragIndex(null);
  };

  const removePoint = (index: number) => {
    if (!curve || disabled || curve.points.length <= 2) return;
    updatePoints(curve.points.filter((_, pointIndex) => pointIndex !== index));
  };

  if (!curve) {
    return (
      <button
        type="button"
        disabled={disabled || sourceDuration < 0.1}
        onClick={() => addRamp()}
        className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
      >
        Add speed ramp
      </button>
    );
  }

  const duration = Math.max(0.1, sourceDuration);
  const points = sortPoints(curve.points);
  const polyline = Array.from({ length: 33 }, (_, index) => {
    const time = (duration * index) / 32;
    const sorted = points;
    let speed = sorted[0]?.speed ?? 1;
    if (time <= (sorted[0]?.timeSeconds ?? 0)) {
      speed = sorted[0]?.speed ?? 1;
    } else if (time >= (sorted[sorted.length - 1]?.timeSeconds ?? 0)) {
      speed = sorted[sorted.length - 1]?.speed ?? 1;
    } else {
      for (let pointIndex = 1; pointIndex < sorted.length; pointIndex += 1) {
        const from = sorted[pointIndex - 1]!;
        const to = sorted[pointIndex]!;
        if (time <= to.timeSeconds + 1e-9) {
          const span = Math.max(1e-6, to.timeSeconds - from.timeSeconds);
          let progress = Math.max(0, Math.min(1, (time - from.timeSeconds) / span));
          if (curve.easing === "ease-in-out") progress = progress * progress * (3 - 2 * progress);
          speed = from.speed + (to.speed - from.speed) * progress;
          break;
        }
      }
    }
    return `${toX(time, duration).toFixed(1)},${toY(speed).toFixed(1)}`;
  }).join(" ");

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => addRamp([
            { timeSeconds: 0, speed: 1 },
            { timeSeconds: duration * 0.7, speed: 1 },
            { timeSeconds: duration, speed: 0.4 },
          ])}
          className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          Slow at cut
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => addRamp([
            { timeSeconds: 0, speed: 1 },
            { timeSeconds: duration, speed: 0.5 },
          ], { easing: "ease-in-out" })}
          className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          Ease to 50%
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => addRamp([
            { timeSeconds: 0, speed: 2 },
            { timeSeconds: duration * 0.25, speed: 2 },
            { timeSeconds: duration * 0.6, speed: 0.5 },
            { timeSeconds: duration, speed: 1 },
          ])}
          className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          Whip 2x→0.5x
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(undefined)}
          className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          Clear ramp
        </button>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Speed ramp editor: source time on x, speed on y. Click to add a point, drag to move, double-click to delete."
        className="h-24 w-full cursor-crosshair touch-none rounded border border-zinc-700 bg-zinc-950"
        onPointerDown={handleChartClick}
      >
        <line x1={PAD_X} y1={toY(1)} x2={WIDTH - PAD_X} y2={toY(1)} stroke="#3f3f46" strokeDasharray="3 3" strokeWidth="1" />
        <text x={PAD_X} y={HEIGHT - 1} fill="#71717a" fontSize="7">0s</text>
        <text x={WIDTH - PAD_X} y={HEIGHT - 1} fill="#71717a" fontSize="7" textAnchor="end">{duration.toFixed(1)}s</text>
        <text x={2} y={PAD_Y + 4} fill="#71717a" fontSize="7">4x</text>
        <text x={2} y={HEIGHT - PAD_Y} fill="#71717a" fontSize="7">0.1x</text>
        <polyline points={polyline} fill="none" stroke="#fbbf24" strokeWidth="1.5" />
        {points.map((point, index) => (
          <circle
            key={`${index}-${point.timeSeconds}`}
            cx={toX(point.timeSeconds, duration)}
            cy={toY(point.speed)}
            r={4}
            fill={dragIndex === index ? "#fde68a" : "#f59e0b"}
            stroke="#18181b"
            strokeWidth="1"
            className="cursor-grab"
            onPointerDown={(event) => handlePointDown(event, index)}
            onPointerMove={(event) => handlePointMove(event, index)}
            onPointerUp={handlePointUp}
            onDoubleClick={(event) => {
              event.stopPropagation();
              removePoint(index);
            }}
          />
        ))}
      </svg>
      <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
        <span>{points.length}/{SPEED_CURVE_MAX_POINTS} points · click adds, drag moves, double-click deletes</span>
        <label className="flex items-center gap-1">
          <span>Easing</span>
          <select
            value={curve.easing}
            disabled={disabled}
            onChange={(event) => updatePoints(points, {
              easing: event.target.value as VideoEditSpeedCurve["easing"],
            })}
            className="rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
          >
            <option value="linear">Linear</option>
            <option value="ease-in-out">Ease in-out</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          <span>Slow motion</span>
          <select
            value={curve.interpolation}
            disabled={disabled}
            onChange={(event) => updatePoints(points, {
              interpolation: event.target.value as VideoEditSpeedCurve["interpolation"],
            })}
            className="rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
          >
            <option value="nearest">Repeat frames (fast)</option>
            <option value="blend">Blend frames (soft)</option>
            <option value="motion">Smooth motion (slow, can add artifacts)</option>
          </select>
        </label>
      </div>
    </div>
  );
}
