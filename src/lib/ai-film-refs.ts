import { prisma } from "@/lib/db";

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

export function normalizeAiFilmReferenceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function hasAiFilmReference(value: unknown): boolean {
  return normalizeAiFilmReferenceIds(value).length > 0;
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
    select: { id: true, name: true, role: true, visualDescription: true, continuityState: true, referenceAssetIds: true },
    orderBy: { name: "asc" },
  });

  const missing = characters.filter((character) => !hasAiFilmReference(character.referenceAssetIds));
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
    select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, referenceAssetIds: true },
    orderBy: { name: "asc" },
  });

  const missing = locations.filter((location) => !hasAiFilmReference(location.referenceAssetIds));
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
