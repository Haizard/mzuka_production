import { z } from "zod";

export const AiFilmSubtitleCueSchema = z.object({
  startSeconds: z.number().finite().min(0),
  endSeconds: z.number().finite().positive(),
  text: z.string().trim().min(1).max(160),
  speaker: z.string().trim().max(80).optional(),
}).strict().refine((cue) => cue.endSeconds > cue.startSeconds, "Subtitle end must be after its start.");

export const AiFilmSubtitleCuesSchema = z.array(AiFilmSubtitleCueSchema).min(1).max(6_000);
export type AiFilmSubtitleCue = z.infer<typeof AiFilmSubtitleCueSchema>;

export function orderAndValidateAiFilmSubtitleCues(cues: AiFilmSubtitleCue[], durationLimit: number) {
  const ordered = [...cues].sort((a, b) => a.startSeconds - b.startSeconds);
  const withinDuration = ordered.every((cue) => cue.endSeconds <= durationLimit + 0.05);
  const noOverlap = ordered.every((cue, index) => index === 0 || cue.startSeconds >= ordered[index - 1]!.endSeconds - 0.05);
  return { cues: ordered, withinDuration, noOverlap, valid: withinDuration && noOverlap };
}

export function formatSubtitleTime(seconds: number, decimal: "," | ".") {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const fraction = String(milliseconds % 1000).padStart(3, "0");
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")}${decimal}${fraction}`;
}

export function buildAiFilmSrt(cues: AiFilmSubtitleCue[]) {
  return cues.map((cue, index) => `${index + 1}\n${formatSubtitleTime(cue.startSeconds, ",")} --> ${formatSubtitleTime(cue.endSeconds, ",")}\n${cue.speaker ? `${cue.speaker}: ` : ""}${cue.text}\n`).join("\n");
}

export function buildAiFilmVtt(cues: AiFilmSubtitleCue[]) {
  return `WEBVTT\n\n${cues.map((cue) => `${formatSubtitleTime(cue.startSeconds, ".")} --> ${formatSubtitleTime(cue.endSeconds, ".")}\n${cue.speaker ? `<v ${cue.speaker}>` : ""}${cue.text}`).join("\n\n")}\n`;
}

export function groupAiFilmTranscriptWords(words: Array<{ startSeconds: number; endSeconds: number; text: string }>) {
  const cues: AiFilmSubtitleCue[] = [];
  let group: typeof words = [];
  const commit = () => {
    if (!group.length) return;
    const text = group.map((word) => word.text).join(" ").replace(/\s+([,.;:!?])/g, "$1").trim();
    if (text) cues.push({ startSeconds: group[0]!.startSeconds, endSeconds: group.at(-1)!.endSeconds, text });
    group = [];
  };
  for (const word of words) {
    const nextText = [...group.map((item) => item.text), word.text].join(" ");
    const nextDuration = word.endSeconds - (group[0]?.startSeconds ?? word.startSeconds);
    if (group.length && (nextText.length > 42 || nextDuration > 4.2 || word.startSeconds - group.at(-1)!.endSeconds > 0.7)) commit();
    group.push(word);
    if (/[.!?]["')\]]?$/.test(word.text)) commit();
  }
  commit();
  return cues;
}

export function buildScriptSubtitleDraft(shots: Array<{ durationSeconds: number; dialogue: string | null }>) {
  const cues: AiFilmSubtitleCue[] = [];
  let cursor = 0;
  for (const shot of shots) {
    const dialogue = shot.dialogue?.trim();
    if (dialogue) {
      const text = dialogue.replace(/^\[[^\]]+\]\s*/, "").trim();
      if (text) {
        const inset = Math.min(0.35, shot.durationSeconds * 0.1);
        cues.push({ startSeconds: cursor + inset, endSeconds: cursor + Math.max(inset + 0.4, shot.durationSeconds - inset), text: text.slice(0, 160) });
      }
    }
    cursor += shot.durationSeconds;
  }
  return cues;
}

export function buildAiFilmAudioFilter(options: { targetLufs: -16 | -23 | -24; enhanceDialogue: boolean; hasMusic: boolean; musicVolume?: number }) {
  const musicVolume = Math.max(0, Math.min(0.4, options.musicVolume ?? 0.18));
  const mix = options.hasMusic
    ? `[0:a]aresample=48000,volume=1.0[program];[1:a]aresample=48000,volume=${musicVolume.toFixed(3)}[music];[program][music]amix=inputs=2:duration=first:dropout_transition=3:normalize=0[mixed];[mixed]`
    : "[0:a]aresample=48000,";
  const cleanup = options.enhanceDialogue
    ? "highpass=f=70,afftdn=nf=-25,acompressor=threshold=-18dB:ratio=2.5:attack=20:release=180:makeup=2,"
    : "";
  return `${mix}${cleanup}loudnorm=I=${options.targetLufs}:TP=-1.5:LRA=11,alimiter=limit=0.89:level=false[aout]`;
}

/**
 * Mix the episode program audio, a generated dialogue voice track, and the
 * optional soundtrack. The voice side-chain ducks the music so speech stays
 * clear. Input order expected by FFmpeg: 0 = episode video, 1 = voice track
 * (when hasVoice), then the looped soundtrack (when hasMusic).
 */
export function buildAiFilmDialogueMixFilter(options: {
  targetLufs: -16 | -23 | -24;
  enhanceDialogue: boolean;
  hasProgramAudio: boolean;
  hasVoice: boolean;
  hasMusic: boolean;
  musicVolume?: number;
  durationSeconds: number;
}) {
  const musicVolume = Math.max(0, Math.min(0.4, options.musicVolume ?? 0.18));
  const duration = Math.max(0.1, options.durationSeconds);
  const parts: string[] = [];
  const mixInputs: string[] = [];
  if (options.hasProgramAudio) {
    parts.push("[0:a]aresample=48000[program]");
    mixInputs.push("[program]");
  } else {
    parts.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${duration.toFixed(3)}[program]`);
    mixInputs.push("[program]");
  }
  let voiceTag: string | undefined;
  if (options.hasVoice) {
    if (options.hasMusic) parts.push("[1:a]aresample=48000,apad,asplit=2[voice][vsd]");
    else parts.push("[1:a]aresample=48000,apad[voice]");
    voiceTag = "[voice]";
  }
  if (options.hasMusic) {
    const musicIndex = options.hasVoice ? 2 : 1;
    parts.push(`[${musicIndex}:a]aresample=48000,volume=${musicVolume.toFixed(3)}[music]`);
    if (voiceTag) parts.push("[music][vsd]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=350[musicduck]");
    mixInputs.push(voiceTag ? "[musicduck]" : "[music]");
  }
  if (voiceTag) {
    parts.push("[voice]volume=1.25,alimiter=limit=0.95:level=false[voiceup]");
    mixInputs.push("[voiceup]");
  }
  parts.push(`${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=3:normalize=0[mixed]`);
  const cleanup = options.enhanceDialogue
    ? "highpass=f=70,afftdn=nf=-25,acompressor=threshold=-18dB:ratio=2.5:attack=20:release=180:makeup=2,"
    : "";
  parts.push(`[mixed]${cleanup}loudnorm=I=${options.targetLufs}:TP=-1.5:LRA=11,alimiter=limit=0.89:level=false[aout]`);
  return parts.join(";");
}

function escapeSvg(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function wrapSvgText(value: string, maxChars: number, maxLines: number) {
  const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length >= maxLines - 1) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  const used = lines.join(" ").split(" ").filter(Boolean).length;
  if (used < words.length && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1]!.replace(/[. ]+$/, "").slice(0, Math.max(0, maxChars - 1))}…`;
  }
  return lines.length > 0 ? lines : (value.trim() ? [value.trim().slice(0, maxChars)] : []);
}

export function buildAiFilmIntroCardSvg(input: {
  studioName: string;
  projectTitle: string;
  episodeNumber: number;
  episodeTitle: string;
  introDescription?: string | null;
  width?: number;
  height?: number;
}) {
  const width = input.width ?? 1920;
  const height = input.height ?? 1080;
  const studioName = escapeSvg((input.studioName || "Mzuka Studios").slice(0, 80));
  const projectTitle = escapeSvg(input.projectTitle.slice(0, 90));
  const episodeLabel = escapeSvg(`Episode ${input.episodeNumber}: ${input.episodeTitle}`.slice(0, 110));
  const descriptionLines = wrapSvgText((input.introDescription || "").slice(0, 240), 52, 3).map(escapeSvg);
  const descStartY = 700;
  const descBlock = descriptionLines
    .map((line, index) => `<text x="${width / 2}" y="${descStartY + index * 54}" text-anchor="middle" font-family="Georgia, 'Times New Roman', DejaVu Serif, serif" font-size="38" fill="#D7D2C8" opacity="0.92">${line}</text>`)
    .join("\n    ");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050505"/>
      <stop offset="55%" stop-color="#101010"/>
      <stop offset="100%" stop-color="#1a1208"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#8a6a2f"/>
      <stop offset="50%" stop-color="#e3c77a"/>
      <stop offset="100%" stop-color="#8a6a2f"/>
    </linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="2" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <rect x="110" y="90" width="${width - 220}" height="${height - 180}" fill="none" stroke="url(#gold)" stroke-width="2" opacity="0.45"/>
  <text x="${width / 2}" y="250" text-anchor="middle" font-family="Georgia, 'Times New Roman', DejaVu Serif, serif" font-size="34" letter-spacing="12" fill="#D8C48A" opacity="0.9">${studioName.toUpperCase()}</text>
  <text x="${width / 2}" y="320" text-anchor="middle" font-family="Georgia, 'Times New Roman', DejaVu Serif, serif" font-size="24" letter-spacing="10" fill="#B9A46A" opacity="0.85">PRESENTS</text>
  <line x1="${width / 2 - 260}" y1="360" x2="${width / 2 + 260}" y2="360" stroke="url(#gold)" stroke-width="2" opacity="0.8"/>
  <text x="${width / 2}" y="470" text-anchor="middle" font-family="Georgia, 'Times New Roman', DejaVu Serif, serif" font-size="84" fill="#F5F0E6" filter="url(#glow)">${projectTitle}</text>
  <text x="${width / 2}" y="560" text-anchor="middle" font-family="Georgia, 'Times New Roman', DejaVu Serif, serif" font-size="42" fill="#E3C77A" opacity="0.96">${episodeLabel}</text>
  ${descBlock}
  <text x="${width / 2}" y="${height - 130}" text-anchor="middle" font-family="Georgia, 'Times New Roman', DejaVu Serif, serif" font-size="22" letter-spacing="6" fill="#9A8A63" opacity="0.75">A CINEMATIC AI PRODUCTION</text>
</svg>`;
}

export function buildAiFilmDeliveryManifest(input: {
  title: string;
  episodeNumber: number;
  durationSeconds: number;
  width: number;
  height: number;
  frameRate: number;
  audioCodec: string | null;
  subtitleLanguage: string;
  subtitleCueCount: number;
  loudnessTargetLufs: number;
  videoFile: string;
}) {
  return {
    schemaVersion: 1,
    title: input.title,
    episodeNumber: input.episodeNumber,
    deliveredAt: new Date().toISOString(),
    video: { file: input.videoFile, container: "MP4", videoCodec: "H.264", width: input.width, height: input.height, frameRate: input.frameRate, durationSeconds: input.durationSeconds },
    audio: { codec: input.audioCodec ?? "AAC", sampleRateHz: 48000, channels: 2, targetIntegratedLufs: input.loudnessTargetLufs, truePeakLimitDbtp: -1.5 },
    subtitles: { language: input.subtitleLanguage, cueCount: input.subtitleCueCount, formats: ["SRT", "WebVTT", "MP4 soft subtitle track"] },
    qualityControl: { videoStreamPresent: input.width > 0 && input.height > 0, audioStreamPresent: Boolean(input.audioCodec), subtitlesPresent: input.subtitleCueCount > 0 },
  };
}
