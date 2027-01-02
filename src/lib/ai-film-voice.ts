import { writeFile } from "node:fs/promises";
import { generateOpenRouterSpeech, isOpenRouterConfigured } from "@/lib/openrouter";
import { getMinimaxApiKey } from "@/lib/minimax-credentials";
import { getMinimaxVideoBaseUrl } from "@/lib/ai-film-providers";

export type AiFilmDialogueLine = {
  speaker?: string;
  text: string;
};

export type AiFilmVoiceSynthesisResult = {
  provider: "MINIMAX" | "OPENROUTER" | "GOOGLE";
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

function matchCharacterName(rawName: string, names: Map<string, string>): string | undefined {
  const key = rawName.trim().replace(/\s+/g, " ").toLowerCase();
  if (!key) return undefined;
  const direct = names.get(key);
  if (direct) return direct;
  for (const [nameKey, original] of names) {
    if (nameKey.split(/\s+/)[0] === key) return original;
    if (nameKey.startsWith(`${key} `) || key.startsWith(`${nameKey} `)) return original;
  }
  return undefined;
}

/**
 * Pull spoken lines out of a screenplay block. Accepts "Name: line" inline
 * format and standard screenplay format (speaker name on its own line,
 * optional parenthetical, then one or more dialogue lines). Speaker names
 * are matched against story characters, or accepted when they are ALL CAPS.
 */
export function extractScreenplayDialogueLines(screenplay: string | null | undefined, characterNames: string[]): AiFilmDialogueLine[] {
  const raw = (screenplay ?? "").trim();
  if (!raw) return [];
  const names = new Map(characterNames.map((name) => [name.trim().toLowerCase(), name.trim()]));
  const lines: AiFilmDialogueLine[] = [];
  const rows = raw.split(/\r?\n/).map((part) => part.trim().replace(/^[*_#>-]+/, "").replace(/[*_]+/g, "").trim());
  const isAllCapsName = (value: string) => /^[A-Z][A-Z0-9 .'\-]{0,40}$/.test(value) && !/^\s*(INT|EXT|INT\/EXT|SCENE|CUT|FADE)\b/.test(value) && value.split(/\s+/).length <= 4;
  const cleanSpoken = (value: string) => value.trim().replace(/^["“'](.*)["”']$/, "$1").trim();
  const speakerFromRow = (row: string): string | undefined => {
    const withoutDirection = row.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    const known = matchCharacterName(withoutDirection, names);
    if (known) return known;
    const caps = row.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    return isAllCapsName(caps) ? caps : undefined;
  };
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (!row) continue;
    const inline = row.match(/^([A-Za-z][A-Za-z0-9 .'\-]{0,48}?)\s*(?:\([^)]*\))?\s*:\s*(.+)$/);
    if (inline) {
      const label = inline[1]!.trim();
      const speaker = matchCharacterName(label, names) ?? (isAllCapsName(label) ? label : undefined);
      if (!speaker) continue;
      const spoken = cleanSpoken(inline[2]!);
      if (spoken.length < 2) continue;
      lines.push({ speaker, text: spoken });
      continue;
    }
    // Standard format: a speaker line alone, then parentheticals and dialogue
    // lines until a blank line or the next speaker heading.
    const standalone = row.match(/^([A-Za-z][A-Za-z0-9 .'\-]{0,40})(?:\s*\([^)]*\))?$/);
    if (!standalone) continue;
    const speaker = speakerFromRow(row);
    if (!speaker) continue;
    const collected: string[] = [];
    let cursor = index + 1;
    for (; cursor < rows.length; cursor += 1) {
      const next = rows[cursor]!;
      if (!next) break;
      if (/^\([^)]*\)$/.test(next)) continue;
      if (speakerFromRow(next) && next.split(/\s+/).length <= 4) break;
      collected.push(next);
    }
    const spoken = cleanSpoken(collected.join(" "));
    if (spoken.length >= 2) lines.push({ speaker, text: spoken });
    index = cursor - 1;
  }
  return lines;
}

function assignDialogueLinesToShots(input: {
  lines: AiFilmDialogueLine[];
  shots: Array<{ id: string; dialogue: string | null; characterIds?: unknown }>;
  characterIdByName: Map<string, string>;
  target: Map<string, string>;
}) {
  const { lines, shots, characterIdByName, target } = input;
  const usedShots = new Set<string>();
  for (const line of lines) {
    const speakerId = line.speaker ? characterIdByName.get(line.speaker.trim().toLowerCase()) : undefined;
    const hasCharacter = (candidate: { characterIds?: unknown }) => Array.isArray(candidate.characterIds) && candidate.characterIds.includes(speakerId);
    const shot = shots.find((candidate) => !usedShots.has(candidate.id) && !(candidate.dialogue ?? "").trim() && (speakerId ? hasCharacter(candidate) : true))
      ?? shots.find((candidate) => !usedShots.has(candidate.id) && !(candidate.dialogue ?? "").trim());
    if (!shot) break;
    usedShots.add(shot.id);
    target.set(shot.id, `${line.speaker ?? ""}: ${line.text}`.replace(/^: /, ""));
  }
}

/**
 * Map shot id to speakable dialogue. Uses the shot's own dialogue text; when
 * that is empty, assigns the scene screenplay lines in order to shots that
 * feature the speaking character.
 */
export function resolveAiFilmShotDialogueMap(input: {
  scenes: Array<{ screenplay: string | null; shots: Array<{ id: string; dialogue: string | null; characterIds?: unknown }> }>;
  characters: Array<{ id: string; name: string }>;
  episodeScreenplay?: string | null;
}): Map<string, string> {
  const result = new Map<string, string>();
  const names = input.characters.map((character) => character.name);
  const characterIdByName = new Map(input.characters.map((character) => [character.name.trim().toLowerCase(), character.id]));
  let foundLines = false;
  for (const scene of input.scenes) {
    for (const shot of scene.shots) {
      const own = (shot.dialogue ?? "").trim();
      if (own) result.set(shot.id, own);
    }
    const lines = extractScreenplayDialogueLines(scene.screenplay, names);
    if (!lines.length || !scene.shots.length) continue;
    foundLines = true;
    assignDialogueLinesToShots({ lines, shots: scene.shots, characterIdByName, target: result });
  }
  // Last resort: when no scene screenplay has dialogue lines, use the
  // episode-level screenplay and spread its lines over all empty shots.
  if (!foundLines && input.episodeScreenplay) {
    const episodeLines = extractScreenplayDialogueLines(input.episodeScreenplay, names);
    const allShots = input.scenes.flatMap((scene) => scene.shots);
    if (episodeLines.length && allShots.length) {
      assignDialogueLinesToShots({ lines: episodeLines, shots: allShots, characterIdByName, target: result });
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
 * Free fallback: Google Translate text-to-speech. Needs no API key, so an
 * episode still gets a voice when the paid providers are not available.
 * Long lines are split into chunks and the MP3 parts are joined.
 */
async function synthesizeWithGoogleTranslate(input: { text: string; speaker?: string; outputPath: string }): Promise<AiFilmVoiceSynthesisResult> {
  const clean = input.text.replace(/\s+/g, " ").trim();
  if (!clean) throw new Error("Google Translate TTS needs text.");
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > 180) {
    let cut = rest.lastIndexOf(" ", 180);
    if (cut < 60) cut = 180;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  const parts: Buffer[] = [];
  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=en&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "audio/mpeg" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Google Translate TTS failed (HTTP ${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length) throw new Error("Google Translate TTS returned no audio data.");
    parts.push(bytes);
  }
  await writeFile(input.outputPath, Buffer.concat(parts));
  return { provider: "GOOGLE", model: "translate_tts", voice: "en", path: input.outputPath };
}

/**
 * Generate one spoken dialogue line. Tries MiniMax TTS first, then OpenRouter
 * speech, then the free Google Translate voice, so the episode gets a voice
 * even when no paid speech key is configured.
 */
export async function synthesizeAiFilmVoiceLine(input: {
  text: string;
  speaker?: string;
  outputPath: string;
}): Promise<AiFilmVoiceSynthesisResult> {
  const errors: string[] = [];
  for (const provider of [synthesizeWithMinimax, synthesizeWithOpenRouter, synthesizeWithGoogleTranslate]) {
    try {
      return await provider(input);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(`No speech provider could generate the dialogue voice. ${errors.join(" | ")}`.slice(0, 2000));
}
