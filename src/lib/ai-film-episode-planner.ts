import { z } from "zod";
import { generatePlannerTextWithFallback } from "@/lib/ai-client";
import {
  AiFilmEpisodeBreakdownSchema,
  AiFilmSceneShotListSchema,
  buildAiFilmEpisodePrompt,
  buildAiFilmSceneShotPrompt,
  extractAiFilmJson,
  type AiFilmStoryBible,
} from "@/lib/ai-film-studio";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textValue(value: unknown, fallback: string, minimumLength: number) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length >= minimumLength) return text;
  return `${text || fallback}. The scene advances the story through purposeful action while preserving the approved time, location, wardrobe, props, and emotional continuity.`.slice(0, 5000);
}

export function normalizeAiFilmEpisodeBreakdownCandidate(candidate: unknown, targetRuntimeSeconds: number) {
  if (!isRecord(candidate)) return candidate;
  const nestedEpisode = isRecord(candidate.episode) ? candidate.episode : Array.isArray(candidate.episode) ? { scenes: candidate.episode } : null;
  const directScene = candidate.title || candidate.heading || candidate.screenplay || candidate.sceneNumber ? [candidate] : null;
  const scenesValue = Array.isArray(candidate.scenes) ? candidate.scenes : nestedEpisode && Array.isArray(nestedEpisode.scenes) ? nestedEpisode.scenes : directScene;
  if (!scenesValue) return candidate;
  const desiredSceneCount = Math.max(4, scenesValue.length);
  const baseDuration = Math.max(30, Math.floor(targetRuntimeSeconds / desiredSceneCount));
  let remainder = Math.max(0, targetRuntimeSeconds - baseDuration * desiredSceneCount);
  const scenes = Array.from({ length: desiredSceneCount }, (_, index) => {
    const source = scenesValue[Math.min(scenesValue.length - 1, Math.floor(index * scenesValue.length / desiredSceneCount))];
    const scene = isRecord(source) ? source : {};
    const fallbackHeading = `Scene ${index + 1}`;
    const sourceHeading = textValue(scene.heading ?? scene.title ?? scene.sceneTitle, fallbackHeading, 3);
    const heading = scenesValue.length < desiredSceneCount ? `${sourceHeading} - Part ${index + 1}` : sourceHeading;
    const summary = textValue(scene.summary ?? scene.synopsis ?? scene.description ?? scene.action ?? scene.cameraIntention, heading, 10);
    const screenplay = textValue(scene.screenplay ?? scene.script ?? scene.dialogue ?? summary, summary, 20);
    const rawDuration = typeof scene.targetDurationSeconds === "number" && Number.isInteger(scene.targetDurationSeconds) ? scene.targetDurationSeconds : baseDuration + (remainder-- > 0 ? 1 : 0);
    return {
      sceneNumber: scenesValue.length < desiredSceneCount ? index + 1 : typeof scene.sceneNumber === "number" && Number.isInteger(scene.sceneNumber) ? scene.sceneNumber : index + 1,
      heading,
      summary,
      screenplay,
      targetDurationSeconds: Math.min(300, Math.max(30, rawDuration)),
      continuityIn: textValue(scene.continuityIn ?? scene.continuityStart ?? scene.continuityInput, "Continue from the previous scene's established continuity", 3),
      continuityOut: textValue(scene.continuityOut ?? scene.continuityEnd ?? scene.continuityOutput, "Carry the current time, location, wardrobe, props, and emotional state into the next scene", 3),
    };
  });
  const totalDuration = scenes.reduce((total, scene) => total + scene.targetDurationSeconds, 0);
  if (Math.abs(totalDuration - targetRuntimeSeconds) > targetRuntimeSeconds * 0.15 && targetRuntimeSeconds / scenes.length <= 300) {
    const balancedBase = Math.max(30, Math.floor(targetRuntimeSeconds / scenes.length));
    let balancedRemainder = Math.max(0, targetRuntimeSeconds - balancedBase * scenes.length);
    return { scenes: scenes.map((scene) => ({ ...scene, targetDurationSeconds: balancedBase + (balancedRemainder-- > 0 ? 1 : 0) })) };
  }
  return { scenes };
}

export function normalizeAiFilmSceneCoverageCandidate(candidate: unknown) {
  if (!isRecord(candidate)) return candidate;
  if (Array.isArray(candidate.shots)) return { shots: candidate.shots };
  if (isRecord(candidate.coverage) && Array.isArray(candidate.coverage.shots)) return { shots: candidate.coverage.shots };
  if (Array.isArray(candidate.coverage)) return { shots: candidate.coverage };
  if (Array.isArray(candidate.shotList)) return { shots: candidate.shotList };
  return candidate;
}

function numberValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function stringArrayValue(value: unknown) {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);
  if (typeof value === "string") return value.split(/,|\band\b/i).map((item) => item.trim()).filter(Boolean);
  return [];
}

function canonicalName(value: string, names: string[]) {
  return names.find((name) => name.toLowerCase() === value.toLowerCase()) ?? null;
}

export function normalizeAiFilmSceneShots(candidate: unknown, input: {
  targetRuntimeSeconds: number;
  characterNames: string[];
  locationNames: string[];
  continuityIn: string;
  continuityOut: string;
}) {
  const unwrapped = normalizeAiFilmSceneCoverageCandidate(candidate);
  if (!isRecord(unwrapped) || !Array.isArray(unwrapped.shots)) return unwrapped;
  const fallbackDuration = Math.max(3, Math.min(15, Math.round(input.targetRuntimeSeconds / Math.max(1, unwrapped.shots.length))));
  const fallbackLocation = input.locationNames[0] ?? "Primary story location";
  const shots = unwrapped.shots.map((value, index) => {
      const shot = isRecord(value) ? value : {};
      const shotType = textValue(shot.shotType ?? shot.type, "Cinematic coverage", 3);
      const cameraDirection = textValue(shot.cameraDirection ?? shot.camera ?? shot.lens, shotType, 3);
      const action = textValue(shot.action ?? shot.description ?? shot.subject, shotType, 5);
      const prompt = textValue(shot.prompt ?? shot.visualPrompt ?? shot.description ?? `${shotType}. ${action}`, `${shotType}. ${action}`, 20);
      const requestedCharacters = stringArrayValue(shot.characterNames ?? shot.characters ?? shot.cast);
      const characterNames = requestedCharacters.map((name) => canonicalName(name, input.characterNames)).filter((name): name is string => Boolean(name));
      const requestedLocation = typeof (shot.locationName ?? shot.location ?? shot.setting) === "string" ? String(shot.locationName ?? shot.location ?? shot.setting) : "";
      const locationName = canonicalName(requestedLocation, input.locationNames) ?? fallbackLocation;
      const duration = Math.min(15, Math.max(3, Math.round(numberValue(shot.durationSeconds ?? shot.duration ?? shot.length) ?? fallbackDuration)));
      return {
        shotNumber: Math.round(numberValue(shot.shotNumber ?? shot.number) ?? index + 1),
        durationSeconds: duration,
        prompt,
        cameraDirection,
        action,
        ...(typeof shot.dialogue === "string" ? { dialogue: shot.dialogue } : {}),
        characterNames,
        locationName,
        continuityIn: textValue(shot.continuityIn ?? shot.startContinuity, input.continuityIn, 3),
        continuityOut: textValue(shot.continuityOut ?? shot.endContinuity, input.continuityOut, 3),
      };
    });
  const totalDuration = shots.reduce((total, shot) => total + shot.durationSeconds, 0);
  if (Math.abs(totalDuration - input.targetRuntimeSeconds) > input.targetRuntimeSeconds * 0.15 && input.targetRuntimeSeconds / shots.length <= 15) {
    const baseDuration = Math.max(3, Math.floor(input.targetRuntimeSeconds / shots.length));
    let remainder = Math.max(0, input.targetRuntimeSeconds - baseDuration * shots.length);
    return { shots: shots.map((shot) => ({ ...shot, durationSeconds: baseDuration + (remainder-- > 0 ? 1 : 0) })) };
  }
  return { shots };
}

export async function generateAiFilmEpisodeBreakdown(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  targetRuntimeSeconds: number;
}) {
  const prompt = buildAiFilmEpisodePrompt(input);
  const raw = await generatePlannerTextWithFallback(
    "You are a film director and first assistant director creating a continuity-accurate scene breakdown. Follow the JSON schema and use only canonical story elements.",
    prompt,
    { maxTokens: 10_000, temperature: 0.35, responseMimeType: "application/json", preferPaid: true },
  );
  let breakdown: z.infer<typeof AiFilmEpisodeBreakdownSchema>;
  try {
    breakdown = AiFilmEpisodeBreakdownSchema.parse(normalizeAiFilmEpisodeBreakdownCandidate(extractAiFilmJson(raw), input.targetRuntimeSeconds));
  } catch (firstError) {
    console.warn("[ai-film] Episode plan was invalid; requesting one strict JSON repair pass.", firstError);
    const repaired = await generatePlannerTextWithFallback(
      "Return ONLY valid JSON. Do not use markdown, comments, explanations, or code fences. The JSON must have a scenes array; every scene must contain only sceneNumber, heading, summary, screenplay, targetDurationSeconds, continuityIn, and continuityOut. Do not return episode-outline fields such as title, synopsis, continuityStart, continuityEnd, characterNames, or locationNames.",
      `${prompt}\n\nYour previous response was invalid. Convert the response below into the required scene-breakdown contract. Do not copy its episode-outline field names.\n\nINVALID RESPONSE:\n${raw}`,
      { maxTokens: 10_000, temperature: 0.1, responseMimeType: "application/json", preferPaid: true },
    );
    breakdown = AiFilmEpisodeBreakdownSchema.parse(normalizeAiFilmEpisodeBreakdownCandidate(extractAiFilmJson(repaired), input.targetRuntimeSeconds));
  }
  if (breakdown.scenes.some((scene, index) => scene.sceneNumber !== index + 1)) throw new Error("Scene numbers must be sequential from 1.");
  const sceneTotals = breakdown.scenes.reduce((sum, scene) => sum + scene.targetDurationSeconds, 0);
  if (Math.abs(sceneTotals - input.targetRuntimeSeconds) > input.targetRuntimeSeconds * 0.15) throw new Error("Scene durations must cover the approved episode runtime within 15%.");
  return { breakdown, sceneTotals };
}

export async function generateAiFilmSceneCoverage(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  scene: { heading: string; summary: string; screenplay: string; continuityIn: unknown; continuityOut: unknown; targetRuntimeSeconds: number };
}) {
  const prompt = buildAiFilmSceneShotPrompt({ title: input.title, storyBible: input.storyBible, episode: input.episode, scene: input.scene, targetRuntimeSeconds: input.scene.targetRuntimeSeconds });
  const raw = await generatePlannerTextWithFallback(
    "You are a cinematographer and script supervisor designing cuttable, production-ready shot coverage. Follow the schema exactly.",
    prompt,
    { maxTokens: 7000, temperature: 0.3, responseMimeType: "application/json", preferPaid: true },
  );
  const continuityIn = typeof input.scene.continuityIn === "string" ? input.scene.continuityIn : JSON.stringify(input.scene.continuityIn ?? "Continue from the prior scene");
  const continuityOut = typeof input.scene.continuityOut === "string" ? input.scene.continuityOut : JSON.stringify(input.scene.continuityOut ?? "Carry continuity into the next scene");
  const storyCharacterNames = input.storyBible.characters.map((character) => character.name);
  const storyLocationNames = input.storyBible.locations.map((location) => location.name);
  const episodeCharacterNames = input.episode.characterNames.length > 0 ? input.episode.characterNames.filter((name) => storyCharacterNames.includes(name)) : storyCharacterNames;
  const episodeLocationNames = input.episode.locationNames.length > 0 ? input.episode.locationNames.filter((name) => storyLocationNames.includes(name)) : storyLocationNames;
  const shotNormalizationInput = {
    targetRuntimeSeconds: input.scene.targetRuntimeSeconds,
    characterNames: episodeCharacterNames,
    locationNames: episodeLocationNames,
    continuityIn,
    continuityOut,
  };
  let coverage: z.infer<typeof AiFilmSceneShotListSchema>;
  try {
    coverage = AiFilmSceneShotListSchema.parse(normalizeAiFilmSceneShots(extractAiFilmJson(raw), shotNormalizationInput));
  } catch (firstError) {
    console.warn("[ai-film] Scene coverage was invalid; requesting one strict JSON repair pass.", firstError);
    const repaired = await generatePlannerTextWithFallback(
      "Return ONLY valid JSON. Do not use markdown, comments, explanations, or code fences. Return exactly one object with a shots array. Do not wrap it in coverage, shotList, scene, or any other key. Every shot must contain shotNumber, durationSeconds, prompt, cameraDirection, action, characterNames, locationName, continuityIn, and continuityOut; dialogue is optional. Use numbers for shotNumber and durationSeconds, not strings.",
      `${prompt}\n\nYour previous response was invalid. Convert it into the required object with a top-level shots array.\n\nINVALID RESPONSE:\n${raw}`,
      { maxTokens: 7000, temperature: 0.1, responseMimeType: "application/json", preferPaid: true },
    );
    coverage = AiFilmSceneShotListSchema.parse(normalizeAiFilmSceneShots(extractAiFilmJson(repaired), shotNormalizationInput));
  }
  const shotTotalSeconds = coverage.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
  if (Math.abs(shotTotalSeconds - input.scene.targetRuntimeSeconds) > input.scene.targetRuntimeSeconds * 0.15) throw new Error("Shot durations must cover the scene runtime within 15%. Regenerate the scene coverage.");
  const characterNames = new Set(input.storyBible.characters.map((character) => character.name));
  const episodeCharacters = new Set(input.episode.characterNames);
  const locationNames = new Set(input.storyBible.locations.map((location) => location.name));
  if (coverage.shots.some((shot, index) => shot.shotNumber !== index + 1)) throw new Error("Shot numbers must be sequential from 1 within each scene.");
  if (coverage.shots.some((shot) => shot.characterNames.some((name) => !characterNames.has(name) || !episodeCharacters.has(name)) || !locationNames.has(shot.locationName))) throw new Error("A shot refers to a character or location outside this episode's approved story bible.");
  return { coverage, shotTotalSeconds };
}
