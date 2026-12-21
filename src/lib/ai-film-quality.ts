export type AiFilmProvider = "OPENROUTER" | "GEMINI" | "RUNWAY" | "VEO" | "KLING" | "LUMA" | "FAL" | "COMFYUI" | "BYTEPLUS";
export type AiFilmProviderTask = "SHOT_VIDEO" | "MOTION_REFERENCE" | "LIP_SYNC" | "TRAILER" | "ASSEMBLY";

type Env = Record<string, string | undefined>;

const providerKeys: Record<AiFilmProvider, string[]> = {
  OPENROUTER: ["OPENROUTER_API_KEY"],
  GEMINI: ["GEMINI_API_KEY"],
  RUNWAY: ["RUNWAY_API_KEY"],
  VEO: ["VEO_API_KEY", "GOOGLE_CLOUD_PROJECT"],
  KLING: ["KLING_API_KEY"],
  LUMA: ["LUMA_API_KEY", "LUMA_AGENTS_API_KEY"],
  FAL: ["FAL_KEY", "FAL_API_KEY"],
  COMFYUI: ["COMFYUI_BASE_URL", "COMFYUI_API_KEY"],
  BYTEPLUS: ["BYTEPLUS_API_KEY", "ARK_API_KEY"],
};

const taskOrder: Record<AiFilmProviderTask, AiFilmProvider[]> = {
  SHOT_VIDEO: ["FAL", "BYTEPLUS", "COMFYUI", "OPENROUTER", "GEMINI", "RUNWAY", "VEO", "KLING", "LUMA"],
  MOTION_REFERENCE: ["FAL", "COMFYUI", "BYTEPLUS", "RUNWAY", "KLING", "LUMA", "GEMINI"],
  LIP_SYNC: ["FAL", "RUNWAY", "VEO", "KLING", "GEMINI", "BYTEPLUS"],
  TRAILER: ["FAL", "BYTEPLUS", "COMFYUI", "OPENROUTER", "GEMINI", "RUNWAY", "VEO", "KLING", "LUMA"],
  ASSEMBLY: ["GEMINI"],
};

export function getConfiguredAiFilmProviders(env: Env = process.env) {
  return Object.fromEntries(Object.entries(providerKeys).map(([provider, keys]) => [provider, keys.some((key) => Boolean(env[key]?.trim()))])) as Record<AiFilmProvider, boolean>;
}

export function selectAiFilmProvider(task: AiFilmProviderTask, env: Env = process.env) {
  const configured = getConfiguredAiFilmProviders(env);
  const preferred = env.AI_FILM_PROVIDER?.trim().toUpperCase() as AiFilmProvider | undefined;
  const order = preferred && taskOrder[task].includes(preferred) ? [preferred, ...taskOrder[task].filter((provider) => provider !== preferred)] : taskOrder[task];
  const requestedProvider = order.find((candidate) => configured[candidate]) ?? null;
  const provider = order.find((candidate) => configured[candidate] && ["OPENROUTER", "GEMINI", "RUNWAY", "LUMA", "FAL", "BYTEPLUS", "COMFYUI"].includes(candidate)) ?? null;
  return {
    configured,
    provider: requestedProvider ?? provider,
    activeProvider: provider,
    requestedProvider,
    task,
    adapterReady: Boolean(provider),
    reason: requestedProvider && requestedProvider !== provider ? `${requestedProvider} is configured, but no executable adapter is available for it; ${provider} is the active fallback.` : provider ? `${provider} worker adapter is active.` : "No configured provider with an active worker adapter is available for this task.",
  };
}

export type AiFilmContinuityInput = {
  characters: Array<{ id: string; name: string; referenceAssetIds: unknown; continuityState: unknown }>;
  locations: Array<{ id: string; name: string; referenceAssetIds?: unknown; continuityState: unknown }>;
  scenes: Array<{ sceneNumber: number; heading: string; continuityIn: unknown; continuityOut: unknown; continuityGraph: unknown; shots: Array<{ id: string; shotNumber: number; characterIds: unknown; continuityIn: unknown; continuityOut: unknown; durationSeconds: number; status: string }> }>;
  voiceRecords: Array<{ shotId: string | null; episodeId: string | null; consentStatus: string; lipSyncStatus: string }>;
  continuityLedger?: unknown;
};

export function validateAiFilmContinuity(input: AiFilmContinuityInput) {
  const warnings: Array<{ severity: "HIGH" | "MEDIUM"; location: string; message: string }> = [];
  const characters = new Map(input.characters.map((character) => [character.id, character]));
  for (const character of input.characters) {
    if (!Array.isArray(character.referenceAssetIds) || character.referenceAssetIds.length === 0) warnings.push({ severity: "HIGH", location: `Character - ${character.name}`, message: "Attach a canonical identity reference before generating more shots." });
    if (!character.continuityState) warnings.push({ severity: "MEDIUM", location: `Character - ${character.name}`, message: "Wardrobe, props, injuries, and performance state are not recorded." });
  }
  for (const scene of input.scenes) {
    const location = `Scene ${scene.sceneNumber} - ${scene.heading}`;
    if (!scene.continuityIn || !scene.continuityOut || !scene.continuityGraph) warnings.push({ severity: "MEDIUM", location, message: "Scene continuity graph is incomplete; validate time, location, wardrobe, props, blocking, and emotional state." });
    for (const shot of scene.shots) {
      const shotLocation = `${location} - Shot ${shot.shotNumber}`;
      if (shot.durationSeconds < 3 || shot.durationSeconds > 15) warnings.push({ severity: "HIGH", location: shotLocation, message: "Shot duration is outside the provider-safe 3-15 second range." });
      if (!shot.continuityIn || !shot.continuityOut) warnings.push({ severity: "MEDIUM", location: shotLocation, message: "Shot has no continuity handoff." });
      const ids = Array.isArray(shot.characterIds) ? shot.characterIds.filter((id): id is string => typeof id === "string") : [];
      for (const id of ids) if (!characters.has(id)) warnings.push({ severity: "HIGH", location: shotLocation, message: "Shot references a character outside the canonical story bible." });
      if (ids.length && shot.status === "APPROVED") {
        const voice = input.voiceRecords.find((record) => record.shotId === shot.id);
        if (voice && (!["GRANTED", "NOT_REQUIRED"].includes(voice.consentStatus) || voice.lipSyncStatus !== "APPROVED")) warnings.push({ severity: "HIGH", location: shotLocation, message: "Voice consent and lip-sync approval must be complete before final approval." });
      }
    }
  }

  const ledgerRoot = input.continuityLedger && typeof input.continuityLedger === "object" && !Array.isArray(input.continuityLedger)
    ? input.continuityLedger as Record<string, unknown>
    : null;
  const events = Array.isArray(ledgerRoot?.events) ? (ledgerRoot!.events as unknown[]) : Array.isArray(input.continuityLedger) ? (input.continuityLedger as unknown[]) : [];
  const eventIds = new Set(events.map((event) => event && typeof event === "object" && typeof (event as any).id === "string" ? (event as any).id : "").filter(Boolean));
  for (const raw of events) {
    if (!raw || typeof raw !== "object") continue;
    const event = raw as { id?: string; type?: string; title?: string; paysOffEventId?: string; episodeNumber?: number };
    if (event.type === "PAYOFF" && !event.paysOffEventId) warnings.push({ severity: "MEDIUM", location: `Ledger - ep ${event.episodeNumber ?? "?"}`, message: `Payoff "${event.title ?? event.id ?? "event"}" has no paysOffEventId link.` });
    if (event.paysOffEventId && !eventIds.has(event.paysOffEventId)) warnings.push({ severity: "HIGH", location: `Ledger - ep ${event.episodeNumber ?? "?"}`, message: `Event "${event.title ?? event.id ?? "event"}" references missing planted event ${event.paysOffEventId}.` });
  }

  return { warnings, pass: !warnings.some((warning) => warning.severity === "HIGH") };
}

export function buildShotContinuityPrompt(input: { basePrompt: string; characterStates: string[]; locationState?: string; continuityIn?: unknown; continuityOut?: unknown; cameraDirection?: string | null }) {
  return [input.basePrompt, `CANONICAL CHARACTER STATES: ${input.characterStates.join(" | ") || "none"}`, `LOCATION STATE: ${input.locationState ?? "preserve the established location"}`, `CONTINUITY IN: ${JSON.stringify(input.continuityIn)}`, `CONTINUITY OUT: ${JSON.stringify(input.continuityOut)}`, `CAMERA/BLOCKING: ${input.cameraDirection ?? "preserve screen direction and eyelines"}`, "Do not change face, age, wardrobe, props, location geography, lighting direction, or screen direction unless explicitly stated."] .join("\n");
}

export function compareAiFilmShotRevisions(revisions: Array<{ id: string; status: string; outputKey: string | null; createdAt: Date | string; result: unknown; error: string | null }>) {
  return revisions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((revision, index) => ({ ...revision, revisionNumber: revisions.length - index, hasOutput: Boolean(revision.outputKey), resultSummary: revision.result && typeof revision.result === "object" ? revision.result : null }));
}

export function buildAiFilmPackageRecipe(input: { packageType: "TRAILER" | "TEASER" | "VERTICAL" | "CAPTIONS"; aspectRatio?: string | null; captionsIncluded: boolean; shots: Array<{ id: string; shotNumber: number; prompt: string; durationSeconds: number; selectedOutputKey: string | null }> }) {
  const limit = input.packageType === "TRAILER" ? 12 : input.packageType === "TEASER" ? 6 : input.packageType === "VERTICAL" ? 8 : input.shots.length;
  const selected = input.shots.filter((shot) => shot.selectedOutputKey).slice(0, limit);
  return {
    version: 1,
    packageType: input.packageType,
    aspectRatio: input.aspectRatio ?? (input.packageType === "VERTICAL" ? "9:16" : "16:9"),
    captionsIncluded: input.captionsIncluded || input.packageType === "CAPTIONS",
    shotIds: selected.map((shot) => shot.id),
    totalSourceSeconds: selected.reduce((total, shot) => total + shot.durationSeconds, 0),
    editDirection: input.packageType === "CAPTIONS" ? "Preserve the approved edit and burn in the reviewed caption track." : "Open on the strongest approved image, build escalating emotional beats, and end on a clean title-safe moment.",
    generated: false,
  };
}
