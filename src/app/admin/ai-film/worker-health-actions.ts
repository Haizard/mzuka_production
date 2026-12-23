"use server";

import { requireAdminAccess } from "@/lib/admin-permissions";
import { loadUnifiedWorkerHealth } from "@/lib/worker-health-server";

export async function getAiFilmWorkerHealthAction() {
  await requireAdminAccess("/admin/ai-film");
  return loadUnifiedWorkerHealth();
}
