/**
 * Log / flat camera transfer to Rec.709 display curves.
 *
 * These are sampled 1D curves used when no camera LUT file is present. They
 * are deliberately small, documented approximations: a full conversion needs
 * the manufacturer's 3D LUT (gamut plus tone). The curve fixes the flat,
 * low-contrast log look and gets the image into a gradeable Rec.709 space.
 */

export const VIDEO_LOG_MODES = [
  "rec709",
  "slog3",
  "slog2",
  "vlog",
  "clog3",
  "clog2",
  "flog2",
  "nlog_raw",
  "dlog",
  "hlg",
  "braw",
  "flat",
] as const;

export type VideoLogMode = (typeof VIDEO_LOG_MODES)[number];

export type LogCurvePoint = { x: number; y: number };

/** Normalised log-encoded input (x) to Rec.709 display output (y), 0..1. */
const LOG_CURVES: Record<Exclude<VideoLogMode, "rec709">, LogCurvePoint[]> = {
  slog3: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.02 }, { x: 0.2, y: 0.1 }, { x: 0.3, y: 0.22 },
    { x: 0.4, y: 0.37 }, { x: 0.5, y: 0.52 }, { x: 0.6, y: 0.65 }, { x: 0.7, y: 0.77 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  slog2: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.01 }, { x: 0.2, y: 0.08 }, { x: 0.3, y: 0.2 },
    { x: 0.4, y: 0.35 }, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.64 }, { x: 0.7, y: 0.76 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  vlog: [
    { x: 0, y: 0.02 }, { x: 0.1, y: 0.05 }, { x: 0.2, y: 0.12 }, { x: 0.3, y: 0.24 },
    { x: 0.4, y: 0.38 }, { x: 0.5, y: 0.53 }, { x: 0.6, y: 0.66 }, { x: 0.7, y: 0.77 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  clog3: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.03 }, { x: 0.2, y: 0.11 }, { x: 0.3, y: 0.23 },
    { x: 0.4, y: 0.37 }, { x: 0.5, y: 0.52 }, { x: 0.6, y: 0.65 }, { x: 0.7, y: 0.77 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  clog2: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.02 }, { x: 0.2, y: 0.09 }, { x: 0.3, y: 0.2 },
    { x: 0.4, y: 0.34 }, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.64 }, { x: 0.7, y: 0.77 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  flog2: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.02 }, { x: 0.2, y: 0.1 }, { x: 0.3, y: 0.21 },
    { x: 0.4, y: 0.36 }, { x: 0.5, y: 0.52 }, { x: 0.6, y: 0.66 }, { x: 0.7, y: 0.78 },
    { x: 0.8, y: 0.88 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  nlog_raw: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.02 }, { x: 0.2, y: 0.1 }, { x: 0.3, y: 0.22 },
    { x: 0.4, y: 0.37 }, { x: 0.5, y: 0.53 }, { x: 0.6, y: 0.66 }, { x: 0.7, y: 0.78 },
    { x: 0.8, y: 0.88 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  dlog: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.03 }, { x: 0.2, y: 0.11 }, { x: 0.3, y: 0.24 },
    { x: 0.4, y: 0.38 }, { x: 0.5, y: 0.53 }, { x: 0.6, y: 0.66 }, { x: 0.7, y: 0.78 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  hlg: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.05 }, { x: 0.2, y: 0.13 }, { x: 0.3, y: 0.24 },
    { x: 0.4, y: 0.36 }, { x: 0.5, y: 0.48 }, { x: 0.6, y: 0.6 }, { x: 0.7, y: 0.71 },
    { x: 0.8, y: 0.82 }, { x: 0.9, y: 0.92 }, { x: 1, y: 1 },
  ],
  braw: [
    { x: 0, y: 0 }, { x: 0.1, y: 0.02 }, { x: 0.2, y: 0.1 }, { x: 0.3, y: 0.22 },
    { x: 0.4, y: 0.37 }, { x: 0.5, y: 0.52 }, { x: 0.6, y: 0.65 }, { x: 0.7, y: 0.77 },
    { x: 0.8, y: 0.87 }, { x: 0.9, y: 0.95 }, { x: 1, y: 1 },
  ],
  flat: [
    { x: 0, y: 0.04 }, { x: 0.2, y: 0.16 }, { x: 0.4, y: 0.36 }, { x: 0.6, y: 0.58 },
    { x: 0.8, y: 0.82 }, { x: 1, y: 1 },
  ],
};

/**
 * Curve points for a log mode, with an optional exposure offset in stops
 * (positive lifts, negative darkens). Rec.709 returns an empty list because
 * no conversion is needed.
 */
export function getLogConversionCurvePoints(
  logMode: VideoLogMode,
  exposureOffset = 0
): LogCurvePoint[] {
  if (logMode === "rec709") return [];
  const gain = 2 ** Math.max(-2, Math.min(2, exposureOffset));
  return LOG_CURVES[logMode].map((point) => ({
    x: point.x,
    y: Number(Math.max(0, Math.min(1, point.y * gain)).toFixed(3)),
  }));
}
