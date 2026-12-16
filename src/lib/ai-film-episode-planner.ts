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
    { maxTokens: 10_000, temperature: 0.35, responseMimeType: "application/json" },
  );
  let breakdown: z.infer<typeof AiFilmEpisodeBreakdownSchema>;
  try {
    breakdown = AiFilmEpisodeBreakdownSchema.parse(extractAiFilmJson(raw));
  } catch (firstError) {
    console.warn("[ai-film] Episode plan was invalid; requesting one strict JSON repair pass.", firstError);
    const repaired = await generatePlannerTextWithFallback(
      "Return ONLY valid JSON. Do not use markdown, comments, explanations, or code fences. The JSON must have a scenes array; every scene must contain sceneNumber, heading, summary, screenplay, targetDurationSeconds, continuityIn, and continuityOut.",
      `${prompt}\n\nYour previous response was invalid. Produce a new response that follows the required JSON contract exactly.`,
      { maxTokens: 10_000, temperature: 0.1, responseMimeType: "application/json" },
    );
    breakdown = AiFilmEpisodeBreakdownSchema.parse(extractAiFilmJson(repaired));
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
    { maxTokens: 7000, temperature: 0.3, responseMimeType: "application/json" },
  );
  const coverage = AiFilmSceneShotListSchema.parse(extractAiFilmJson(raw));
  const shotTotalSeconds = coverage.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
  if (Math.abs(shotTotalSeconds - input.scene.targetRuntimeSeconds) > input.scene.targetRuntimeSeconds * 0.15) throw new Error("Shot durations must cover the scene runtime within 15%. Regenerate the scene coverage.");
  const characterNames = new Set(input.storyBible.characters.map((character) => character.name));
  const episodeCharacters = new Set(input.episode.characterNames);
  const locationNames = new Set(input.storyBible.locations.map((location) => location.name));
  if (coverage.shots.some((shot, index) => shot.shotNumber !== index + 1)) throw new Error("Shot numbers must be sequential from 1 within each scene.");
  if (coverage.shots.some((shot) => shot.characterNames.some((name) => !characterNames.has(name) || !episodeCharacters.has(name)) || !locationNames.has(shot.locationName))) throw new Error("A shot refers to a character or location outside this episode's approved story bible.");
  return { coverage, shotTotalSeconds };
}
