/**
 * Shape helpers for the video editor.
 *
 * The `path` shape kind already carries an arbitrary SVG path, so bezier curves
 * are supported at render time. This helper turns a list of bezier control
 * points into an SVG path string so the pen tool (and tests) can build curved
 * shapes without hand-writing SVG.
 */

export type BezierControlPoint = {
  x: number;
  y: number;
  /** Optional cubic control handle leaving this point. */
  cx1?: number;
  cy1?: number;
  /** Optional cubic control handle entering the next point. */
  cx2?: number;
  cy2?: number;
};

function fmt(value: number): string {
  return Number.isFinite(value) ? value.toFixed(4) : "0";
}

/**
 * Build an SVG path string from a list of bezier control points. Consecutive
 * points become cubic bezier segments when both control handles are present,
 * and straight lines otherwise. The path is closed when `close` is true.
 */
export function buildSvgPathFromBezierPoints(
  points: BezierControlPoint[],
  close = true
): string {
  if (!points || points.length === 0) return "";
  const parts: string[] = [`M ${fmt(points[0]!.x)} ${fmt(points[0]!.y)}`];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const hasHandles =
      prev.cx1 !== undefined && prev.cy1 !== undefined &&
      curr.cx2 !== undefined && curr.cy2 !== undefined;
    if (hasHandles) {
      parts.push(
        `C ${fmt(prev.cx1!)} ${fmt(prev.cy1!)} ${fmt(curr.cx2!)} ${fmt(curr.cy2!)} ${fmt(curr.x)} ${fmt(curr.y)}`
      );
    } else {
      parts.push(`L ${fmt(curr.x)} ${fmt(curr.y)}`);
    }
  }
  if (close && points.length > 2) parts.push("Z");
  return parts.join(" ");
}

/** True when the path string contains a cubic bezier command. */
export function hasBezierSegments(path: string): boolean {
  return /\bC\b/i.test(path);
}
