import type { VideoEditPlan } from "@/lib/video-edit-plan";

export type PlanVersion = {
  id: string;
  name: string;
  parentVersionId: string | null;
  plan: VideoEditPlan;
  createdAt: string;
};

export function createVersion(
  name: string,
  plan: VideoEditPlan,
  parentVersionId: string | null = null
): PlanVersion {
  return {
    id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    parentVersionId,
    plan,
    createdAt: new Date().toISOString(),
  };
}

export function listVersions(versions: PlanVersion[]): PlanVersion[] {
  return [...versions].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function findVersion(versions: PlanVersion[], id: string): PlanVersion | undefined {
  return versions.find((v) => v.id === id);
}

export function branchFromVersion(
  versions: PlanVersion[],
  sourceId: string,
  newName: string
): PlanVersion | null {
  const source = findVersion(versions, sourceId);
  if (!source) return null;
  return createVersion(newName, source.plan, sourceId);
}
