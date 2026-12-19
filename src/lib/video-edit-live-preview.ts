import type { VideoEditPlan } from "@/lib/video-edit-plan";

/**
 * Valid FFmpeg filter chain for a single grade. The second eq is replaced with a
 * single eq call and video-unsupported filters (effect, volume) are not emitted.
 */
export function buildLivePreviewFilters(plan: VideoEditPlan | null): string[] {
  if (!plan) return [];
  const filters: string[] = [];
  const segment = plan.segments?.[0];
  if (segment?.grade) {
    const g = segment.grade;
    const eq: string[] = [];
    if (g.contrast && g.contrast !== 1) eq.push(`contrast=${g.contrast}`);
    if (g.saturation && g.saturation !== 1) eq.push(`saturation=${g.saturation}`);
    if (g.exposure && g.exposure !== 0) {
      const brightness = Math.max(0, Math.min(2, 1 + g.exposure * 0.25));
      eq.push(`brightness=${brightness.toFixed(3)}`);
    }
    if (eq.length) filters.push(`eq=${eq.join(":")}`);
  }
  return filters;
}

/**
 * CSS filter that approximates the grade of the segment at `timeSeconds`, so
 * the browser preview shows unsaved grades immediately. This is an
 * approximation of the rendered FFmpeg grade.
 */
export function buildLivePreviewCssFilter(plan: VideoEditPlan | null, timeSeconds = 0): string {
  if (!plan || plan.segments.length === 0) return "";
  let elapsed = 0;
  const segment = plan.segments.find((item) => {
    const length = Math.max(0, item.endSeconds - item.startSeconds) / (item.speed || 1);
    const start = elapsed;
    elapsed += length;
    return timeSeconds >= start && timeSeconds < elapsed;
  }) ?? plan.segments[plan.segments.length - 1];
  const g = segment.grade;
  if (!g) return "";
  const parts: string[] = [];
  if (g.exposure) parts.push(`brightness(${Math.max(0.2, 1 + g.exposure * 0.25).toFixed(3)})`);
  if (g.contrast && g.contrast !== 1) parts.push(`contrast(${g.contrast.toFixed(3)})`);
  if (g.saturation !== undefined && g.saturation !== 1) parts.push(`saturate(${g.saturation.toFixed(3)})`);
  if (g.temperature) parts.push(`hue-rotate(${(g.temperature * 18).toFixed(1)}deg)`);
  if (g.tint) parts.push(`hue-rotate(${(g.tint * 10).toFixed(1)}deg)`);
  return parts.join(" ");
}

export function isLivePreviewAvailable(): boolean {
  return typeof window !== "undefined";
}
