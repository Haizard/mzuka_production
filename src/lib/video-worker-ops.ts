export type HostEncoderCapabilities = {
  nvenc: boolean;
  qsv: boolean;
  videotoolbox: boolean;
};

export const DEFAULT_HOST_ENCODER_CAPABILITIES: HostEncoderCapabilities = {
  nvenc: false,
  qsv: false,
  videotoolbox: false,
};

const SOFTWARE_ENCODERS = new Set(["libx264", "libx265"]);

export function resolveEncoder(
  preference: string | undefined,
  capabilities: HostEncoderCapabilities = DEFAULT_HOST_ENCODER_CAPABILITIES
): { encoder: string; usedHardware: boolean; fellBack: boolean } {
  const requested = (preference ?? "libx264").toLowerCase();
  if (SOFTWARE_ENCODERS.has(requested)) {
    return { encoder: requested, usedHardware: false, fellBack: false };
  }
  if (requested.includes("nvenc") && capabilities.nvenc) {
    return { encoder: requested, usedHardware: true, fellBack: false };
  }
  if (requested.includes("qsv") && capabilities.qsv) {
    return { encoder: requested, usedHardware: true, fellBack: false };
  }
  if ((requested.includes("vt") || requested.includes("videotoolbox")) && capabilities.videotoolbox) {
    return { encoder: requested, usedHardware: true, fellBack: false };
  }
  // hardware requested but not available: fall back to software
  if (!SOFTWARE_ENCODERS.has(requested)) {
    return { encoder: "libx264", usedHardware: false, fellBack: true };
  }
  return { encoder: requested, usedHardware: false, fellBack: false };
}

export function isStuckJob(
  heartbeatAt: Date | string | null | undefined,
  timeoutMs: number,
  now: Date | string = new Date()
): boolean {
  if (!heartbeatAt) return false; // never started heartbeat; handled separately
  const ms = (typeof now === "string" ? new Date(now) : now).getTime() - (typeof heartbeatAt === "string" ? new Date(heartbeatAt) : heartbeatAt).getTime();
  return ms > timeoutMs;
}

export const STUCK_JOB_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes without heartbeat

export function computeAgedPriority(basePriority: number, createdAt: Date | string, now: Date | string = new Date()): number {
  const ageMinutes = ((typeof now === "string" ? new Date(now) : now).getTime() - (typeof createdAt === "string" ? new Date(createdAt) : createdAt).getTime()) / 60000;
  const aging = Math.floor(ageMinutes / 10); // +1 per 10 minutes, capped
  return basePriority + Math.min(aging, 6);
}

export type QueueHealth = {
  oldestQueuedSeconds: number | null;
  queuedCount: number;
  stuckJobIds: string[];
  failedLast24h: number;
};

export function buildQueueHealth(input: {
  queuedJobs: Array<{ createdAt: Date | string }>;
  processingJobs: Array<{ id: string; heartbeatAt: Date | string | null }>;
  failedLast24h: number;
  now?: Date | string;
  stuckTimeoutMs?: number;
}): QueueHealth {
  const now = input.now ?? new Date();
  const nowDate = typeof now === "string" ? new Date(now) : now;
  const oldest = input.queuedJobs.reduce<Date | null>((acc, job) => {
    const d = typeof job.createdAt === "string" ? new Date(job.createdAt) : job.createdAt;
    if (!acc || d < acc) return d;
    return acc;
  }, null);
  const oldestQueuedSeconds = oldest ? Math.floor((nowDate.getTime() - oldest.getTime()) / 1000) : null;
  const stuckJobIds = input.processingJobs
    .filter((j) => isStuckJob(j.heartbeatAt, input.stuckTimeoutMs ?? STUCK_JOB_TIMEOUT_MS, nowDate))
    .map((j) => j.id);
  return {
    oldestQueuedSeconds,
    queuedCount: input.queuedJobs.length,
    stuckJobIds,
    failedLast24h: input.failedLast24h,
  };
}

export function enforceExportHdrPolicy(input: {
  presetAllowsHdr: boolean;
  sourceHdr: Array<"sdr" | "hlg" | "pq">;
  baseOutputHdr: "sdr" | "hlg" | "pq";
}) {
  const hdrSourcesPresent = input.sourceHdr.some((mode) => mode !== "sdr");
  const forceSdr = !input.presetAllowsHdr && (input.baseOutputHdr !== "sdr" || hdrSourcesPresent);
  return {
    outputHdr: forceSdr ? "sdr" as const : input.baseOutputHdr,
    toneMapSources: forceSdr ? input.sourceHdr.map((mode) => mode !== "sdr") : input.sourceHdr.map((mode) => input.baseOutputHdr === "sdr" && mode !== "sdr"),
    forcedSdr: forceSdr,
    hdrSourcesPresent,
  };
}

export function makeRunReport(input: {
  stageTimings: Record<string, number>;
  encoder: string;
  usedHardware: boolean;
  aiUnits?: number;
  aiCostUsdEstimate?: number;
  outputBytes?: number;
  warnings?: string[];
  renderSource?: "proxy" | "original";
  presetId?: string | null;
}): Record<string, unknown> {
  return {
    stageTimings: input.stageTimings,
    encoder: input.encoder,
    usedHardware: input.usedHardware,
    aiUnits: input.aiUnits ?? 0,
    aiCostUsdEstimate: input.aiCostUsdEstimate ?? 0,
    outputBytes: input.outputBytes ?? 0,
    warnings: input.warnings ?? [],
    renderSource: input.renderSource ?? "original",
    presetId: input.presetId ?? null,
    recordedAt: new Date().toISOString(),
  };
}
