import type { VideoEditPlan } from "@/lib/video-edit-plan";

export type SyncedProject = {
  id: string;
  name: string;
  plan: VideoEditPlan;
  updatedAt: string;
  version: number;
};

export function serializeProject(project: SyncedProject): string {
  return JSON.stringify(project);
}

export function deserializeProject(raw: string): SyncedProject | null {
  try {
    const parsed = JSON.parse(raw) as SyncedProject;
    if (!parsed || !parsed.id || !parsed.plan) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function mergeProjects(local: SyncedProject, remote: SyncedProject): SyncedProject {
  // Last-write-wins by updatedAt, but keep the higher version on tie.
  if (remote.updatedAt > local.updatedAt) return remote;
  if (local.updatedAt > remote.updatedAt) return local;
  return remote.version >= local.version ? remote : local;
}

export function projectDiff(local: SyncedProject, remote: SyncedProject): string[] {
  const changes: string[] = [];
  if (local.plan.title !== remote.plan.title) changes.push("title");
  if (JSON.stringify(local.plan.segments) !== JSON.stringify(remote.plan.segments)) changes.push("segments");
  if (JSON.stringify(local.plan.tracks) !== JSON.stringify(remote.plan.tracks)) changes.push("tracks");
  if (local.plan.markers.length !== remote.plan.markers.length) changes.push("markers");
  return changes;
}
