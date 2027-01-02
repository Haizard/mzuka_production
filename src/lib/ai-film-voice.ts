import { writeFile } from "node:fs/promises";
import { generateOpenRouterSpeech, isOpenRouterConfigured } from "@/lib/openrouter";
import { getMinimaxApiKey } from "@/lib/minimax-credentials";
import { getMinimaxVideoBaseUrl } from "@/lib/ai-film-providers";

export type AiFilmDialogueLine = {
  speaker?: string;
  text: string;
};

export type AiFilmVoiceSynthesisResult = {
  provider: "MINIMAX" | "OPENROUTER";
  model: string;
  voice: string;
  path: string;
};

const MINIMAX_VOICES = [
  "Wise_Woman",
  "male-qn-qingse",
  "female-shaonv",
  "Deep_Voice_Man",
  "Calm_Woman",
  "presenter_male",
  "presenter_female",
  "female-yujie",
] as const;

/**
 * Read a shot dialogue field into one or more speakable lines. Handles
 * "[Maya] We should go." and "Maya: We should go." formats. Bracketed stage
 * directions without speech are dropped.
 */
export function parseAiFilmDialogueLines(dialogue: string | null | undefined): AiFilmDialogueLine[] {
  const raw = (dialogue ?? "").trim();
  if (!raw) return [];
  const lines: AiFilmDialogueLine[] = [];
  for (const part of raw.split(/\r?\n+/)) {
    let text = part.trim();
    if (!text) continue;
    let speaker: string | undefined;
    const bracket = text.match(/^\[([^\]]{1,60})\]\s*(.+)$/);
    if (bracket) {
      speaker = bracket[1]!.trim();
      text = bracket[2]!.trim();
    } else {
      const colon = text.match(/^([A-Za-z][A-Za-z0-9 .'-]{0,48}):\s*(.+)$/);
      if (colon) {
        speaker = colon[1]!.trim();
        text = colon[2]!.trim();
      }
    }
    text = text.replace(/^\[[^\]]+\]\s*/g, "").replace(/^\((?:[^)]*)\)\s*/g, "").trim();
    if (!text || /^[\[(].*[\])]$/.test(text)) continue;
    lines.push({ speaker, text });
  }
  return lines;
}

/**
 * Pull spoken lines out of a scene screenplay block. Only accepts a
 * "Name: line" prefix when the name matches a known story character.
 */
export function extractScreenplayDialogueLines(screenplay: string | null | undefined, characterNames: string[]): AiFilmDialogueLine[] {
  const raw = (screenplay ?? "").trim();
  if (!raw) return [];
  const names = new Map(characterNames.map((name) => [name.trim().toLowerCase(), name.trim()]));
  const lines: AiFilmDialogueLine[] = [];
  for (const part of raw.split(/\r?\n+/)) {
    let text = part.trim().replace(/^[*_#>-]+/, "").replace(/[*_]+/g, "").trim();
    if (!text) continue;
    const match = text.match(/^([A-Za-z][A-Za-z0-9 .'\-]{0,48}?)\s*(?:\([^)]*\))?\s*:\s*(.+)$/);
    if (!match) continue;
    const speaker = names.get(match[1]!.trim().toLowerCase());
    const spoken = match[2]!.trim().replace(/^["“](.*)["”]$/, "$1").trim();
    if (!speaker || spoken.length < 2) continue;
    lines.push({ speaker, text: spoken });
  }
  return lines;
}

/**
 * Map shot id to speakable dialogue. Uses the shot's own dialogue text; when
 * that is empty, assigns the scene screenplay lines in order to shots that
 * feature the speaking character.
 */
export function resolveAiFilmShotDialogueMap(input: {
  scenes: Array<{ screenplay: string | null; shots: Array<{ id: string; dialogue: string | null; characterIds?: unknown }> }>;
  characters: Array<{ id: string; name: string }>;
}): Map<string, string> {
  const result = new Map<string, string>();
  const names = input.characters.map((character) => character.name);
  const characterIdByName = new Map(input.characters.map((character) => [character.name.trim().toLowerCase(), character.id]));
  for (const scene of input.scenes) {
    for (const shot of scene.shots) {
      const own = (shot.dialogue ?? "").trim();
      if (own) result.set(shot.id, own);
    }
    const lines = extractScreenplayDialogueLines(scene.screenplay, names);
    if (!lines.length || !scene.shots.length) continue;
    const usedShots = new Set<string>();
    for (const line of lines) {
      const speakerId = line.speaker ? characterIdByName.get(line.speaker.toLowerCase()) : undefined;
      const hasCharacter = (candidate: { characterIds?: unknown }) => Array.isArray(candidate.characterIds) && candidate.characterIds.includes(speakerId);
      const shot = scene.shots.find((candidate) => !usedShots.has(candidate.id) && !(candidate.dialogue ?? "").trim() && (speakerId ? hasCharacter(candidate) : true))
        ?? scene.shots.find((candidate) => !usedShots.has(candidate.id) && !(candidate.dialogue ?? "").trim());
      if (!shot) break;
      usedShots.add(shot.id);
      result.set(shot.id, `${line.speaker ?? ""}: ${line.text}`.replace(/^: /, ""));
    }
  }
  return result;
}

function pickVoiceFromList(speaker: string | undefined, voices: readonly string[], fallback: string) {
  if (!speaker) return fallback;
  let hash = 0;
  for (const ch of speaker.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return voices[hash % voices.length] ?? fallback;
}

function decodeAudioPayload(payload: unknown): Buffer | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const data = record.data && typeof record.data === "object" ? record.data as Record<string, unknown> : record;
  const audio = data.audio ?? data.audio_content ?? data.audioContent;
  if (typeof audio !== "string" || !audio.trim()) return null;
  const value = audio.trim();
  if (/^https?:\/\//i.test(value)) return null;
  if (/^[0-9a-f]+$/i.test(value) && value.length % 2 === 0) return Buffer.from(value, "hex");
  return Buffer.from(value, "base64");
}

async function synthesizeWithMinimax(input: { text: string; speaker?: string; outputPath: string }): Promise<AiFilmVoiceSynthesisResult> {
  const apiKey = await getMinimaxApiKey();
  if (!apiKey) throw new Error("MiniMax TTS is not configured (no MINIMAX_API_KEY).");
  const base = getMinimaxVideoBaseUrl();
  const model = process.env.MINIMAX_TTS_MODEL?.trim() || "speech-02-hd";
  const voice = process.env.MINIMAX_TTS_VOICE_ID?.trim() || pickVoiceFromList(input.speaker, MINIMAX_VOICES, "Wise_Woman");
  const response = await fetch(`${base}/v1/t2a_v2`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      text: input.text.slice(0, 2000),
      stream: false,
      voice_setting: { voice_id: voice, speed: 1, vol: 1, pitch: 0 },
      audio_setting: { sample_rate: 32000, bitrate: 128000, format: "mp3", channel: 1 },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = await response.text();
  let parsed: unknown = null;
  try { parsed = body ? JSON.parse(body) : null; } catch { parsed = null; }
  if (!response.ok) throw new Error(`MiniMax TTS failed (HTTP ${response.status}): ${body.slice(0, 300)}`);
  const baseResp = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>).base_resp as Record<string, unknown> | undefined : undefined;
  const statusCode = baseResp?.status_code;
  if (statusCode !== undefined && Number(statusCode) !== 0) {
    throw new Error(`MiniMax TTS failed: ${String(baseResp?.status_msg ?? statusCode)} (${String(statusCode)})`);
  }
  const bytes = decodeAudioPayload(parsed);
  if (!bytes || bytes.length === 0) throw new Error("MiniMax TTS returned no audio data.");
  await writeFile(input.outputPath, bytes);
  return { provider: "MINIMAX", model, voice, path: input.outputPath };
}

async function synthesizeWithOpenRouter(input: { text: string; speaker?: string; outputPath: string }): Promise<AiFilmVoiceSynthesisResult> {
  if (!isOpenRouterConfigured()) throw new Error("OpenRouter TTS is not configured (no OPENROUTER_API_KEY).");
  const voice = process.env.OPENROUTER_TTS_VOICE?.trim()
    || pickVoiceFromList(input.speaker, ["Kore", "Puck", "Charon", "Fenrir", "Aoede", "Leda"], "Kore");
  const speech = await generateOpenRouterSpeech({ text: input.text.slice(0, 2000), voice });
  await writeFile(input.outputPath, speech.bytes);
  return { provider: "OPENROUTER", model: speech.model, voice, path: input.outputPath };
}

/**
 * Generate one spoken dialogue line. Tries MiniMax TTS first, then OpenRouter
 * speech, so a configured key on either service gives the episode a voice.
 */
export async function synthesizeAiFilmVoiceLine(input: {
  text: string;
  speaker?: string;
  outputPath: string;
}): Promise<AiFilmVoiceSynthesisResult> {
  const errors: string[] = [];
  for (const provider of [synthesizeWithMinimax, synthesizeWithOpenRouter]) {
    try {
      return await provider(input);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(`No speech provider could generate the dialogue voice. ${errors.join(" | ")}`.slice(0, 2000));
}
