"use client";

import { useRef } from "react";
import { RotateCcw } from "lucide-react";
import {
  NEUTRAL_VIDEO_EDIT_GRADE,
  type VideoEditGrade,
} from "@/lib/video-edit-plan";

type WheelKey = "shadows" | "midtones" | "highlights";
type RgbOffset = { r: number; g: number; b: number };

const WHEEL_DEFINITIONS: ReadonlyArray<{ key: WheelKey; label: string }> = [
  { key: "shadows", label: "Shadows" },
  { key: "midtones", label: "Midtones" },
  { key: "highlights", label: "Highlights" },
];

const SECONDARY_COLORS: ReadonlyArray<{ key: "r" | "y" | "g" | "c" | "b" | "m"; label: string }> = [
  { key: "r", label: "Red" },
  { key: "y", label: "Yellow" },
  { key: "g", label: "Green" },
  { key: "c", label: "Cyan" },
  { key: "b", label: "Blue" },
  { key: "m", label: "Magenta" },
];

/**
 * Maps a puck position inside the wheel to RGB offsets. The angle selects the
 * hue and the distance from the centre sets how far the colour is pushed, which
 * is how a three-way wheel behaves on a hardware panel.
 */
export function wheelPositionToRgb(x: number, y: number): RgbOffset {
  const distance = Math.min(1, Math.hypot(x, y));
  if (distance < 0.02) return { r: 0, g: 0, b: 0 };
  const angle = Math.atan2(-y, x);
  const hue = ((angle * 180) / Math.PI + 360) % 360;
  const sector = hue / 60;
  const second = 1 - Math.abs((sector % 2) - 1);
  const channels: RgbOffset =
    sector < 1 ? { r: 1, g: second, b: 0 } :
    sector < 2 ? { r: second, g: 1, b: 0 } :
    sector < 3 ? { r: 0, g: 1, b: second } :
    sector < 4 ? { r: 0, g: second, b: 1 } :
    sector < 5 ? { r: second, g: 0, b: 1 } :
    { r: 1, g: 0, b: second };
  const centre = (channels.r + channels.g + channels.b) / 3;
  return {
    r: clamp((channels.r - centre) * distance * 1.5),
    g: clamp((channels.g - centre) * distance * 1.5),
    b: clamp((channels.b - centre) * distance * 1.5),
  };
}

function clamp(value: number): number {
  return Math.max(-1, Math.min(1, Number(value.toFixed(3))));
}

export function ColorGrading({
  grade,
  onChange,
}: Readonly<{
  grade: VideoEditGrade | undefined;
  onChange: (patch: Partial<VideoEditGrade>) => void;
}>) {
  const curveRef = useRef<SVGSVGElement>(null);
  const activePointRef = useRef<number | null>(null);
  const resolved = grade ?? NEUTRAL_VIDEO_EDIT_GRADE;
  const wheels = resolved.wheels ?? {
    shadows: { r: 0, g: 0, b: 0 },
    midtones: { r: 0, g: 0, b: 0 },
    highlights: { r: 0, g: 0, b: 0 },
  };
  const secondary = resolved.secondary ?? { colors: ["r", "y"] as const, hue: 0, saturation: 0, intensity: 0 };
  const points = resolved.curvePoints ?? [{ x: 0, y: 0 }, { x: 1, y: 1 }];

  const updateWheel = (key: WheelKey, offset: RgbOffset) => {
    onChange({ wheels: { ...wheels, [key]: offset } });
  };

  const handleWheelPointer = (
    key: WheelKey,
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = Math.min(rect.width, rect.height) / 2;
    const x = (event.clientX - rect.left - rect.width / 2) / radius;
    const y = (event.clientY - rect.top - rect.height / 2) / radius;
    updateWheel(key, wheelPositionToRgb(x, y));
  };

  const updateCurve = (next: Array<{ x: number; y: number }>) => {
    onChange({
      curvePoints: [...next]
        .sort((left, right) => left.x - right.x)
        .slice(0, 12)
        .map((point) => ({ x: Number(point.x.toFixed(3)), y: Number(point.y.toFixed(3)) })),
    });
  };

  const pointFromEvent = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height)),
    };
  };

  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
      <div>
        <h4 className="text-xs font-medium text-zinc-300">Color wheels</h4>
        <p className="mt-0.5 text-[10px] text-zinc-500">
          Drag inside a wheel to push shadow, midtone or highlight colour. Double-click a wheel to reset it.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {WHEEL_DEFINITIONS.map(({ key, label }) => {
          const offset = wheels[key];
          const average = (offset.r + offset.g + offset.b) / 3;
          const puckX = Math.max(-1, Math.min(1, (offset.r - offset.b) / 1.5));
          const puckY = Math.max(-1, Math.min(1, (average - offset.g) / 1.5));
          return (
            <div key={key} className="space-y-1 text-center">
              <div
                role="slider"
                aria-label={`${label} color wheel`}
                aria-valuetext={`r ${offset.r.toFixed(2)} g ${offset.g.toFixed(2)} b ${offset.b.toFixed(2)}`}
                tabIndex={0}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  handleWheelPointer(key, event);
                }}
                onPointerMove={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    handleWheelPointer(key, event);
                  }
                }}
                onDoubleClick={() => updateWheel(key, { r: 0, g: 0, b: 0 })}
                className="relative mx-auto h-24 w-24 cursor-crosshair touch-none rounded-full border border-zinc-700"
                style={{
                  background:
                    "radial-gradient(circle at center, #52525b 0%, transparent 72%), " +
                    "conic-gradient(from 90deg, #ff4d4d, #ffe14d, #4dff7a, #4df0ff, #4d7aff, #ff4dff, #ff4d4d)",
                }}
              >
                <span
                  className="pointer-events-none absolute h-3 w-3 rounded-full border-2 border-white bg-black/40 shadow"
                  style={{
                    left: `calc(50% + ${puckX * 40}px)`,
                    top: `calc(50% + ${puckY * 40}px)`,
                    transform: "translate(-50%, -50%)",
                  }}
                />
              </div>
              <p className="text-[10px] text-zinc-400">{label}</p>
              <p className="text-[9px] text-zinc-600">
                {offset.r.toFixed(2)} / {offset.g.toFixed(2)} / {offset.b.toFixed(2)}
              </p>
            </div>
          );
        })}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-medium text-zinc-300">Luma curve</h4>
          <button
            type="button"
            onClick={() => onChange({ curvePoints: undefined })}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
        <p className="text-[10px] text-zinc-500">
          Click to add a point, drag to shape the curve, double-click a point to remove it.
        </p>
        <svg
          ref={curveRef}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-label="Luma curve editor"
          className="h-40 w-full touch-none rounded border border-zinc-700 bg-black/50"
          onPointerDown={(event) => {
            const point = pointFromEvent(event);
            const hit = points.findIndex((candidate) =>
              Math.hypot((candidate.x - point.x) * 100, (candidate.y - point.y) * 100) < 6
            );
            if (hit >= 0) {
              activePointRef.current = hit;
              event.currentTarget.setPointerCapture(event.pointerId);
              return;
            }
            if (points.length >= 12) return;
            const next = [...points, point];
            updateCurve(next);
            activePointRef.current = next
              .slice()
              .sort((left, right) => left.x - right.x)
              .findIndex((candidate) => Math.abs(candidate.x - point.x) < 1e-9);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (activePointRef.current === null) return;
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const point = pointFromEvent(event);
            const next = points.map((candidate, index) =>
              index === activePointRef.current ? point : candidate
            );
            updateCurve(next);
          }}
          onPointerUp={() => {
            activePointRef.current = null;
          }}
          onPointerCancel={() => {
            activePointRef.current = null;
          }}
        >
          <polyline
            points={points.map((point) => `${point.x * 100},${(1 - point.y) * 100}`).join(" ")}
            fill="none"
            stroke="#f5b642"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          {points.map((point, index) => (
            <circle
              key={`${index}-${point.x}`}
              cx={point.x * 100}
              cy={(1 - point.y) * 100}
              r={2}
              fill="#f5b642"
              onDoubleClick={(event) => {
                event.stopPropagation();
                if (points.length <= 2) return;
                updateCurve(points.filter((_, pointIndex) => pointIndex !== index));
              }}
            />
          ))}
        </svg>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-medium text-zinc-300">HSL secondary</h4>
        <div className="flex flex-wrap gap-1">
          {SECONDARY_COLORS.map(({ key, label }) => {
            const active = secondary.colors.includes(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  const next = active
                    ? secondary.colors.filter((color) => color !== key)
                    : [...secondary.colors, key];
                  if (next.length === 0) return;
                  onChange({ secondary: { ...secondary, colors: next } });
                }}
                className={`rounded border px-2 py-0.5 text-[10px] ${
                  active
                    ? "border-amber-500 bg-amber-500/15 text-amber-200"
                    : "border-zinc-700 text-zinc-400 hover:bg-zinc-800"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        {(["hue", "saturation", "intensity"] as const).map((channel) => (
          <label key={channel} className="flex items-center gap-2 text-[10px] text-zinc-400">
            <span className="w-16 capitalize">{channel}</span>
            <input
              type="range"
              min={channel === "hue" ? -180 : -1}
              max={channel === "hue" ? 180 : 1}
              step={channel === "hue" ? 1 : 0.01}
              value={secondary[channel]}
              onChange={(event) => onChange({
                secondary: { ...secondary, [channel]: Number(event.target.value) },
              })}
              className="flex-1 accent-amber-500"
            />
            <span className="w-10 text-right text-zinc-500">
              {channel === "hue" ? `${secondary[channel].toFixed(0)}°` : secondary[channel].toFixed(2)}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
