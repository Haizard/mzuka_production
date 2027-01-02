import { z } from "zod";
import { generatePlannerTextWithFallback } from "@/lib/ai-client";
import { getMinimaxFilmTextModel } from "@/lib/minimax-m4";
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

function textValue(value: unknown, fallback: string, minimumLength: number, maximumLength = 5000) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length >= minimumLength) return text.slice(0, maximumLength);
  return `${text || fallback}. The scene advances the story through purposeful action while preserving the approved time, location, wardrobe, props, and emotional continuity.`.slice(0, maximumLength);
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
    const sourceHeading = textValue(scene.heading ?? scene.title ?? scene.sceneTitle, fallbackHeading, 3, 160);
    const heading = scenesValue.length < desiredSceneCount ? `${sourceHeading} - Part ${index + 1}`.slice(0, 160) : sourceHeading;
    const summary = textValue(scene.summary ?? scene.synopsis ?? scene.description ?? scene.action ?? scene.cameraIntention, heading, 10, 1000);
    const screenplay = textValue(scene.screenplay ?? scene.script ?? scene.dialogue ?? summary, summary, 20, 5000);
    const rawDuration = typeof scene.targetDurationSeconds === "number" && Number.isInteger(scene.targetDurationSeconds) ? scene.targetDurationSeconds : baseDuration + (remainder-- > 0 ? 1 : 0);
    return {
      sceneNumber: scenesValue.length < desiredSceneCount ? index + 1 : typeof scene.sceneNumber === "number" && Number.isInteger(scene.sceneNumber) ? scene.sceneNumber : index + 1,
      heading,
      summary,
      beat: textValue(scene.beat ?? scene.storyBeat ?? scene.beatTitle ?? scene.purpose, `Beat ${index + 1}`, 3, 400),
      screenplay,
      targetDurationSeconds: Math.min(300, Math.max(30, rawDuration)),
      continuityIn: textValue(scene.continuityIn ?? scene.continuityStart ?? scene.continuityInput, "Continue from the previous scene's established continuity", 3, 500),
      continuityOut: textValue(scene.continuityOut ?? scene.continuityEnd ?? scene.continuityOutput, "Carry the current time, location, wardrobe, props, and emotional state into the next scene", 3, 500),
    };
  });
  const topLevel = {
    producerPlan: candidate.producerPlan,
    storyBeats: candidate.storyBeats,
    directorPlan: candidate.directorPlan,
    cinematographyPlan: candidate.cinematographyPlan,
    continuityChecks: candidate.continuityChecks,
  };
  const totalDuration = scenes.reduce((total, scene) => total + scene.targetDurationSeconds, 0);
  if (Math.abs(totalDuration - targetRuntimeSeconds) > targetRuntimeSeconds * 0.15 && targetRuntimeSeconds / scenes.length <= 300) {
    const balancedBase = Math.max(30, Math.floor(targetRuntimeSeconds / scenes.length));
    let balancedRemainder = Math.max(0, targetRuntimeSeconds - balancedBase * scenes.length);
    return { ...topLevel, scenes: scenes.map((scene) => ({ ...scene, targetDurationSeconds: balancedBase + (balancedRemainder-- > 0 ? 1 : 0) })) };
  }
  return { ...topLevel, scenes };
}

export function normalizeAiFilmSceneCoverageCandidate(candidate: unknown, depth = 0): unknown {
  if (!isRecord(candidate)) return candidate;
  const directShots = candidate.shots ?? candidate.shotList ?? candidate.shot_list;
  if (Array.isArray(directShots)) return { shots: directShots };
  if (Array.isArray(candidate.coverage)) return { shots: candidate.coverage };
  if (depth < 3) {
    for (const key of ["coverage", "scene", "episode", "result", "data"]) {
      if (!(key in candidate)) continue;
      const unwrapped = normalizeAiFilmSceneCoverageCandidate(candidate[key], depth + 1);
      if (isRecord(unwrapped) && Array.isArray(unwrapped.shots)) return { shots: unwrapped.shots };
    }
    if (Array.isArray(candidate.scenes)) {
      const combined: unknown[] = [];
      for (const scene of candidate.scenes) {
        const normalized = normalizeAiFilmSceneCoverageCandidate(scene, depth + 1);
        if (isRecord(normalized) && Array.isArray(normalized.shots)) combined.push(...normalized.shots);
      }
      if (combined.length > 0) return { shots: combined };
    }
  }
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

function fitShotDurations<T extends { durationSeconds: number }>(shots: T[], targetSeconds: number): T[] {
  if (shots.length === 0) return shots;
  const totalDuration = shots.reduce((total, shot) => total + shot.durationSeconds, 0);
  if (totalDuration === targetSeconds) return shots;
  const scaled = shots.map((shot) => ({
    ...shot,
    durationSeconds: Math.min(15, Math.max(3, Math.round(shot.durationSeconds * targetSeconds / Math.max(1, totalDuration)))),
  }));
  let difference = targetSeconds - scaled.reduce((total, shot) => total + shot.durationSeconds, 0);
  for (let pass = 0; difference !== 0 && pass < 120; pass += 1) {
    let adjusted = false;
    for (const shot of scaled) {
      if (difference > 0 && shot.durationSeconds < 15) {
        shot.durationSeconds += 1;
        difference -= 1;
        adjusted = true;
      } else if (difference < 0 && shot.durationSeconds > 3) {
        shot.durationSeconds -= 1;
        difference += 1;
        adjusted = true;
      }
      if (difference === 0) break;
    }
    if (!adjusted) break;
  }
  return scaled;
}

export function normalizeAiFilmSceneShots(candidate: unknown, input: {
  targetRuntimeSeconds: number;
  characterNames: string[];
  locationNames: string[];
  propNames?: string[];
  continuityIn: string;
  continuityOut: string;
}) {
  const unwrapped = normalizeAiFilmSceneCoverageCandidate(candidate);
  if (!isRecord(unwrapped) || !Array.isArray(unwrapped.shots)) return unwrapped;
  if (unwrapped.shots.length === 0) return { shots: [] };
  const targetSeconds = Math.max(3, Math.round(input.targetRuntimeSeconds));
  const fallbackDuration = Math.max(3, Math.min(15, Math.round(targetSeconds / Math.max(1, unwrapped.shots.length))));
  const fallbackLocation = input.locationNames[0] ?? "Primary story location";
  const availablePropNames = input.propNames ?? [];
  const normalized = unwrapped.shots.map((value, index) => {
    const shot = isRecord(value) ? value : {};
    const shotType = textValue(shot.shotType ?? shot.shot_type ?? shot.type, "Cinematic coverage", 3, 80);
    const cameraDirection = textValue(shot.cameraDirection ?? shot.camera_direction ?? shot.camera ?? shot.lens, shotType, 3, 400);
    const action = textValue(shot.action ?? shot.description ?? shot.subject, shotType, 5, 500);
    const prompt = textValue(shot.prompt ?? shot.visualPrompt ?? shot.visual_prompt ?? shot.description ?? `${shotType}. ${action}`, `${shotType}. ${action}`, 20, 1200);
    const requestedCharacters = stringArrayValue(shot.characterNames ?? shot.character_names ?? shot.characters ?? shot.cast);
    // Keep unknown names instead of silently dropping them so the coverage validator can reject
    // and repair out-of-catalogue bindings rather than binding the shot to the wrong entity.
    const characterNames = [...new Set(requestedCharacters.map((name) => canonicalName(name, input.characterNames) ?? name).filter(Boolean))].slice(0, 8);
    const requestedLocation = typeof (shot.locationName ?? shot.location_name ?? shot.location ?? shot.setting) === "string" ? String(shot.locationName ?? shot.location_name ?? shot.location ?? shot.setting).trim() : "";
    const locationName = requestedLocation ? (canonicalName(requestedLocation, input.locationNames) ?? requestedLocation) : fallbackLocation;
    const requestedProps = stringArrayValue(shot.propNames ?? shot.prop_names ?? shot.props ?? shot.keyProps ?? shot.key_props);
    const propNames = [...new Set(requestedProps.map((name) => canonicalName(name, availablePropNames) ?? name).filter(Boolean))].slice(0, 8);
    const duration = Math.min(15, Math.max(3, Math.round(numberValue(shot.durationSeconds ?? shot.duration_seconds ?? shot.duration ?? shot.length) ?? fallbackDuration)));
    const dialogue = typeof (shot.dialogue ?? shot.line) === "string" ? String(shot.dialogue ?? shot.line).trim().slice(0, 600) : "";
    return {
      shotNumber: index + 1,
      durationSeconds: duration,
      prompt,
      cameraDirection,
      action,
      ...(dialogue ? { dialogue } : {}),
      characterNames,
      locationName,
      propNames,
      continuityIn: textValue(shot.continuityIn ?? shot.continuity_in ?? shot.startContinuity ?? shot.start_continuity, input.continuityIn, 3, 400),
      continuityOut: textValue(shot.continuityOut ?? shot.continuity_out ?? shot.endContinuity ?? shot.end_continuity, input.continuityOut, 3, 400),
    };
  });
  const minShotCount = Math.min(20, Math.max(1, Math.ceil(targetSeconds / 15)));
  const maxShotCount = Math.max(minShotCount, Math.min(20, Math.floor(targetSeconds / 3)));
  let shots = normalized.slice(0, maxShotCount);
  let countAdjusted = shots.length !== normalized.length;
  if (shots.length < minShotCount) {
    const baseShots = [...shots];
    while (shots.length < minShotCount && baseShots.length > 0) {
      const source = baseShots[(shots.length - baseShots.length) % baseShots.length]!;
      shots.push({
        ...source,
        shotNumber: shots.length + 1,
        prompt: `${source.prompt} Supplemental pickup coverage beat ${shots.length + 1}, preserving the same action, eyelines, wardrobe, props, and continuity.`.slice(0, 1200),
        cameraDirection: `${source.cameraDirection || "Supplemental coverage angle"} Supplemental coverage angle.`.slice(0, 400),
      });
    }
    countAdjusted = true;
  }
  shots = shots.map((shot, index) => ({ ...shot, shotNumber: index + 1 }));
  const totalDuration = shots.reduce((total, shot) => total + shot.durationSeconds, 0);
  if (countAdjusted || Math.abs(totalDuration - targetSeconds) > targetSeconds * 0.15) shots = fitShotDurations(shots, targetSeconds);
  return { shots };
}

export async function generateAiFilmEpisodeBreakdown(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  targetRuntimeSeconds: number;
  revisionNote?: string;
  stylePreset?: string | null;
  cameraGrammarPreset?: string | null;
}) {
  const prompt = buildAiFilmEpisodePrompt(input);
  const raw = await generatePlannerTextWithFallback(
    "You are a film director and first assistant director creating a continuity-accurate scene breakdown. Follow the JSON schema and use only canonical story elements.",
    prompt,
    { maxTokens: 10_000, temperature: 0.35, responseMimeType: "application/json", preferPaid: true, minimaxOnly: true, model: getMinimaxFilmTextModel("episode"), effort: "low" },
  );
  let breakdown: z.infer<typeof AiFilmEpisodeBreakdownSchema>;
  try {
    breakdown = AiFilmEpisodeBreakdownSchema.parse(normalizeAiFilmEpisodeBreakdownCandidate(extractAiFilmJson(raw), input.targetRuntimeSeconds));
  } catch (firstError) {
    console.warn("[ai-film] Episode plan was invalid; requesting one strict JSON repair pass.", firstError);
    const repaired = await generatePlannerTextWithFallback(
      "Return ONLY valid JSON. Do not use markdown, comments, explanations, or code fences. The JSON must have a scenes array; every scene must contain only sceneNumber, heading, summary, screenplay, targetDurationSeconds, continuityIn, and continuityOut. Do not return episode-outline fields such as title, synopsis, continuityStart, continuityEnd, characterNames, or locationNames.",
      `${prompt}\n\nYour previous response was invalid. Convert the response below into the required scene-breakdown contract. Do not copy its episode-outline field names.\n\nINVALID RESPONSE:\n${raw}`,
      { maxTokens: 10_000, temperature: 0.1, responseMimeType: "application/json", preferPaid: true, minimaxOnly: true, model: getMinimaxFilmTextModel("episode"), effort: "low" },
    );
    breakdown = AiFilmEpisodeBreakdownSchema.parse(normalizeAiFilmEpisodeBreakdownCandidate(extractAiFilmJson(repaired), input.targetRuntimeSeconds));
  }
  if (breakdown.scenes.some((scene, index) => scene.sceneNumber !== index + 1)) throw new Error("Scene numbers must be sequential from 1.");
  const sceneTotals = breakdown.scenes.reduce((sum, scene) => sum + scene.targetDurationSeconds, 0);
  if (Math.abs(sceneTotals - input.targetRuntimeSeconds) > input.targetRuntimeSeconds * 0.15) throw new Error("Scene durations must cover the approved episode runtime within 15%.");
  return { breakdown, sceneTotals };
}

/**
 * Dedicated script-doctor pass: critiques and revises the episode scene plan for logic,
 * motivation, pacing, repetition, dialogue clarity, continuity, and ledger callbacks.
 * Falls back to the original breakdown when the doctor response cannot be validated.
 */
export async function runAiFilmScriptDoctor(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  breakdown: z.infer<typeof AiFilmEpisodeBreakdownSchema>;
  targetRuntimeSeconds: number;
  stylePreset?: string | null;
  cameraGrammarPreset?: string | null;
}) {
  const prompt = [
    "You are a senior script doctor and story editor. Review and revise this episode scene plan before it goes into shot production.",
    "Return ONLY valid JSON with this exact shape: {\"changeNotes\":[\"short note\"],\"breakdown\":{...the same breakdown contract...}}",
    "The breakdown contract is: {\"producerPlan\":{\"episodeObjective\":\"string\",\"audiencePromise\":\"string\",\"hook\":\"string\",\"cliffhanger\":\"string\"},\"storyBeats\":[{\"beatNumber\":1,\"title\":\"string\",\"purpose\":\"string\",\"callbackEventIds\":[\"evt-1\"]}],\"directorPlan\":{\"visualTone\":\"string\",\"performanceNotes\":[\"string\"]},\"cinematographyPlan\":{\"cameraStyle\":\"string\",\"lightingStyle\":\"string\",\"lensAndMovementRules\":[\"string\"]},\"continuityChecks\":[\"string\"],\"scenes\":[{\"sceneNumber\":1,\"heading\":\"string\",\"summary\":\"string\",\"beat\":\"string\",\"screenplay\":\"string\",\"targetDurationSeconds\":60,\"continuityIn\":\"string\",\"continuityOut\":\"string\"}]}",
    "Fix: weak or vague dialogue, unmotivated character choices, logic gaps, repeated beats, unclear scene purpose, continuity breaks, missing callbacks/payoffs, and flat pacing. Keep 4-12 scenes, sequential scene numbers, and durations summing within 15% of the target runtime.",
    "Every scene needs a real screenplay block with action and short character dialogue lines, a clear dramatic turn, and concrete continuityIn/continuityOut snapshots.",
    `Title: ${input.title}`,
    `Target runtime seconds: ${input.targetRuntimeSeconds}`,
    `Episode outline: ${JSON.stringify(input.episode).slice(0, 4000)}`,
    `Story bible (trimmed): ${JSON.stringify({ characters: input.storyBible.characters.map((c) => ({ name: c.name, role: c.role, visualDescription: c.visualDescription })), locations: input.storyBible.locations.map((l) => ({ name: l.name, visualDescription: l.visualDescription })), props: (input.storyBible.props ?? []).map((p) => ({ name: p.name, visualDescription: p.visualDescription })), continuityLedger: input.storyBible.continuityLedger })}`,
    `Current breakdown: ${JSON.stringify(input.breakdown)}`,
  ].join("\n\n");

  const raw = await generatePlannerTextWithFallback(
    "You are a script doctor. Return only strict JSON matching the requested contract. Preserve canonical character, location, and prop names exactly.",
    prompt,
    { maxTokens: 10_000, temperature: 0.25, responseMimeType: "application/json", preferPaid: true, minimaxOnly: true, model: getMinimaxFilmTextModel("episode"), effort: "low" },
  );

  try {
    const parsed = extractAiFilmJson(raw);
    const record = isRecord(parsed) ? parsed : {};
    const candidate = record.breakdown ?? record.plan ?? parsed;
    const breakdown = AiFilmEpisodeBreakdownSchema.parse(normalizeAiFilmEpisodeBreakdownCandidate(candidate, input.targetRuntimeSeconds));
    if (breakdown.scenes.some((scene, index) => scene.sceneNumber !== index + 1)) throw new Error("Scene numbers are not sequential.");
    const total = breakdown.scenes.reduce((sum, scene) => sum + scene.targetDurationSeconds, 0);
    if (Math.abs(total - input.targetRuntimeSeconds) > input.targetRuntimeSeconds * 0.15) throw new Error("Scene durations drifted outside tolerance.");
    const changeNotes = stringArrayValue(record.changeNotes ?? record.change_notes ?? record.notes ?? record.summary).slice(0, 12);
    return { breakdown, changeNotes, applied: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[ai-film] Script doctor pass was invalid; keeping original episode plan. ${message}`);
    return { breakdown: input.breakdown, changeNotes: [] as string[], applied: false as const };
  }
}

export async function generateAiFilmSceneCoverage(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  scene: { heading: string; summary: string; screenplay: string; continuityIn: unknown; continuityOut: unknown; targetRuntimeSeconds: number };
  stylePreset?: string | null;
  cameraGrammarPreset?: string | null;
}) {
  const prompt = buildAiFilmSceneShotPrompt({ title: input.title, storyBible: input.storyBible, episode: input.episode, scene: input.scene, targetRuntimeSeconds: input.scene.targetRuntimeSeconds, stylePreset: input.stylePreset, cameraGrammarPreset: input.cameraGrammarPreset });
  const raw = await generatePlannerTextWithFallback(
    "You are a cinematographer and script supervisor designing cuttable, production-ready shot coverage. Follow the schema exactly.",
    prompt,
    { maxTokens: 7000, temperature: 0.3, responseMimeType: "application/json", preferPaid: true, minimaxOnly: true, model: getMinimaxFilmTextModel("episode"), effort: "low" },
  );
  const continuityIn = typeof input.scene.continuityIn === "string" ? input.scene.continuityIn : JSON.stringify(input.scene.continuityIn ?? "Continue from the prior scene");
  const continuityOut = typeof input.scene.continuityOut === "string" ? input.scene.continuityOut : JSON.stringify(input.scene.continuityOut ?? "Carry continuity into the next scene");
  const storyCharacterNames = input.storyBible.characters.map((character) => character.name);
  const storyLocationNames = input.storyBible.locations.map((location) => location.name);
  const storyPropNames = (input.storyBible.props ?? []).map((prop) => prop.name);
  const episodeCharacterNames = input.episode.characterNames.length > 0 ? input.episode.characterNames.filter((name) => storyCharacterNames.includes(name)) : storyCharacterNames;
  const episodeLocationNames = input.episode.locationNames.length > 0 ? input.episode.locationNames.filter((name) => storyLocationNames.includes(name)) : storyLocationNames;
  const shotNormalizationInput = {
    targetRuntimeSeconds: input.scene.targetRuntimeSeconds,
    characterNames: episodeCharacterNames,
    locationNames: episodeLocationNames,
    propNames: storyPropNames,
    continuityIn,
    continuityOut,
  };
  const allowedCharacterNames = new Set(episodeCharacterNames);
  const allowedLocationNames = new Set(episodeLocationNames);
  const allowedPropNames = new Set(storyPropNames);
  if (allowedLocationNames.size === 0) allowedLocationNames.add("Primary story location");
  const parseCoverage = (rawResponse: string) => {
    const parsed = AiFilmSceneShotListSchema.parse(normalizeAiFilmSceneShots(extractAiFilmJson(rawResponse), shotNormalizationInput));
    const total = parsed.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
    if (Math.abs(total - input.scene.targetRuntimeSeconds) > input.scene.targetRuntimeSeconds * 0.15) throw new Error("Shot durations must cover the scene runtime within 15%. Regenerate the scene coverage.");
    if (parsed.shots.some((shot, index) => shot.shotNumber !== index + 1)) throw new Error("Shot numbers must be sequential from 1 within each scene.");
    if (parsed.shots.some((shot) => shot.characterNames.some((name) => !allowedCharacterNames.has(name)) || !allowedLocationNames.has(shot.locationName) || (shot.propNames ?? []).some((name) => !allowedPropNames.has(name)))) throw new Error("A shot refers to a character, location, or prop outside this episode's approved story bible.");
    if (parsed.shots.some((shot) => /\bslow[- ]motion\b/i.test(`${shot.prompt} ${shot.action} ${shot.cameraDirection}`))) throw new Error("Slow-motion wording is not allowed; shots must describe real-time 1x visible action progression.");
    return { coverage: parsed, shotTotalSeconds: total };
  };
  let result: ReturnType<typeof parseCoverage>;
  try {
    result = parseCoverage(raw);
  } catch (firstError) {
    const message = firstError instanceof Error ? firstError.message : String(firstError);
    console.warn(`[ai-film] Scene coverage was invalid; requesting one strict JSON repair pass. ${message}`);
    const minShots = Math.max(1, Math.ceil(input.scene.targetRuntimeSeconds / 15));
    const maxShots = Math.min(20, Math.max(minShots, Math.floor(input.scene.targetRuntimeSeconds / 3)));
    const repaired = await generatePlannerTextWithFallback(
      "Return ONLY valid JSON. Do not use markdown, comments, explanations, or code fences. Return exactly one object with a shots array. Do not wrap it in coverage, shotList, scene, or any other key. Every shot must contain shotNumber, durationSeconds, prompt, cameraDirection, action, dialogue, characterNames, locationName, propNames, continuityIn, and continuityOut. Put the exact screenplay line prefixed with the speaker name in dialogue when a character speaks in the shot; use an empty string when nobody speaks. Use numbers for shotNumber and durationSeconds, not strings. characterNames, locationName, and propNames must contain only exact names from the story bible catalogue or an empty array. Describe real-time 1x visible action progression (start pose to end pose) in every shot; never write slow motion or near-static holds.",
      `${prompt}\n\nYour previous response was invalid: ${message}\nUse between ${minShots} and ${maxShots} shots, each 3-15 seconds, whose durations sum to approximately ${input.scene.targetRuntimeSeconds} seconds.\nConvert it into the required object with a top-level shots array.\n\nINVALID RESPONSE:\n${raw}`,
      { maxTokens: 7000, temperature: 0.1, responseMimeType: "application/json", preferPaid: true, minimaxOnly: true, model: getMinimaxFilmTextModel("episode"), effort: "low" },
    );
    result = parseCoverage(repaired);
  }
  return result;
}
