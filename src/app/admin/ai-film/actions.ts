"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireAdminAccess, canUploadToGalleries } from "@/lib/admin-permissions";
import { prisma } from "@/lib/db";
import { getGeminiApiKey } from "@/lib/gemini-credentials";
import {
  AiFilmStoryBibleSchema,
} from "@/lib/ai-film-studio";
import { generateAiFilmSceneCoverage } from "@/lib/ai-film-episode-planner";
import { AiFilmSubtitleCuesSchema, orderAndValidateAiFilmSubtitleCues } from "@/lib/ai-film-postproduction";
import { createAiStudioJobContract } from "@/lib/ai-job-contract";
import { buildAiFilmContinuityBinding, buildAiFilmEpisodeStateSnapshots, buildAiFilmPackageRecipe, buildAiFilmShotStateSnapshot, buildEpisodeHandoffPack, buildShotContinuityPrompt, compareAiFilmShotRevisions, compileAiFilmShotCanonPrompt, getAiFilmEpisodeLedgerDigest, inferAiFilmTimeOfDay, normalizeAiFilmLedgerEvents, resolveAiFilmEpisodeVariantState, validateAiFilmContinuity, validateAiFilmEpisodeLedgerCoverage, validateAiFilmShotForApproval, validateAiFilmStoryBibleReferences } from "@/lib/ai-film-quality";
import { recordAiFilmArtifact, recordAiFilmQaReport } from "@/lib/ai-film-artifacts";
import { decidePlatformBrain, platformBrainBlockers } from "@/lib/platform-brain";
import { isOpenRouterConfigured } from "@/lib/openrouter";
import { isFalConfigured } from "@/lib/fal-ai";
import { buildAiFilmCharacterPortraitPrompt, buildAiFilmPropReferencePrompt, buildAiFilmShotKeyframePrompt, hasAiFilmReference, normalizeAiFilmReferenceIds, preferredAiFilmReferenceIds, queueMissingAiFilmCharacterReferenceJobs, queueMissingAiFilmLocationReferenceJobs, queueMissingAiFilmPropReferenceJobs, queueMissingAiFilmShotKeyframeJobs } from "@/lib/ai-film-refs";
import { buildAiFilmPresetPromptBlock } from "@/lib/ai-film-presets";
import { notifyAiFilmAudienceForEpisode } from "@/lib/ai-film-release";
import { deleteS3Object } from "@/lib/s3";
import { deleteR2Object } from "@/lib/r2";
import { getVideoEditStorageProvider, removeLocalMediaFile } from "@/lib/video-editor-storage";
import {
  AI_FILM_VIDEO_PROVIDER_OPTIONS,
  aiFilmProviderPolicyError,
  estimateAiFilmShotCostUsd,
  evaluateAiFilmBudget,
  normalizeAiFilmProviderList,
  optionalUsd,
  resolveAiFilmBudgetControls,
} from "@/lib/ai-film-budget";
import { computeAiFilmEpisodePublishReadiness } from "@/lib/ai-film-readiness";
import { isMinimaxM4Configured, MINIMAX_M4_PROVIDER } from "@/lib/minimax-m4";
import { selectProceduralRerenderSegments } from "@/lib/procedural-ranges";
import { AI_FILM_VIDEO_GENERATION_MODES, DEFAULT_AI_FILM_VIDEO_GENERATION_MODE, resolveAiFilmVideoGenerationMode } from "@/lib/ai-film-generation-mode";
import { getAiFilmVideoModelId } from "@/lib/ai-film-providers";
import { getMinimaxApiKey } from "@/lib/minimax-credentials";

const CreateProjectSchema = z.object({
  title: z.string().trim().min(2).max(160),
  premise: z.string().trim().max(4000).default(""),
  genre: z.string().trim().max(100).default("Drama"),
  creativeBrief: z.string().trim().max(4000).default(""),
  sourceMaterialMode: z.enum(["IDEA", "EXISTING_MATERIAL"]).default("IDEA"),
  sourceStory: z.string().max(80000).optional(),
  sourceScript: z.string().max(80000).optional(),
  targetRuntimeMinutes: z.number().int().min(30).max(180),
  episodeTargetMinutes: z.number().int().min(5).max(15),
  stylePreset: z.string().trim().max(60).default("cinematic"),
  cameraGrammarPreset: z.string().trim().max(60).default("stable-cinematic"),
  studioName: z.string().trim().max(80).optional(),
  studioIntroDescription: z.string().trim().max(240).optional(),
});

const PublicCatalogSchema = z.object({
  projectId: z.string().cuid(),
  slug: z.string().trim().min(3).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens for the movie URL."),
  synopsis: z.string().trim().min(20).max(2000),
  status: z.enum(["UPCOMING", "PUBLISHED", "ARCHIVED"]),
});

async function createProductionJob(input: {
  projectId: string;
  episodeId?: string;
  shotId?: string;
  createdById: string;
  task: "STORY_BIBLE" | "EPISODE_BREAKDOWN" | "CHARACTER_REFERENCE" | "LOCATION_REFERENCE" | "STORYBOARD_FRAME" | "SHOT_VIDEO" | "ASSEMBLE_EPISODE";
  status?: "QUEUED" | "PROCESSING";
  request?: Prisma.InputJsonValue;
}) {
  const provider = isOpenRouterConfigured() ? "OPENROUTER" : "GEMINI";
  const modelId = provider === "OPENROUTER"
    ? process.env.OPENROUTER_TEXT_MODEL_ID?.trim() || process.env.OPENROUTER_TEXT_FREE_MODEL_ID?.trim() || "openrouter/free"
    : process.env.GEMINI_MODEL_ID?.trim() || "gemini-3.5-flash-lite";
  const job = await prisma.aiFilmProductionJob.create({
    data: {
      projectId: input.projectId,
      episodeId: input.episodeId,
      shotId: input.shotId,
      createdById: input.createdById,
      task: input.task,
      status: input.status ?? "PROCESSING",
      startedAt: input.status === "QUEUED" ? null : new Date(),
      provider,
      modelId,
      request: input.request,
    },
    select: { id: true },
  });
  await createAiStudioJobContract({ createdById: input.createdById, studio: "AI_FILM", jobType: input.task, sourceJobId: job.id, projectId: input.projectId, provider, modelId });
  return job;
}

async function isFilmPlannerConfigured() {
  return Boolean(await getGeminiApiKey()) || isOpenRouterConfigured();
}

export async function listAiFilmProjectsAction() {
  const user = await requireAdminAccess("/admin/ai-film");
  const projects = await prisma.aiFilmProject.findMany({
    where: { createdById: user.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true, title: true, premise: true, genre: true, sourceMaterialMode: true,
      videoGenerationMode: true,
      targetRuntimeMinutes: true, episodeTargetMinutes: true, sourceScript: true,
      stylePreset: true, cameraGrammarPreset: true,
      budgetUsd: true, episodeBudgetUsd: true, maxTakesPerShot: true, maxJobAttempts: true, allowedVideoProviders: true, budgetAlertPct: true,
      status: true, storyBible: true, continuityLedger: true, approvedStoryAt: true, updatedAt: true, finalOutputKey: true, scriptImportReport: true, finalQc: true, finalQcAt: true,
      publicSlug: true, publicStatus: true, publicSynopsis: true,
      productionJobs: { where: { task: "STORY_BIBLE" }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, task: true, status: true, error: true, createdAt: true, startedAt: true, finishedAt: true, updatedAt: true, attempts: true, maxAttempts: true, provider: true, modelId: true, providerJobId: true, result: true } },
      soundtracks: { orderBy: { createdAt: "desc" }, select: { id: true, name: true, mimeType: true } },
      episodes: {
        orderBy: { episodeNumber: "asc" },
        select: {
          id: true, episodeNumber: true, title: true, synopsis: true,
          targetRuntimeSeconds: true, status: true, outputKey: true, rawOutputKey: true, audioFinishedAt: true,
          budgetUsd: true, maxTakesPerShot: true, maxJobAttempts: true, allowedVideoProviders: true, budgetAlertPct: true,
          audioMixReport: true, audioSettings: true, subtitleSrtKey: true, subtitleVttKey: true,
          subtitleLanguage: true, subtitleCues: true, subtitlesReviewedAt: true, deliveryOutputKey: true,
          deliveryManifest: true, deliveryReadyAt: true, deliveryMediaAssetId: true, continuityGraph: true,
          publicStatus: true, publicReleaseAt: true, publicDownloadEnabled: true,
          versions: { orderBy: { versionNumber: "desc" }, take: 20, select: { id: true, versionNumber: true, source: true, outputKey: true, outputStorageProvider: true, note: true, createdAt: true } },
          productionJobs: { orderBy: { createdAt: "desc" }, take: 500, select: { id: true, task: true, status: true, error: true, createdAt: true, startedAt: true, finishedAt: true, updatedAt: true, provider: true, modelId: true, providerJobId: true, attempts: true, maxAttempts: true, result: true, outputKey: true, shotId: true, proceduralRenderTasks: { select: { id: true, status: true, progress: true, frameStart: true, frameEnd: true, outputKey: true } }, proceduralSceneVersions: { select: { id: true, version: true, modelProvider: true, modelName: true, createdAt: true } } } },
          scenes: { orderBy: { sceneNumber: "asc" }, select: {
            id: true, sceneNumber: true, targetDurationSeconds: true, heading: true, summary: true,
            screenplay: true, continuityIn: true, continuityOut: true, scriptLineStart: true, scriptLineEnd: true, continuityGraph: true,
            shots: { orderBy: { shotNumber: "asc" }, select: {
              id: true, shotNumber: true, durationSeconds: true, prompt: true, directorNote: true,
              status: true, selectedOutputKey: true, selectedOutputStorageProvider: true, keyframeAssetId: true, timecodeStartSeconds: true, timecodeEndSeconds: true, assignment: true, stateSnapshot: true,
            } },
          } },
        },
      },
      characters: { orderBy: { name: "asc" }, select: { id: true, name: true, role: true, storyDescription: true, visualDescription: true, voiceDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } },
      locations: { orderBy: { name: "asc" }, select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } },
      props: { orderBy: { name: "asc" }, select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } },
      voiceRecords: { select: { shotId: true, episodeId: true, consentStatus: true, lipSyncStatus: true } },
    },
  });
  const projectIds = projects.map((project) => project.id);
  const budgetJobs = projectIds.length
    ? await prisma.aiFilmProductionJob.findMany({
        where: { projectId: { in: projectIds } },
        select: { id: true, projectId: true, task: true, status: true, episodeId: true, provider: true, modelId: true, estimatedCostUsd: true, actualCostUsd: true },
      })
    : [];
  const jobsByProject = new Map<string, typeof budgetJobs>();
  for (const job of budgetJobs) {
    const bucket = jobsByProject.get(job.projectId) ?? [];
    bucket.push(job);
    jobsByProject.set(job.projectId, bucket);
  }
  return projects.map((project) => {
    const jobs = jobsByProject.get(project.id) ?? [];
    const projectBudgetInput = {
      budgetUsd: project.budgetUsd,
      episodeBudgetUsd: project.episodeBudgetUsd,
      maxTakesPerShot: project.maxTakesPerShot,
      maxJobAttempts: project.maxJobAttempts,
      allowedVideoProviders: project.allowedVideoProviders,
      budgetAlertPct: project.budgetAlertPct,
    };
    return {
      ...project,
      budgetUsd: optionalUsd(project.budgetUsd),
      episodeBudgetUsd: optionalUsd(project.episodeBudgetUsd),
      budget: evaluateAiFilmBudget({ project: projectBudgetInput, jobs }),
      episodes: project.episodes.map((episode) => {
        const episodeBudgetInput = {
          id: episode.id,
          episodeNumber: episode.episodeNumber,
          budgetUsd: episode.budgetUsd,
          maxTakesPerShot: episode.maxTakesPerShot,
          maxJobAttempts: episode.maxJobAttempts,
          allowedVideoProviders: episode.allowedVideoProviders,
          budgetAlertPct: episode.budgetAlertPct,
        };
        const budget = evaluateAiFilmBudget({ project: projectBudgetInput, episode: episodeBudgetInput, jobs });
        return {
          ...episode,
          budgetUsd: optionalUsd(episode.budgetUsd),
          budget,
        };
      }),
    };
  });
}

export async function getAiFilmContinuityReportAction(projectId: string) {
  const user = await requireAdminAccess("/admin/ai-film");
  const project = await prisma.aiFilmProject.findFirst({
    where: { id: projectId, createdById: user.id },
    select: {
      id: true,
      storyBible: true,
      continuityLedger: true,
      characters: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true, continuityState: true } },
      locations: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true, continuityState: true } },
      props: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true, continuityState: true } },
      voiceRecords: { select: { shotId: true, episodeId: true, consentStatus: true, lipSyncStatus: true } },
      episodes: { orderBy: { episodeNumber: "asc" }, select: { episodeNumber: true, title: true, continuityGraph: true, scenes: { orderBy: { sceneNumber: "asc" }, select: { sceneNumber: true, heading: true, summary: true, screenplay: true, continuityIn: true, continuityOut: true, continuityGraph: true, shots: { select: { id: true, shotNumber: true, characterIds: true, propIds: true, continuityIn: true, continuityOut: true, stateSnapshot: true, durationSeconds: true, status: true, keyframeAssetId: true, referenceAssetIds: true } } } } } },
    },
  });
  if (!project) return { success: false as const, error: "Film project not found." };
  const warnings: Array<{ severity: "HIGH" | "MEDIUM" | "LOW"; location: string; message: string }> = [];
  const charactersById = new Map(project.characters.map((character) => [character.id, character]));
  const hasReference = (entity: { referenceAssetIds: unknown; lockedReferenceAssetId?: string | null }) => Boolean(entity.lockedReferenceAssetId) || (Array.isArray(entity.referenceAssetIds) && entity.referenceAssetIds.length > 0);
  for (const character of project.characters) {
    if (!hasReference(character)) warnings.push({ severity: "HIGH", location: `Character · ${character.name}`, message: "No identity reference is attached. Generated shots may drift in face, wardrobe, or age." });
    if (!character.continuityState) warnings.push({ severity: "MEDIUM", location: `Character · ${character.name}`, message: "The continuity ledger has no established visual or performance facts." });
  }
  const propsById = new Map(project.props.map((prop) => [prop.id, prop]));
  for (const prop of project.props) {
    if (!hasReference(prop)) warnings.push({ severity: "MEDIUM", location: `Prop · ${prop.name}`, message: "No prop reference image is attached. Key prop shots will be blocked until one is generated." });
    if (!prop.continuityState) warnings.push({ severity: "MEDIUM", location: `Prop · ${prop.name}`, message: "Prop material, condition, and ownership are not recorded." });
  }
  for (const episode of project.episodes) for (const scene of episode.scenes) {
    const location = `E${episode.episodeNumber} · S${scene.sceneNumber} · ${scene.heading}`;
    if (!scene.continuityIn || !scene.continuityOut) warnings.push({ severity: "MEDIUM", location, message: "Continuity in/out is incomplete; review time, wardrobe, props, and emotional state before generating more shots." });
    for (const shot of scene.shots) {
      if (!shot.stateSnapshot) warnings.push({ severity: "LOW", location: `${location} · Shot ${shot.shotNumber}`, message: "Shot has no per-shot state snapshot yet; re-plan the scene to capture one." });
      const ids = Array.isArray(shot.characterIds) ? shot.characterIds.filter((value): value is string => typeof value === "string") : [];
      for (const id of ids) if (!charactersById.has(id)) warnings.push({ severity: "HIGH", location: `${location} · Shot ${shot.shotNumber}`, message: "Shot references a character missing from the project story bible." });
      for (const id of ids) {
        const character = charactersById.get(id);
        if (character && !hasReference(character)) warnings.push({ severity: "HIGH", location: `${location} · Shot ${shot.shotNumber}`, message: `${character.name} is used here without an identity reference.` });
      }
      const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((value): value is string => typeof value === "string") : [];
      for (const id of propIds) if (!propsById.has(id)) warnings.push({ severity: "HIGH", location: `${location} · Shot ${shot.shotNumber}`, message: "Shot references a prop missing from the project prop inventory." });
      for (const id of propIds) {
        const prop = propsById.get(id);
        if (prop && !hasReference(prop)) warnings.push({ severity: "HIGH", location: `${location} · Shot ${shot.shotNumber}`, message: `${prop.name} is used here without a prop reference image.` });
      }
    }
  }
  const quality = validateAiFilmContinuity({ characters: project.characters, locations: project.locations, props: project.props, scenes: project.episodes.flatMap((episode) => episode.scenes), voiceRecords: project.voiceRecords, continuityLedger: project.continuityLedger });
  warnings.push(...quality.warnings);
  const storyParsed = AiFilmStoryBibleSchema.safeParse(project.storyBible);
  if (!storyParsed.success) warnings.push({ severity: "HIGH", location: "Story bible", message: "The story bible is missing or invalid. Regenerate or edit it before continuing production." });
  else {
    const storyQa = validateAiFilmStoryBibleReferences(storyParsed.data);
    for (const message of storyQa.errors) warnings.push({ severity: "HIGH", location: "Story bible ledger", message });
    warnings.push(...storyQa.warnings);
  }
  for (const episode of project.episodes) {
    const planText = episode.scenes.map((scene) => [scene.heading, scene.summary, scene.screenplay ?? "", JSON.stringify(scene.continuityIn ?? ""), JSON.stringify(scene.continuityOut ?? "")].join(" ")).join("\n");
    const coverage = validateAiFilmEpisodeLedgerCoverage({ continuityLedger: project.continuityLedger, episodeNumber: episode.episodeNumber, planText });
    warnings.push(...coverage.warnings);
    const digest = getAiFilmEpisodeLedgerDigest(project.continuityLedger, episode.episodeNumber);
    const graph = episode.continuityGraph && typeof episode.continuityGraph === "object" && !Array.isArray(episode.continuityGraph) ? episode.continuityGraph as Record<string, unknown> : {};
    const reviews = graph.agentReviews && typeof graph.agentReviews === "object" && !Array.isArray(graph.agentReviews) ? graph.agentReviews as Record<string, unknown> : {};
    const roles = ["PRODUCER", "STORY", "DIRECTOR", "CINEMATOGRAPHY", "CONTINUITY"] as const;
    for (const role of roles) {
      const review = reviews[role] && typeof reviews[role] === "object" ? reviews[role] as Record<string, unknown> : null;
      if (!review) warnings.push({ severity: "MEDIUM", location: `Episode ${episode.episodeNumber} agent room`, message: `${role.toLowerCase()} agent output has not been reviewed.` });
      else if (review.status === "REVISION_REQUESTED") warnings.push({ severity: "MEDIUM", location: `Episode ${episode.episodeNumber} agent room`, message: `${role.toLowerCase()} agent revision requested: ${typeof review.note === "string" ? review.note : "see agent room"}.` });
    }
    if (digest.dueEvents.length > 0 && !graph.ledgerDue) warnings.push({ severity: "MEDIUM", location: `Episode ${episode.episodeNumber} ledger`, message: `${digest.dueEvents.length} continuity ledger event(s) are scheduled for this episode but no digest is stored.` });
  }
  return { success: true as const, checkedAt: new Date().toISOString(), warnings, summary: { high: warnings.filter((warning) => warning.severity === "HIGH").length, medium: warnings.filter((warning) => warning.severity === "MEDIUM").length, low: warnings.filter((warning) => warning.severity === "LOW").length } };
}

export async function listAiFilmReferencePhotosAction() {
  const user = await requireAdminAccess("/admin/ai-film");
  const [photos, images] = await Promise.all([
    prisma.mediaAsset.findMany({ where: { kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, orderBy: { createdAt: "desc" }, take: 150, select: { id: true, filename: true, mimeType: true } }),
    prisma.aiImageAsset.findMany({ where: { createdById: user.id }, orderBy: { createdAt: "desc" }, take: 150, select: { id: true, filename: true, mimeType: true } }),
  ]);
  return [...photos, ...images.map((image) => ({ ...image, id: `aiimage:${image.id}` }))];
}

export async function setAiFilmCharacterReferenceAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), characterId: z.string().cuid(), assetId: z.string().max(100).nullable() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid character reference photo." };
  const character = await prisma.aiFilmCharacter.findFirst({ where: { id: parsed.data.characterId, projectId: parsed.data.projectId, project: { createdById: user.id } }, select: { id: true } });
  if (!character) return { success: false as const, error: "Character not found in this film project." };
  if (parsed.data.assetId) {
    if (parsed.data.assetId.startsWith("aiimage:")) {
      const asset = await prisma.aiImageAsset.findFirst({ where: { id: parsed.data.assetId.slice(8), createdById: user.id }, select: { id: true } });
      if (!asset) return { success: false as const, error: "The generated reference image is no longer available." };
    } else {
      const asset = await prisma.mediaAsset.findFirst({ where: { id: parsed.data.assetId, kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, select: { id: true } });
      if (!asset) return { success: false as const, error: "Reference photos must be JPEG, PNG, or WebP files uploaded by you." };
    }
  }
  await prisma.aiFilmCharacter.update({ where: { id: character.id }, data: { referenceAssetIds: parsed.data.assetId ? [parsed.data.assetId] : [] } });
  return { success: true as const };
}

export async function setAiFilmPropReferenceAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), propId: z.string().cuid(), assetId: z.string().max(100).nullable() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid prop reference photo." };
  const prop = await prisma.aiFilmProp.findFirst({ where: { id: parsed.data.propId, projectId: parsed.data.projectId, project: { createdById: user.id } }, select: { id: true } });
  if (!prop) return { success: false as const, error: "Prop not found in this film project." };
  if (parsed.data.assetId) {
    if (parsed.data.assetId.startsWith("aiimage:")) {
      const asset = await prisma.aiImageAsset.findFirst({ where: { id: parsed.data.assetId.slice(8), createdById: user.id }, select: { id: true } });
      if (!asset) return { success: false as const, error: "The generated reference image is no longer available." };
    } else {
      const asset = await prisma.mediaAsset.findFirst({ where: { id: parsed.data.assetId, kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, select: { id: true } });
      if (!asset) return { success: false as const, error: "Reference photos must be JPEG, PNG, or WebP files uploaded by you." };
    }
  }
  await prisma.aiFilmProp.update({ where: { id: prop.id }, data: { referenceAssetIds: parsed.data.assetId ? [parsed.data.assetId] : [] } });
  return { success: true as const };
}

export async function queueAiFilmPropReferenceAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), propId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid film prop." };
  if (!(await isFilmPlannerConfigured())) return { success: false as const, error: "Configure an OpenRouter or Gemini API key to generate prop images." };
  const prop = await prisma.aiFilmProp.findFirst({ where: { id: parsed.data.propId, projectId: parsed.data.projectId, project: { createdById: user.id } }, select: { name: true, description: true, visualDescription: true, continuityState: true, project: { select: { stylePreset: true } } } });
  if (!prop) return { success: false as const, error: "Prop not found in this film project." };
  const prompt = buildAiFilmPropReferencePrompt({ ...prop, stylePreset: prop.project.stylePreset });
  const result = await prisma.aiImageJob.create({ data: { createdById: user.id, prompt, modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3", filmProjectId: parsed.data.projectId, propId: parsed.data.propId }, select: { id: true } });
  return { success: true as const, jobId: result.id };
}

export async function lockAiFilmReferenceAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    projectId: z.string().cuid(),
    entityType: z.enum(["CHARACTER", "LOCATION", "PROP"]),
    entityId: z.string().cuid(),
    assetId: z.string().max(100).nullable(),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid reference lock." };
  if (parsed.data.assetId) {
    const reference = parsed.data.assetId;
    const valid = reference.startsWith("aiimage:")
      ? await prisma.aiImageAsset.findFirst({ where: { id: reference.slice(8), createdById: user.id }, select: { id: true } })
      : await prisma.mediaAsset.findFirst({ where: { id: reference, kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, select: { id: true } });
    if (!valid) return { success: false as const, error: "The selected reference image is no longer available." };
  }
  const lockData = { lockedReferenceAssetId: parsed.data.assetId };
  if (parsed.data.entityType === "CHARACTER") {
    const updated = await prisma.aiFilmCharacter.updateMany({ where: { id: parsed.data.entityId, projectId: parsed.data.projectId, project: { createdById: user.id } }, data: lockData });
    if (updated.count !== 1) return { success: false as const, error: "Character not found in this film project." };
  } else if (parsed.data.entityType === "LOCATION") {
    const updated = await prisma.aiFilmLocation.updateMany({ where: { id: parsed.data.entityId, projectId: parsed.data.projectId, project: { createdById: user.id } }, data: lockData });
    if (updated.count !== 1) return { success: false as const, error: "Location not found in this film project." };
  } else {
    const updated = await prisma.aiFilmProp.updateMany({ where: { id: parsed.data.entityId, projectId: parsed.data.projectId, project: { createdById: user.id } }, data: lockData });
    if (updated.count !== 1) return { success: false as const, error: "Prop not found in this film project." };
  }
  return { success: true as const };
}

export async function updateAiFilmEpisodeVariantAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    projectId: z.string().cuid(),
    entityType: z.enum(["CHARACTER", "LOCATION", "PROP"]),
    entityId: z.string().cuid(),
    episodeNumber: z.coerce.number().int().min(1).max(500),
    variant: z.record(z.string(), z.unknown()).nullable(),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode variant update." };
  const select = { id: true, episodeVariants: true } as const;
  const where = { id: parsed.data.entityId, projectId: parsed.data.projectId, project: { createdById: user.id } };
  const existing = parsed.data.entityType === "CHARACTER"
    ? await prisma.aiFilmCharacter.findFirst({ where, select })
    : parsed.data.entityType === "LOCATION"
      ? await prisma.aiFilmLocation.findFirst({ where, select })
      : await prisma.aiFilmProp.findFirst({ where, select });
  if (!existing) return { success: false as const, error: "Reference entity not found in this film project." };
  const current = existing.episodeVariants && typeof existing.episodeVariants === "object" && !Array.isArray(existing.episodeVariants)
    ? { ...(existing.episodeVariants as Record<string, unknown>) }
    : {};
  const key = String(parsed.data.episodeNumber);
  if (parsed.data.variant && Object.keys(parsed.data.variant).length > 0) current[key] = parsed.data.variant;
  else delete current[key];
  const data = { episodeVariants: Object.keys(current).length > 0 ? (current as Prisma.InputJsonValue) : Prisma.DbNull };
  if (parsed.data.entityType === "CHARACTER") await prisma.aiFilmCharacter.update({ where: { id: existing.id }, data });
  else if (parsed.data.entityType === "LOCATION") await prisma.aiFilmLocation.update({ where: { id: existing.id }, data });
  else await prisma.aiFilmProp.update({ where: { id: existing.id }, data });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_QC_UPDATED", entity: "AiFilmProject", entityId: parsed.data.projectId, metadata: { section: "episodeVariant", entityType: parsed.data.entityType, entityId: parsed.data.entityId, episodeNumber: parsed.data.episodeNumber } } });
  return { success: true as const };
}

export async function queueAiFilmCharacterPortraitAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), characterId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid film character." };
  if (!(await isFilmPlannerConfigured())) return { success: false as const, error: "Configure an OpenRouter or Gemini API key to generate character images." };
  const character = await prisma.aiFilmCharacter.findFirst({ where: { id: parsed.data.characterId, projectId: parsed.data.projectId, project: { createdById: user.id } }, select: { name: true, role: true, visualDescription: true, continuityState: true, project: { select: { stylePreset: true } } } });
  if (!character) return { success: false as const, error: "Character not found in this film project." };
  const prompt = buildAiFilmCharacterPortraitPrompt({ ...character, stylePreset: character.project.stylePreset });
  const result = await prisma.aiImageJob.create({ data: { createdById: user.id, prompt, modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3", filmProjectId: parsed.data.projectId, characterId: parsed.data.characterId }, select: { id: true } });
  return { success: true as const, jobId: result.id };
}

export async function queueMissingAiFilmCharacterReferencesAction(projectIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const projectId = z.string().cuid().safeParse(projectIdInput);
  if (!projectId.success) return { success: false as const, error: "Choose a valid film project." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId.data, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const [characters, locations, props] = await Promise.all([
    queueMissingAiFilmCharacterReferenceJobs({ projectId: project.id, createdById: user.id }),
    queueMissingAiFilmLocationReferenceJobs({ projectId: project.id, createdById: user.id }),
    queueMissingAiFilmPropReferenceJobs({ projectId: project.id, createdById: user.id }),
  ]);
  const queued = characters.queued + locations.queued + props.queued;
  const missing = characters.missing + locations.missing + props.missing;
  if (missing === 0) return { success: true as const, queued: 0, message: "All characters, locations, and props already have reference images." };
  return { success: true as const, queued, message: queued > 0 ? `Queued ${queued} reference image job(s) (${characters.queued} character, ${locations.queued} location, ${props.queued} prop).` : "Reference jobs are already queued for the missing characters/locations/props." };
}

export async function createAiFilmProjectAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = CreateProjectSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the film project details." };
  if (parsed.data.sourceMaterialMode === "EXISTING_MATERIAL" && !parsed.data.sourceStory?.trim() && !parsed.data.sourceScript?.trim()) {
    return { success: false as const, error: "Add an existing story or screenplay document before choosing source-preservation mode." };
  }
  const project = await prisma.aiFilmProject.create({
    data: { ...parsed.data, videoGenerationMode: DEFAULT_AI_FILM_VIDEO_GENERATION_MODE, createdById: user.id },
    select: { id: true },
  });
  return { success: true as const, projectId: project.id };
}

export async function updateAiFilmProjectBrandingAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    projectId: z.string().cuid(),
    studioName: z.string().trim().max(80).optional(),
    studioIntroDescription: z.string().trim().max(240).optional(),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Check the studio branding details." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: parsed.data.projectId, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  await prisma.aiFilmProject.update({
    where: { id: project.id },
    data: {
      studioName: parsed.data.studioName?.trim() || null,
      studioIntroDescription: parsed.data.studioIntroDescription?.trim() || null,
    },
  });
  return { success: true as const };
}

export async function updateAiFilmEpisodeIntroAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    episodeId: z.string().cuid(),
    introDescription: z.string().trim().max(240).optional(),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Check the episode intro description." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true } });
  if (!episode) return { success: false as const, error: "Episode not found." };
  await prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { introDescription: parsed.data.introDescription?.trim() || null } });
  return { success: true as const };
}

export async function setAiFilmVideoGenerationModeAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    projectId: z.string().cuid(),
    mode: z.enum(AI_FILM_VIDEO_GENERATION_MODES),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid shot generation mode." };

  const project = await prisma.aiFilmProject.findFirst({
    where: { id: parsed.data.projectId, createdById: user.id },
    select: { id: true, videoGenerationMode: true },
  });
  if (!project) return { success: false as const, error: "Film project not found." };
  if (project.videoGenerationMode === parsed.data.mode) return { success: true as const };

  const activeGeneration = await prisma.aiFilmProductionJob.findFirst({
    where: {
      projectId: project.id,
      task: { in: ["SHOT_VIDEO", "PROCEDURAL_SCENE"] },
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    select: { id: true },
  });
  if (activeGeneration) {
    return { success: false as const, error: "Wait for queued shot generation jobs to finish before changing the project mode." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.aiFilmProject.update({ where: { id: project.id }, data: { videoGenerationMode: parsed.data.mode } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "AI_FILM_VIDEO_GENERATION_MODE_UPDATED",
        entity: "AiFilmProject",
        entityId: project.id,
        category: "COST_CONTROL",
        severity: "INFO",
        metadata: { from: project.videoGenerationMode, to: parsed.data.mode },
      },
    });
  });
  return { success: true as const };
}

export async function deleteAiFilmProjectAction(projectIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const projectId = z.string().cuid().safeParse(projectIdInput);
  if (!projectId.success) return { success: false as const, error: "Choose a valid film project." };
  const project = await prisma.aiFilmProject.findFirst({
    where: { id: projectId.data, createdById: user.id },
    select: {
      id: true,
      title: true,
      finalOutputKey: true,
      finalOutputStorageProvider: true,
      soundtracks: { select: { storageKey: true, storageProvider: true } },
      productionJobs: { select: { outputKey: true, outputStorageProvider: true } },
      episodes: {
        select: {
          outputKey: true, outputStorageProvider: true,
          rawOutputKey: true, rawOutputStorageProvider: true,
          deliveryOutputKey: true, deliveryStorageProvider: true,
          subtitleSrtKey: true, subtitleVttKey: true, subtitleStorageProvider: true,
          scenes: { select: { shots: { select: { selectedOutputKey: true, selectedOutputStorageProvider: true } } } },
        },
      },
    },
  });
  if (!project) return { success: false as const, error: "Film project not found." };

  const objects = new Map<string, "S3" | "R2" | "LOCAL">();
  const add = (key: string | null | undefined, provider: "S3" | "R2" | "LOCAL" | null | undefined) => {
    if (key && provider) objects.set(`${provider}:${key}`, provider);
  };
  add(project.finalOutputKey, project.finalOutputStorageProvider);
  for (const track of project.soundtracks) add(track.storageKey, track.storageProvider);
  for (const job of project.productionJobs) add(job.outputKey, job.outputStorageProvider);
  for (const episode of project.episodes) {
    add(episode.outputKey, episode.outputStorageProvider);
    add(episode.rawOutputKey, episode.rawOutputStorageProvider);
    add(episode.deliveryOutputKey, episode.deliveryStorageProvider);
    add(episode.subtitleSrtKey, episode.subtitleStorageProvider);
    add(episode.subtitleVttKey, episode.subtitleStorageProvider);
    for (const scene of episode.scenes) for (const shot of scene.shots) add(shot.selectedOutputKey, shot.selectedOutputStorageProvider);
  }

  await prisma.$transaction([
    prisma.aiFilmProductionJob.updateMany({ where: { projectId: project.id, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Project deleted by staff.", finishedAt: new Date() } }),
    prisma.aiFilmProject.delete({ where: { id: project.id } }),
  ]);

  await Promise.allSettled([...objects.entries()].map(async ([entry, provider]) => {
    const key = entry.slice(provider.length + 1);
    if (provider === "LOCAL") return removeLocalMediaFile(key);
    if (provider === "R2") return deleteR2Object(key);
    return deleteS3Object(key);
  }));

  return { success: true as const };
}

const STORY_DOCUMENT_MAX_BYTES = 4_000_000;
const STORY_SOURCE_MAX_CHARS = 80_000;

async function readStoryDocumentText(file: File): Promise<string> {
  if (file.size <= 0) throw new Error("The attached document is empty.");
  if (file.size > STORY_DOCUMENT_MAX_BYTES) throw new Error("The attached document is too large. Use a file under 4 MB.");
  const fileName = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  if (fileName.endsWith(".txt") || fileName.endsWith(".md") || fileName.endsWith(".markdown")) {
    return buffer.toString("utf8");
  }
  if (fileName.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const extracted = await mammoth.extractRawText({ buffer });
    return extracted.value;
  }
  if (fileName.endsWith(".pdf")) {
    // @ts-expect-error pdf-parse 1.x ships without TypeScript declarations.
    const pdfParseModule = await import("pdf-parse/lib/pdf-parse.js");
    const pdfParse = (pdfParseModule.default ?? pdfParseModule) as (input: Buffer) => Promise<{ text?: string }>;
    const extracted = await pdfParse(buffer);
    return extracted.text ?? "";
  }
  throw new Error("Unsupported document type. Attach a .txt, .md, .docx, or .pdf file.");
}

function clampStoryMinutes(value: unknown, min: number, max: number, fallback: number) {
  const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}

function cleanStoryLine(value: string) {
  return value.replace(/^#+\s*/, "").replace(/^\s*[-*]\s*/, "").trim();
}

function deriveStoryFormHeuristically(text: string, fileName: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const firstHeading = lines.find((line) => /^#\s+/.test(line));
  const firstLine = lines[0] ?? "";
  const titleLine = /^(?:title|working title)\s*:/i.test(firstLine)
    ? firstLine.replace(/^(?:title|working title)\s*:\s*/i, "")
    : /^(?:INT\.|EXT\.|INT\/EXT\.|SCENE\b|EPISODE\b|FADE IN\b)/i.test(firstLine)
      ? fileName
      : firstLine;
  const title = cleanStoryLine(firstHeading ?? titleLine ?? fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")).slice(0, 160) || "Untitled Film";
  const collapsed = text.replace(/\s+/g, " ").trim();
  const premise = collapsed.slice(0, 1200).trim();
  const genreMatch = collapsed.match(/\b(sci[- ]?fi|science fiction|fantasy|horror|thriller|mystery|romance|comedy|drama|action|adventure|crime|war|western|historical|documentary|animation|family|musical)\b/i);
  return {
    title: title.length >= 2 ? title : "Untitled Film",
    premise: premise.length >= 30 ? premise : `${premise} ${collapsed.slice(1200, 1500)}`.trim().slice(0, 4000),
    genre: genreMatch ? genreMatch[0].replace(/\b\w/g, (character) => character.toUpperCase()) : "Drama",
    creativeBrief: "Preserve the supplied story and screenplay as the source of truth. Do not invent or rewrite story events, characters, or dialogue.",
    targetRuntimeMinutes: clampStoryMinutes(Math.round(collapsed.split(/\s+/).length / 140) * 10, 30, 180, 120),
    episodeTargetMinutes: 10,
  };
}

export async function extractAiFilmStoryDocumentAction(formData: FormData) {
  await requireAdminAccess("/admin/ai-film");
  const kind = formData.get("kind") === "script" ? "script" : "story";
  const entries = formData.getAll("files").length > 0 ? formData.getAll("files") : [formData.get("file")];
  const files = entries.filter((entry): entry is File => entry !== null && typeof entry !== "string" && entry.size > 0);
  if (files.length === 0) return { success: false as const, error: "Choose one or more story or screenplay documents." };
  if (files.length > 5) return { success: false as const, error: "Upload no more than 5 documents at a time." };
  if (files.reduce((total, file) => total + file.size, 0) > STORY_DOCUMENT_MAX_BYTES) {
    return { success: false as const, error: "The selected documents exceed the 4 MB combined upload limit." };
  }

  let text: string;
  try {
    const documents = await Promise.all(files.map(async (file) => {
      const contents = (await readStoryDocumentText(file)).replace(/\u0000/g, "");
      const safeName = file.name.replace(/[\r\n=]/g, " ").slice(0, 180);
      return { safeName, contents };
    }));
    if (!documents.some((document) => document.contents.trim().length >= 30)) {
      return { success: false as const, error: "The selected documents do not contain enough readable text to fill the form." };
    }
    const plainText = documents.map((document) => document.contents).join("\n\n");
    text = documents.map((document) => `===== ${kind === "script" ? "SCREENPLAY" : "STORY"} DOCUMENT: ${document.safeName} =====\n${document.contents}`).join("\n\n");
    if (plainText.length < 30) return { success: false as const, error: "The selected documents do not contain enough readable text to fill the form." };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not read the selected documents." };
  }
  if (text.length > STORY_SOURCE_MAX_CHARS) {
    return { success: false as const, error: `The combined document text exceeds ${STORY_SOURCE_MAX_CHARS.toLocaleString()} characters. Split it into smaller source groups before importing.` };
  }

  const fileNames = files.map((file) => file.name);
  const plainDocumentText = text.replace(/^===== (?:SCREENPLAY|STORY) DOCUMENT: .+? =====\r?\n/gm, "");
  const heuristic = deriveStoryFormHeuristically(plainDocumentText, fileNames[0] ?? "Source material");

  return {
    success: true as const,
    form: heuristic,
    sourceKind: kind,
    sourceText: text,
    fileNames,
    notice: "Source documents were extracted and preserved. The background story agent will organize the material without rewriting the supplied screenplay.",
  };
}

export async function publishAiFilmCatalogAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = PublicCatalogSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the movie catalog details." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: parsed.data.projectId, createdById: user.id }, select: { id: true, finalOutputKey: true, episodes: { select: { status: true, deliveryOutputKey: true } } } });
  if (!project) return { success: false as const, error: "Film project not found." };
  if (parsed.data.status === "PUBLISHED" && !project.finalOutputKey && !project.episodes.some((episode) => episode.status === "APPROVED" && episode.deliveryOutputKey)) return { success: false as const, error: "Publish at least one approved episode or complete the feature master first." };
  try {
    await prisma.aiFilmProject.update({ where: { id: project.id }, data: { publicSlug: parsed.data.slug, publicSynopsis: parsed.data.synopsis, publicStatus: parsed.data.status, publicPublishedAt: parsed.data.status === "PUBLISHED" ? new Date() : null } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { success: false as const, error: "That movie URL is already in use." };
    throw error;
  }
  return { success: true as const };
}

const PublicEpisodeSchema = z.object({ episodeId: z.string().cuid(), status: z.enum(["PRIVATE", "UPCOMING", "PUBLISHED"]), releaseAt: z.string().datetime().nullable().optional() });

export async function setAiFilmEpisodePublicStatusAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = PublicEpisodeSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Check the episode release settings." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, status: true, deliveryOutputKey: true, publicStatus: true } });
  if (!episode) return { success: false as const, error: "Episode not found." };
  if (parsed.data.status === "PUBLISHED" && (episode.status !== "APPROVED" || !episode.deliveryOutputKey)) return { success: false as const, error: "Only an approved episode with a delivery master can be published." };
  await prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { publicStatus: parsed.data.status, publicReleaseAt: parsed.data.releaseAt ? new Date(parsed.data.releaseAt) : null } });
  if (parsed.data.status === "PUBLISHED" && episode.publicStatus !== "PUBLISHED") {
    try { await notifyAiFilmAudienceForEpisode(episode.id); } catch (error) { console.error("[ai-film] Failed to notify audience for episode publish:", error); }
  }
  return { success: true as const };
}

const FilmJobControlSchema = z.object({ jobId: z.string().cuid(), action: z.enum(["CANCEL", "RETRY"]) });

export async function cancelAiFilmEpisodeAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, status: true } });
  if (!episode) return { success: false as const, error: "Episode not found." };
  const activeJobs = await prisma.aiFilmProductionJob.findMany({ where: { episodeId: episode.id, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true, shotId: true } });
  if (activeJobs.length === 0) return { success: false as const, error: "This episode has no active agent job to stop." };
  await prisma.$transaction([
    prisma.aiFilmProductionJob.updateMany({ where: { episodeId: episode.id, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Stopped by staff. Start the episode again for a fresh attempt.", finishedAt: new Date() } }),
    prisma.proceduralRenderTask.updateMany({ where: { productionJobId: { in: activeJobs.map((job) => job.id) }, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Stopped by staff.", completedAt: new Date() } }),
    prisma.aiFilmShot.updateMany({ where: { id: { in: activeJobs.flatMap((job) => job.shotId ? [job.shotId] : []) }, status: { in: ["QUEUED", "GENERATING"] } }, data: { status: "PLANNED" } }),
    prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "FAILED" } }),
    prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_JOB_CANCELLED", entity: "AiFilmEpisode", entityId: episode.id, metadata: { cancelledJobIds: activeJobs.map((job) => job.id), episodeCancelled: true } } }),
  ]);
  return { success: true as const };
}

export async function controlAiFilmProductionJobAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = FilmJobControlSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid film job action." };
  const job = await prisma.aiFilmProductionJob.findFirst({ where: { id: parsed.data.jobId, createdById: user.id }, select: { id: true, status: true, attempts: true, maxAttempts: true, shotId: true, task: true, projectId: true, episodeId: true } });
  if (!job) return { success: false as const, error: "The film job is not available in your workspace." };
  if (parsed.data.action === "CANCEL") {
    if (!["QUEUED", "PROCESSING"].includes(job.status)) return { success: false as const, error: "Only queued or processing film jobs can be cancelled." };
    await prisma.$transaction([
      prisma.aiFilmProductionJob.updateMany({ where: { id: job.id, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Cancelled by staff.", finishedAt: new Date() } }),
      prisma.proceduralRenderTask.updateMany({ where: { productionJobId: job.id, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Cancelled by staff.", completedAt: new Date() } }),
      ...(job.shotId ? [prisma.aiFilmShot.updateMany({ where: { id: job.shotId, status: { in: ["QUEUED", "GENERATING"] } }, data: { status: "PLANNED" } })] : []),
      prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_JOB_CANCELLED", entity: "AiFilmProductionJob", entityId: job.id, metadata: { previousStatus: job.status } } }),
    ]);
    return { success: true as const };
  }
  if (job.task === "EPISODE_BREAKDOWN") {
    if (!job.episodeId) return { success: false as const, error: "This episode job is missing its episode." };
    if (!['FAILED', 'CANCELLED'].includes(job.status)) return { success: false as const, error: "Only a failed or cancelled episode breakdown can be retried." };
    return developAiFilmEpisodeAction({ projectId: job.projectId, episodeId: job.episodeId });
  }
  if (job.task === "STORY_BIBLE") {
    if (!["FAILED", "CANCELLED"].includes(job.status)) return { success: false as const, error: "Only a failed or cancelled story plan can be retried." };
    return developAiFilmStoryAction(job.projectId);
  }
  if (!["FAILED", "CANCELLED"].includes(job.status)) return { success: false as const, error: "Only failed or cancelled film jobs can be retried." };
  const freshShotRetry = Boolean(job.shotId && job.attempts >= job.maxAttempts);
  const freshProceduralRetry = job.task === "PROCEDURAL_SCENE";
  const resetAttempts = freshShotRetry || freshProceduralRetry;
  const retryProvider = freshShotRetry
    ? ((await getMinimaxApiKey()) ? "MINIMAX" : isFalConfigured() ? "FAL" : undefined)
    : undefined;
  const retryModel = retryProvider ? getAiFilmVideoModelId(retryProvider, { hasImage: true }) : undefined;
  await prisma.$transaction([
    prisma.aiFilmProductionJob.update({ where: { id: job.id }, data: { status: "QUEUED", error: null, finishedAt: null, ...(resetAttempts ? { attempts: 0, result: Prisma.DbNull, providerJobId: null, ...(retryProvider ? { provider: retryProvider, modelId: retryModel } : {}) } : {}) } }),
    ...(freshProceduralRetry ? [prisma.proceduralRenderTask.updateMany({ where: { productionJobId: job.id, status: { in: ["QUEUED", "PROCESSING"] } }, data: { status: "CANCELLED", error: "Superseded by a procedural scene retry.", completedAt: new Date() } })] : []),
    ...(job.shotId ? [prisma.aiFilmShot.updateMany({ where: { id: job.shotId, status: { in: ["FAILED", "PLANNED"] } }, data: { status: "QUEUED" } })] : []),
    prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_JOB_RETRY_REQUESTED", entity: "AiFilmProductionJob", entityId: job.id, metadata: { previousStatus: job.status, attempt: resetAttempts ? 1 : job.attempts + 1, freshAttempt: resetAttempts } } }),
  ]);
  return { success: true as const };
}

export async function listAiFilmDeliveryGalleriesAction() {
  const user = await requireAdminAccess("/admin/ai-film");
  if (!canUploadToGalleries(user)) return [];
  return prisma.gallery.findMany({ orderBy: { createdAt: "desc" }, take: 100, select: { id: true, title: true, booking: { select: { client: { select: { name: true } } } } } });
}

const PublishEpisodeSchema = z.object({ episodeId: z.string().cuid(), galleryId: z.string().cuid() });

export async function publishApprovedAiFilmEpisodeAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  if (!canUploadToGalleries(user)) return { success: false as const, error: "You do not have permission to deliver gallery media." };
  const parsed = PublishEpisodeSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose an episode and destination gallery." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, status: true, deliveryOutputKey: true, deliveryStorageProvider: true, deliveryMediaAssetId: true, title: true, episodeNumber: true } });
  if (!episode) return { success: false as const, error: "The film episode is not available in your workspace." };
  if (episode.status !== "APPROVED" || !episode.deliveryOutputKey || !episode.deliveryStorageProvider) return { success: false as const, error: "Only an approved episode with a delivery master can enter a customer gallery." };
  if (episode.deliveryMediaAssetId) return { success: true as const, mediaAssetId: episode.deliveryMediaAssetId };
  const deliveryOutputKey = episode.deliveryOutputKey;
  const deliveryStorageProvider = episode.deliveryStorageProvider;
  const gallery = await prisma.gallery.findUnique({ where: { id: parsed.data.galleryId }, select: { id: true } });
  if (!gallery) return { success: false as const, error: "The destination gallery was not found." };
  const mediaAssetId = await prisma.$transaction(async (tx) => {
    const claim = await tx.aiFilmEpisode.updateMany({ where: { id: episode.id, status: "APPROVED", deliveryMediaAssetId: null }, data: { deliveryMediaAssetId: "pending" } });
    if (claim.count !== 1) return null;
    const safeTitle = episode.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "master";
    const mediaAsset = await tx.mediaAsset.create({ data: { galleryId: gallery.id, kind: "VIDEO", storageProvider: deliveryStorageProvider, originalKey: deliveryOutputKey, filename: `episode-${episode.episodeNumber}-${safeTitle}.mp4`, mimeType: "video/mp4", releaseStatus: "DRAFT", uploadedByStaffId: user.id }, select: { id: true } });
    await tx.aiFilmEpisode.update({ where: { id: episode.id }, data: { deliveryMediaAssetId: mediaAsset.id } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "MEDIA_UPLOADED", entity: "AiFilmEpisode", entityId: episode.id, metadata: { mediaAssetId: mediaAsset.id, galleryId: gallery.id, deliveryStatus: "DRAFT" } } });
    return mediaAsset.id;
  });
  if (!mediaAssetId) return { success: false as const, error: "This episode is already being delivered." };
  return { success: true as const, mediaAssetId };
}

export async function developAiFilmStoryAction(projectIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  if (!(await isFilmPlannerConfigured())) return { success: false as const, error: "Film project saved. Configure an OpenRouter or Gemini API key before developing its story bible." };
  const projectId = z.string().cuid().safeParse(projectIdInput);
  if (!projectId.success) return { success: false as const, error: "Choose a valid film project." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId.data, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({
    where: { projectId: project.id, task: "STORY_BIBLE", status: { in: ["QUEUED", "PROCESSING"] } },
    select: { id: true },
  });
  if (activeJob) return { success: false as const, error: "The story agent is already writing this movie plan. Wait for it to finish or stop the active story job." };
  const job = await createProductionJob({ projectId: project.id, createdById: user.id, task: "STORY_BIBLE", status: "QUEUED" });
  return { success: true as const, queued: true as const, jobId: job.id };
}

export async function approveAiFilmStoryAction(projectIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const projectId = z.string().cuid().safeParse(projectIdInput);
  if (!projectId.success) return { success: false as const, error: "Choose a valid film project." };
  const updated = await prisma.aiFilmProject.updateMany({
    where: { id: projectId.data, createdById: user.id, status: "PLANNING" },
    data: { approvedStoryAt: new Date(), status: "IN_PRODUCTION" },
  });
  if (updated.count !== 1) return { success: false as const, error: "Develop the story before approving it." };
  const firstEpisode = await prisma.aiFilmEpisode.findFirst({
    where: { projectId: projectId.data },
    orderBy: { episodeNumber: "asc" },
    select: { id: true },
  });
  if (firstEpisode) await queueImportedEpisodeCoverage(firstEpisode.id, user.id);
  return { success: true as const };
}

function balancedAiFilmEpisodeMinutes(totalRuntimeMinutes: number, desiredEpisodeMinutes: number, episodeNumber: number) {
  const episodeCount = Math.ceil(totalRuntimeMinutes / desiredEpisodeMinutes);
  const baseLength = Math.floor(totalRuntimeMinutes / episodeCount);
  const longerEpisodeCount = totalRuntimeMinutes % episodeCount;
  return baseLength + (episodeNumber <= longerEpisodeCount ? 1 : 0);
}

async function queueImportedEpisodeCoverage(episodeId: string, createdById: string) {
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: episodeId, project: { createdById, approvedStoryAt: { not: null } } },
    select: { id: true, projectId: true, continuityGraph: true, scenes: { select: { id: true, shots: { select: { id: true } } } } },
  });
  const graph = episode?.continuityGraph && typeof episode.continuityGraph === "object" && !Array.isArray(episode.continuityGraph)
    ? episode.continuityGraph as Record<string, unknown>
    : {};
  if (!episode || graph.sourceScriptImported !== true) return false;
  const activeJob = await prisma.aiFilmProductionJob.findFirst({
    where: { episodeId: episode.id, task: "STORYBOARD_FRAME", status: { in: ["QUEUED", "PROCESSING"] } },
    select: { id: true },
  });
  if (activeJob) return true;
  const scenesWithoutCoverage = episode.scenes.filter((scene) => scene.shots.length === 0);
  if (scenesWithoutCoverage.length === 0) return false;
  await prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "READY" } });
  for (const scene of scenesWithoutCoverage) {
    await createProductionJob({
      projectId: episode.projectId,
      episodeId: episode.id,
      createdById,
      task: "STORYBOARD_FRAME",
      status: "QUEUED",
      request: { sceneId: scene.id, autonomous: true },
    });
  }
  return true;
}

export async function updateAiFilmStoryBibleAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), storyBible: z.unknown() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid film project and story bible." };
  const project = await prisma.aiFilmProject.findFirst({
    where: { id: parsed.data.projectId, createdById: user.id },
    select: { id: true, publicSynopsis: true, storyBible: true, targetRuntimeMinutes: true, episodeTargetMinutes: true },
  });
  if (!project) return { success: false as const, error: "Film project not found." };
  const storyParsed = AiFilmStoryBibleSchema.safeParse(parsed.data.storyBible);
  if (!storyParsed.success) {
    const issue = storyParsed.error.issues[0];
    return { success: false as const, error: `Story bible is incomplete: ${issue?.path.join(".") || "story bible"} ${issue?.message ?? ""}`.trim() };
  }
  const story = storyParsed.data;
  const expectedEpisodes = Math.ceil(project.targetRuntimeMinutes / project.episodeTargetMinutes);
  if (story.episodes.length !== expectedEpisodes || story.episodes.some((episode, index) => episode.episodeNumber !== index + 1)) {
    return { success: false as const, error: `The story plan must contain exactly ${expectedEpisodes} episodes numbered from 1.` };
  }
  const references = validateAiFilmStoryBibleReferences(story);
  if (!references.pass) {
    return { success: false as const, error: `Fix the story bible continuity errors before saving: ${references.errors.slice(0, 3).join(" ")}` };
  }
  const sceneCount = await prisma.aiFilmScene.count({ where: { episode: { projectId: project.id } } });
  if (sceneCount > 0) return { success: false as const, error: "The story bible is locked once scene planning has started. Re-plan episodes instead of editing the bible." };

  const previousBible = project.storyBible && typeof project.storyBible === "object" && !Array.isArray(project.storyBible) ? project.storyBible as Record<string, unknown> : null;
  const previousLogline = typeof previousBible?.logline === "string" ? previousBible.logline : null;
  const existingEpisodes = await prisma.aiFilmEpisode.findMany({ where: { projectId: project.id }, select: { episodeNumber: true } });
  const expectedNumbers = new Set(story.episodes.map((episode) => episode.episodeNumber));
  for (const existing of existingEpisodes) {
    if (!expectedNumbers.has(existing.episodeNumber)) return { success: false as const, error: `Episode ${existing.episodeNumber} already exists outside the story outline and cannot be removed by editing.` };
  }

  await prisma.$transaction(async (tx) => {
    const existingCharacters = await tx.aiFilmCharacter.findMany({ where: { projectId: project.id }, select: { id: true, name: true } });
    const characterIdByName = new Map(existingCharacters.map((character) => [character.name, character.id]));
    const nextCharacterNames = new Set(story.characters.map((character) => character.name));
    const removedCharacterIds = existingCharacters.filter((character) => !nextCharacterNames.has(character.name)).map((character) => character.id);
    if (removedCharacterIds.length) await tx.aiFilmCharacter.deleteMany({ where: { id: { in: removedCharacterIds } } });
    for (const character of story.characters) {
      const data = {
        role: character.role ?? null,
        storyDescription: character.storyDescription,
        visualDescription: character.visualDescription,
        voiceDescription: character.voiceDescription ?? null,
        arc: character.arc as Prisma.InputJsonValue,
        continuityState: character.continuityState as Prisma.InputJsonValue,
      };
      const existingId = characterIdByName.get(character.name);
      if (existingId) await tx.aiFilmCharacter.update({ where: { id: existingId }, data });
      else await tx.aiFilmCharacter.create({ data: { projectId: project.id, name: character.name, ...data } });
    }

    const existingLocations = await tx.aiFilmLocation.findMany({ where: { projectId: project.id }, select: { id: true, name: true } });
    const locationIdByName = new Map(existingLocations.map((location) => [location.name, location.id]));
    const nextLocationNames = new Set(story.locations.map((location) => location.name));
    const removedLocationIds = existingLocations.filter((location) => !nextLocationNames.has(location.name)).map((location) => location.id);
    if (removedLocationIds.length) await tx.aiFilmLocation.deleteMany({ where: { id: { in: removedLocationIds } } });
    for (const location of story.locations) {
      const data = { description: location.description, visualDescription: location.visualDescription, continuityState: location.continuityState as Prisma.InputJsonValue };
      const existingId = locationIdByName.get(location.name);
      if (existingId) await tx.aiFilmLocation.update({ where: { id: existingId }, data });
      else await tx.aiFilmLocation.create({ data: { projectId: project.id, name: location.name, ...data } });
    }

    const existingProps = await tx.aiFilmProp.findMany({ where: { projectId: project.id }, select: { id: true, name: true } });
    const propIdByName = new Map(existingProps.map((prop) => [prop.name, prop.id]));
    const nextPropNames = new Set((story.props ?? []).map((prop) => prop.name));
    const removedPropIds = existingProps.filter((prop) => !nextPropNames.has(prop.name)).map((prop) => prop.id);
    if (removedPropIds.length) await tx.aiFilmProp.deleteMany({ where: { id: { in: removedPropIds } } });
    for (const prop of story.props ?? []) {
      const data = { description: prop.description, visualDescription: prop.visualDescription, continuityState: prop.continuityState as Prisma.InputJsonValue };
      const existingId = propIdByName.get(prop.name);
      if (existingId) await tx.aiFilmProp.update({ where: { id: existingId }, data });
      else await tx.aiFilmProp.create({ data: { projectId: project.id, name: prop.name, ...data } });
    }

    const existingEpisodeRows = await tx.aiFilmEpisode.findMany({ where: { projectId: project.id }, select: { id: true, episodeNumber: true } });
    const episodeIdByNumber = new Map(existingEpisodeRows.map((episode) => [episode.episodeNumber, episode.id]));
    for (const episode of story.episodes) {
      const data = {
        title: episode.title,
        synopsis: episode.synopsis,
        targetRuntimeSeconds: balancedAiFilmEpisodeMinutes(project.targetRuntimeMinutes, project.episodeTargetMinutes, episode.episodeNumber) * 60,
        continuityStart: { summary: episode.continuityStart, characterNames: episode.characterNames, locationNames: episode.locationNames } as Prisma.InputJsonValue,
        continuityEnd: { summary: episode.continuityEnd } as Prisma.InputJsonValue,
      };
      const existingId = episodeIdByNumber.get(episode.episodeNumber);
      if (existingId) await tx.aiFilmEpisode.update({ where: { id: existingId }, data });
      else await tx.aiFilmEpisode.create({ data: { projectId: project.id, episodeNumber: episode.episodeNumber, ...data } });
    }

    await tx.aiFilmProject.update({
      where: { id: project.id },
      data: {
        storyBible: story as unknown as Prisma.InputJsonValue,
        episodeOutline: story.episodes as unknown as Prisma.InputJsonValue,
        continuityLedger: {
          version: 1,
          storyArc: story.storyArc,
          episodeContinuity: story.episodes.map(({ episodeNumber, continuityStart, continuityEnd }) => ({ episodeNumber, continuityStart, continuityEnd })),
          events: story.continuityLedger,
        } as Prisma.InputJsonValue,
        publicSynopsis: !project.publicSynopsis || project.publicSynopsis === previousLogline ? story.logline : project.publicSynopsis,
        approvedStoryAt: null,
        status: "PLANNING",
      },
    });
  });

  await recordAiFilmArtifact({
    projectId: project.id,
    createdById: user.id,
    kind: "STORY_BIBLE_EDIT",
    label: "Admin story bible edit",
    contentType: "application/json",
    metadata: { stats: references.stats, warnings: references.warnings.length, logline: story.logline },
  });
  await recordAiFilmQaReport({
    projectId: project.id,
    createdById: user.id,
    gate: "STORY_BIBLE",
    pass: references.pass,
    issues: references.warnings,
    metadata: { source: "ADMIN_EDIT", stats: references.stats },
  });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_QC_UPDATED", entity: "AiFilmProject", entityId: project.id, metadata: { section: "storyBible", warnings: references.warnings.length } } });
  return { success: true as const, warnings: references.warnings };
}

export async function developAiFilmEpisodeAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), episodeId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: parsed.data.episodeId, projectId: parsed.data.projectId, project: { createdById: user.id, approvedStoryAt: { not: null } } },
    include: {
      scenes: { select: { id: true, shots: { select: { id: true } } } },
      project: { include: { episodes: { orderBy: { episodeNumber: "asc" }, select: { id: true, episodeNumber: true, status: true, outputKey: true, rawOutputKey: true, deliveryOutputKey: true } } } },
    },
  });
  if (!episode) return { success: false as const, error: "Approve the story and confirm this episode exists before breaking it down." };
  const earlierIncomplete = episode.project.episodes.find((ep) => ep.episodeNumber < episode.episodeNumber && !["APPROVED", "DELIVERY_REVIEW", "REVIEW", "SOUND_EDIT", "SUBTITLE_EDIT"].includes(ep.status) && !ep.outputKey && !ep.rawOutputKey && !ep.deliveryOutputKey);
  if (earlierIncomplete) return { success: false as const, error: `Finish Episode ${earlierIncomplete.episodeNumber} before starting Episode ${episode.episodeNumber}. Generate episodes in order, one at a time.` };
  const activeOtherJob = await prisma.aiFilmProductionJob.findFirst({ where: { projectId: episode.projectId, episodeId: { not: episode.id }, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true, episode: { select: { episodeNumber: true } } } });
  if (activeOtherJob) return { success: false as const, error: `Episode ${activeOtherJob.episode?.episodeNumber ?? "another episode"} is already in progress. Finish one episode before starting the next.` };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (activeJob) return { success: false as const, error: "This episode is already being created. Stop the active episode job before starting a fresh attempt." };
  const episodeContinuity = episode.continuityGraph && typeof episode.continuityGraph === "object" && !Array.isArray(episode.continuityGraph)
    ? episode.continuityGraph as Record<string, unknown>
    : {};
  if (episodeContinuity.sourceScriptImported === true) {
    const queued = await queueImportedEpisodeCoverage(episode.id, user.id);
    if (!queued) return { success: false as const, error: "The imported screenplay scenes already have shot plans." };
    return { success: true as const, queued: true as const };
  }
  const story = AiFilmStoryBibleSchema.safeParse(episode.project.storyBible);
  const outline = story.success ? story.data.episodes.find((item) => item.episodeNumber === episode.episodeNumber) : undefined;
  if (!story.success || !outline) return { success: false as const, error: "The project story bible is invalid. Regenerate the story plan." };
  await createProductionJob({ projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "EPISODE_BREAKDOWN", status: "QUEUED" });
  return { success: true as const, queued: true as const };
}

export async function developAiFilmSceneShotsAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), episodeId: z.string().cuid(), sceneId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid scene." };
  const scene = await prisma.aiFilmScene.findFirst({
    where: { id: parsed.data.sceneId, episodeId: parsed.data.episodeId, episode: { projectId: parsed.data.projectId, project: { createdById: user.id, approvedStoryAt: { not: null } } } },
    include: { episode: { include: { project: true } } },
  });
  if (!scene) return { success: false as const, error: "Scene not found." };
  const story = AiFilmStoryBibleSchema.safeParse(scene.episode.project.storyBible);
  const outline = story.success ? story.data.episodes.find((item) => item.episodeNumber === scene.episode.episodeNumber) : undefined;
  if (!story.success || !outline) return { success: false as const, error: "The project story bible is invalid." };
  const projectJob = await createProductionJob({ projectId: scene.episode.projectId, episodeId: scene.episodeId, createdById: user.id, task: "STORYBOARD_FRAME" });
  try {
    const { coverage, shotTotalSeconds } = await generateAiFilmSceneCoverage({
      title: scene.episode.project.title,
      storyBible: story.data,
      episode: outline,
      scene: { heading: scene.heading, summary: scene.summary, screenplay: scene.screenplay ?? "", continuityIn: scene.continuityIn, continuityOut: scene.continuityOut, targetRuntimeSeconds: scene.targetDurationSeconds },
      stylePreset: scene.episode.project.stylePreset,
      cameraGrammarPreset: scene.episode.project.cameraGrammarPreset,
    });
    const [characterMap, propMap, locationMap] = await Promise.all([
      prisma.aiFilmCharacter.findMany({ where: { projectId: scene.episode.projectId }, select: { id: true, name: true, episodeVariants: true } }),
      prisma.aiFilmProp.findMany({ where: { projectId: scene.episode.projectId }, select: { id: true, name: true, episodeVariants: true } }),
      prisma.aiFilmLocation.findMany({ where: { projectId: scene.episode.projectId }, select: { id: true, name: true, episodeVariants: true } }),
    ]);
    const idByName = new Map(characterMap.map((character) => [character.name, character.id]));
    const propIdByName = new Map(propMap.map((prop) => [prop.name, prop.id]));
    const locationIdByName = new Map(locationMap.map((location) => [location.name, location.id]));
    const charVariantsByName = new Map(characterMap.map((character) => [character.name, character.episodeVariants]));
    const propVariantsByName = new Map(propMap.map((prop) => [prop.name, prop.episodeVariants]));
    const locationVariantsByName = new Map(locationMap.map((location) => [location.name, location.episodeVariants]));
    const characterStates = story.data.characters.map((character) => ({ name: character.name, continuityState: character.continuityState, episodeVariants: charVariantsByName.get(character.name) }));
    const sceneTimeOfDay = inferAiFilmTimeOfDay(`${scene.heading} ${JSON.stringify(scene.continuityIn ?? "")} ${JSON.stringify(scene.continuityOut ?? "")}`);
    const shotSnapshots = coverage.shots.map((shot) => buildAiFilmShotStateSnapshot({
      shot: { shotNumber: shot.shotNumber, locationName: shot.locationName, characterNames: shot.characterNames, propNames: shot.propNames ?? [], continuityIn: { summary: shot.continuityIn, locationName: shot.locationName }, continuityOut: { summary: shot.continuityOut, locationName: shot.locationName } },
      characters: story.data.characters.map((character) => ({ ...character, episodeVariants: charVariantsByName.get(character.name) ?? (character as { episodeVariants?: unknown }).episodeVariants })),
      locations: story.data.locations.map((location) => ({ ...location, episodeVariants: locationVariantsByName.get(location.name) ?? (location as { episodeVariants?: unknown }).episodeVariants })),
      props: (story.data.props ?? []).map((prop) => ({ ...prop, episodeVariants: propVariantsByName.get(prop.name) ?? (prop as { episodeVariants?: unknown }).episodeVariants })),
      episodeNumber: scene.episode.episodeNumber,
    }));
    await prisma.$transaction(async (tx) => {
      await tx.aiFilmShot.deleteMany({ where: { sceneId: scene.id } });
      await tx.aiFilmShot.createMany({ data: coverage.shots.map((shot, index) => {
        const characterIds = shot.characterNames.map((name) => idByName.get(name)).filter((id): id is string => Boolean(id));
        const propIds = (shot.propNames ?? []).map((name) => propIdByName.get(name)).filter((id): id is string => Boolean(id));
        const bindingInput = {
          locationName: shot.locationName,
          locationId: locationIdByName.get(shot.locationName) ?? null,
          characterIds,
          propIds,
          timeOfDay: sceneTimeOfDay,
          setAngle: shot.cameraDirection,
          screenDirection: "consistent 180-degree axis",
          characterStates,
          episodeNumber: scene.episode.episodeNumber,
        };
        return {
          sceneId: scene.id,
          shotNumber: shot.shotNumber,
          durationSeconds: shot.durationSeconds,
          prompt: shot.prompt,
          cameraDirection: shot.cameraDirection,
          action: shot.action,
          dialogue: shot.dialogue,
          characterIds,
          propIds,
          continuityIn: buildAiFilmContinuityBinding({ base: { summary: shot.continuityIn, locationName: shot.locationName }, ...bindingInput }) as Prisma.InputJsonValue,
          continuityOut: buildAiFilmContinuityBinding({ base: { summary: shot.continuityOut, locationName: shot.locationName }, ...bindingInput }) as Prisma.InputJsonValue,
          stateSnapshot: shotSnapshots[index] as Prisma.InputJsonValue,
        };
      }) });
      await tx.aiFilmScene.update({ where: { id: scene.id }, data: { continuityGraph: { status: "READY_FOR_REVIEW", shotCount: coverage.shots.length, totalSeconds: shotTotalSeconds, targetSeconds: scene.targetDurationSeconds, validatedAt: new Date().toISOString(), stylePreset: scene.episode.project.stylePreset, cameraGrammarPreset: scene.episode.project.cameraGrammarPreset } } });
      await tx.aiFilmProductionJob.update({ where: { id: projectJob.id }, data: { status: "COMPLETED", result: { shotCount: coverage.shots.length }, finishedAt: new Date() } });
    });
    return { success: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create scene coverage.";
    await prisma.aiFilmProductionJob.update({ where: { id: projectJob.id }, data: { status: "FAILED", error: message.slice(0, 5000), finishedAt: new Date() } });
    return { success: false as const, error: message };
  }
}

export async function queueAiFilmShotGenerationAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ shotId: z.string().cuid(), resolution: z.enum(["720p", "1080p", "4k"]).default("1080p") }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid shot and output resolution." };
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id, approvedStoryAt: { not: null } } } } },
    include: { scene: { include: { episode: { include: { project: true } } } } },
  });
  if (!shot) return { success: false as const, error: "Shot not found in an approved film project." };
  if (resolveAiFilmVideoGenerationMode(shot.scene.episode.project.videoGenerationMode) !== "AI_VIDEO") {
    return { success: false as const, error: "This project uses MiniMax M4 procedural previews. Switch the project mode to Cinematic AI video first." };
  }
  const minimaxApiKey = await getMinimaxApiKey();
  const platformBrain = decidePlatformBrain({
    studio: "AI_FILM",
    task: "SHOT_VIDEO",
    prompt: shot.prompt,
    env: minimaxApiKey ? { ...process.env, MINIMAX_API_KEY: minimaxApiKey } : process.env,
  });
  const providerRoute = platformBrain.providerRoute;
  const blockers = platformBrainBlockers(platformBrain);
  if (!providerRoute || blockers.length > 0) return { success: false as const, error: blockers[0] ?? "The platform brain could not select an executable film provider." };
  const budgetControls = resolveAiFilmBudgetControls({
    project: shot.scene.episode.project,
    episode: shot.scene.episode,
  });
  const providerPolicyError = aiFilmProviderPolicyError(budgetControls, providerRoute.provider);
  if (providerPolicyError) return { success: false as const, error: providerPolicyError };
  const providerDurationSeconds = providerRoute.provider === "FAL" ? 5 : Math.max(5, Math.min(10, shot.durationSeconds || 5));
  const estimatedCostUsd = estimateAiFilmShotCostUsd(providerRoute.provider, providerDurationSeconds);
  const budgetJobs = await prisma.aiFilmProductionJob.findMany({
    where: { projectId: shot.scene.episode.projectId },
    select: { id: true, task: true, status: true, episodeId: true, provider: true, modelId: true, estimatedCostUsd: true, actualCostUsd: true },
  });
  const budget = evaluateAiFilmBudget({
    project: shot.scene.episode.project,
    episode: shot.scene.episode,
    jobs: budgetJobs,
    additionalEstimatedUsd: estimatedCostUsd,
  });
  if (!budget.allowed) return { success: false as const, error: budget.blockers[0] ?? "Insufficient AI film budget for this shot." };
  if (shot.status !== "PLANNED" && shot.status !== "FAILED") return { success: false as const, error: "This shot is already queued or waiting for review." };
  const projectId = shot.scene.episode.projectId;
  const project = shot.scene.episode.project;
  if ((providerRoute.provider === "FAL" || providerRoute.provider === "MINIMAX") && !shot.keyframeAssetId) {
    const activeKeyframe = await prisma.aiImageJob.findFirst({ where: { shotId: shot.id, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
    if (!activeKeyframe) {
      const queuedKeyframes = await queueMissingAiFilmShotKeyframeJobs({ projectId, createdById: user.id, sceneId: shot.sceneId });
      return { success: false as const, error: queuedKeyframes.queued > 0 ? "A shot keyframe was queued first. Wait for it to finish, then generate the shot for strong identity and style continuity." : "Generate a keyframe for this shot before cinematic AI video generation." };
    }
  }
  const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds.filter((id): id is string => typeof id === "string") : [];
  const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((id): id is string => typeof id === "string") : [];
  const [characters, props, locations] = await Promise.all([
    characterIds.length ? prisma.aiFilmCharacter.findMany({ where: { id: { in: characterIds }, projectId }, select: { id: true, name: true, role: true, visualDescription: true, voiceDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }) : Promise.resolve([]),
    propIds.length ? prisma.aiFilmProp.findMany({ where: { id: { in: propIds }, projectId }, select: { id: true, name: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }) : Promise.resolve([]),
    prisma.aiFilmLocation.findMany({ where: { projectId }, select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }),
  ]);
  const missingCharacters = characters.filter((character) => !hasAiFilmReference(character.referenceAssetIds, character.lockedReferenceAssetId));
  if (missingCharacters.length > 0) return { success: false as const, error: `Missing character reference image for ${missingCharacters.map((character) => character.name).join(", ")}. Generate/assign references first.` };
  const missingProps = props.filter((prop) => !hasAiFilmReference(prop.referenceAssetIds, prop.lockedReferenceAssetId));
  if (missingProps.length > 0) return { success: false as const, error: `Missing prop reference image for ${missingProps.map((prop) => prop.name).join(", ")}. Generate/assign references first.` };
  const continuityIn = shot.continuityIn && typeof shot.continuityIn === "object" && !Array.isArray(shot.continuityIn) ? shot.continuityIn as Record<string, unknown> : null;
  const continuityOut = shot.continuityOut && typeof shot.continuityOut === "object" && !Array.isArray(shot.continuityOut) ? shot.continuityOut as Record<string, unknown> : null;
  const locationName = [continuityIn?.locationName, continuityOut?.locationName].find((value): value is string => typeof value === "string" && value.trim().length > 0);
  const shotLocation = locationName ? locations.find((location) => location.name.toLowerCase() === locationName.toLowerCase()) ?? null : null;
  const referenceAssetIds = [...new Set([
    ...characters.flatMap((character) => preferredAiFilmReferenceIds(character.referenceAssetIds, character.lockedReferenceAssetId)),
    ...preferredAiFilmReferenceIds(shotLocation?.referenceAssetIds, shotLocation?.lockedReferenceAssetId),
    ...props.flatMap((prop) => preferredAiFilmReferenceIds(prop.referenceAssetIds, prop.lockedReferenceAssetId)),
  ])].slice(0, 6);
  if (referenceAssetIds.length) {
    const generatedIds = referenceAssetIds.filter((id) => id.startsWith("aiimage:")).map((id) => id.slice(8));
    const mediaIds = referenceAssetIds.filter((id) => !id.startsWith("aiimage:"));
    const [availableMedia, availableGenerated] = await Promise.all([
      mediaIds.length ? prisma.mediaAsset.count({ where: { id: { in: mediaIds }, kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } } }) : 0,
      generatedIds.length ? prisma.aiImageAsset.count({ where: { id: { in: generatedIds }, createdById: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } } }) : 0,
    ]);
    if (availableMedia !== mediaIds.length || availableGenerated !== generatedIds.length) return { success: false as const, error: "A selected reference photo is no longer available. Rebind the photo and try again." };
  }
  const voiceRecords = await prisma.aiFilmVoiceRecord.findMany({ where: { projectId, shotId: shot.id }, select: { consentStatus: true, lipSyncStatus: true } });
  if (voiceRecords.some((record) => record.consentStatus === "DECLINED")) return { success: false as const, error: "This shot has a declined voice/likeness consent record. Replace or remove the voice record before generating." };
  if (voiceRecords.some((record) => record.consentStatus === "PENDING" || !["READY", "IN_REVIEW", "APPROVED"].includes(record.lipSyncStatus))) return { success: false as const, error: "Complete the voice consent and lip-sync preparation record before generating this dialogue shot." };
  const previousSameScene = await prisma.aiFilmShot.findFirst({
    where: { sceneId: shot.sceneId, shotNumber: { lt: shot.shotNumber } },
    orderBy: { shotNumber: "desc" },
    select: { continuityOut: true },
  });
  const previousScene = previousSameScene ? null : await prisma.aiFilmScene.findFirst({
    where: { episodeId: shot.scene.episodeId, sceneNumber: { lt: shot.scene.sceneNumber } },
    orderBy: { sceneNumber: "desc" },
    select: { shots: { orderBy: { shotNumber: "desc" }, take: 1, select: { continuityOut: true } } },
  });
  const previousShotEndState = previousSameScene?.continuityOut ?? previousScene?.shots[0]?.continuityOut ?? null;
  const ledgerDigest = getAiFilmEpisodeLedgerDigest(project.continuityLedger, shot.scene.episode.episodeNumber);
  const resolvedLocation = shotLocation ? resolveAiFilmEpisodeVariantState(shotLocation.continuityState, shotLocation.episodeVariants, shot.scene.episode.episodeNumber) : null;
  const locationState = shotLocation
    ? [`Location: ${shotLocation.name}. ${shotLocation.visualDescription || shotLocation.description}.`, resolvedLocation?.state ? `Location continuity: ${JSON.stringify(resolvedLocation.state).slice(0, 700)}.` : null, resolvedLocation?.variant ? `Episode ${shot.scene.episode.episodeNumber} location variant: ${JSON.stringify(resolvedLocation.variant).slice(0, 500)}.` : null].filter(Boolean).join(" ")
    : (locationName ? `Location: ${locationName}.` : undefined);
  const prompt = compileAiFilmShotCanonPrompt({
    basePrompt: [shot.prompt, locationState].filter(Boolean).join(" "),
    characterStates: characters.map((character) => {
      const resolved = resolveAiFilmEpisodeVariantState(character.continuityState, character.episodeVariants, shot.scene.episode.episodeNumber);
      const continuity = resolved.state ? JSON.stringify(resolved.state).slice(0, 900) : "no extra continuity state";
      const variant = resolved.variant ? ` Episode ${shot.scene.episode.episodeNumber} variant: ${JSON.stringify(resolved.variant).slice(0, 500)}.` : "";
      return `${character.name} (${character.role ?? "character"}): ${character.visualDescription}. Voice: ${character.voiceDescription ?? "unspecified"}. State: ${continuity}.${variant} Keep this exact identity, face, age, wardrobe, and props unless the scene explicitly changes them.`;
    }),
    locationState,
    propStates: props.map((prop) => {
      const resolved = resolveAiFilmEpisodeVariantState(prop.continuityState, prop.episodeVariants, shot.scene.episode.episodeNumber);
      const state = resolved.state ? JSON.stringify(resolved.state).slice(0, 500) : "keep design and condition consistent";
      const variant = resolved.variant ? ` Episode ${shot.scene.episode.episodeNumber} variant: ${JSON.stringify(resolved.variant).slice(0, 300)}.` : "";
      return `${prop.name}: ${prop.visualDescription}. ${state}.${variant}`;
    }),
    continuityIn: shot.continuityIn,
    continuityOut: shot.continuityOut,
    cameraDirection: shot.cameraDirection,
    stylePreset: project.stylePreset,
    cameraGrammarPreset: project.cameraGrammarPreset,
    previousShotEndState,
    ledgerContext: ledgerDigest,
  });
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.aiFilmShot.updateMany({ where: { id: shot.id, status: shot.status }, data: { status: "QUEUED", referenceAssetIds } });
    if (current.count !== 1) throw new Error("This shot changed state. Refresh before queueing it again.");
    return tx.aiFilmProductionJob.create({
      data: {
        projectId,
        episodeId: shot.scene.episodeId,
        shotId: shot.id,
        createdById: user.id,
        task: "SHOT_VIDEO",
        status: "QUEUED",
        provider: providerRoute.provider,
        modelId: getAiFilmVideoModelId(providerRoute.provider ?? "GEMINI", { hasImage: Boolean(shot.keyframeAssetId) }),
        maxAttempts: providerRoute.provider === "FAL" ? 1 : budget.controls.maxJobAttempts,
        request: { prompt, durationSeconds: providerDurationSeconds, resolution: providerRoute.provider === "FAL" ? "720p" : parsed.data.resolution, aspectRatio: "16:9", referenceAssetIds, providerRoute, platformBrain },
        estimatedCostUsd,
      },
      select: { id: true },
    });
  });
  return { success: true as const, jobId: result.id };
}

export async function queueAiFilmProceduralSceneAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    shotId: z.string().cuid(),
    resolution: z.enum(["720p", "1080p", "4k"]).default("720p"),
    durationSeconds: z.number().int().min(1).max(60).optional(),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid shot for procedural scene planning." };
  if (!(await isMinimaxM4Configured())) {
    return { success: false as const, error: "MiniMax M4 is not configured. Save a MiniMax API key in Admin > AI providers." };
  }
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id, approvedStoryAt: { not: null } } } } },
    include: { scene: { include: { episode: { include: { project: true } } } } },
  });
  if (!shot) return { success: false as const, error: "Shot not found in an approved film project." };
  if (shot.scene.episode.project.videoGenerationMode !== "MINIMAX_M4") {
    return { success: false as const, error: "This project uses standard AI video. Switch the project mode to MiniMax M4 first." };
  }
  if (shot.status !== "PLANNED" && shot.status !== "FAILED") {
    return { success: false as const, error: "This shot is already queued or waiting for review." };
  }
  const dimensions = parsed.data.resolution === "4k"
    ? { width: 3840, height: 2160 }
    : parsed.data.resolution === "1080p"
      ? { width: 1920, height: 1080 }
      : { width: 1280, height: 720 };
  const durationSeconds = parsed.data.durationSeconds ?? Math.max(1, Math.min(60, shot.durationSeconds || 5));
  const prompt = [
    shot.prompt,
    shot.directorNote ? `Director note: ${shot.directorNote}` : "",
    shot.cameraDirection ? `Camera direction: ${JSON.stringify(shot.cameraDirection).slice(0, 1000)}` : "",
  ].filter(Boolean).join("\n");
  const budgetControls = resolveAiFilmBudgetControls({
    project: shot.scene.episode.project,
    episode: shot.scene.episode,
  });
  const providerPolicyError = aiFilmProviderPolicyError(budgetControls, MINIMAX_M4_PROVIDER);
  if (providerPolicyError) return { success: false as const, error: providerPolicyError };
  const budgetJobs = await prisma.aiFilmProductionJob.findMany({
    where: { projectId: shot.scene.episode.projectId },
    select: { id: true, task: true, status: true, episodeId: true, provider: true, modelId: true, estimatedCostUsd: true, actualCostUsd: true },
  });
  const estimatedCostUsd = estimateAiFilmShotCostUsd(MINIMAX_M4_PROVIDER, durationSeconds);
  const budget = evaluateAiFilmBudget({
    project: shot.scene.episode.project,
    episode: shot.scene.episode,
    jobs: budgetJobs,
    additionalEstimatedUsd: estimatedCostUsd,
  });
  if (!budget.allowed) return { success: false as const, error: budget.blockers[0] ?? "Insufficient AI film budget for this procedural scene." };
  const modelId = process.env.MINIMAX_M4_MODEL_ID?.trim() || "MiniMax-M4";
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.aiFilmShot.updateMany({
      where: { id: shot.id, status: shot.status },
      data: { status: "QUEUED" },
    });
    if (current.count !== 1) throw new Error("This shot changed state. Refresh before queueing it again.");
    return tx.aiFilmProductionJob.create({
      data: {
        projectId: shot.scene.episode.projectId,
        episodeId: shot.scene.episodeId,
        shotId: shot.id,
        createdById: user.id,
        task: "PROCEDURAL_SCENE",
        status: "QUEUED",
        provider: MINIMAX_M4_PROVIDER,
        modelId,
        maxAttempts: budget.controls.maxJobAttempts,
        request: {
          prompt,
          durationSeconds,
          resolution: parsed.data.resolution,
          aspectRatio: "16:9",
          width: dimensions.width,
          height: dimensions.height,
          fps: 24,
          renderer: "three",
          generationMode: "procedural_three",
        },
        estimatedCostUsd,
      },
      select: { id: true },
    });
  });
  await createAiStudioJobContract({
    createdById: user.id,
    studio: "AI_FILM",
    jobType: "PROCEDURAL_SCENE",
    sourceJobId: result.id,
    projectId: shot.scene.episode.projectId,
    provider: MINIMAX_M4_PROVIDER,
    modelId,
  });
  return { success: true as const, jobId: result.id };
}

export async function queueAiFilmProceduralPilotAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    shotId: z.string().cuid(),
    resolution: z.enum(["720p", "1080p"]).default("720p"),
    durationSeconds: z.number().int().min(1).max(60).default(5),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid procedural shot and preview profile." };
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id, approvedStoryAt: { not: null } } } } },
    include: { scene: { include: { episode: { include: { project: true } } } } },
  });
  if (!shot) return { success: false as const, error: "Shot not found in an approved film project." };
  if (shot.status !== "PLANNED" && shot.status !== "FAILED") {
    return { success: false as const, error: "This shot is already queued or waiting for review." };
  }
  const dimensions = parsed.data.resolution === "1080p"
    ? { width: 1920, height: 1080 }
    : { width: 1280, height: 720 };
  const job = await prisma.$transaction(async (tx) => {
    const current = await tx.aiFilmShot.updateMany({
      where: { id: shot.id, status: shot.status },
      data: { status: "QUEUED" },
    });
    if (current.count !== 1) throw new Error("This shot changed state. Refresh before queueing it again.");
    return tx.aiFilmProductionJob.create({
      data: {
        projectId: shot.scene.episode.projectId,
        episodeId: shot.scene.episodeId,
        shotId: shot.id,
        createdById: user.id,
        task: "PROCEDURAL_SCENE",
        status: "QUEUED",
        provider: "PROCEDURAL_RENDERER",
        modelId: "hand-authored-pilot",
        request: {
          pilot: true,
          prompt: shot.prompt,
          durationSeconds: parsed.data.durationSeconds,
          resolution: parsed.data.resolution,
          width: dimensions.width,
          height: dimensions.height,
          fps: 24,
        },
      },
      select: { id: true },
    });
  });
  await createAiStudioJobContract({
    createdById: user.id,
    studio: "AI_FILM",
    jobType: "PROCEDURAL_SCENE_PILOT",
    sourceJobId: job.id,
    projectId: shot.scene.episode.projectId,
    provider: "PROCEDURAL_RENDERER",
    modelId: "three-js-pilot",
  });
  return { success: true as const, jobId: job.id };
}

export async function queueAiFilmProceduralRangeRerenderAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({
    shotId: z.string().cuid(),
    sceneVersionId: z.string().cuid(),
    frameStart: z.number().int().min(0),
    frameEnd: z.number().int().min(0),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid procedural render range." };

  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id } } } },
    include: { scene: { include: { episode: { include: { project: true } } } } },
  });
  if (!shot || shot.status !== "REVIEW") {
    return { success: false as const, error: "Only a shot awaiting review can queue a procedural range rerender." };
  }
  const activeJob = await prisma.aiFilmProductionJob.findFirst({
    where: { shotId: shot.id, task: "PROCEDURAL_SCENE", status: { in: ["QUEUED", "PROCESSING"] } },
    select: { id: true },
  });
  if (activeJob) return { success: false as const, error: "A procedural render is already active for this shot." };

  const baseVersion = await prisma.proceduralSceneProjectVersion.findFirst({
    where: {
      id: parsed.data.sceneVersionId,
      shotId: shot.id,
      projectId: shot.scene.episode.projectId,
      validationStatus: "VALID",
      productionJob: { is: { status: "COMPLETED", task: "PROCEDURAL_SCENE" } },
    },
    include: { renderTasks: { orderBy: { frameStart: "asc" } } },
  });
  if (!baseVersion) return { success: false as const, error: "That procedural scene version is not available for this shot." };
  const manifest = z.object({
    fps: z.number().int().positive(),
    durationFrames: z.number().int().positive(),
    resolution: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
  }).safeParse(baseVersion.manifest);
  if (!manifest.success) return { success: false as const, error: "The selected scene version has an invalid render profile." };
  const selectedSegments = selectProceduralRerenderSegments(
    baseVersion.renderTasks,
    parsed.data.frameStart,
    parsed.data.frameEnd,
    manifest.data.durationFrames,
  );
  if (!selectedSegments?.length) {
    return { success: false as const, error: "Choose one or more complete rendered segments. Partial segment ranges cannot be rerendered." };
  }

  const budgetControls = resolveAiFilmBudgetControls({
    project: shot.scene.episode.project,
    episode: shot.scene.episode,
  });
  const budgetJobs = await prisma.aiFilmProductionJob.findMany({
    where: { projectId: shot.scene.episode.projectId },
    select: { id: true, task: true, status: true, episodeId: true, provider: true, modelId: true, estimatedCostUsd: true, actualCostUsd: true },
  });
  const budget = evaluateAiFilmBudget({
    project: shot.scene.episode.project,
    episode: shot.scene.episode,
    jobs: budgetJobs,
    additionalEstimatedUsd: 0,
  });
  if (!budget.allowed) return { success: false as const, error: budget.blockers[0] ?? "The procedural render is blocked by this project's budget." };

  const { width, height } = manifest.data.resolution;
  const resolution = width >= 3840 ? "4k" : width >= 1920 ? "1080p" : "720p";
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.aiFilmShot.updateMany({
      where: { id: shot.id, status: "REVIEW" },
      data: { status: "QUEUED" },
    });
    if (current.count !== 1) throw new Error("This shot changed state. Refresh before queueing a rerender.");
    return tx.aiFilmProductionJob.create({
      data: {
        projectId: shot.scene.episode.projectId,
        episodeId: shot.scene.episodeId,
        shotId: shot.id,
        createdById: user.id,
        task: "PROCEDURAL_SCENE",
        status: "QUEUED",
        provider: "PROCEDURAL_RENDERER",
        modelId: baseVersion.modelName ?? "procedural-range-rerender",
        maxAttempts: budgetControls.maxJobAttempts,
        estimatedCostUsd: 0,
        request: {
          prompt: shot.prompt,
          durationSeconds: manifest.data.durationFrames / manifest.data.fps,
          resolution,
          width,
          height,
          fps: manifest.data.fps,
          rerenderBaseSceneVersionId: baseVersion.id,
          rerenderFrameStart: parsed.data.frameStart,
          rerenderFrameEnd: parsed.data.frameEnd,
        },
      },
      select: { id: true },
    });
  });
  await createAiStudioJobContract({
    createdById: user.id,
    studio: "AI_FILM",
    jobType: "PROCEDURAL_SCENE",
    sourceJobId: result.id,
    projectId: shot.scene.episode.projectId,
    provider: "PROCEDURAL_RENDERER",
    modelId: baseVersion.modelName ?? "procedural-range-rerender",
  });
  return { success: true as const, jobId: result.id };
}

export async function previewAiFilmShotQaAction(shotIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const shotId = z.string().cuid().safeParse(shotIdInput);
  if (!shotId.success) return { success: false as const, error: "Choose a valid shot." };
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: shotId.data, scene: { episode: { project: { createdById: user.id } } } },
    select: {
      id: true, status: true, selectedOutputKey: true, durationSeconds: true, prompt: true, cameraDirection: true,
      characterIds: true, propIds: true, continuityIn: true, continuityOut: true, keyframeAssetId: true,
      scene: { select: { episode: { select: { project: { select: { characters: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true } }, locations: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true } }, props: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true } } } } } } } },
    },
  });
  if (!shot) return { success: false as const, error: "Shot not found." };
  const qa = validateAiFilmShotForApproval({ shot, characters: shot.scene.episode.project.characters, locations: shot.scene.episode.project.locations, props: shot.scene.episode.project.props });
  return { success: true as const, qa };
}

export async function reviewAiFilmShotAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ shotId: z.string().cuid(), decision: z.enum(["APPROVE", "REJECT"]), note: z.string().trim().max(2000).optional() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid shot review decision." };
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id } } } },
    select: {
      id: true, status: true, selectedOutputKey: true, durationSeconds: true, prompt: true, cameraDirection: true,
      characterIds: true, propIds: true, continuityIn: true, continuityOut: true, keyframeAssetId: true,
      scene: {
        select: {
          id: true, episodeId: true,
          episode: { select: { projectId: true, project: { select: { characters: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true } }, locations: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true } }, props: { select: { id: true, name: true, referenceAssetIds: true, lockedReferenceAssetId: true } } } } } },
        },
      },
    },
  });
  if (!shot || shot.status !== "REVIEW" || !shot.selectedOutputKey) return { success: false as const, error: "Only a completed shot can be reviewed." };
  if (parsed.data.decision === "APPROVE") {
    const qa = validateAiFilmShotForApproval({
      shot,
      characters: shot.scene.episode.project.characters,
      locations: shot.scene.episode.project.locations,
      props: shot.scene.episode.project.props,
    });
    await recordAiFilmQaReport({
      projectId: shot.scene.episode.projectId,
      episodeId: shot.scene.episodeId,
      sceneId: shot.scene.id,
      shotId: shot.id,
      createdById: user.id,
      gate: "SHOT_APPROVAL",
      pass: qa.pass,
      issues: qa.issues,
      metadata: { shotStatus: shot.status },
    });
    if (!qa.pass) {
      const blocking = qa.issues.filter((issue) => issue.severity === "HIGH").slice(0, 3).map((issue) => issue.message);
      return { success: false as const, error: `Shot QA blocked approval: ${blocking.join(" ")}` };
    }
  }
  const note = parsed.data.note?.trim() || null;
  await prisma.aiFilmShot.update({ where: { id: shot.id }, data: { status: parsed.data.decision === "APPROVE" ? "APPROVED" : "PLANNED", ...(note ? { directorNote: note } : {}) } });
  if (parsed.data.decision === "APPROVE") {
    const episode = await prisma.aiFilmEpisode.findUnique({ where: { id: shot.scene.episodeId }, select: { id: true, projectId: true, status: true, scenes: { select: { shots: { select: { status: true, selectedOutputKey: true } } } } } });
    const allShots = episode?.scenes.flatMap((scene) => scene.shots) ?? [];
    if (episode && allShots.length > 0 && allShots.every((candidate) => candidate.status === "APPROVED" && candidate.selectedOutputKey)) {
      const activeAssembly = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, task: "ASSEMBLE_EPISODE", status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
      if (!activeAssembly) {
        await prisma.$transaction(async (tx) => {
          await tx.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "IN_PRODUCTION" } });
          await tx.aiFilmProductionJob.create({ data: { projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "ASSEMBLE_EPISODE", status: "QUEUED", provider: "FFMPEG", request: { resolution: "1080p", autonomous: true } } });
        });
      }
    }
  }
  return { success: true as const };
}

// Story approval only unlocks episode creation. Production is started one episode at a time
// from the studio UI so a test episode does not queue the entire series and spend credits.

export async function getAiFilmShotRevisionComparisonAction(shotIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const shotId = z.string().cuid().safeParse(shotIdInput);
  if (!shotId.success) return { success: false as const, error: "Choose a valid shot." };
  const shot = await prisma.aiFilmShot.findFirst({ where: { id: shotId.data, scene: { episode: { project: { createdById: user.id } } } }, select: { id: true, shotNumber: true, productionJobs: { orderBy: { createdAt: "desc" }, where: { task: "SHOT_VIDEO" }, select: { id: true, status: true, outputKey: true, createdAt: true, result: true, error: true } } } });
  if (!shot) return { success: false as const, error: "Shot not found." };
  return { success: true as const, shotNumber: shot.shotNumber, revisions: compareAiFilmShotRevisions(shot.productionJobs) };
}

export async function saveAiFilmShotDirectorNoteAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ shotId: z.string().cuid(), note: z.string().trim().max(2000) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Director notes must be 2,000 characters or fewer." };
  const shot = await prisma.aiFilmShot.findFirst({ where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id } } } }, select: { id: true } });
  if (!shot) return { success: false as const, error: "Shot not found in this film project." };
  await prisma.aiFilmShot.update({ where: { id: shot.id }, data: { directorNote: parsed.data.note || null } });
  return { success: true as const };
}

export async function queueAiFilmEpisodeAssemblyAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid(), resolution: z.enum(["720p", "1080p", "4k"]).default("1080p") }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode and output resolution." };
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: parsed.data.episodeId, project: { createdById: user.id, approvedStoryAt: { not: null } } },
    include: { project: { include: { characters: true, locations: true, props: true, voiceRecords: true } }, scenes: { include: { shots: { orderBy: { shotNumber: "asc" } } } } },
  });
  if (!episode) return { success: false as const, error: "Episode not found." };
  if (!["READY", "FAILED"].includes(episode.status)) return { success: false as const, error: "This episode is already assembled or in post-production." };
  const shots = episode.scenes.flatMap((scene) => scene.shots);
  if (shots.length === 0 || shots.some((shot) => shot.status !== "APPROVED" || !shot.selectedOutputKey)) {
    return { success: false as const, error: "Approve a generated clip for every shot before assembling the episode." };
  }
  const continuity = validateAiFilmContinuity({ characters: episode.project.characters, locations: episode.project.locations, props: episode.project.props, scenes: episode.scenes, voiceRecords: episode.project.voiceRecords.filter((record) => record.episodeId === episode.id), continuityLedger: episode.project.continuityLedger });
  if (!continuity.pass) return { success: false as const, error: `Continuity validation blocked assembly: ${continuity.warnings.filter((warning) => warning.severity === "HIGH").map((warning) => warning.message).slice(0, 2).join(" ")}` };
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "IN_PRODUCTION" } });
    await tx.aiFilmProductionJob.create({
      data: { projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "ASSEMBLE_EPISODE", status: "QUEUED", request: { resolution: parsed.data.resolution } },
    });
  });
  return { success: true as const };
}

export async function finishAiFilmEpisodeAudioAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid(), targetLufs: z.enum(["-16", "-23", "-24"]).transform(Number), enhanceDialogue: z.boolean().default(true), soundtrackId: z.string().cuid().optional(), musicVolume: z.number().min(0).max(0.4).default(0.18) }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid audio finishing profile." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, projectId: true, status: true, rawOutputKey: true, rawOutputStorageProvider: true, outputKey: true, outputStorageProvider: true } });
  if (!episode || (!episode.rawOutputKey && !episode.outputKey)) return { success: false as const, error: "Assemble this episode's approved shots before finishing audio." };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, task: "FINISH_EPISODE_AUDIO", status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (activeJob) return { success: false as const, error: "Audio finishing is already in progress for this episode." };
  if (parsed.data.soundtrackId) {
    const soundtrack = await prisma.aiFilmSoundtrack.findFirst({ where: { id: parsed.data.soundtrackId, projectId: episode.projectId, createdById: user.id }, select: { id: true } });
    if (!soundtrack) return { success: false as const, error: "Choose a soundtrack uploaded to this film project." };
  }
  const settings = { targetLufs: parsed.data.targetLufs, enhanceDialogue: parsed.data.enhanceDialogue, soundtrackId: parsed.data.soundtrackId ?? null, musicVolume: parsed.data.musicVolume };
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "SOUND_EDIT", audioSettings: settings, audioFinishedAt: null, audioMixReport: Prisma.DbNull, subtitleCues: Prisma.DbNull, subtitleSrtKey: null, subtitleVttKey: null, subtitlesReviewedAt: null, deliveryOutputKey: null, deliveryManifest: Prisma.DbNull, deliveryReadyAt: null } });
    await tx.aiFilmProductionJob.create({ data: { projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "FINISH_EPISODE_AUDIO", status: "QUEUED", provider: "FFMPEG", request: settings } });
  });
  return { success: true as const };
}

export async function generateAiFilmEpisodeSubtitlesAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid(), language: z.string().trim().min(2).max(32).default("en") }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid subtitle language." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, projectId: true, status: true, audioFinishedAt: true } });
  if (!episode?.audioFinishedAt) return { success: false as const, error: "Finish the episode audio before creating subtitles." };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, task: "GENERATE_EPISODE_SUBTITLES", status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (activeJob) return { success: false as const, error: "Subtitle generation is already in progress." };
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "SUBTITLE_EDIT", subtitlesReviewedAt: null, deliveryOutputKey: null, deliveryReadyAt: null } });
    await tx.aiFilmProductionJob.create({ data: { projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "GENERATE_EPISODE_SUBTITLES", status: "QUEUED", provider: process.env.VIDEO_EDITOR_WHISPER_ENABLED === "true" ? "WHISPER" : "SCRIPT", request: { language: parsed.data.language } } });
  });
  return { success: true as const };
}

export async function saveAiFilmSubtitleDraftAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid(), language: z.string().trim().min(2).max(32), cues: AiFilmSubtitleCuesSchema }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the subtitle cues." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, outputKey: true, targetRuntimeSeconds: true, audioMixReport: true } });
  if (!episode?.outputKey) return { success: false as const, error: "Create the episode audio master before editing subtitles." };
  const audioReport = episode.audioMixReport && typeof episode.audioMixReport === "object" ? episode.audioMixReport as { durationSeconds?: number } : {};
  const durationLimit = audioReport.durationSeconds ?? episode.targetRuntimeSeconds * 1.15;
  const validation = orderAndValidateAiFilmSubtitleCues(parsed.data.cues, durationLimit);
  if (!validation.withinDuration) return { success: false as const, error: "Subtitle timing extends beyond the episode master." };
  if (!validation.noOverlap) return { success: false as const, error: "Subtitle cues overlap. Adjust their timing before saving." };
  await prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { subtitleCues: validation.cues, subtitleLanguage: parsed.data.language, subtitleSrtKey: null, subtitleVttKey: null, subtitlesReviewedAt: null, deliveryOutputKey: null, deliveryReadyAt: null, status: "DELIVERY_REVIEW" } });
  return { success: true as const };
}

export async function approveAiFilmSubtitlesAction(episodeIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const episodeId = z.string().cuid().safeParse(episodeIdInput);
  if (!episodeId.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: episodeId.data, project: { createdById: user.id } }, select: { id: true, subtitleCues: true, targetRuntimeSeconds: true, audioMixReport: true } });
  const cues = AiFilmSubtitleCuesSchema.safeParse(episode?.subtitleCues);
  if (!episode || !cues.success) return { success: false as const, error: "Generate and save valid subtitle cues before approving them." };
  const audioReport = episode.audioMixReport && typeof episode.audioMixReport === "object" ? episode.audioMixReport as { durationSeconds?: number } : {};
  const durationLimit = audioReport.durationSeconds ?? episode.targetRuntimeSeconds * 1.15;
  if (!orderAndValidateAiFilmSubtitleCues(cues.data, durationLimit).valid) {
    return { success: false as const, error: "Subtitle timing must stay within the episode and captions cannot overlap." };
  }
  await prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { subtitlesReviewedAt: new Date(), status: "DELIVERY_REVIEW" } });
  return { success: true as const };
}

export async function queueAiFilmEpisodeDeliveryAction(episodeIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const episodeId = z.string().cuid().safeParse(episodeIdInput);
  if (!episodeId.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: episodeId.data, project: { createdById: user.id } }, select: { id: true, projectId: true, outputKey: true, audioFinishedAt: true, audioMixReport: true, subtitlesReviewedAt: true, subtitleCues: true } });
  const audioReport = episode?.audioMixReport && typeof episode.audioMixReport === "object" ? episode.audioMixReport as { overall?: string } : {};
  if (!episode?.outputKey || !episode.audioFinishedAt || audioReport.overall !== "PASS" || !episode.subtitlesReviewedAt || !AiFilmSubtitleCuesSchema.safeParse(episode.subtitleCues).success) return { success: false as const, error: "Pass audio QC and review the subtitle timing before packaging this episode." };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, task: "PREPARE_EPISODE_DELIVERY", status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (activeJob) return { success: false as const, error: "Episode delivery packaging is already in progress." };
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmEpisode.update({ where: { id: episode.id }, data: { deliveryOutputKey: null, deliveryReadyAt: null } });
    await tx.aiFilmProductionJob.create({ data: { projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "PREPARE_EPISODE_DELIVERY", status: "QUEUED", provider: "FFMPEG", request: {} } });
  });
  return { success: true as const };
}

export async function approveAiFilmEpisodeAction(episodeIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const episodeId = z.string().cuid().safeParse(episodeIdInput);
  if (!episodeId.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: episodeId.data, project: { createdById: user.id } }, select: { id: true, projectId: true, episodeNumber: true, deliveryManifest: true } });
  if (!episode) return { success: false as const, error: "Film episode not found." };
  const manifest = episode.deliveryManifest && typeof episode.deliveryManifest === "object" ? episode.deliveryManifest as { qualityControl?: { overall?: string } } : {};
  if (manifest.qualityControl?.overall !== "PASS") return { success: false as const, error: "Resolve the episode delivery QC checks before approval." };
  const updated = await prisma.aiFilmEpisode.updateMany({
    where: { id: episodeId.data, status: "DELIVERY_REVIEW", deliveryOutputKey: { not: null }, audioFinishedAt: { not: null }, subtitlesReviewedAt: { not: null }, deliveryReadyAt: { not: null }, project: { createdById: user.id } },
    data: { status: "APPROVED", approvedAt: new Date() },
  });
  if (updated.count !== 1) return { success: false as const, error: "Only an assembled episode can be approved." };

  // Episode-to-episode continuity handoff: capture end-state anchors for next episode.
  try {
    const full = await prisma.aiFilmEpisode.findUnique({
      where: { id: episodeId.data },
      select: {
        episodeNumber: true,
        project: { select: { characters: { select: { name: true, continuityState: true, episodeVariants: true } }, locations: { select: { name: true, continuityState: true, episodeVariants: true } }, props: { select: { name: true, continuityState: true, episodeVariants: true } } } },
        scenes: { orderBy: { sceneNumber: "asc" }, select: { sceneNumber: true, heading: true, continuityOut: true, shots: { orderBy: { shotNumber: "asc" }, select: { shotNumber: true, selectedOutputKey: true, selectedOutputStorageProvider: true, keyframeAssetId: true, continuityOut: true, characterIds: true, propIds: true, stateSnapshot: true } } } },
      },
    });
    if (full) {
      const handoff = buildEpisodeHandoffPack({ episodeNumber: full.episodeNumber, scenes: full.scenes, characters: full.project.characters, locations: full.project.locations, props: full.project.props });
      await prisma.aiFilmEpisode.update({ where: { id: episodeId.data }, data: { continuityEnd: handoff as Prisma.InputJsonValue } });
      const nextEpisode = await prisma.aiFilmEpisode.findFirst({ where: { projectId: episode.projectId, episodeNumber: episode.episodeNumber + 1 }, select: { id: true, continuityStart: true } });
      if (nextEpisode) {
        const start = nextEpisode.continuityStart && typeof nextEpisode.continuityStart === "object" && !Array.isArray(nextEpisode.continuityStart)
          ? { ...(nextEpisode.continuityStart as Record<string, unknown>), fromEpisodeHandoff: handoff }
          : { fromEpisodeHandoff: handoff };
        await prisma.aiFilmEpisode.update({ where: { id: nextEpisode.id }, data: { continuityStart: start as Prisma.InputJsonValue } });
        await queueImportedEpisodeCoverage(nextEpisode.id, user.id);
      }
    } else {
      const nextEpisode = await prisma.aiFilmEpisode.findFirst({ where: { projectId: episode.projectId, episodeNumber: episode.episodeNumber + 1 }, select: { id: true } });
      if (nextEpisode) await queueImportedEpisodeCoverage(nextEpisode.id, user.id);
    }
  } catch (e) {
    console.warn("[ai-film] Failed to build episode handoff pack:", e);
    const nextEpisode = await prisma.aiFilmEpisode.findFirst({ where: { projectId: episode.projectId, episodeNumber: episode.episodeNumber + 1 }, select: { id: true } });
    if (nextEpisode) await queueImportedEpisodeCoverage(nextEpisode.id, user.id);
  }
  const project = await prisma.aiFilmProject.findFirst({ where: { episodes: { some: { id: episodeId.data } }, createdById: user.id }, select: { id: true, title: true, publicSlug: true, publicSynopsis: true, episodes: { select: { id: true, status: true, deliveryOutputKey: true } } } });
  if (project && project.episodes.length > 0 && project.episodes.every((item) => item.status === "APPROVED" && item.deliveryOutputKey)) {
    const activeFeature = await prisma.aiFilmProductionJob.findFirst({ where: { projectId: project.id, task: "ASSEMBLE_FILM", status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
    if (!activeFeature) await prisma.$transaction(async (tx) => {
      await tx.aiFilmProject.update({ where: { id: project.id }, data: { status: "POST_PRODUCTION" } });
      await tx.aiFilmProductionJob.create({ data: { projectId: project.id, createdById: user.id, task: "ASSEMBLE_FILM", status: "QUEUED", provider: "FFMPEG", request: { resolution: "1080p", autonomous: true } } });
    });
  }
  if (project) {
    const publicSlug = project.publicSlug ?? `${project.title}-${project.id.slice(-6)}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 110);
    await prisma.$transaction([
      prisma.aiFilmEpisode.update({ where: { id: episodeId.data }, data: { publicStatus: "PUBLISHED", publicReleaseAt: new Date(), publicDownloadEnabled: true } }),
      prisma.aiFilmProject.update({ where: { id: project.id }, data: { publicSlug, publicSynopsis: project.publicSynopsis ?? `An original Muzuka production: ${project.title}.`, publicStatus: "PUBLISHED", publicPublishedAt: new Date() } }),
    ]);
  }
  return { success: true as const };
}

export async function queueAiFilmAssemblyAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ projectId: z.string().cuid(), resolution: z.enum(["720p", "1080p", "4k"]).default("1080p") }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid film project and output resolution." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: parsed.data.projectId, createdById: user.id }, include: { episodes: { orderBy: { episodeNumber: "asc" } } } });
  if (!project || project.episodes.length === 0 || project.episodes.some((episode) => episode.status !== "APPROVED" || !episode.deliveryOutputKey)) {
    return { success: false as const, error: "Approve and assemble every episode before creating the feature master." };
  }
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmProject.update({ where: { id: project.id }, data: { status: "POST_PRODUCTION" } });
    await tx.aiFilmProductionJob.create({ data: { projectId: project.id, createdById: user.id, task: "ASSEMBLE_FILM", status: "QUEUED", request: { resolution: parsed.data.resolution } } });
  });
  return { success: true as const };
}

const ScriptImportSchema = z.object({ projectId: z.string().cuid(), episodeId: z.string().cuid().optional(), script: z.string().trim().min(40).max(80000) });

export async function importAiFilmScriptAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = ScriptImportSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Paste a script with at least 40 characters." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: parsed.data.projectId, createdById: user.id }, select: { id: true, episodeTargetMinutes: true, approvedStoryAt: true, sourceScript: true, episodes: { orderBy: { episodeNumber: "asc" }, select: { id: true, episodeNumber: true, title: true } } } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const episode = parsed.data.episodeId ? project.episodes.find((item) => item.id === parsed.data.episodeId) : project.episodes[0];
  const targetEpisode = episode ?? await prisma.aiFilmEpisode.create({ data: { projectId: project.id, episodeNumber: project.episodes.length + 1, title: "Imported script", synopsis: "Editable scene cards imported from the source script.", targetRuntimeSeconds: project.episodeTargetMinutes * 60 }, select: { id: true, episodeNumber: true, title: true } });
  const lines = parsed.data.script.split(/\r?\n/);
  const headingIndexes = lines.map((line, index) => /^(?:INT\.|EXT\.|INT\/EXT\.|SCENE\s+\d+)/i.test(line.trim()) ? index : -1).filter((index) => index >= 0);
  const starts = headingIndexes.length ? headingIndexes : lines.map((line, index) => line.trim() ? index : -1).filter((index) => index >= 0).filter((_, index) => index % 12 === 0);
  const cards = starts.map((start, index) => { const end = starts[index + 1] ?? lines.length; const block = lines.slice(start, end).join("\n").trim(); const heading = lines[start]?.trim() || `Scene ${index + 1}`; const words = heading.split(/\s+/); const location = heading.replace(/^(INT\.|EXT\.|INT\/EXT\.|SCENE\s+\d+)\s*/i, "").split(/\s+-\s+|\s+AT\s+/i)[0].trim(); return { sceneNumber: index + 1, targetDurationSeconds: Math.max(20, Math.round((block.split(/\s+/).length / 130) * 60)), heading, summary: block.slice(0, 800), screenplay: block, scriptLineStart: start + 1, scriptLineEnd: end, continuityIn: { time: "Source screenplay", wardrobe: [], props: [], location }, continuityOut: { time: "Source screenplay", wardrobe: [], props: [], location }, continuityGraph: { location, characters: words.filter((word) => /^[A-Z][A-Z-]{2,}$/.test(word)).slice(0, 12), sourceLines: [start + 1, end], importedFromSource: true } }; });
  if (!cards.length) return { success: false as const, error: "No usable scene text was found in the script." };
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmScene.deleteMany({ where: { episodeId: targetEpisode.id } });
    await tx.aiFilmScene.createMany({ data: cards.map((card) => ({ ...card, episodeId: targetEpisode.id })) });
    await tx.aiFilmEpisode.update({
      where: { id: targetEpisode.id },
      data: { continuityGraph: { sourceScriptImported: true, status: "SOURCE_SCRIPT_IMPORTED", importedSceneCount: cards.length } },
    });
    const screenplaySource = `===== SCREENPLAY DOCUMENT: Episode ${targetEpisode.episodeNumber} - Imported Script =====\n${parsed.data.script}`;
    await tx.aiFilmProject.update({ where: { id: project.id }, data: { sourceMaterialMode: "EXISTING_MATERIAL", sourceScript: screenplaySource, scriptImportReport: { importedAt: new Date().toISOString(), sourceMode: "EXISTING_MATERIAL", episodeId: targetEpisode.id, sceneCount: cards.length, headingsDetected: headingIndexes.length > 0 } } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_SCRIPT_IMPORTED", entity: "AiFilmProject", entityId: project.id, metadata: { episodeId: targetEpisode.id, sceneCount: cards.length } } });
  });
  if (project.approvedStoryAt) await queueImportedEpisodeCoverage(targetEpisode.id, user.id);
  return { success: true as const, episodeId: targetEpisode.id, sceneCount: cards.length };
}

const CommentSchema = z.object({ projectId: z.string().cuid(), episodeId: z.string().cuid().optional(), sceneId: z.string().cuid().optional(), shotId: z.string().cuid().optional(), timecodeSeconds: z.number().finite().min(0).optional(), body: z.string().trim().min(2).max(3000) });
export async function listAiFilmCommentsAction(projectId: string) {
  const user = await requireAdminAccess("/admin/ai-film");
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  return { success: true as const, comments: await prisma.aiFilmComment.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, episodeId: true, sceneId: true, shotId: true, timecodeSeconds: true, body: true, resolved: true, createdAt: true, author: { select: { name: true } } } }) };
}
export async function createAiFilmCommentAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = CommentSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Write a comment before saving." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: parsed.data.projectId, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const comment = await prisma.aiFilmComment.create({ data: { ...parsed.data, authorId: user.id }, select: { id: true } });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_COMMENT_CREATED", entity: "AiFilmComment", entityId: comment.id, metadata: { timecodeSeconds: parsed.data.timecodeSeconds ?? null } } });
  return { success: true as const, commentId: comment.id };
}

const VoiceSchema = z.object({ id: z.string().cuid().optional(), projectId: z.string().cuid(), episodeId: z.string().cuid().optional(), shotId: z.string().cuid().optional(), voiceProvider: z.string().trim().max(80).optional(), voiceId: z.string().trim().max(120).optional(), pronunciationNotes: z.string().trim().max(2000).optional(), dialogueText: z.string().trim().max(10000).optional(), lipSyncStatus: z.enum(["NOT_STARTED", "READY", "IN_REVIEW", "APPROVED"]), consentStatus: z.enum(["PENDING", "GRANTED", "DECLINED", "NOT_REQUIRED"]), consentEvidence: z.string().trim().max(3000).optional() });
export async function saveAiFilmVoiceRecordAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = VoiceSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Complete the voice, lip-sync, and consent fields." };
  const { id, ...data } = parsed.data;
  const project = await prisma.aiFilmProject.findFirst({ where: { id: data.projectId, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const record = id ? await prisma.aiFilmVoiceRecord.updateMany({ where: { id, projectId: data.projectId }, data }) : null;
  if (id && record?.count !== 1) return { success: false as const, error: "Voice record not found." };
  const created = id ? { id } : await prisma.aiFilmVoiceRecord.create({ data: { ...data, createdById: user.id }, select: { id: true } });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_VOICE_RECORD_UPDATED", entity: "AiFilmVoiceRecord", entityId: created.id, metadata: { lipSyncStatus: data.lipSyncStatus, consentStatus: data.consentStatus } } });
  return { success: true as const, id: created.id };
}

const PackageSchema = z.object({ projectId: z.string().cuid(), episodeId: z.string().cuid().optional(), packageType: z.enum(["TRAILER", "TEASER", "VERTICAL", "CAPTIONS"]), aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional(), captionsIncluded: z.boolean().default(false) });
export async function createAiFilmDeliveryPackageAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = PackageSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid delivery package." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: parsed.data.projectId, createdById: user.id }, include: { episodes: { where: parsed.data.episodeId ? { id: parsed.data.episodeId } : undefined, include: { scenes: { include: { shots: { orderBy: [{ sceneId: "asc" }, { shotNumber: "asc" }] } } } } } } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const shots = project.episodes.flatMap((episode) => episode.scenes.flatMap((scene) => scene.shots));
  const recipe = buildAiFilmPackageRecipe({ packageType: parsed.data.packageType, aspectRatio: parsed.data.aspectRatio, captionsIncluded: parsed.data.captionsIncluded, shots });
  if (recipe.shotIds.length === 0) return { success: false as const, error: "Approve at least one generated shot before requesting this package." };
  const existing = await prisma.aiFilmDeliveryPackage.findFirst({ where: { projectId: parsed.data.projectId, episodeId: parsed.data.episodeId ?? null, packageType: parsed.data.packageType }, select: { id: true } });
  const pack = existing
    ? await prisma.aiFilmDeliveryPackage.update({ where: { id: existing.id }, data: { aspectRatio: parsed.data.aspectRatio, captionsIncluded: parsed.data.captionsIncluded, manifest: recipe, status: "REQUESTED" }, select: { id: true } })
    : await prisma.aiFilmDeliveryPackage.create({ data: { projectId: parsed.data.projectId, episodeId: parsed.data.episodeId ?? null, packageType: parsed.data.packageType, aspectRatio: parsed.data.aspectRatio, captionsIncluded: parsed.data.captionsIncluded, manifest: recipe, status: "REQUESTED" }, select: { id: true } });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_PACKAGE_CREATED", entity: "AiFilmDeliveryPackage", entityId: pack.id, metadata: { packageType: parsed.data.packageType } } });
  return { success: true as const, packageId: pack.id };
}

export async function runAiFilmFinalQcAction(projectId: string) {
  const user = await requireAdminAccess("/admin/ai-film");
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId, createdById: user.id }, include: { characters: true, locations: true, props: true, episodes: { include: { scenes: { include: { shots: true } } } }, voiceRecords: true, deliveryPackages: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const continuity = validateAiFilmContinuity({ characters: project.characters, locations: project.locations, props: project.props, scenes: project.episodes.flatMap((episode) => episode.scenes), voiceRecords: project.voiceRecords, continuityLedger: project.continuityLedger });
  const storyParsed = AiFilmStoryBibleSchema.safeParse(project.storyBible);
  const storyQa = storyParsed.success ? validateAiFilmStoryBibleReferences(storyParsed.data) : { pass: false, errors: ["Story bible is missing or invalid."], warnings: [] };
  const shotQaIssues: Array<{ severity: "HIGH" | "MEDIUM"; category?: string; message: string; location: string }> = [];
  for (const episode of project.episodes) for (const scene of episode.scenes) for (const shot of scene.shots) {
    const qa = validateAiFilmShotForApproval({ shot, characters: project.characters, locations: project.locations, props: project.props });
    for (const issue of qa.issues) shotQaIssues.push({ ...issue, location: `E${episode.episodeNumber} S${scene.sceneNumber} Shot ${shot.shotNumber}` });
  }
  const shotQaPass = shotQaIssues.every((issue) => issue.severity !== "HIGH");
  const checks = [
    { key: "story", label: "Approved story bible", pass: Boolean(project.approvedStoryAt) },
    { key: "storyBible", label: "Story bible continuity links valid", pass: storyQa.pass },
    { key: "shots", label: "All shots approved", pass: project.episodes.length > 0 && project.episodes.every((episode) => episode.scenes.length > 0 && episode.scenes.every((scene) => scene.shots.length > 0 && scene.shots.every((shot) => shot.status === "APPROVED"))) },
    { key: "shotQa", label: "Shot identity, camera, continuity and script QA", pass: shotQaPass },
    { key: "continuity", label: "Continuity graph and canonical references valid", pass: continuity.pass },
    { key: "audio", label: "Episode audio finished", pass: project.episodes.length > 0 && project.episodes.every((episode) => Boolean(episode.audioFinishedAt)) },
    { key: "captions", label: "Captions reviewed", pass: project.episodes.length > 0 && project.episodes.every((episode) => Boolean(episode.subtitlesReviewedAt)) },
    { key: "voice", label: "Voice consent and lip-sync reviewed", pass: project.voiceRecords.every((record) => ["GRANTED", "NOT_REQUIRED"].includes(record.consentStatus) && record.lipSyncStatus === "APPROVED") },
    { key: "packages", label: "Requested delivery packages recorded", pass: project.deliveryPackages.length > 0 },
  ];
  const overall = checks.every((check) => check.pass) ? "PASS" : "BLOCKED";
  const qaIssues = [
    ...storyQa.errors.map((message) => ({ severity: "HIGH", category: "LEDGER", message })),
    ...storyQa.warnings,
    ...continuity.warnings,
    ...shotQaIssues,
  ];
  await prisma.aiFilmProject.update({ where: { id: project.id }, data: { finalQc: { overall, checks, continuityWarnings: continuity.warnings, storyQaWarnings: storyQa.warnings, shotQaIssues, consistencyQa: { pass: storyQa.pass && shotQaPass && continuity.pass, issues: qaIssues.length, highIssues: qaIssues.filter((issue) => issue.severity === "HIGH").length }, checkedAt: new Date().toISOString() }, finalQcAt: new Date() } });
  await recordAiFilmQaReport({
    projectId: project.id,
    createdById: user.id,
    gate: "FINAL_QC",
    pass: overall === "PASS",
    issues: qaIssues,
    metadata: { overall, checks: checks.map((check) => ({ key: check.key, pass: check.pass })) },
  });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_QC_UPDATED", entity: "AiFilmProject", entityId: project.id, metadata: { overall, qaIssues: qaIssues.length } } });
  return { success: true as const, overall, checks };
}

export async function queueAiFilmShotKeyframeAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ shotId: z.string().cuid(), regenerate: z.boolean().optional() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid shot." };
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id } } } },
    select: { id: true, prompt: true, cameraDirection: true, action: true, characterIds: true, propIds: true, continuityIn: true, keyframeAssetId: true, scene: { select: { episode: { select: { projectId: true, episodeNumber: true, project: { select: { stylePreset: true, cameraGrammarPreset: true } } } } } } },
  });
  if (!shot) return { success: false as const, error: "Shot not found." };
  const existing = await prisma.aiImageJob.findFirst({ where: { shotId: shot.id, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (existing) return { success: true as const, queued: false, message: "A keyframe job is already queued for this shot." };
  if (shot.keyframeAssetId && !parsed.data.regenerate) return { success: true as const, queued: false, message: "This shot already has a keyframe." };
  if (parsed.data.regenerate) {
    await prisma.aiFilmShot.update({ where: { id: shot.id }, data: { keyframeAssetId: null } });
  }
  const projectId = shot.scene.episode.projectId;
  const episodeNumber = shot.scene.episode.episodeNumber ?? 1;
  const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds.filter((id): id is string => typeof id === "string") : [];
  const propIds = Array.isArray(shot.propIds) ? shot.propIds.filter((id): id is string => typeof id === "string") : [];
  const [characters, locations, props] = await Promise.all([
    characterIds.length ? prisma.aiFilmCharacter.findMany({ where: { id: { in: characterIds }, projectId }, select: { id: true, name: true, role: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }) : Promise.resolve([]),
    prisma.aiFilmLocation.findMany({ where: { projectId }, select: { id: true, name: true, description: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }),
    propIds.length ? prisma.aiFilmProp.findMany({ where: { id: { in: propIds }, projectId }, select: { id: true, name: true, visualDescription: true, continuityState: true, episodeVariants: true, referenceAssetIds: true, lockedReferenceAssetId: true } }) : Promise.resolve([]),
  ]);
  const continuityIn = shot.continuityIn && typeof shot.continuityIn === "object" && !Array.isArray(shot.continuityIn) ? shot.continuityIn as Record<string, unknown> : null;
  const locationName = typeof continuityIn?.locationName === "string" ? continuityIn.locationName : null;
  const location = locationName ? locations.find((item) => item.name.toLowerCase() === locationName.toLowerCase()) ?? null : null;
  const resolvedLocation = location ? resolveAiFilmEpisodeVariantState(location.continuityState, location.episodeVariants, episodeNumber) : null;
  const locationDescription = location
    ? [location.visualDescription || location.description, resolvedLocation?.state ? `continuity ${JSON.stringify(resolvedLocation.state).slice(0, 300)}` : null, resolvedLocation?.variant ? `episode variant ${JSON.stringify(resolvedLocation.variant).slice(0, 220)}` : null].filter(Boolean).join("; ")
    : null;
  const referenceAssetIds = [...new Set([
    ...characters.flatMap((character) => preferredAiFilmReferenceIds(character.referenceAssetIds, character.lockedReferenceAssetId)),
    ...preferredAiFilmReferenceIds(location?.referenceAssetIds, location?.lockedReferenceAssetId),
    ...props.flatMap((prop) => preferredAiFilmReferenceIds(prop.referenceAssetIds, prop.lockedReferenceAssetId)),
  ])].slice(0, 8);

  let sourceAiImageAssetId: string | null = null;
  let sourceMediaAssetId: string | null = null;
  for (const reference of referenceAssetIds) {
    if (reference.startsWith("aiimage:")) {
      const asset = await prisma.aiImageAsset.findFirst({ where: { id: reference.slice(8), createdById: user.id }, select: { id: true } });
      if (asset) { sourceAiImageAssetId = asset.id; break; }
    } else {
      const asset = await prisma.mediaAsset.findFirst({ where: { id: reference, kind: "PHOTO", uploadedByStaffId: user.id, mimeType: { in: ["image/jpeg", "image/png", "image/webp"] } }, select: { id: true } });
      if (asset) { sourceMediaAssetId = asset.id; break; }
    }
  }

  await prisma.aiFilmShot.update({ where: { id: shot.id }, data: { referenceAssetIds } });
  const prompt = buildAiFilmShotKeyframePrompt({
    shotPrompt: shot.prompt,
    cameraDirection: shot.cameraDirection,
    action: shot.action,
    locationName,
    locationDescription,
    characterNames: characters.map((character) => character.name),
    characterDescriptions: characters.map((character) => {
      const resolved = resolveAiFilmEpisodeVariantState(character.continuityState, character.episodeVariants, episodeNumber);
      return `${character.name} (${character.role ?? "character"}): ${character.visualDescription}${resolved.state ? `; ${JSON.stringify(resolved.state).slice(0, 260)}` : ""}${resolved.variant ? `; variant ${JSON.stringify(resolved.variant).slice(0, 180)}` : ""}`;
    }),
    propNames: props.map((prop) => prop.name),
    propDescriptions: props.map((prop) => {
      const resolved = resolveAiFilmEpisodeVariantState(prop.continuityState, prop.episodeVariants, episodeNumber);
      return `${prop.name}: ${prop.visualDescription}${resolved.state ? `; ${JSON.stringify(resolved.state).slice(0, 180)}` : ""}`;
    }),
    styleBlock: buildAiFilmPresetPromptBlock({ stylePreset: shot.scene.episode.project.stylePreset, cameraGrammarPreset: shot.scene.episode.project.cameraGrammarPreset }),
  });
  await prisma.aiImageJob.create({
    data: {
      createdById: user.id,
      prompt,
      modelId: process.env.GEMINI_IMAGE_MODEL_ID?.trim() || "gemini-nano-banana-3",
      filmProjectId: projectId,
      shotId: shot.id,
      ...(sourceAiImageAssetId ? { sourceAiImageAssetId } : sourceMediaAssetId ? { sourceMediaAssetId } : {}),
    },
  });
  return { success: true as const, queued: true, message: "Keyframe generation queued with bound references." };
}

const AGENT_ROLES = ["PRODUCER", "STORY", "DIRECTOR", "CINEMATOGRAPHY", "CONTINUITY"] as const;
const AgentReviewSchema = z.object({
  episodeId: z.string().cuid(),
  role: z.enum(AGENT_ROLES),
  decision: z.enum(["APPROVE", "REQUEST_REVISION"]),
  note: z.string().trim().max(2000).optional(),
});

export async function reviewAiFilmEpisodeAgentAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = AgentReviewSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid agent and decision." };
  const episode = await prisma.aiFilmEpisode.findFirst({ where: { id: parsed.data.episodeId, project: { createdById: user.id } }, select: { id: true, continuityGraph: true, projectId: true } });
  if (!episode) return { success: false as const, error: "Episode not found." };
  const graph = episode.continuityGraph && typeof episode.continuityGraph === "object" && !Array.isArray(episode.continuityGraph) ? episode.continuityGraph as Record<string, unknown> : {};
  const reviews = graph.agentReviews && typeof graph.agentReviews === "object" && !Array.isArray(graph.agentReviews) ? graph.agentReviews as Record<string, unknown> : {};
  const nextReviews = {
    ...reviews,
    [parsed.data.role]: {
      status: parsed.data.decision === "APPROVE" ? "APPROVED" : "REVISION_REQUESTED",
      note: parsed.data.note ?? null,
      reviewedAt: new Date().toISOString(),
      reviewedById: user.id,
    },
  };
  await prisma.$transaction([
    prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { continuityGraph: { ...graph, agentReviews: nextReviews } as Prisma.InputJsonValue } }),
    prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_QC_UPDATED", entity: "AiFilmEpisode", entityId: episode.id, metadata: { role: parsed.data.role, decision: parsed.data.decision } } }),
  ]);
  return { success: true as const, status: (nextReviews[parsed.data.role] as { status: string }).status };
}

export async function requestAiFilmEpisodeReplanAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid(), note: z.string().trim().max(2000).optional() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: parsed.data.episodeId, project: { createdById: user.id, approvedStoryAt: { not: null } } },
    select: { id: true, episodeNumber: true, projectId: true, continuityGraph: true },
  });
  if (!episode) return { success: false as const, error: "Approve the story and confirm this episode exists before re-planning it." };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (activeJob) return { success: false as const, error: "This episode has an active agent job. Stop it before requesting a re-plan." };
  const graph = episode.continuityGraph && typeof episode.continuityGraph === "object" && !Array.isArray(episode.continuityGraph) ? episode.continuityGraph as Record<string, unknown> : {};
  const reviews = graph.agentReviews && typeof graph.agentReviews === "object" && !Array.isArray(graph.agentReviews) ? graph.agentReviews as Record<string, unknown> : {};
  const nextReviews = Object.fromEntries(AGENT_ROLES.map((role) => [role, { status: "PENDING", note: null, reviewedAt: null }]));
  const job = await createProductionJob({ projectId: episode.projectId, episodeId: episode.id, createdById: user.id, task: "EPISODE_BREAKDOWN", status: "QUEUED" });
  if (parsed.data.note) {
    await prisma.aiFilmProductionJob.update({ where: { id: job.id }, data: { request: { revisionNote: parsed.data.note, previousReviews: reviews } as Prisma.InputJsonValue } });
  }
  await prisma.aiFilmEpisode.update({ where: { id: episode.id }, data: { status: "READY", continuityGraph: { ...graph, agentReviews: nextReviews, replanRequestedAt: new Date().toISOString(), replanNote: parsed.data.note ?? null } as Prisma.InputJsonValue } });
  return { success: true as const, queued: true as const };
}

export async function createAiFilmEpisodeVideoEditHandoffAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode." };
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: parsed.data.episodeId, project: { createdById: user.id } },
    select: {
      id: true, episodeNumber: true, title: true,
      deliveryOutputKey: true, deliveryStorageProvider: true, outputKey: true, outputStorageProvider: true,
      project: { select: { id: true, title: true } },
    },
  });
  if (!episode) return { success: false as const, error: "Episode not found." };
  const episodeScenes = await prisma.aiFilmScene.findMany({
    where: { episodeId: episode.id },
    orderBy: { sceneNumber: "asc" },
    select: { sceneNumber: true, heading: true, targetDurationSeconds: true, shots: { orderBy: { shotNumber: "asc" }, select: { shotNumber: true, durationSeconds: true, prompt: true, cameraDirection: true, status: true } } },
  });
  const sourceKey = episode.deliveryOutputKey ?? episode.outputKey;
  const sourceProvider = episode.deliveryOutputKey ? episode.deliveryStorageProvider : episode.outputStorageProvider;
  if (!sourceKey || !sourceProvider) return { success: false as const, error: "Generate an episode video before opening it in the Video Editor." };

  const internalSlug = "ai-film-studio-internal";
  let gallery = await prisma.gallery.findFirst({ where: { slug: internalSlug }, select: { id: true, bookingId: true } });
  if (!gallery) {
    const booking = await prisma.booking.create({
      data: {
        clientId: user.id,
        title: "AI Film Studio (internal)",
        serviceType: "AI Film Production",
        scheduledAt: new Date(),
        status: "CONFIRMED",
        statusV2: "CONFIRMED",
        internalNotes: "Internal booking used only to hold AI Film Studio edit handoff sources. Safe to ignore.",
      },
      select: { id: true },
    });
    gallery = await prisma.gallery.create({
      data: { bookingId: booking.id, title: "AI Film Studio deliverables", slug: internalSlug },
      select: { id: true, bookingId: true },
    });
  }

  const existingAsset = await prisma.mediaAsset.findFirst({
    where: { galleryId: gallery.id, originalKey: sourceKey, storageProvider: sourceProvider, kind: "VIDEO" },
    select: { id: true },
  });
  const asset = existingAsset ?? await prisma.mediaAsset.create({
    data: {
      galleryId: gallery.id,
      kind: "VIDEO",
      storageProvider: sourceProvider,
      originalKey: sourceKey,
      filename: `ai-film-${episode.project.id}-ep-${String(episode.episodeNumber).padStart(2, "0")}.mp4`,
      mimeType: "video/mp4",
      releaseStatus: "DRAFT",
      uploadedByStaffId: user.id,
    },
    select: { id: true },
  });

  const shotTimeline = episodeScenes.flatMap((scene) => scene.shots.map((shot) => ({
    sceneNumber: scene.sceneNumber,
    shotNumber: shot.shotNumber,
    durationSeconds: shot.durationSeconds,
    status: shot.status,
    heading: scene.heading,
    cameraDirection: shot.cameraDirection,
    prompt: shot.prompt.slice(0, 240),
  })));
  const job = await prisma.videoEditJob.create({
    data: {
      galleryId: gallery.id,
      createdById: user.id,
      sourceAssetIds: [asset.id],
      prompt: `Manual fixes for ${episode.project.title} — Episode ${episode.episodeNumber}: ${episode.title}`.slice(0, 4000),
      planningMode: "MANUAL",
      outputStorageProvider: getVideoEditStorageProvider(),
      status: "QUEUED",
      revisionContext: {
        source: "AI_FILM_HANDOFF",
        aiFilmEpisodeId: episode.id,
        projectId: episode.project.id,
        episodeNumber: episode.episodeNumber,
        title: episode.title,
        sceneCount: episodeScenes.length,
        shotCount: shotTimeline.length,
        shotTimeline,
      },
    },
    select: { id: true },
  });
  await prisma.auditLog.create({ data: { actorId: user.id, action: "VIDEO_EDIT_REQUESTED", entity: "AiFilmEpisode", entityId: episode.id, metadata: { videoEditJobId: job.id, mediaAssetId: asset.id } } });
  return { success: true as const, jobId: job.id };
}

export async function selectAiFilmShotTakeAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ shotId: z.string().cuid(), jobId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid shot take." };
  const shot = await prisma.aiFilmShot.findFirst({
    where: { id: parsed.data.shotId, scene: { episode: { project: { createdById: user.id } } } },
    select: { id: true, status: true, scene: { select: { episodeId: true } } },
  });
  if (!shot) return { success: false as const, error: "Shot not found." };
  const job = await prisma.aiFilmProductionJob.findFirst({
    where: { id: parsed.data.jobId, shotId: shot.id, task: { in: ["SHOT_VIDEO", "PROCEDURAL_SCENE"] }, status: "COMPLETED", outputKey: { not: null } },
    select: { id: true, outputKey: true, outputStorageProvider: true, result: true },
  });
  if (!job || !job.outputKey || !job.outputStorageProvider) return { success: false as const, error: "That take is not available for this shot." };
  await prisma.$transaction([
    prisma.aiFilmShot.update({
      where: { id: shot.id },
      data: {
        selectedOutputKey: job.outputKey,
        selectedOutputStorageProvider: job.outputStorageProvider,
        status: shot.status === "APPROVED" ? "REVIEW" : shot.status,
      },
    }),
    prisma.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_QC_UPDATED", entity: "AiFilmShot", entityId: shot.id, metadata: { selectedTakeJobId: job.id, selectedSceneVersionId: job.result && typeof job.result === "object" && !Array.isArray(job.result) && "sceneVersionId" in job.result ? job.result.sceneVersionId : null, outputKey: job.outputKey } } }),
  ]);
  return { success: true as const, outputKey: job.outputKey };
}

export async function listAiFilmArtifactsAction(projectIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const projectId = z.string().cuid().safeParse(projectIdInput);
  if (!projectId.success) return { success: false as const, error: "Choose a valid film project." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId.data, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const artifacts = await prisma.aiFilmArtifact.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: { id: true, episodeId: true, sceneId: true, shotId: true, kind: true, label: true, storageKey: true, storageProvider: true, contentType: true, metadata: true, createdAt: true },
  });
  return { success: true as const, artifacts };
}

export async function applyAiFilmEpisodeVersionAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid(), versionId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode version." };
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: parsed.data.episodeId, project: { createdById: user.id } },
    select: { id: true, projectId: true, episodeNumber: true },
  });
  if (!episode) return { success: false as const, error: "Episode not found." };
  const version = await prisma.aiFilmEpisodeVersion.findFirst({
    where: { id: parsed.data.versionId, episodeId: episode.id },
    select: { id: true, versionNumber: true, outputKey: true, outputStorageProvider: true, source: true },
  });
  if (!version) return { success: false as const, error: "Episode version not found." };
  const activeJob = await prisma.aiFilmProductionJob.findFirst({ where: { episodeId: episode.id, status: { in: ["QUEUED", "PROCESSING"] } }, select: { id: true } });
  if (activeJob) return { success: false as const, error: "Stop active episode jobs before applying a version." };
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmEpisode.update({
      where: { id: episode.id },
      data: {
        status: "SOUND_EDIT",
        rawOutputKey: version.outputKey,
        rawOutputStorageProvider: version.outputStorageProvider,
        outputKey: version.outputKey,
        outputStorageProvider: version.outputStorageProvider,
        audioFinishedAt: null,
        audioMixReport: Prisma.DbNull,
        subtitleCues: Prisma.DbNull,
        subtitleSrtKey: null,
        subtitleVttKey: null,
        subtitlesReviewedAt: null,
        deliveryOutputKey: null,
        deliveryManifest: Prisma.DbNull,
        deliveryReadyAt: null,
      },
    });
    await tx.aiFilmProductionJob.create({
      data: {
        projectId: episode.projectId,
        episodeId: episode.id,
        createdById: user.id,
        task: "FINISH_EPISODE_AUDIO",
        status: "QUEUED",
        provider: "FFMPEG",
        request: { targetLufs: -16, enhanceDialogue: true, soundtrackId: null, musicVolume: 0.18, sourceVersionId: version.id },
      },
    });
    await tx.auditLog.create({ data: { actorId: user.id, action: "AI_FILM_QC_UPDATED", entity: "AiFilmEpisode", entityId: episode.id, metadata: { appliedVersionId: version.id, versionNumber: version.versionNumber, source: version.source } } });
  });
  return { success: true as const, versionNumber: version.versionNumber };
}

export async function getAiFilmProductionMetricsAction(projectIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const projectId = z.string().cuid().safeParse(projectIdInput);
  if (!projectId.success) return { success: false as const, error: "Choose a valid film project." };
  const project = await prisma.aiFilmProject.findFirst({ where: { id: projectId.data, createdById: user.id }, select: { id: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const [jobs, shots, artifacts, versions, imageJobs, qaReports] = await Promise.all([
    prisma.aiFilmProductionJob.findMany({ where: { projectId: project.id }, select: { task: true, status: true, provider: true, attempts: true, createdAt: true, startedAt: true, finishedAt: true, estimatedCostUsd: true, result: true } }),
    prisma.aiFilmShot.findMany({ where: { scene: { episode: { projectId: project.id } } }, select: { status: true, durationSeconds: true } }),
    prisma.aiFilmArtifact.count({ where: { projectId: project.id } }),
    prisma.aiFilmEpisodeVersion.count({ where: { episode: { projectId: project.id } } }),
    prisma.aiImageJob.findMany({ where: { filmProjectId: project.id }, select: { status: true, characterId: true, locationId: true, propId: true, shotId: true, createdAt: true, finishedAt: true } }),
    prisma.aiFilmArtifact.findMany({ where: { projectId: project.id, kind: "QA_REPORT" }, orderBy: { createdAt: "desc" }, take: 500, select: { id: true, label: true, episodeId: true, shotId: true, metadata: true, createdAt: true } }),
  ]);
  const byTask: Record<string, { total: number; completed: number; failed: number; active: number; avgDurationSeconds: number | null }> = {};
  for (const job of jobs) {
    const entry = byTask[job.task] ?? (byTask[job.task] = { total: 0, completed: 0, failed: 0, active: 0, avgDurationSeconds: null });
    entry.total += 1;
    if (job.status === "COMPLETED") entry.completed += 1;
    else if (job.status === "FAILED" || job.status === "CANCELLED") entry.failed += 1;
    else if (job.status === "QUEUED" || job.status === "PROCESSING") entry.active += 1;
  }
  for (const task of Object.keys(byTask)) {
    const durations = jobs
      .filter((job) => job.task === task && job.status === "COMPLETED" && job.startedAt && job.finishedAt)
      .map((job) => (job.finishedAt!.getTime() - job.startedAt!.getTime()) / 1000)
      .filter((seconds) => Number.isFinite(seconds) && seconds >= 0);
    byTask[task]!.avgDurationSeconds = durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : null;
  }
  const shotStatus: Record<string, number> = {};
  let totalShotSeconds = 0;
  for (const shot of shots) {
    shotStatus[shot.status] = (shotStatus[shot.status] ?? 0) + 1;
    totalShotSeconds += shot.durationSeconds;
  }
  const imageStatus: Record<string, number> = {};
  for (const job of imageJobs) imageStatus[job.status] = (imageStatus[job.status] ?? 0) + 1;
  const estimatedCostUsd = jobs.reduce((sum, job) => sum + (typeof job.estimatedCostUsd === "number" ? job.estimatedCostUsd : 0), 0);
  const retriedJobs = jobs.filter((job) => job.attempts > 1).length;
  const consistencyQa = {
    totalReports: qaReports.length,
    passedReports: 0,
    failedReports: 0,
    byGate: {} as Record<string, { total: number; passed: number; failed: number }>,
    failuresByCategory: {} as Record<string, number>,
    highIssues: 0,
    recentFailures: [] as Array<{ id: string; label: string; gate: string | null; episodeId: string | null; shotId: string | null; issueCount: number; categories: string[]; createdAt: Date }>,
  };
  for (const report of qaReports) {
    const metadata = report.metadata && typeof report.metadata === "object" && !Array.isArray(report.metadata) ? report.metadata as Record<string, unknown> : {};
    const gate = typeof metadata.gate === "string" ? metadata.gate : "UNKNOWN";
    const pass = metadata.pass === true;
    const gateEntry = consistencyQa.byGate[gate] ?? (consistencyQa.byGate[gate] = { total: 0, passed: 0, failed: 0 });
    gateEntry.total += 1;
    if (pass) { gateEntry.passed += 1; consistencyQa.passedReports += 1; } else { gateEntry.failed += 1; consistencyQa.failedReports += 1; }
    if (typeof metadata.highIssueCount === "number") consistencyQa.highIssues += metadata.highIssueCount;
    const categories = metadata.categories && typeof metadata.categories === "object" && !Array.isArray(metadata.categories) ? metadata.categories as Record<string, unknown> : {};
    if (!pass) {
      for (const [category, count] of Object.entries(categories)) {
        if (typeof count === "number") consistencyQa.failuresByCategory[category] = (consistencyQa.failuresByCategory[category] ?? 0) + count;
      }
      if (consistencyQa.recentFailures.length < 10) {
        consistencyQa.recentFailures.push({
          id: report.id,
          label: report.label,
          gate: typeof metadata.gate === "string" ? metadata.gate : null,
          episodeId: report.episodeId,
          shotId: report.shotId,
          issueCount: typeof metadata.issueCount === "number" ? metadata.issueCount : 0,
          categories: Object.keys(categories),
          createdAt: report.createdAt,
        });
      }
    }
  }
  return {
    success: true as const,
    metrics: {
      jobs: { total: jobs.length, completed: jobs.filter((job) => job.status === "COMPLETED").length, failed: jobs.filter((job) => job.status === "FAILED" || job.status === "CANCELLED").length, active: jobs.filter((job) => job.status === "QUEUED" || job.status === "PROCESSING").length, retried: retriedJobs },
      byTask,
      shots: { total: shots.length, byStatus: shotStatus, totalSeconds: totalShotSeconds },
      images: { total: imageJobs.length, byStatus: imageStatus, character: imageJobs.filter((job) => job.characterId).length, location: imageJobs.filter((job) => job.locationId).length, prop: imageJobs.filter((job) => job.propId).length, keyframe: imageJobs.filter((job) => job.shotId).length },
      consistencyQa,
      artifacts,
      versions,
      estimatedCostUsd,
      generatedAt: new Date().toISOString(),
    },
  };
}

const NullableBudgetUsdSchema = z.number().finite().min(0).max(1_000_000).nullable().optional();
const BudgetProviderListSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(10)
  .transform((list) => normalizeAiFilmProviderList(list))
  .refine(
    (list) => list.every((provider) => (AI_FILM_VIDEO_PROVIDER_OPTIONS as readonly string[]).includes(provider)),
    "Choose valid video providers.",
  );

const BudgetControlsSchema = z.object({
  projectId: z.string().cuid(),
  budgetUsd: NullableBudgetUsdSchema,
  episodeBudgetUsd: NullableBudgetUsdSchema,
  maxTakesPerShot: z.number().int().min(1).max(20).nullable().optional(),
  maxJobAttempts: z.number().int().min(1).max(10).nullable().optional(),
  allowedVideoProviders: BudgetProviderListSchema.optional(),
  budgetAlertPct: z.number().int().min(1).max(100).optional(),
  episodeOverrides: z
    .array(
      z.object({
        episodeId: z.string().cuid(),
        budgetUsd: NullableBudgetUsdSchema,
        maxTakesPerShot: z.number().int().min(1).max(20).nullable().optional(),
        maxJobAttempts: z.number().int().min(1).max(10).nullable().optional(),
        allowedVideoProviders: BudgetProviderListSchema.optional(),
        budgetAlertPct: z.number().int().min(1).max(100).nullable().optional(),
      }),
    )
    .max(100)
    .optional(),
});

export async function updateAiFilmBudgetControlsAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = BudgetControlsSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Check the AI film budget controls." };
  }
  const data = parsed.data;
  const project = await prisma.aiFilmProject.findFirst({ where: { id: data.projectId, createdById: user.id }, select: { id: true, title: true } });
  if (!project) return { success: false as const, error: "Film project not found." };
  const overrideIds = [...new Set((data.episodeOverrides ?? []).map((override) => override.episodeId))];
  if (overrideIds.length > 0) {
    const matching = await prisma.aiFilmEpisode.count({ where: { projectId: project.id, id: { in: overrideIds } } });
    if (matching !== overrideIds.length) return { success: false as const, error: "One or more episode budget overrides do not belong to this film project." };
  }
  const projectData: Prisma.AiFilmProjectUpdateInput = {};
  if (data.budgetUsd !== undefined) projectData.budgetUsd = data.budgetUsd;
  if (data.episodeBudgetUsd !== undefined) projectData.episodeBudgetUsd = data.episodeBudgetUsd;
  if (data.maxTakesPerShot !== undefined) projectData.maxTakesPerShot = data.maxTakesPerShot;
  if (data.maxJobAttempts !== undefined) projectData.maxJobAttempts = data.maxJobAttempts;
  if (data.allowedVideoProviders !== undefined) projectData.allowedVideoProviders = data.allowedVideoProviders;
  if (data.budgetAlertPct !== undefined) projectData.budgetAlertPct = data.budgetAlertPct;
  await prisma.$transaction(async (tx) => {
    await tx.aiFilmProject.update({ where: { id: project.id }, data: projectData });
    for (const override of data.episodeOverrides ?? []) {
      const episodeData: Prisma.AiFilmEpisodeUpdateInput = {};
      if (override.budgetUsd !== undefined) episodeData.budgetUsd = override.budgetUsd;
      if (override.maxTakesPerShot !== undefined) episodeData.maxTakesPerShot = override.maxTakesPerShot;
      if (override.maxJobAttempts !== undefined) episodeData.maxJobAttempts = override.maxJobAttempts;
      if (override.allowedVideoProviders !== undefined) episodeData.allowedVideoProviders = override.allowedVideoProviders;
      if (override.budgetAlertPct !== undefined) episodeData.budgetAlertPct = override.budgetAlertPct;
      await tx.aiFilmEpisode.update({ where: { id: override.episodeId }, data: episodeData });
    }
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "AI_STUDIO_BUDGET_UPDATED",
        entity: "AiFilmProject",
        entityId: project.id,
        category: "COST_CONTROL",
        severity: "INFO",
        metadata: {
          budgetUsd: data.budgetUsd ?? null,
          episodeBudgetUsd: data.episodeBudgetUsd ?? null,
          maxTakesPerShot: data.maxTakesPerShot ?? null,
          maxJobAttempts: data.maxJobAttempts ?? null,
          allowedVideoProviders: data.allowedVideoProviders ?? null,
          budgetAlertPct: data.budgetAlertPct ?? null,
          episodeOverrideCount: data.episodeOverrides?.length ?? 0,
        },
      },
    });
  });
  return { success: true as const };
}

async function loadAiFilmEpisodePublishReadiness(userId: string, episodeId: string) {
  const episode = await prisma.aiFilmEpisode.findFirst({
    where: { id: episodeId, project: { createdById: userId } },
    select: {
      id: true,
      episodeNumber: true,
      title: true,
      status: true,
      targetRuntimeSeconds: true,
      rawOutputKey: true,
      outputKey: true,
      audioFinishedAt: true,
      audioMixReport: true,
      subtitleCues: true,
      subtitlesReviewedAt: true,
      deliveryOutputKey: true,
      deliveryReadyAt: true,
      deliveryManifest: true,
      publicStatus: true,
      project: {
        select: {
          id: true,
          approvedStoryAt: true,
          videoGenerationMode: true,
          characters: { orderBy: { name: "asc" }, select: { name: true, referenceAssetIds: true, lockedReferenceAssetId: true } },
          locations: { orderBy: { name: "asc" }, select: { name: true, referenceAssetIds: true, lockedReferenceAssetId: true } },
          props: { orderBy: { name: "asc" }, select: { name: true, referenceAssetIds: true, lockedReferenceAssetId: true } },
        },
      },
      scenes: {
        orderBy: { sceneNumber: "asc" },
        select: {
          id: true,
          sceneNumber: true,
          shots: {
            orderBy: { shotNumber: "asc" },
            select: { id: true, shotNumber: true, status: true, keyframeAssetId: true, selectedOutputKey: true, durationSeconds: true },
          },
        },
      },
      productionJobs: { where: { status: { in: ["QUEUED", "PROCESSING"] } }, select: { task: true } },
    },
  });
  if (!episode) return null;
  const shotIds = episode.scenes.flatMap((scene) => scene.shots.map((shot) => shot.id));
  const voiceRecords = shotIds.length > 0
    ? await prisma.aiFilmVoiceRecord.findMany({
        where: { projectId: episode.project.id, shotId: { in: shotIds } },
        select: { shotId: true, episodeId: true, consentStatus: true, lipSyncStatus: true },
      })
    : [];
  const readiness = computeAiFilmEpisodePublishReadiness({
    project: episode.project,
    episode,
    voiceRecords,
    activeTasks: episode.productionJobs.map((job) => job.task),
  });
  return { episode, readiness };
}

export async function getAiFilmEpisodePublishReadinessAction(episodeIdInput: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const episodeId = z.string().cuid().safeParse(episodeIdInput);
  if (!episodeId.success) return { success: false as const, error: "Choose a valid episode." };
  const loaded = await loadAiFilmEpisodePublishReadiness(user.id, episodeId.data);
  if (!loaded) return { success: false as const, error: "Episode not found." };
  return { success: true as const, readiness: loaded.readiness };
}

export async function fixAiFilmEpisodeForPublishAction(input: unknown) {
  const user = await requireAdminAccess("/admin/ai-film");
  const parsed = z.object({ episodeId: z.string().cuid() }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a valid episode." };
  const loaded = await loadAiFilmEpisodePublishReadiness(user.id, parsed.data.episodeId);
  if (!loaded) return { success: false as const, error: "Episode not found." };
  const { episode, readiness } = loaded;
  const fixable = new Set(readiness.fixableActions);
  const actionsRun: string[] = [];
  const actionErrors: string[] = [];

  if (fixable.has("queue_references")) {
    const [characterRefs, locationRefs, propRefs] = await Promise.all([
      queueMissingAiFilmCharacterReferenceJobs({ projectId: episode.project.id, createdById: user.id }),
      queueMissingAiFilmLocationReferenceJobs({ projectId: episode.project.id, createdById: user.id }),
      queueMissingAiFilmPropReferenceJobs({ projectId: episode.project.id, createdById: user.id }),
    ]);
    actionsRun.push(`queue_references:${characterRefs.queued + locationRefs.queued + propRefs.queued}`);
  }
  if (fixable.has("queue_keyframes")) {
    let queued = 0;
    for (const scene of episode.scenes) {
      const result = await queueMissingAiFilmShotKeyframeJobs({ projectId: episode.project.id, createdById: user.id, sceneId: scene.id });
      queued += result.queued;
    }
    actionsRun.push(`queue_keyframes:${queued}`);
  }
  if (fixable.has("queue_shots")) {
    const plannedShots = episode.scenes.flatMap((scene) => scene.shots).filter((shot) => shot.status === "PLANNED" || shot.status === "FAILED");
    let queued = 0;
    for (const shot of plannedShots) {
      const result = loaded.episode.project.videoGenerationMode === "MINIMAX_M4"
        ? await queueAiFilmProceduralSceneAction({ shotId: shot.id, resolution: "720p" })
        : await queueAiFilmShotGenerationAction({ shotId: shot.id, resolution: "1080p" });
      if (result.success) queued += 1;
      else actionErrors.push(`Shot ${shot.shotNumber}: ${result.error}`);
    }
    actionsRun.push(`queue_shots:${queued}`);
  }
  if (fixable.has("queue_assembly")) {
    const result = await queueAiFilmEpisodeAssemblyAction({ episodeId: episode.id, resolution: "1080p" });
    if (result.success) actionsRun.push("queue_assembly:1");
    else actionErrors.push(result.error);
  }
  if (fixable.has("queue_audio")) {
    const result = await finishAiFilmEpisodeAudioAction({ episodeId: episode.id, targetLufs: "-16", enhanceDialogue: true, musicVolume: 0.18 });
    if (result.success) actionsRun.push("queue_audio:1");
    else actionErrors.push(result.error);
  }
  if (fixable.has("queue_subtitles")) {
    const result = await generateAiFilmEpisodeSubtitlesAction({ episodeId: episode.id, language: "en" });
    if (result.success) actionsRun.push("queue_subtitles:1");
    else actionErrors.push(result.error);
  }
  if (fixable.has("approve_subtitles")) {
    const result = await approveAiFilmSubtitlesAction(episode.id);
    if (result.success) actionsRun.push("approve_subtitles:1");
    else actionErrors.push(result.error);
  }
  if (fixable.has("queue_delivery")) {
    const result = await queueAiFilmEpisodeDeliveryAction(episode.id);
    if (result.success) actionsRun.push("queue_delivery:1");
    else actionErrors.push(result.error);
  }

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "AI_FILM_QC_UPDATED",
      entity: "AiFilmEpisode",
      entityId: episode.id,
      metadata: { section: "fixForPublish", actionsRun, actionErrors, remainingBlockers: readiness.blockers.length },
    },
  });
  if (actionErrors.length > 0) {
    return { success: false as const, error: actionErrors[0] ?? "Some publish fixes could not be queued.", actionsRun, actionErrors, readiness };
  }
  if (actionsRun.length === 0) {
    return {
      success: readiness.fixableActions.length === 0,
      error: readiness.fixableActions.length === 0 ? "No safe automatic fix is available. Resolve the blockers shown in the checklist." : "No fix was queued.",
      actionsRun,
      actionErrors,
      readiness,
    };
  }
  return { success: true as const, actionsRun, actionErrors, readiness };
}
