import { buildAiFilmPresetPromptBlock } from "@/lib/ai-film-presets";

export type AiFilmProvider = "OPENROUTER" | "GEMINI" | "RUNWAY" | "VEO" | "KLING" | "LUMA" | "FAL" | "MINIMAX" | "COMFYUI" | "BYTEPLUS";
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
  MINIMAX: ["MINIMAX_API_KEY"],
  COMFYUI: ["COMFYUI_BASE_URL", "COMFYUI_API_KEY"],
  BYTEPLUS: ["BYTEPLUS_API_KEY", "ARK_API_KEY"],
};

const taskOrder: Record<AiFilmProviderTask, AiFilmProvider[]> = {
  // OpenRouter fronts multiple cinematic video models (Veo, Hailuo, Seedance, Grok,
  // Wan) on one credit balance, so it is the least fragile default when available.
  // Direct MiniMax video is still preferred when OpenRouter is not configured.
  SHOT_VIDEO: ["OPENROUTER", "MINIMAX", "FAL", "BYTEPLUS", "COMFYUI", "GEMINI", "RUNWAY", "VEO", "KLING", "LUMA"],
  MOTION_REFERENCE: ["MINIMAX", "FAL", "COMFYUI", "BYTEPLUS", "RUNWAY", "KLING", "LUMA", "GEMINI"],
  LIP_SYNC: ["MINIMAX", "FAL", "RUNWAY", "VEO", "KLING", "GEMINI", "BYTEPLUS"],
  TRAILER: ["MINIMAX", "FAL", "BYTEPLUS", "COMFYUI", "OPENROUTER", "GEMINI", "RUNWAY", "VEO", "KLING", "LUMA"],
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
  const provider = order.find((candidate) => configured[candidate] && ["OPENROUTER", "GEMINI", "RUNWAY", "LUMA", "FAL", "MINIMAX", "BYTEPLUS", "COMFYUI"].includes(candidate)) ?? null;
  return {
    configured,
    provider: provider ?? requestedProvider,
    activeProvider: provider,
    requestedProvider,
    task,
    adapterReady: Boolean(provider),
    reason: requestedProvider && requestedProvider !== provider ? `${requestedProvider} is configured, but no executable adapter is available for it; ${provider} is the active fallback.` : provider ? `${provider} worker adapter is active.` : "No configured provider with an active worker adapter is available for this task.",
  };
}

export type AiFilmContinuityInput = {
  characters: Array<{ id: string; name: string; referenceAssetIds: unknown; lockedReferenceAssetId?: string | null; continuityState: unknown }>;
  locations: Array<{ id: string; name: string; referenceAssetIds?: unknown; lockedReferenceAssetId?: string | null; continuityState: unknown }>;
  props?: Array<{ id: string; name: string; referenceAssetIds?: unknown; lockedReferenceAssetId?: string | null; continuityState?: unknown }>;
  scenes: Array<{ sceneNumber: number; heading: string; continuityIn: unknown; continuityOut: unknown; continuityGraph: unknown; shots: Array<{ id: string; shotNumber: number; characterIds: unknown; propIds?: unknown; continuityIn: unknown; continuityOut: unknown; durationSeconds: number; status: string }> }>;
  voiceRecords: Array<{ shotId: string | null; episodeId: string | null; consentStatus: string; lipSyncStatus: string }>;
  continuityLedger?: unknown;
};

export function validateAiFilmContinuity(input: AiFilmContinuityInput) {
  const warnings: Array<{ severity: "HIGH" | "MEDIUM"; location: string; message: string }> = [];
  const characters = new Map(input.characters.map((character) => [character.id, character]));
  const props = new Map((input.props ?? []).map((prop) => [prop.id, prop]));
  for (const character of input.characters) {
    if ((!Array.isArray(character.referenceAssetIds) || character.referenceAssetIds.length === 0) && !character.lockedReferenceAssetId) warnings.push({ severity: "HIGH", location: `Character - ${character.name}`, message: "Attach a canonical identity reference before generating more shots." });
    if (!character.continuityState) warnings.push({ severity: "MEDIUM", location: `Character - ${character.name}`, message: "Wardrobe, props, injuries, and performance state are not recorded." });
  }
  for (const prop of input.props ?? []) {
    if ((!Array.isArray(prop.referenceAssetIds) || prop.referenceAssetIds.length === 0) && !prop.lockedReferenceAssetId) warnings.push({ severity: "MEDIUM", location: `Prop - ${prop.name}`, message: "Attach a prop reference image so the prop stays consistent between shots." });
    if (!prop.continuityState) warnings.push({ severity: "MEDIUM", location: `Prop - ${prop.name}`, message: "Prop material, condition, and owner state are not recorded." });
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
      const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((id): id is string => typeof id === "string") : [];
      for (const id of propIds) if (!props.has(id)) warnings.push({ severity: "HIGH", location: shotLocation, message: "Shot references a prop outside the canonical prop inventory." });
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

export type AiFilmQaCategory = "IDENTITY" | "CAMERA" | "ENVIRONMENT" | "SCRIPT" | "CONTINUITY" | "DURATION" | "LEDGER";

export type AiFilmQaIssue = { severity: "HIGH" | "MEDIUM"; category?: AiFilmQaCategory; message: string };

export type AiFilmStoryBibleLike = {
  logline?: string;
  characters?: Array<{ name: string; role?: string; visualDescription?: string; continuityState?: unknown }>;
  locations?: Array<{ name: string; visualDescription?: string; continuityState?: unknown }>;
  props?: Array<{ name: string; visualDescription?: string; continuityState?: unknown }>;
  episodes?: Array<{ episodeNumber: number; title?: string; hook?: string; cliffhanger?: string; callbackEventIds?: string[]; plantsEventIds?: string[]; characterNames?: string[]; locationNames?: string[] }>;
  continuityLedger?: unknown;
};

export function validateAiFilmStoryBibleReferences(story: AiFilmStoryBibleLike) {
  const errors: string[] = [];
  const warnings: Array<{ severity: "HIGH" | "MEDIUM"; location: string; message: string; category: AiFilmQaCategory }> = [];
  const episodes = story.episodes ?? [];
  const episodeNumbers = new Set(episodes.map((episode) => episode.episodeNumber));
  const characterNames = new Set((story.characters ?? []).map((character) => character.name));
  const locationNames = new Set((story.locations ?? []).map((location) => location.name));
  const events = normalizeAiFilmLedgerEvents(story.continuityLedger);
  const rawEvents = (() => {
    const root = story.continuityLedger && typeof story.continuityLedger === "object" && !Array.isArray(story.continuityLedger) ? story.continuityLedger as Record<string, unknown> : null;
    return Array.isArray(root?.events) ? root!.events as unknown[] : Array.isArray(story.continuityLedger) ? story.continuityLedger as unknown[] : [];
  })();
  const seenIds = new Set<string>();
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== "object") continue;
    const event = raw as Record<string, unknown>;
    const id = typeof event.id === "string" ? event.id : "";
    const title = typeof event.title === "string" ? event.title : id || "event";
    const type = typeof event.type === "string" ? event.type : "";
    const episodeNumber = typeof event.episodeNumber === "number" ? event.episodeNumber : null;
    if (id && seenIds.has(id)) errors.push(`Continuity ledger event id "${id}" is duplicated.`);
    if (id) seenIds.add(id);
    if (type === "PAYOFF" && typeof event.paysOffEventId !== "string") errors.push(`Payoff "${title}" must link to a planted event via paysOffEventId.`);
    if (typeof event.paysOffEventId === "string" && event.paysOffEventId && !rawEvents.some((candidate) => candidate && typeof candidate === "object" && (candidate as Record<string, unknown>).id === event.paysOffEventId)) {
      errors.push(`Event "${title}" pays off missing event ${event.paysOffEventId}.`);
    }

    if (episodeNumber && episodeNumbers.size > 0 && !episodeNumbers.has(episodeNumber)) warnings.push({ severity: "MEDIUM", location: `Ledger - ${title}`, message: `Event is scheduled for episode ${episodeNumber}, which is outside the episode outline.`, category: "LEDGER" });
    if (type === "PAYOFF" && typeof event.paysOffEventId === "string" && event.paysOffEventId) {
      const target = rawEvents.find((candidate) => candidate && typeof candidate === "object" && (candidate as Record<string, unknown>).id === event.paysOffEventId) as Record<string, unknown> | undefined;
      const targetEpisode = typeof target?.episodeNumber === "number" ? target.episodeNumber : null;
      if (targetEpisode && episodeNumber && targetEpisode > episodeNumber) warnings.push({ severity: "MEDIUM", location: `Ledger - ${title}`, message: `Payoff is scheduled before its planted event in episode ${targetEpisode}.`, category: "LEDGER" });
    }
    const names = Array.isArray(event.characterNames) ? event.characterNames.filter((name): name is string => typeof name === "string") : [];
    for (const name of names) if (characterNames.size > 0 && !characterNames.has(name)) warnings.push({ severity: "MEDIUM", location: `Ledger - ${title}`, message: `Event references unknown character "${name}".`, category: "LEDGER" });
    const places = Array.isArray(event.locationNames) ? event.locationNames.filter((name): name is string => typeof name === "string") : [];
    for (const name of places) if (locationNames.size > 0 && !locationNames.has(name)) warnings.push({ severity: "MEDIUM", location: `Ledger - ${title}`, message: `Event references unknown location "${name}".`, category: "LEDGER" });
  }
  for (const episode of episodes) {
    const location = `Episode ${episode.episodeNumber}`;
    if (!episode.hook || episode.hook.trim().length < 5) warnings.push({ severity: "MEDIUM", location, message: "Episode has no audience hook.", category: "SCRIPT" });
    if (!episode.cliffhanger || episode.cliffhanger.trim().length < 5) warnings.push({ severity: "MEDIUM", location, message: "Episode has no cliffhanger.", category: "SCRIPT" });
    for (const id of episode.callbackEventIds ?? []) if (id && !seenIds.has(id)) errors.push(`Episode ${episode.episodeNumber} callback references missing ledger event ${id}.`);
    for (const id of episode.plantsEventIds ?? []) if (id && !seenIds.has(id)) errors.push(`Episode ${episode.episodeNumber} plant references missing ledger event ${id}.`);
    for (const name of episode.characterNames ?? []) if (characterNames.size > 0 && !characterNames.has(name)) errors.push(`Episode ${episode.episodeNumber} references character "${name}" missing from the story bible.`);
    for (const name of episode.locationNames ?? []) if (locationNames.size > 0 && !locationNames.has(name)) errors.push(`Episode ${episode.episodeNumber} references location "${name}" missing from the story bible.`);
  }
  const payoffCount = events.filter((event) => event.type === "PAYOFF").length;
  const plantCount = events.filter((event) => event.type === "PLANT").length;
  if (plantCount > 0 && payoffCount === 0) warnings.push({ severity: "MEDIUM", location: "Continuity ledger", message: "The ledger plants events but contains no payoff yet.", category: "LEDGER" });
  return { errors, warnings, pass: errors.length === 0, stats: { events: events.length, plants: plantCount, payoffs: payoffCount, reminders: events.filter((event) => event.type === "REMIND").length } };
}

function asObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function resolveAiFilmEpisodeVariantState(baseState: unknown, episodeVariants: unknown, episodeNumber?: number | null) {
  const base = asObject(baseState) ?? {};
  if (!episodeNumber) return { state: Object.keys(base).length ? base : null, variant: null as Record<string, unknown> | null };
  const variants = episodeVariants;
  let variant: Record<string, unknown> | null = null;
  if (Array.isArray(variants)) {
    const match = variants.find((entry) => {
      const obj = asObject(entry);
      const n = obj?.episodeNumber ?? obj?.episode;
      return typeof n === "number" ? n === episodeNumber : typeof n === "string" ? Number(n) === episodeNumber : false;
    });
    variant = asObject(match);
  } else {
    const obj = asObject(variants);
    if (obj) {
      variant = asObject(obj[String(episodeNumber)]) ?? asObject(obj[`ep${episodeNumber}`]) ?? asObject(obj[`episode${episodeNumber}`]);
      if (!variant) {
        const match = Object.entries(obj).find(([key]) => Number(key) === episodeNumber);
        variant = match ? asObject(match[1]) : null;
      }
    }
  }
  if (!variant) return { state: Object.keys(base).length ? base : null, variant: null };
  const merged = { ...base, ...variant };
  return { state: merged, variant };
}

export function buildAiFilmShotStateSnapshot(input: {
  shot: { shotNumber: number; locationName?: string | null; characterNames: string[]; propNames?: string[]; continuityIn?: unknown; continuityOut?: unknown };
  characters: Array<{ name: string; visualDescription?: string; continuityState?: unknown; episodeVariants?: unknown }>;
  locations: Array<{ name: string; visualDescription?: string; continuityState?: unknown; episodeVariants?: unknown }>;
  props?: Array<{ name: string; visualDescription?: string; continuityState?: unknown; episodeVariants?: unknown }>;
  episodeNumber?: number;
}) {
  const characterByName = new Map(input.characters.map((character) => [character.name, character]));
  const locationByName = new Map(input.locations.map((location) => [location.name, location]));
  const propByName = new Map((input.props ?? []).map((prop) => [prop.name, prop]));
  return {
    episodeNumber: input.episodeNumber ?? null,
    shotNumber: input.shot.shotNumber,
    capturedAt: new Date().toISOString(),
    continuityIn: input.shot.continuityIn ?? null,
    continuityOut: input.shot.continuityOut ?? null,
    characters: input.shot.characterNames.map((name) => {
      const character = characterByName.get(name);
      const resolved = resolveAiFilmEpisodeVariantState(character?.continuityState, character?.episodeVariants, input.episodeNumber);
      return { name, visualDescription: character?.visualDescription ?? null, continuityState: resolved.state, episodeVariant: resolved.variant };
    }),
    location: input.shot.locationName ? (() => {
      const location = locationByName.get(input.shot.locationName!);
      const resolved = resolveAiFilmEpisodeVariantState(location?.continuityState, location?.episodeVariants, input.episodeNumber);
      return { name: input.shot.locationName, visualDescription: location?.visualDescription ?? null, continuityState: resolved.state, episodeVariant: resolved.variant };
    })() : null,
    props: (input.shot.propNames ?? []).map((name) => {
      const prop = propByName.get(name);
      const resolved = resolveAiFilmEpisodeVariantState(prop?.continuityState, prop?.episodeVariants, input.episodeNumber);
      return { name, visualDescription: prop?.visualDescription ?? null, continuityState: resolved.state, episodeVariant: resolved.variant };
    }),
  };
}

export type AiFilmLedgerEvent = {
  id: string;
  type: "PLANT" | "REMIND" | "PAYOFF" | "STATE_CHANGE" | "REVEAL" | "PROMISE";
  title: string;
  description?: string;
  episodeNumber: number;
  paysOffEventId?: string;
  characterNames?: string[];
  locationNames?: string[];
};

export type AiFilmEpisodeLedgerDigest = {
  episodeNumber: number;
  dueEvents: AiFilmLedgerEvent[];
  callbacks: AiFilmLedgerEvent[];
  plants: AiFilmLedgerEvent[];
  reminders: AiFilmLedgerEvent[];
  payoffs: AiFilmLedgerEvent[];
  reveals: AiFilmLedgerEvent[];
  promises: AiFilmLedgerEvent[];
  stateChanges: AiFilmLedgerEvent[];
};

export function normalizeAiFilmLedgerEvents(continuityLedger: unknown): AiFilmLedgerEvent[] {
  const root = continuityLedger && typeof continuityLedger === "object" && !Array.isArray(continuityLedger)
    ? continuityLedger as Record<string, unknown>
    : null;
  const rawEvents = Array.isArray(root?.events) ? root!.events as unknown[] : Array.isArray(continuityLedger) ? continuityLedger as unknown[] : [];
  const events: AiFilmLedgerEvent[] = [];
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== "object") continue;
    const event = raw as Record<string, unknown>;
    const type = typeof event.type === "string" ? event.type : "";
    if (!["PLANT", "REMIND", "PAYOFF", "STATE_CHANGE", "REVEAL", "PROMISE"].includes(type)) continue;
    const episodeNumber = typeof event.episodeNumber === "number" && Number.isInteger(event.episodeNumber) ? event.episodeNumber : null;
    if (!episodeNumber || episodeNumber < 1) continue;
    events.push({
      id: typeof event.id === "string" ? event.id : `evt-${events.length + 1}`,
      type: type as AiFilmLedgerEvent["type"],
      title: typeof event.title === "string" ? event.title : "Untitled event",
      description: typeof event.description === "string" ? event.description : undefined,
      episodeNumber,
      paysOffEventId: typeof event.paysOffEventId === "string" ? event.paysOffEventId : undefined,
      characterNames: Array.isArray(event.characterNames) ? event.characterNames.filter((name): name is string => typeof name === "string") : [],
      locationNames: Array.isArray(event.locationNames) ? event.locationNames.filter((name): name is string => typeof name === "string") : [],
    });
  }
  return events;
}

export function getAiFilmEpisodeLedgerDigest(continuityLedger: unknown, episodeNumber: number): AiFilmEpisodeLedgerDigest {
  const events = normalizeAiFilmLedgerEvents(continuityLedger);
  const dueEvents = events.filter((event) => event.episodeNumber === episodeNumber);
  const callbacks = events.filter((event) => event.episodeNumber <= episodeNumber && ["PAYOFF", "REVEAL", "REMIND", "PROMISE"].includes(event.type));
  return {
    episodeNumber,
    dueEvents,
    callbacks,
    plants: dueEvents.filter((event) => event.type === "PLANT"),
    reminders: dueEvents.filter((event) => event.type === "REMIND"),
    payoffs: dueEvents.filter((event) => event.type === "PAYOFF"),
    reveals: dueEvents.filter((event) => event.type === "REVEAL"),
    promises: dueEvents.filter((event) => event.type === "PROMISE"),
    stateChanges: dueEvents.filter((event) => event.type === "STATE_CHANGE"),
  };
}

export function validateAiFilmEpisodeLedgerCoverage(input: { continuityLedger: unknown; episodeNumber: number; planText: string }) {
  const warnings: Array<{ severity: "HIGH" | "MEDIUM"; location: string; message: string }> = [];
  const digest = getAiFilmEpisodeLedgerDigest(input.continuityLedger, input.episodeNumber);
  const haystack = input.planText.toLowerCase();
  for (const event of digest.dueEvents) {
    const needles = [event.id, event.title].filter((value): value is string => Boolean(value && value.trim().length >= 3)).map((value) => value.toLowerCase());
    if (needles.length === 0) continue;
    if (!needles.some((needle) => haystack.includes(needle))) {
      warnings.push({ severity: event.type === "PAYOFF" || event.type === "REVEAL" ? "HIGH" : "MEDIUM", location: `Episode ${input.episodeNumber} ledger`, message: `Planned ${event.type.toLowerCase()} "${event.title}" (${event.id}) is not referenced in the episode plan.` });
    }
  }
  const allEvents = normalizeAiFilmLedgerEvents(input.continuityLedger);
  const eventIds = new Set(allEvents.map((event) => event.id));
  for (const event of digest.callbacks) {
    if (event.paysOffEventId && !eventIds.has(event.paysOffEventId)) {
      warnings.push({ severity: "HIGH", location: `Episode ${input.episodeNumber} ledger`, message: `Callback "${event.title}" pays off missing event ${event.paysOffEventId}.` });
    }
  }
  return { warnings, digest, pass: !warnings.some((warning) => warning.severity === "HIGH") };
}

export function buildAiFilmEpisodeStateSnapshots(input: {
  characters: Array<{ name: string; role?: string | null; visualDescription: string; continuityState: unknown }>;
  locations: Array<{ name: string; visualDescription: string; continuityState: unknown }>;
  episodeNumber: number;
  previousSnapshot?: unknown;
}) {
  const previous = input.previousSnapshot && typeof input.previousSnapshot === "object" && !Array.isArray(input.previousSnapshot)
    ? input.previousSnapshot as Record<string, unknown>
    : null;
  const previousCharacters = new Map<string, Record<string, unknown>>();
  if (Array.isArray(previous?.characters)) {
    for (const entry of previous!.characters as unknown[]) {
      if (entry && typeof entry === "object" && typeof (entry as any).name === "string") previousCharacters.set((entry as any).name, entry as Record<string, unknown>);
    }
  }
  const previousLocations = new Map<string, Record<string, unknown>>();
  if (Array.isArray(previous?.locations)) {
    for (const entry of previous!.locations as unknown[]) {
      if (entry && typeof entry === "object" && typeof (entry as any).name === "string") previousLocations.set((entry as any).name, entry as Record<string, unknown>);
    }
  }
  return {
    episodeNumber: input.episodeNumber,
    capturedAt: new Date().toISOString(),
    characters: input.characters.map((character) => ({
      name: character.name,
      role: character.role ?? null,
      visualDescription: character.visualDescription,
      continuityState: character.continuityState ?? null,
      previousState: previousCharacters.get(character.name)?.continuityState ?? null,
    })),
    locations: input.locations.map((location) => ({
      name: location.name,
      visualDescription: location.visualDescription,
      continuityState: location.continuityState ?? null,
      previousState: previousLocations.get(location.name)?.continuityState ?? null,
    })),
  };
}

export function compileAiFilmShotCanonPrompt(input: {
  basePrompt: string;
  characterStates: string[];
  locationState?: string;
  propStates?: string[];
  continuityIn?: unknown;
  continuityOut?: unknown;
  cameraDirection?: string | null;
  stylePreset?: string | null;
  cameraGrammarPreset?: string | null;
  previousShotEndState?: unknown;
  ledgerContext?: unknown;
}) {
  const presetBlock = buildAiFilmPresetPromptBlock({ stylePreset: input.stylePreset, cameraGrammarPreset: input.cameraGrammarPreset });
  const propStates = input.propStates?.filter(Boolean) ?? [];
  return [
    input.basePrompt,
    presetBlock,
    `CANONICAL CHARACTER STATES: ${input.characterStates.join(" | ") || "none"}`,
    propStates.length ? `CANONICAL PROP STATES: ${propStates.join(" | ")}` : "",
    `LOCATION STATE: ${input.locationState ?? "preserve the established location"}`,
    `CONTINUITY IN: ${JSON.stringify(input.continuityIn)}`,
    `CONTINUITY OUT: ${JSON.stringify(input.continuityOut)}`,
    input.previousShotEndState ? `PREVIOUS SHOT END STATE (match at cut): ${JSON.stringify(input.previousShotEndState)}` : "",
    input.ledgerContext ? `CONTINUITY LEDGER CONTEXT: ${JSON.stringify(input.ledgerContext).slice(0, 1600)}` : "",
    `CAMERA/BLOCKING: ${input.cameraDirection ?? "preserve screen direction and eyelines"}`,
    "Do not change face, age, wardrobe, props, location geography, lighting direction, or screen direction unless explicitly stated.",
  ].filter(Boolean).join("\n");
}

export function buildShotContinuityPrompt(input: { basePrompt: string; characterStates: string[]; locationState?: string; propStates?: string[]; continuityIn?: unknown; continuityOut?: unknown; cameraDirection?: string | null; stylePreset?: string | null; cameraGrammarPreset?: string | null; previousShotEndState?: unknown; ledgerContext?: unknown }) {
  return compileAiFilmShotCanonPrompt(input);
}

export function validateAiFilmShotForApproval(input: {
  shot: { durationSeconds: number; prompt: string; cameraDirection: string | null; characterIds: unknown; propIds: unknown; continuityIn: unknown; continuityOut: unknown; keyframeAssetId: string | null };
  characters: Array<{ id: string; name: string; referenceAssetIds: unknown; lockedReferenceAssetId?: string | null }>;
  locations: Array<{ id: string; name: string; referenceAssetIds: unknown; lockedReferenceAssetId?: string | null }>;
  props: Array<{ id: string; name: string; referenceAssetIds: unknown; lockedReferenceAssetId?: string | null }>;
}) {
  const issues: Array<{ severity: "HIGH" | "MEDIUM"; category: AiFilmQaCategory; message: string }> = [];
  const hasRef = (entity: { referenceAssetIds: unknown; lockedReferenceAssetId?: string | null }) => Boolean(entity.lockedReferenceAssetId) || (Array.isArray(entity.referenceAssetIds) && entity.referenceAssetIds.length > 0);
  const shot = input.shot;
  if (shot.durationSeconds < 3 || shot.durationSeconds > 15) issues.push({ severity: "HIGH", category: "DURATION", message: "Shot duration is outside the provider-safe 3-15 second range." });
  if (!shot.prompt || shot.prompt.trim().length < 20) issues.push({ severity: "HIGH", category: "SCRIPT", message: "Shot prompt is too weak to generate a consistent take." });
  if (!shot.cameraDirection || shot.cameraDirection.trim().length < 3) issues.push({ severity: "HIGH", category: "CAMERA", message: "Shot has no camera direction; camera grammar cannot be verified." });
  if (!shot.continuityIn || !shot.continuityOut) issues.push({ severity: "HIGH", category: "CONTINUITY", message: "Shot continuity handoff is incomplete." });
  if (!shot.keyframeAssetId) issues.push({ severity: "HIGH", category: "IDENTITY", message: "Shot has no approved keyframe to anchor identity and environment." });
  const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds.filter((id): id is string => typeof id === "string") : [];
  const charactersById = new Map(input.characters.map((character) => [character.id, character]));
  for (const id of characterIds) {
    const character = charactersById.get(id);
    if (!character) issues.push({ severity: "HIGH", category: "IDENTITY", message: "Shot references a character outside the story bible." });
    else if (!hasRef(character)) issues.push({ severity: "HIGH", category: "IDENTITY", message: `${character.name} has no identity reference image.` });
  }
  const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((id): id is string => typeof id === "string") : [];
  const propsById = new Map(input.props.map((prop) => [prop.id, prop]));
  for (const id of propIds) {
    const prop = propsById.get(id);
    if (!prop) issues.push({ severity: "HIGH", category: "CONTINUITY", message: "Shot references a prop outside the prop inventory." });
    else if (!hasRef(prop)) issues.push({ severity: "HIGH", category: "IDENTITY", message: `${prop.name} has no prop reference image.` });
  }
  const continuityIn = shot.continuityIn && typeof shot.continuityIn === "object" && !Array.isArray(shot.continuityIn) ? shot.continuityIn as Record<string, unknown> : null;
  const locationName = typeof continuityIn?.locationName === "string" ? continuityIn.locationName : null;
  if (locationName) {
    const location = input.locations.find((entry) => entry.name.toLowerCase() === locationName.toLowerCase());
    if (!location) issues.push({ severity: "HIGH", category: "ENVIRONMENT", message: `Shot location "${locationName}" is missing from the story bible.` });
    else if (!hasRef(location)) issues.push({ severity: "MEDIUM", category: "ENVIRONMENT", message: `Location "${location.name}" has no reference image yet.` });
  }
  return { pass: !issues.some((issue) => issue.severity === "HIGH"), issues };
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


export function buildEpisodeHandoffPack(input: {
  episodeNumber: number;
  scenes: Array<{ sceneNumber: number; heading: string; continuityOut: unknown; shots: Array<{ shotNumber: number; selectedOutputKey?: string | null; selectedOutputStorageProvider?: string | null; keyframeAssetId?: string | null; continuityOut: unknown; characterIds: unknown; propIds: unknown; stateSnapshot: unknown }> }>;
  characters: Array<{ name: string; continuityState: unknown; episodeVariants?: unknown }>;
  locations: Array<{ name: string; continuityState: unknown; episodeVariants?: unknown }>;
  props: Array<{ name: string; continuityState: unknown; episodeVariants?: unknown }>;
}) {
  const lastScene = [...input.scenes].sort((a,b)=>b.sceneNumber-a.sceneNumber)[0] ?? null;
  const lastShot = lastScene ? [...lastScene.shots].sort((a,b)=>b.shotNumber-a.shotNumber)[0] ?? null : null;
  return {
    version: 1,
    episodeNumber: input.episodeNumber,
    capturedAt: new Date().toISOString(),
    lastScene: lastScene ? { sceneNumber: lastScene.sceneNumber, heading: lastScene.heading, continuityOut: lastScene.continuityOut ?? null } : null,
    lastShot: lastShot ? {
      shotNumber: lastShot.shotNumber,
      continuityOut: lastShot.continuityOut ?? null,
      stateSnapshot: lastShot.stateSnapshot ?? null,
      selectedOutputKey: lastShot.selectedOutputKey ?? null,
      selectedOutputStorageProvider: lastShot.selectedOutputStorageProvider ?? null,
      keyframeAssetId: lastShot.keyframeAssetId ?? null,
      characterIds: Array.isArray(lastShot.characterIds) ? lastShot.characterIds : [],
      propIds: Array.isArray(lastShot.propIds) ? lastShot.propIds : [],
    } : null,
    characterStates: input.characters.map((c) => ({ name: c.name, continuityState: c.continuityState ?? null, episodeVariants: c.episodeVariants ?? null })),
    locationStates: input.locations.map((l) => ({ name: l.name, continuityState: l.continuityState ?? null, episodeVariants: l.episodeVariants ?? null })),
    propStates: input.props.map((p) => ({ name: p.name, continuityState: p.continuityState ?? null, episodeVariants: p.episodeVariants ?? null })),
  };
}
