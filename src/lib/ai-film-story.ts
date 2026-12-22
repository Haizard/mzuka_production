import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { generatePlannerTextWithFallback } from "@/lib/ai-client";
import {
  AiFilmStoryBibleSchema,
  buildAiFilmStoryPrompt,
  extractAiFilmJson,
  normalizeAiFilmStoryBible,
} from "@/lib/ai-film-studio";
import { queueMissingAiFilmCharacterReferenceJobs, queueMissingAiFilmLocationReferenceJobs, queueMissingAiFilmPropReferenceJobs } from "@/lib/ai-film-refs";
import { validateAiFilmStoryBibleReferences } from "@/lib/ai-film-quality";

function balancedEpisodeMinutes(totalRuntimeMinutes: number, desiredEpisodeMinutes: number, episodeNumber: number) {
  const episodeCount = Math.ceil(totalRuntimeMinutes / desiredEpisodeMinutes);
  const baseLength = Math.floor(totalRuntimeMinutes / episodeCount);
  const longerEpisodeCount = totalRuntimeMinutes % episodeCount;
  return baseLength + (episodeNumber <= longerEpisodeCount ? 1 : 0);
}

export type AiFilmStoryBible = z.infer<typeof AiFilmStoryBibleSchema>;

export async function generateAiFilmStoryForProject(projectId: string) {
  const project = await prisma.aiFilmProject.findUnique({ where: { id: projectId } });
  if (!project) throw new Error("Film project not found.");

  const prompt = buildAiFilmStoryPrompt({
    title: project.title,
    premise: project.premise,
    genre: project.genre ?? "Drama",
    creativeBrief: `${project.creativeBrief}${project.sourceScript ? `\n\nSource script or treatment:\n${project.sourceScript}` : ""}`.slice(0, 24000),
    targetRuntimeMinutes: project.targetRuntimeMinutes,
    episodeTargetMinutes: project.episodeTargetMinutes,
    stylePreset: project.stylePreset,
    cameraGrammarPreset: project.cameraGrammarPreset,
  });

  let raw: string;
  try {
    raw = await generatePlannerTextWithFallback(
      "You are a disciplined screenwriter and production planner. Follow the requested JSON schema exactly. Preserve cause and effect, character motivation, and continuity.",
      prompt,
      { maxTokens: 12_000, temperature: 0.45, responseMimeType: "application/json", preferPaid: true },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "The text planner failed.";
    throw new Error(`The story agent could not reach the text planner: ${message}`);
  }

  let story: AiFilmStoryBible;
  try {
    story = AiFilmStoryBibleSchema.parse(normalizeAiFilmStoryBible(extractAiFilmJson(raw)));
  } catch (firstError) {
    console.warn("[ai-film] Story bible was invalid; requesting one strict JSON repair pass. Raw response:", raw.slice(0, 1500), firstError);
    const repaired = await generatePlannerTextWithFallback(
      "Return ONLY valid JSON. Do not use markdown, comments, explanations, or code fences. Return exactly the story-bible contract requested by the user prompt. Do not wrap it in storyBible, story, plan, film, title, or project keys.",
      `${prompt}\n\nYour previous response was invalid. Convert it into the exact story-bible contract requested above.\n\nINVALID RESPONSE:\n${raw}`,
      { maxTokens: 12_000, temperature: 0.1, responseMimeType: "application/json", preferPaid: true },
    );
    try {
      story = AiFilmStoryBibleSchema.parse(normalizeAiFilmStoryBible(extractAiFilmJson(repaired)));
    } catch (secondError) {
      console.error("[ai-film] Story bible repair pass was still invalid. Raw response:", repaired.slice(0, 1500), secondError);
      throw new Error("The story agent returned an incomplete movie plan even after a repair pass. Retry the story plan; if it repeats, shorten the creative brief or source document and try again.");
    }
  }

  const expectedEpisodes = Math.ceil(project.targetRuntimeMinutes / project.episodeTargetMinutes);
  if (story.episodes.length !== expectedEpisodes || story.episodes.some((episode, index) => episode.episodeNumber !== index + 1)) {
    throw new Error(`The story plan must contain exactly ${expectedEpisodes} episodes numbered from 1. The agent returned ${story.episodes.length}. Retry the story plan.`);
  }

  const validCharacterNames = new Set(story.characters.map((character) => character.name));
  const validLocationNames = new Set(story.locations.map((location) => location.name));
  const validPropNames = new Set((story.props ?? []).map((prop) => prop.name));
  if (story.episodes.some((episode) => episode.characterNames.some((name) => !validCharacterNames.has(name)) || episode.locationNames.some((name) => !validLocationNames.has(name)))) {
    throw new Error("The episode outline references a character or location that is missing from the story bible. Retry the story plan.");
  }
  for (const prop of story.props ?? []) {
    for (const owner of prop.continuityState?.ownerCharacterNames ?? []) {
      if (!validCharacterNames.has(owner)) throw new Error(`Prop "${prop.name}" references owner "${owner}" who is missing from the story bible. Retry the story plan.`);
    }
  }
  void validPropNames;

  // Keep generated ledger links self-consistent so the story bible can be edited and QA'd cleanly.
  const ledgerIds = new Set(story.continuityLedger.map((event) => event.id));
  for (const event of story.continuityLedger) {
    if (event.paysOffEventId && !ledgerIds.has(event.paysOffEventId)) delete event.paysOffEventId;
  }
  for (const episode of story.episodes) {
    episode.callbackEventIds = episode.callbackEventIds.filter((id) => ledgerIds.has(id));
    episode.plantsEventIds = episode.plantsEventIds.filter((id) => ledgerIds.has(id));
    if (!episode.hook || episode.hook.trim().length < 5) episode.hook = `Episode ${episode.episodeNumber} opens with a clear dramatic question: ${episode.synopsis.slice(0, 120)}`;
    if (!episode.cliffhanger || episode.cliffhanger.trim().length < 5) episode.cliffhanger = `Episode ${episode.episodeNumber} ends on an unresolved consequence that forces Episode ${episode.episodeNumber + 1} to respond.`;
    if (!episode.beginning?.trim()) episode.beginning = `Set the episode goal and stakes: ${episode.synopsis.slice(0, 140)}`;
    if (!episode.middle?.trim()) episode.middle = `Escalate conflict and force a costly choice.`;
    if (!episode.ending?.trim()) episode.ending = episode.cliffhanger;
  }
  const storyQa = validateAiFilmStoryBibleReferences(story);
  if (storyQa.errors.length > 0 || storyQa.warnings.length > 0) {
    console.warn(`[ai-film] Story bible QA for project ${project.id}: ${storyQa.errors.length} error(s), ${storyQa.warnings.length} warning(s).`, storyQa.errors.slice(0, 3), storyQa.warnings.slice(0, 3));
  }

  await prisma.$transaction(async (tx) => {
    const generatedSlug = `${project.title}-${project.id.slice(-6)}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 110) || `film-${project.id.slice(-8)}`;
    await tx.aiFilmProject.update({
      where: { id: project.id },
      data: {
        storyBible: story,
        episodeOutline: story.episodes,
        continuityLedger: {
          version: 1,
          storyArc: story.storyArc,
          episodeContinuity: story.episodes.map(({ episodeNumber, continuityStart, continuityEnd }) => ({ episodeNumber, continuityStart, continuityEnd })),
          events: story.continuityLedger,
        } as Prisma.InputJsonValue,
        publicSlug: generatedSlug,
        publicSynopsis: story.logline,
        status: "PLANNING",
        approvedStoryAt: null,
      },
    });
    await tx.aiFilmEpisode.deleteMany({ where: { projectId: project.id } });
    await tx.aiFilmEpisode.createMany({ data: story.episodes.map((episode) => ({
      projectId: project.id,
      episodeNumber: episode.episodeNumber,
      title: episode.title,
      synopsis: episode.synopsis,
      targetRuntimeSeconds: balancedEpisodeMinutes(project.targetRuntimeMinutes, project.episodeTargetMinutes, episode.episodeNumber) * 60,
      continuityStart: { summary: episode.continuityStart, characterNames: episode.characterNames, locationNames: episode.locationNames },
      continuityEnd: { summary: episode.continuityEnd },
    })) });
    await tx.aiFilmCharacter.deleteMany({ where: { projectId: project.id } });
    await tx.aiFilmCharacter.createMany({ data: story.characters.map((character) => ({
      projectId: project.id,
      name: character.name,
      role: character.role,
      storyDescription: character.storyDescription,
      visualDescription: character.visualDescription,
      voiceDescription: character.voiceDescription,
      arc: character.arc,
      continuityState: character.continuityState,
    })) });
    await tx.aiFilmLocation.deleteMany({ where: { projectId: project.id } });
    if (story.locations.length) await tx.aiFilmLocation.createMany({ data: story.locations.map((location) => ({
      projectId: project.id,
      name: location.name,
      description: location.description,
      visualDescription: location.visualDescription,
      continuityState: location.continuityState,
    })) });
    await tx.aiFilmProp.deleteMany({ where: { projectId: project.id } });
    if ((story.props ?? []).length) await tx.aiFilmProp.createMany({ data: (story.props ?? []).map((prop) => ({
      projectId: project.id,
      name: prop.name,
      description: prop.description,
      visualDescription: prop.visualDescription,
      continuityState: prop.continuityState,
    })) });
  });

  return { logline: story.logline, episodeCount: story.episodes.length };
}

export async function processAiFilmStoryJob(jobId: string) {
  const job = await prisma.aiFilmProductionJob.findUnique({
    where: { id: jobId },
    select: { id: true, projectId: true, status: true, createdById: true },
  });
  if (!job) throw new Error("The claimed story agent job no longer exists.");
  const result = await generateAiFilmStoryForProject(job.projectId);

  let characterRefs = { queued: 0, missing: 0 };
  let locationRefs = { queued: 0, missing: 0 };
  let propRefs = { queued: 0, missing: 0 };
  try {
    characterRefs = await queueMissingAiFilmCharacterReferenceJobs({
      projectId: job.projectId,
      createdById: job.createdById,
    });
    if (characterRefs.queued > 0) {
      console.info(`[ai-film] Queued ${characterRefs.queued} character reference portrait job(s) for project ${job.projectId}.`);
    }
  } catch (error) {
    console.warn("[ai-film] Story bible saved, but character reference auto-queue failed:", error);
  }
  try {
    locationRefs = await queueMissingAiFilmLocationReferenceJobs({
      projectId: job.projectId,
      createdById: job.createdById,
    });
    if (locationRefs.queued > 0) {
      console.info(`[ai-film] Queued ${locationRefs.queued} location reference image job(s) for project ${job.projectId}.`);
    }
  } catch (error) {
    console.warn("[ai-film] Story bible saved, but location reference auto-queue failed:", error);
  }
  try {
    propRefs = await queueMissingAiFilmPropReferenceJobs({
      projectId: job.projectId,
      createdById: job.createdById,
    });
    if (propRefs.queued > 0) {
      console.info(`[ai-film] Queued ${propRefs.queued} prop reference image job(s) for project ${job.projectId}.`);
    }
  } catch (error) {
    console.warn("[ai-film] Story bible saved, but prop reference auto-queue failed:", error);
  }

  await prisma.aiFilmProductionJob.updateMany({
    where: { id: job.id, status: "PROCESSING" },
    data: { status: "COMPLETED", result: { ...result, characterRefsQueued: characterRefs.queued, characterRefsMissing: characterRefs.missing, locationRefsQueued: locationRefs.queued, locationRefsMissing: locationRefs.missing, propRefsQueued: propRefs.queued, propRefsMissing: propRefs.missing }, error: null, finishedAt: new Date() },
  });
  console.info(`[ai-film] Story agent completed ${job.id}: ${result.episodeCount} episodes.`);
}
