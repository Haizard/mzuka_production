import { z } from "zod";
import { AI_FILM_PRODUCTION_SKILL } from "@/lib/ai-studio-production-skills";

export const AiFilmStoryBibleSchema = z.object({
  logline: z.string().min(10).max(500),
  themes: z.array(z.string().min(2).max(120)).min(1).max(8),
  worldRules: z.array(z.string().min(5).max(500)).min(1).max(20),
  visualLanguage: z.string().min(10).max(1200),
  audioLanguage: z.string().min(10).max(800),
  characters: z.array(z.object({
    name: z.string().min(1).max(100),
    role: z.string().max(120).optional(),
    storyDescription: z.string().min(10).max(1200),
    visualDescription: z.string().min(10).max(1000),
    voiceDescription: z.string().max(500).optional(),
    arc: z.array(z.string().max(300)).min(1).max(12),
    continuityState: z.object({
      age: z.string().max(80).optional(),
      wardrobe: z.string().max(300),
      physicalTraits: z.array(z.string().max(120)).max(12),
      relationships: z.array(z.string().max(200)).max(12),
      secrets: z.array(z.string().max(200)).max(12),
    }),
  }).strict()).min(1).max(12),
  locations: z.array(z.object({
    name: z.string().min(1).max(100),
    description: z.string().min(10).max(700),
    visualDescription: z.string().min(10).max(700),
    continuityState: z.object({
      geography: z.string().max(200),
      lighting: z.string().max(200),
      persistentDetails: z.array(z.string().max(200)).max(12),
    }),
  }).strict()).max(20),
  episodes: z.array(z.object({
    episodeNumber: z.number().int().positive(),
    title: z.string().min(1).max(160),
    synopsis: z.string().min(30).max(1600),
    beginning: z.string().min(10).max(500),
    middle: z.string().min(10).max(700),
    ending: z.string().min(10).max(600),
    continuityStart: z.string().min(5).max(600),
    continuityEnd: z.string().min(5).max(600),
    characterNames: z.array(z.string().max(100)).max(12),
    locationNames: z.array(z.string().max(100)).max(20),
  }).strict()).min(1).max(36),
}).strict();

export const AiFilmEpisodeBreakdownSchema = z.object({
  scenes: z.array(z.object({
    sceneNumber: z.number().int().positive(),
    heading: z.string().min(3).max(160),
    summary: z.string().min(10).max(1000),
    screenplay: z.string().min(20).max(5000),
    targetDurationSeconds: z.number().int().min(30).max(300),
    continuityIn: z.string().min(3).max(500),
    continuityOut: z.string().min(3).max(500),
  }).strict()).min(4).max(12),
}).strict();

export const AiFilmSceneShotListSchema = z.object({
  shots: z.array(z.object({
      shotNumber: z.number().int().positive(),
      durationSeconds: z.number().int().min(3).max(15),
      prompt: z.string().min(20).max(1200),
      cameraDirection: z.string().max(400),
      action: z.string().min(5).max(500),
      dialogue: z.string().max(600).optional(),
      characterNames: z.array(z.string().max(100)).max(8),
      locationName: z.string().max(100),
      continuityIn: z.string().max(400),
      continuityOut: z.string().max(400),
    }).strict()).min(1).max(20),
}).strict();

export type AiFilmStoryBible = z.infer<typeof AiFilmStoryBibleSchema>;
export type AiFilmEpisodeBreakdown = z.infer<typeof AiFilmEpisodeBreakdownSchema>;

export function extractAiFilmJson(value: string): unknown {
  const cleaned = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  for (let start = cleaned.indexOf("{"); start >= 0; start = cleaned.indexOf("{", start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < cleaned.length; index += 1) {
      const character = cleaned[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') inString = false;
        continue;
      }
      if (character === '"') { inString = true; continue; }
      if (character === "{") depth += 1;
      if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          try { return JSON.parse(cleaned.slice(start, index + 1)); } catch { break; }
        }
      }
    }
  }
  if (!cleaned.includes("{")) throw new Error("The AI did not return a JSON film plan.");
  throw new Error("The AI returned a malformed film plan. Retry the development step.");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asString(value: unknown, fallback = "") {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return fallback;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function firstDefined(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function stringList(value: unknown, fallback: string[] = []) {
  if (Array.isArray(value)) {
    const items = value
      .map((item) => typeof item === "string" ? item.trim() : typeof item === "number" ? String(item) : "")
      .filter(Boolean);
    return items.length ? items : fallback;
  }
  if (typeof value === "string") {
    const items = value.split(/[\n;,]+/).map((item) => item.trim().replace(/^[-*]\s*/, "")).filter(Boolean);
    return items.length ? items : fallback;
  }
  return fallback;
}

const STORY_FIELD_KEYS = ["logline", "log_line", "themes", "worldRules", "world_rules", "characters", "cast", "episodes", "episodeOutline", "episode_outline", "visualLanguage", "visual_language"];
const STORY_WRAPPER_KEYS = ["storyBible", "story_bible", "story", "bible", "plan", "filmPlan", "film_plan", "moviePlan", "movie_plan", "film", "movie", "project", "result", "results", "data", "response", "output", "content", "payload"];

function hasStoryFields(record: Record<string, unknown>) {
  return STORY_FIELD_KEYS.some((key) => record[key] !== undefined && record[key] !== null);
}

function storyFieldScore(record: Record<string, unknown>) {
  return STORY_FIELD_KEYS.filter((key) => record[key] !== undefined && record[key] !== null).length;
}

function collectStoryContainers(record: Record<string, unknown>, depth = 0, collected: Record<string, unknown>[] = []) {
  if (depth > 4) return collected;
  if (hasStoryFields(record)) collected.push(record);
  const children: Record<string, unknown>[] = [];
  for (const key of STORY_WRAPPER_KEYS) {
    const nested = asRecord(record[key]);
    if (nested) children.push(nested);
  }
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        const nested = asRecord(item);
        if (nested) children.push(nested);
      }
    } else {
      const nested = asRecord(value);
      if (nested) children.push(nested);
    }
  }
  for (const child of children) collectStoryContainers(child, depth + 1, collected);
  return collected;
}

function normalizeStoryCharacters(value: unknown) {
  const items = Array.isArray(value) ? value : asRecord(value) ? [value] : [];
  return items.slice(0, 12).map((item) => {
    const character = asRecord(item) ?? {};
    const name = asString(firstDefined(character, ["name", "characterName", "character_name"]), "Unnamed character").trim() || "Unnamed character";
    const role = asString(firstDefined(character, ["role", "archetype"]), "").trim();
    const storyDescription = asString(firstDefined(character, ["storyDescription", "story_description", "description", "story", "biography", "bio"]), `Key story character ${name} in the film.`);
    const visualDescription = asString(firstDefined(character, ["visualDescription", "visual_description", "appearance", "look"]), `${name} has a consistent, recognizable screen appearance.`);
    const voiceDescription = asString(firstDefined(character, ["voiceDescription", "voice_description", "voice"]), "").trim();
    const arc = stringList(firstDefined(character, ["arc", "characterArc", "character_arc", "development"]), [`${name} changes through the events of the film.`]).slice(0, 12);
    const continuity = asRecord(firstDefined(character, ["continuityState", "continuity_state", "continuity"])) ?? {};
    const age = asString(continuity.age, "").trim();
    const wardrobe = asString(firstDefined(continuity, ["wardrobe", "costume", "clothing"]), "Story-appropriate wardrobe").trim() || "Story-appropriate wardrobe";
    const physicalTraits = stringList(firstDefined(continuity, ["physicalTraits", "physical_traits", "traits"]), [visualDescription.slice(0, 120)]).slice(0, 12);
    const relationships = stringList(firstDefined(continuity, ["relationships", "relations"]), []).slice(0, 12);
    const secrets = stringList(firstDefined(continuity, ["secrets", "secret"]), []).slice(0, 12);
    return {
      name,
      ...(role ? { role } : {}),
      storyDescription,
      visualDescription,
      ...(voiceDescription ? { voiceDescription } : {}),
      arc,
      continuityState: {
        ...(age ? { age } : {}),
        wardrobe,
        physicalTraits,
        relationships,
        secrets,
      },
    };
  });
}

function normalizeStoryLocations(value: unknown) {
  const items = Array.isArray(value) ? value : asRecord(value) ? [value] : [];
  return items.slice(0, 20).map((item) => {
    const location = asRecord(item) ?? {};
    const name = asString(firstDefined(location, ["name", "locationName", "location_name"]), "Unnamed location").trim() || "Unnamed location";
    const description = asString(firstDefined(location, ["description", "summary"]), `Recurring story location ${name}.`);
    const visualDescription = asString(firstDefined(location, ["visualDescription", "visual_description", "appearance", "look"]), `${name} has a consistent cinematic look throughout the film.`);
    const continuity = asRecord(firstDefined(location, ["continuityState", "continuity_state", "continuity"])) ?? {};
    const geography = asString(firstDefined(continuity, ["geography", "layout", "location"]), "Consistent spatial layout").trim() || "Consistent spatial layout";
    const lighting = asString(firstDefined(continuity, ["lighting", "light", "timeOfDay", "time_of_day"]), "Consistent cinematic lighting").trim() || "Consistent cinematic lighting";
    const persistentDetails = stringList(firstDefined(continuity, ["persistentDetails", "persistent_details", "details"]), []).slice(0, 12);
    return {
      name,
      description,
      visualDescription,
      continuityState: {
        geography,
        lighting,
        persistentDetails,
      },
    };
  });
}

/** Repairs common Gemini/OpenRouter wrappers and field aliases into our persisted story bible shape. */
export function normalizeAiFilmStoryBible(value: unknown): unknown {
  const outer = asRecord(value) ?? (Array.isArray(value) ? value.map(asRecord).find((item) => item && hasStoryFields(item)) ?? null : null);
  if (!outer) return value;
  const containers = collectStoryContainers(outer).sort((left, right) => storyFieldScore(right) - storyFieldScore(left));
  const pick = (keys: string[]) => {
    for (const container of containers) {
      const candidate = firstDefined(container, keys);
      if (candidate !== undefined) return candidate;
    }
    return firstDefined(outer, keys);
  };
  const episodeValue = pick(["episodes", "episodeOutline", "episode_outline", "episodeList", "episode_list", "outline", "episode"]);
  const episodeRecord = asRecord(episodeValue);
  const episodes = Array.isArray(episodeValue)
    ? episodeValue
    : episodeRecord
      ? (Object.keys(episodeRecord).length > 0 && Object.keys(episodeRecord).every((key) => /^\d+$/.test(key)) ? Object.values(episodeRecord) : [episodeRecord])
      : [];

  return {
    logline: pick(["logline", "log_line", "logLine"]),
    themes: stringList(pick(["themes", "theme", "themesList", "themes_list"])).slice(0, 8),
    worldRules: stringList(pick(["worldRules", "world_rules", "rules", "worldRuleList"])).slice(0, 20),
    visualLanguage: pick(["visualLanguage", "visual_language", "visualStyle", "visual_style"]),
    audioLanguage: pick(["audioLanguage", "audio_language", "soundLanguage", "sound_language", "audioStyle", "audio_style"]),
    characters: normalizeStoryCharacters(pick(["characters", "cast", "characterList", "character_list"])),
    locations: normalizeStoryLocations(pick(["locations", "settings", "places", "locationList", "location_list"])),
    episodes: episodes.slice(0, 36).map((value, index) => {
      const episode = asRecord(value) ?? {};
      const summary = asString(firstDefined(episode, ["synopsis", "summary", "overview", "description"]), "");
      const middle = asString(firstDefined(episode, ["middle", "dramaticTurn", "dramatic_turn", "act2", "act_2", "confrontation", "turn"]), summary);
      const ending = asString(firstDefined(episode, ["ending", "compellingEnding", "compelling_ending", "act3", "act_3", "resolution", "climax"]), middle || summary);
      const rawNumber = firstDefined(episode, ["episodeNumber", "episode_number", "number", "episode"]);
      const episodeNumber = typeof rawNumber === "number" && Number.isFinite(rawNumber)
        ? rawNumber
        : typeof rawNumber === "string" && /^\d+$/.test(rawNumber.trim()) ? Number(rawNumber) : index + 1;
      return {
        episodeNumber,
        title: asString(firstDefined(episode, ["title", "name"]), `Episode ${index + 1}`).trim() || `Episode ${index + 1}`,
        synopsis: summary,
        beginning: asString(firstDefined(episode, ["beginning", "setup", "act1", "act_1", "opening"]), summary),
        middle,
        ending,
        continuityStart: asString(firstDefined(episode, ["continuityStart", "continuity_start", "continuityIn", "continuity_in", "startContinuity"]), "Opening story state"),
        continuityEnd: asString(firstDefined(episode, ["continuityEnd", "continuity_end", "continuityOut", "continuity_out", "endContinuity"]), "Closing story state"),
        characterNames: stringList(firstDefined(episode, ["characterNames", "character_names", "characters", "cast"]), []).slice(0, 12),
        locationNames: stringList(firstDefined(episode, ["locationNames", "location_names", "locations", "settings"]), []).slice(0, 20),
      };
    }),
  };
}

export function buildAiFilmStoryPrompt(input: {
  title: string;
  premise: string;
  genre: string;
  creativeBrief: string;
  targetRuntimeMinutes: number;
  episodeTargetMinutes: number;
}) {
  const episodeCount = Math.ceil(input.targetRuntimeMinutes / input.episodeTargetMinutes);
  return [
    AI_FILM_PRODUCTION_SKILL,
    "You are a showrunner developing a producible AI-generated cinematic film series.",
    "Return one JSON object only. Do not wrap it in a storyBible, project, or other object. Do not include title, premise, genre, runtime, or any keys outside this exact contract:",
    '{"logline":"string","themes":["string"],"worldRules":["string"],"visualLanguage":"string","audioLanguage":"string","characters":[{"name":"string","role":"string","storyDescription":"string","visualDescription":"string","voiceDescription":"string","arc":["string"],"continuityState":{"age":"string","wardrobe":"string","physicalTraits":["string"],"relationships":["string"],"secrets":["string"]}}],"locations":[{"name":"string","description":"string","visualDescription":"string","continuityState":{"geography":"string","lighting":"string","persistentDetails":["string"]}}],"episodes":[{"episodeNumber":1,"title":"string","synopsis":"string","beginning":"string","middle":"string","ending":"string","continuityStart":"string snapshot of time, place, injuries, costume, props, emotions, knowledge, and open threads","continuityEnd":"string snapshot of the same state categories","characterNames":["exact character name"],"locationNames":["exact location name"]}]}',
    "Plan the entire feature as episodes of 5 to 15 minutes. Episode count must match ceil(total runtime / target episode minutes). Episode lengths will be balanced by the production planner so the episode runtimes exactly add up to the requested film runtime.",
    "Build a coherent dramatic arc with setup, escalation, reversals, climax, and resolution; each episode must have an internal dramatic turn and a compelling ending that advances the larger film.",
    "Create a durable story bible: character psychology and arcs, stable visual identity, wardrobe by story state, world rules, recurring locations, visual language, and sound language.",
    "Make every episode's continuityStart and continuityEnd concrete state snapshots: time, place, injuries, costume, props, emotional state, knowledge, and unresolved story threads. Later episodes must continue from the prior ending and may not reset these facts.",
    "Episode outline count: " + episodeCount + ". Episode numbers must be sequential starting at 1. Mention only story-realistic production. Avoid vague generic plots; use specific actions and cause/effect.",
    "Use a manageable recurring cast. Every episode must reference known character and location names exactly.",
    "The final film should be cinematic and designed for individual scene/shot generation and later assembly, not a single long generation.",
    JSON.stringify(input),
  ].join("\n\n");
}

export function buildAiFilmEpisodePrompt(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  targetRuntimeSeconds: number;
}) {
  return [
    AI_FILM_PRODUCTION_SKILL,
    "Break this approved episode into a production-ready screenplay and visual shot list.",
    "Return JSON only. Target runtime seconds: " + input.targetRuntimeSeconds + ". Scene coverage must support the full runtime without padding; use plausible dialogue and purposeful visual beats.",
    "Break this episode into 4-12 scenes with targetDurationSeconds that add up to the episode target within 15%. Include the screenplay and continuity inputs/outputs for each scene; do not create individual video shots yet. Scene-by-scene shot coverage is planned in a separate review step.",
    JSON.stringify(input),
  ].join("\n\n");
}

export function buildAiFilmSceneShotPrompt(input: {
  title: string;
  storyBible: AiFilmStoryBible;
  episode: AiFilmStoryBible["episodes"][number];
  scene: { heading: string; summary: string; screenplay: string; continuityIn: unknown; continuityOut: unknown };
  targetRuntimeSeconds: number;
}) {
  return [
    AI_FILM_PRODUCTION_SKILL,
    "Create production-ready coverage for this one approved scene only.",
    "Return JSON only. Make the listed shot durations sum to approximately " + input.targetRuntimeSeconds + " seconds (within 15%). Each shot is a separate 3–15 second generation unit.",
    "Write prompts that describe visible content, camera/lens/movement, lighting, action, composition, style, and sound. Do not ask the generator to render readable text.",
    "Use exact character and location names from the story bible. Repeat identity-defining visual details in every shot prompt featuring a character, and include current wardrobe, props, injuries, emotional state, and screen direction from continuity. Avoid changes between shots unless the screenplay motivates them.",
    "Maintain cinematic coverage (establishing, master, medium, close, inserts, reaction shots) while preserving geography and eyelines. Give adjacent shots in a scene consistent time, light, wardrobe, prop placement, and 180-degree axis.",
    "Each scene's continuityIn/out must connect in order. Reference only characters and locations in the supplied episode outline.",
    JSON.stringify(input),
  ].join("\n\n");
}
