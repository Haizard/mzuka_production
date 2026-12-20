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
