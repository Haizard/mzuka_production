import type { VideoEditPlan } from "@/lib/video-edit-plan";

export function buildLivePreviewFilters(plan: VideoEditPlan | null): string[] {
  if (!plan) return [];
  const filters: string[] = [];
  const segment = plan.segments?.[0];
  if (segment?.grade) {
    const g = segment.grade;
    if (g.contrast && g.contrast !== 1) filters.push(`eq=contrast=${g.contrast}`);
    if (g.saturation && g.saturation !== 1) filters.push(`eq=saturation=${g.saturation}`);
  }
  if (segment?.effect && segment.effect !== "none") {
    filters.push(`effect=${segment.effect}`);
  }
  if (plan.masterVolume && plan.masterVolume !== 1) {
    filters.push(`volume=${plan.masterVolume}`);
  }
  return filters;
}

export function isLivePreviewAvailable(): boolean {
  return typeof window !== "undefined";
}
