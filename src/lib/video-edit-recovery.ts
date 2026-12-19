import type { VideoEditPlan } from "@/lib/video-edit-plan";

export type PlanHistory = {
  past: VideoEditPlan[];
  future: VideoEditPlan[];
};

export type RecoveredPlan = {
  plan: VideoEditPlan;
  history: PlanHistory;
  savedAt: string;
};

const STORAGE_PREFIX = "mg.video-editor.recovery.";

function storageKey(jobId: string): string {
  return `${STORAGE_PREFIX}${jobId}`;
}

function hasStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function savePlanRecovery(
  jobId: string,
  plan: VideoEditPlan | null,
  history: PlanHistory = { past: [], future: [] }
): boolean {
  if (!hasStorage() || !jobId || !plan) return false;
  try {
    const payload: RecoveredPlan = {
      plan,
      history: {
        past: history.past.slice(-50),
        future: history.future.slice(0, 50),
      },
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(storageKey(jobId), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadPlanRecovery(jobId: string): RecoveredPlan | null {
  if (!hasStorage() || !jobId) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(jobId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RecoveredPlan;
    if (!parsed || !parsed.plan) return null;
    return {
      plan: parsed.plan,
      history: parsed.history ?? { past: [], future: [] },
      savedAt: parsed.savedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearPlanRecovery(jobId: string): void {
  if (!hasStorage() || !jobId) return;
  try {
    window.localStorage.removeItem(storageKey(jobId));
  } catch {
    // ignore
  }
}

export function listRecoveredJobs(): string[] {
  if (!hasStorage()) return [];
  const out: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        out.push(key.slice(STORAGE_PREFIX.length));
      }
    }
  } catch {
    // ignore
  }
  return out;
}
