import { prisma } from "@/lib/db";
import { buildAiFilmPresetPromptBlock, getAiFilmStylePreset } from "@/lib/ai-film-presets";
import { resolveAiFilmEpisodeVariantState, stripLegacyAiFilmMotionSuffix } from "@/lib/ai-film-quality";

function styleInstruction(stylePreset?: string | null) {
  return getAiFilmStylePreset(stylePreset).prompt;
}

export function buildAiFilmCharacterPortraitPrompt(input: {
  name: string;
  role?: string | null;
  visualDescription: string;
  continuityState?: unknown;
  stylePreset?: string | null;
}) {
  const visualContinuity = input.continuityState ? JSON.stringify(input.continuityState).slice(0, 1200) : "";
  return `Create a character reference portrait for a film in this exact visual style: ${styleInstruction(input.stylePreset)} Character: ${input.name}. Role: ${input.role ?? "supporting character"}. Visual design: ${input.visualDescription}. Continuity details: ${visualContinuity || "keep the design grounded and distinctive"}. Use a clean neutral background, full face visible, full body and head-and-shoulders framing readable, consistent materials and rendering matching the film style, professional film character casting reference, no text or logos. Keep the identity and costume details clear for later image-to-video reference.`;
}

export function buildAiFilmLocationReferencePrompt(input: {
  name: string;
  description: string;
  visualDescription: string;
  continuityState?: unknown;
  stylePreset?: string | null;
}) {
  const visualContinuity = input.continuityState ? JSON.stringify(input.continuityState).slice(0, 1200) : "";
  return `Create an environment reference image for a film location in this exact visual style: ${styleInstruction(input.stylePreset)} Location: ${input.name}. Description: ${input.description}. Visual design: ${input.visualDescription}. Continuity details: ${visualContinuity || "keep the location grounded and distinctive"}. Wide establishing composition, clear geography and architecture, motivated cinematic lighting, production design reference, no text, no logos, no people as the main subject. Keep layout, materials, era, and mood clear for later scene continuity.`;
}

export function buildAiFilmPropReferencePrompt(input: {
  name: string;
  description: string;
  visualDescription: string;
  continuityState?: unknown;
  stylePreset?: string | null;
}) {
  const visualContinuity = input.continuityState ? JSON.stringify(input.continuityState).slice(0, 1200) : "";
  return `Create a prop reference image for a film in this exact visual style: ${styleInstruction(input.stylePreset)} Prop: ${input.name}. Description: ${input.description}. Visual design: ${input.visualDescription}. Continuity details: ${visualContinuity || "keep the prop design distinctive and grounded"}. Isolated product-style reference on a clean neutral background with clear materials, wear, scale cues, and distinguishing marks, studio lighting, no text, no logos, no people. Keep design, material, color, and condition clear for later scene continuity.`;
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
  const [characters, project] = await Promise.all([
    prisma.aiFilmCharacter.findMany({
      where: { projectId: input.projectId },
      select: { id: true, name: true, role: true, visualDescription: true, continuityState: true, referenceAssetIds: true, lockedReferenceAssetId: true },
      orderBy: { name: "asc" },
    }),
    prisma.aiFilmProject.findUnique({ where: { id: input.projectId }, select: { stylePreset: true } }),
  ]);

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
        prompt: buildAiFilmCharacterPortraitPrompt({ ...character, stylePreset: project?.stylePreset ?? null }),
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
  const [locations, project] = await Promise.all([
    prisma.aiFilmLocation.findMany({
      where: { projectId: input.projectId },
      select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, referenceAssetIds: true, lockedReferenceAssetId: true },
      orderBy: { name: "asc" },
    }),
    prisma.aiFilmProject.findUnique({ where: { id: input.projectId }, select: { stylePreset: true } }),
  ]);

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
        prompt: buildAiFilmLocationReferencePrompt({ ...location, stylePreset: project?.stylePreset ?? null }),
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
  const [props, project] = await Promise.all([
    prisma.aiFilmProp.findMany({
      where: { projectId: input.projectId },
      select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, referenceAssetIds: true, lockedReferenceAssetId: true },
      orderBy: { name: "asc" },
    }),
    prisma.aiFilmProject.findUnique({ where: { id: input.projectId }, select: { stylePreset: true } }),
  ]);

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
        prompt: buildAiFilmPropReferencePrompt({ ...prop, stylePreset: project?.stylePreset ?? null }),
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
  locationDescription?: string | null;
  characterNames: string[];
  characterDescriptions?: string[];
  propNames?: string[];
  propDescriptions?: string[];
  styleBlock?: string | null;
}) {
  const names = input.characterNames.length ? `Characters in frame: ${input.characterNames.join(", ")}.` : "No specific character close-up unless implied.";
  const characterDetails = input.characterDescriptions?.length
    ? `Character identity lock: ${input.characterDescriptions.join(" | ")}.`
    : "";
  const location = input.locationName ? `Location: ${input.locationName}.` : "";
  const locationDetails = input.locationDescription ? `Environment lock: ${input.locationDescription}.` : "";
  const props = input.propNames?.length ? `Key props visible: ${input.propNames.join(", ")}.` : "";
  const propDetails = input.propDescriptions?.length ? `Prop design lock: ${input.propDescriptions.join(" | ")}.` : "";
  const camera = input.cameraDirection ? `Camera/composition: ${input.cameraDirection}.` : "";
  const action = input.action ? `Action moment (capture the clear start pose of this visible action progression): ${input.action}.` : "";
  const style = input.styleBlock ? `${input.styleBlock}.` : "";
  const shotPrompt = stripLegacyAiFilmMotionSuffix(input.shotPrompt ?? "");
  return `Create a cinematic film still keyframe for this shot (16:9 widescreen). ${names} ${characterDetails} ${location} ${locationDetails} ${props} ${propDetails} ${camera} ${action} Shot description: ${shotPrompt} ${style} Keep character identity, wardrobe, prop design, environment, lighting, and composition consistent with the references. If the reference image has several panels, treat them as separate reference photos and draw ONE single full-frame cinematic image with the same people and place; never copy the panel grid, borders, or split screen. No text, no logos, no watermark.`.replace(/\s+/g, " ").trim().slice(0, 3800);
}

export async function queueMissingAiFilmShotKeyframeJobs(input: {
  projectId: string;
  createdById: string;
  sceneId: string;
  modelId?: string | null;
}) {
  const [shots, scene] = await Promise.all([
    prisma.aiFilmShot.findMany({
      where: { sceneId: input.sceneId },
      select: { id: true, prompt: true, cameraDirection: true, action: true, characterIds: true, propIds: true, continuityIn: true, keyframeAssetId: true },
      orderBy: { shotNumber: "asc" },
    }),
    prisma.aiFilmScene.findUnique({ where: { id: input.sceneId }, select: { episode: { select: { episodeNumber: true } } } }),
  ]);
  const missing = shots.filter((shot) => !shot.keyframeAssetId);
  if (missing.length === 0) return { queued: 0, missing: 0 };

  const existing = await prisma.aiImageJob.findMany({
    where: { filmProjectId: input.projectId, shotId: { in: missing.map((shot) => shot.id) }, status: { in: ["QUEUED", "PROCESSING"] } },
    select: { shotId: true },
  });
  const alreadyQueued = new Set(existing.map((job) => job.shotId).filter((id): id is string => Boolean(id)));

  const [characters, locations, props, project] = await Promise.all([
    prisma.aiFilmCharacter.findMany({ where: { projectId: input.projectId }, select: { id: true, name: true, role: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }),
    prisma.aiFilmLocation.findMany({ where: { projectId: input.projectId }, select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }),
    prisma.aiFilmProp.findMany({ where: { projectId: input.projectId }, select: { id: true, name: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }),
    prisma.aiFilmProject.findUnique({ where: { id: input.projectId }, select: { stylePreset: true, cameraGrammarPreset: true } }),
  ]);
  const characterById = new Map(characters.map((character) => [character.id, character]));
  const propById = new Map(props.map((prop) => [prop.id, prop]));
  const styleBlock = project ? buildAiFilmPresetPromptBlock({ stylePreset: project.stylePreset, cameraGrammarPreset: project.cameraGrammarPreset }) : null;
  const episodeNumber = scene?.episode.episodeNumber ?? 1;

  let queued = 0;
  for (const shot of missing) {
    if (alreadyQueued.has(shot.id)) continue;
    const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds.filter((id): id is string => typeof id === "string") : [];
    const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((id): id is string => typeof id === "string") : [];
    const shotCharacters = characterIds.map((id) => characterById.get(id)).filter((character): character is NonNullable<typeof character> => Boolean(character));
    const shotProps = propIds.map((id) => propById.get(id)).filter((prop): prop is NonNullable<typeof prop> => Boolean(prop));
    const continuityIn = shot.continuityIn && typeof shot.continuityIn === "object" && !Array.isArray(shot.continuityIn) ? shot.continuityIn as Record<string, unknown> : null;
    const locationName = typeof continuityIn?.locationName === "string" ? continuityIn.locationName : null;
    const location = locationName ? locations.find((item) => item.name.toLowerCase() === locationName.toLowerCase()) ?? null : null;
    const resolvedLocation = location ? resolveAiFilmEpisodeVariantState(location.continuityState, location.episodeVariants, episodeNumber) : null;
    const locationDescription = location
      ? [location.visualDescription || location.description, resolvedLocation?.state ? `continuity ${JSON.stringify(resolvedLocation.state).slice(0, 300)}` : null, resolvedLocation?.variant ? `episode variant ${JSON.stringify(resolvedLocation.variant).slice(0, 220)}` : null].filter(Boolean).join("; ")
      : null;

    const referenceCandidates = [...new Set([
      ...shotCharacters.flatMap((character) => preferredAiFilmReferenceIds(character.referenceAssetIds, character.lockedReferenceAssetId)),
      ...preferredAiFilmReferenceIds(location?.referenceAssetIds, location?.lockedReferenceAssetId),
      ...shotProps.flatMap((prop) => preferredAiFilmReferenceIds(prop.referenceAssetIds, prop.lockedReferenceAssetId)),
    ])].slice(0, 8);
    await prisma.aiFilmShot.update({ where: { id: shot.id }, data: { referenceAssetIds: referenceCandidates } });
    let sourceAiImageAssetId: string | null = null;
    let sourceMediaAssetId: string | null = null;
    for (const reference of referenceCandidates) {
      if (reference.startsWith("aiimage:")) {
        const asset = await prisma.aiImageAsset.findFirst({ where: { id: reference.slice(8), createdById: input.createdById }, select: { id: true } });
        if (asset) { sourceAiImageAssetId = asset.id; break; }
      } else {
        const asset = await prisma.mediaAsset.findFirst({ where: { id: reference, kind: "PHOTO", uploadedByStaffId: input.createdById, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, select: { id: true } });
        if (asset) { sourceMediaAssetId = asset.id; break; }
      }
    }

    await prisma.aiImageJob.create({
      data: {
        createdById: input.createdById,
        prompt: buildAiFilmShotKeyframePrompt({
          shotPrompt: shot.prompt,
          cameraDirection: shot.cameraDirection,
          action: shot.action,
          locationName,
          locationDescription,
          characterNames: shotCharacters.map((character) => character.name),
          characterDescriptions: shotCharacters.map((character) => {
            const resolved = resolveAiFilmEpisodeVariantState(character.continuityState, character.episodeVariants, episodeNumber);
            return `${character.name} (${character.role ?? "character"}): ${character.visualDescription}${resolved.state ? `; ${JSON.stringify(resolved.state).slice(0, 260)}` : ""}${resolved.variant ? `; variant ${JSON.stringify(resolved.variant).slice(0, 180)}` : ""}`;
          }),
          propNames: shotProps.map((prop) => prop.name),
          propDescriptions: shotProps.map((prop) => {
            const resolved = resolveAiFilmEpisodeVariantState(prop.continuityState, prop.episodeVariants, episodeNumber);
            return `${prop.name}: ${prop.visualDescription}${resolved.state ? `; ${JSON.stringify(resolved.state).slice(0, 180)}` : ""}`;
          }),
          styleBlock,
        }),
        modelId: input.modelId?.trim() || process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3",
        filmProjectId: input.projectId,
        shotId: shot.id,
        ...(sourceAiImageAssetId ? { sourceAiImageAssetId } : sourceMediaAssetId ? { sourceMediaAssetId } : {}),
      },
    });
    queued += 1;
  }

  return { queued, missing: missing.length };
}
