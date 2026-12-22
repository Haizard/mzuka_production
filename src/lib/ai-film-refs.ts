import { prisma } from "@/lib/db";
import { buildAiFilmPresetPromptBlock } from "@/lib/ai-film-presets";

export function buildAiFilmCharacterPortraitPrompt(input: {
  name: string;
  role?: string | null;
  visualDescription: string;
  continuityState?: unknown;
}) {
  const visualContinuity = input.continuityState ? JSON.stringify(input.continuityState).slice(0, 1200) : "";
  return `Create a photorealistic cinematic character reference portrait for a film. Character: ${input.name}. Role: ${input.role ?? "supporting character"}. Visual design: ${input.visualDescription}. Continuity details: ${visualContinuity || "keep the design grounded and distinctive"}. Use a clean neutral background, full face visible, head and shoulders framing, natural skin texture, professional film character casting reference, no text or logos. Keep the identity and costume details clear for later image-to-video reference.`;
}

export function buildAiFilmLocationReferencePrompt(input: {
  name: string;
  description: string;
  visualDescription: string;
  continuityState?: unknown;
}) {
  const visualContinuity = input.continuityState ? JSON.stringify(input.continuityState).slice(0, 1200) : "";
  return `Create a photorealistic cinematic environment reference image for a film location. Location: ${input.name}. Description: ${input.description}. Visual design: ${input.visualDescription}. Continuity details: ${visualContinuity || "keep the location grounded and distinctive"}. Wide establishing composition, clear geography and architecture, natural cinematic lighting, production design reference, no text, no logos, no people as the main subject. Keep layout, materials, era, and mood clear for later scene continuity.`;
}

export function buildAiFilmPropReferencePrompt(input: {
  name: string;
  description: string;
  visualDescription: string;
  continuityState?: unknown;
}) {
  const visualContinuity = input.continuityState ? JSON.stringify(input.continuityState).slice(0, 1200) : "";
  return `Create a photorealistic cinematic prop reference image for a film. Prop: ${input.name}. Description: ${input.description}. Visual design: ${input.visualDescription}. Continuity details: ${visualContinuity || "keep the prop design distinctive and grounded"}. Isolated product-style reference on a clean neutral background with clear materials, wear, scale cues, and distinguishing marks, studio lighting, no text, no logos, no people. Keep design, material, color, and condition clear for later scene continuity.`;
}

export function normalizeAiFilmReferenceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function preferredAiFilmReferenceIds(value: unknown, lockedReferenceAssetId?: string | null): string[] {
  const ids = normalizeAiFilmReferenceIds(value);
  if (!lockedReferenceAssetId) return ids;
  return [lockedReferenceAssetId, ...ids.filter((id) => id !== lockedReferenceAssetId)];
}

export function hasAiFilmReference(value: unknown, lockedReferenceAssetId?: string | null): boolean {
  return Boolean(lockedReferenceAssetId && lockedReferenceAssetId.trim().length > 0) || normalizeAiFilmReferenceIds(value).length > 0;
}

export function slugifyAiFilmName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
}

export function buildAiFilmStorageKey(parts: {
  projectId: string;
  episodeNumber?: number | null;
  sceneNumber?: number | null;
  shotNumber?: number | null;
  kind: "project" | "episode" | "scene" | "shot";
  area: string;
  filename: string;
}) {
  const clean = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-|-$/g, "") || "file";
  const ep = parts.episodeNumber ? `ep-${String(parts.episodeNumber).padStart(2, "0")}` : null;
  const scene = parts.sceneNumber ? `scene-${String(parts.sceneNumber).padStart(2, "0")}` : null;
  const shot = parts.shotNumber ? `shot-${String(parts.shotNumber).padStart(2, "0")}` : null;
  const filename = clean(parts.filename);

  const base = `ai-films/${parts.projectId}`;
  if (parts.kind === "project") return `${base}/_project/${clean(parts.area)}/${filename}`;
  if (!ep) return `${base}/_project/${clean(parts.area)}/${filename}`;
  if (parts.kind === "episode") return `${base}/episodes/${ep}/${clean(parts.area)}/${filename}`;
  if (parts.kind === "scene") return `${base}/episodes/${ep}/scenes/${scene ?? "scene-00"}/${clean(parts.area)}/${filename}`;
  return `${base}/episodes/${ep}/scenes/${scene ?? "scene-00"}/shots/${shot ?? "shot-00"}/${clean(parts.area)}/${filename}`;
}

export async function queueMissingAiFilmCharacterReferenceJobs(input: {
  projectId: string;
  createdById: string;
  modelId?: string | null;
}) {
  const characters = await prisma.aiFilmCharacter.findMany({
    where: { projectId: input.projectId },
    select: { id: true, name: true, role: true, visualDescription: true, continuityState: true, referenceAssetIds: true, lockedReferenceAssetId: true },
    orderBy: { name: "asc" },
  });

  const missing = characters.filter((character) => !hasAiFilmReference(character.referenceAssetIds, (character as { lockedReferenceAssetId?: string | null }).lockedReferenceAssetId));
  if (missing.length === 0) return { queued: 0, missing: 0, characterIds: [] as string[] };

  const existingJobs = await prisma.aiImageJob.findMany({
    where: {
      filmProjectId: input.projectId,
      characterId: { in: missing.map((character) => character.id) },
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    select: { characterId: true },
  });
  const alreadyQueued = new Set(existingJobs.map((job) => job.characterId).filter((id): id is string => Boolean(id)));

  const toQueue = missing.filter((character) => !alreadyQueued.has(character.id));
  for (const character of toQueue) {
    await prisma.aiImageJob.create({
      data: {
        createdById: input.createdById,
        prompt: buildAiFilmCharacterPortraitPrompt(character),
        modelId: input.modelId?.trim() || process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3",
        filmProjectId: input.projectId,
        characterId: character.id,
      },
    });
  }

  return { queued: toQueue.length, missing: missing.length, characterIds: toQueue.map((character) => character.id) };
}

export async function queueMissingAiFilmLocationReferenceJobs(input: {
  projectId: string;
  createdById: string;
  modelId?: string | null;
}) {
  const locations = await prisma.aiFilmLocation.findMany({
    where: { projectId: input.projectId },
    select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, referenceAssetIds: true, lockedReferenceAssetId: true },
    orderBy: { name: "asc" },
  });

  const missing = locations.filter((location) => !hasAiFilmReference(location.referenceAssetIds, (location as { lockedReferenceAssetId?: string | null }).lockedReferenceAssetId));
  if (missing.length === 0) return { queued: 0, missing: 0, locationIds: [] as string[] };

  const existingJobs = await prisma.aiImageJob.findMany({
    where: {
      filmProjectId: input.projectId,
      locationId: { in: missing.map((location) => location.id) },
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    select: { locationId: true },
  });
  const alreadyQueued = new Set(existingJobs.map((job) => job.locationId).filter((id): id is string => Boolean(id)));

  const toQueue = missing.filter((location) => !alreadyQueued.has(location.id));
  for (const location of toQueue) {
    await prisma.aiImageJob.create({
      data: {
        createdById: input.createdById,
        prompt: buildAiFilmLocationReferencePrompt(location),
        modelId: input.modelId?.trim() || process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3",
        filmProjectId: input.projectId,
        locationId: location.id,
      },
    });
  }

  return { queued: toQueue.length, missing: missing.length, locationIds: toQueue.map((location) => location.id) };
}

export async function queueMissingAiFilmPropReferenceJobs(input: {
  projectId: string;
  createdById: string;
  modelId?: string | null;
}) {
  const props = await prisma.aiFilmProp.findMany({
    where: { projectId: input.projectId },
    select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, referenceAssetIds: true, lockedReferenceAssetId: true },
    orderBy: { name: "asc" },
  });

  const missing = props.filter((prop) => !hasAiFilmReference(prop.referenceAssetIds, (prop as { lockedReferenceAssetId?: string | null }).lockedReferenceAssetId));
  if (missing.length === 0) return { queued: 0, missing: 0, propIds: [] as string[] };

  const existingJobs = await prisma.aiImageJob.findMany({
    where: {
      filmProjectId: input.projectId,
      propId: { in: missing.map((prop) => prop.id) },
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    select: { propId: true },
  });
  const alreadyQueued = new Set(existingJobs.map((job) => job.propId).filter((id): id is string => Boolean(id)));

  const toQueue = missing.filter((prop) => !alreadyQueued.has(prop.id));
  for (const prop of toQueue) {
    await prisma.aiImageJob.create({
      data: {
        createdById: input.createdById,
        prompt: buildAiFilmPropReferencePrompt(prop),
        modelId: input.modelId?.trim() || process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3",
        filmProjectId: input.projectId,
        propId: prop.id,
      },
    });
  }

  return { queued: toQueue.length, missing: missing.length, propIds: toQueue.map((prop) => prop.id) };
}

export function buildAiFilmShotKeyframePrompt(input: {
  shotPrompt: string;
  cameraDirection?: string | null;
  action?: string | null;
  locationName?: string | null;
  characterNames: string[];
  propNames?: string[];
  styleBlock?: string | null;
}) {
  const names = input.characterNames.length ? `Characters in frame: ${input.characterNames.join(", ")}.` : "No specific character close-up unless implied.";
  const location = input.locationName ? `Location: ${input.locationName}.` : "";
  const props = input.propNames?.length ? `Key props visible: ${input.propNames.join(", ")}.` : "";
  const camera = input.cameraDirection ? `Camera/composition: ${input.cameraDirection}.` : "";
  const action = input.action ? `Action moment: ${input.action}.` : "";
  const style = input.styleBlock ? `${input.styleBlock}.` : "";
  return `Create a cinematic film still keyframe for this shot. ${names} ${location} ${props} ${camera} ${action} Shot description: ${input.shotPrompt} ${style} Keep character identity, wardrobe, prop design, environment, lighting, and composition consistent. No text, no logos, no watermark.`.slice(0, 3500);
}

export async function queueMissingAiFilmShotKeyframeJobs(input: {
  projectId: string;
  createdById: string;
  sceneId: string;
  modelId?: string | null;
}) {
  const shots = await prisma.aiFilmShot.findMany({
    where: { sceneId: input.sceneId },
    select: { id: true, prompt: true, cameraDirection: true, action: true, characterIds: true, propIds: true, continuityIn: true, keyframeAssetId: true },
    orderBy: { shotNumber: "asc" },
  });
  const missing = shots.filter((shot) => !shot.keyframeAssetId);
  if (missing.length === 0) return { queued: 0, missing: 0 };

  const existing = await prisma.aiImageJob.findMany({
    where: { filmProjectId: input.projectId, shotId: { in: missing.map((shot) => shot.id) }, status: { in: ["QUEUED", "PROCESSING"] } },
    select: { shotId: true },
  });
  const alreadyQueued = new Set(existing.map((job) => job.shotId).filter((id): id is string => Boolean(id)));

  const [characters, props, project] = await Promise.all([
    prisma.aiFilmCharacter.findMany({ where: { projectId: input.projectId }, select: { id: true, name: true } }),
    prisma.aiFilmProp.findMany({ where: { projectId: input.projectId }, select: { id: true, name: true } }),
    prisma.aiFilmProject.findUnique({ where: { id: input.projectId }, select: { stylePreset: true, cameraGrammarPreset: true } }),
  ]);
  const nameById = new Map(characters.map((c) => [c.id, c.name]));
  const propNameById = new Map(props.map((p) => [p.id, p.name]));
  const styleBlock = project ? buildAiFilmPresetPromptBlock({ stylePreset: project.stylePreset, cameraGrammarPreset: project.cameraGrammarPreset }) : null;

  let queued = 0;
  for (const shot of missing) {
    if (alreadyQueued.has(shot.id)) continue;
    const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds.filter((id): id is string => typeof id === "string") : [];
    const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((id): id is string => typeof id === "string") : [];
    const continuityIn = shot.continuityIn && typeof shot.continuityIn === "object" && !Array.isArray(shot.continuityIn) ? shot.continuityIn as Record<string, unknown> : null;
    const locationName = typeof continuityIn?.locationName === "string" ? continuityIn.locationName : null;
    await prisma.aiImageJob.create({
      data: {
        createdById: input.createdById,
        prompt: buildAiFilmShotKeyframePrompt({
          shotPrompt: shot.prompt,
          cameraDirection: shot.cameraDirection,
          action: shot.action,
          locationName,
          characterNames: characterIds.map((id) => nameById.get(id)).filter((name): name is string => Boolean(name)),
          propNames: propIds.map((id) => propNameById.get(id)).filter((name): name is string => Boolean(name)),
          styleBlock,
        }),
        modelId: input.modelId?.trim() || process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3",
        filmProjectId: input.projectId,
        shotId: shot.id,
      },
    });
    queued += 1;
  }

  return { queued, missing: missing.length };
}
