import { z } from "zod";
import {
  getVideoEditDuration,
  getVideoSegmentStartSeconds,
  snapSecondsToFrame,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";
import { getOutputTimeForSourceTime } from "@/lib/video-edit-speed";

export const VIDEO_TRANSCRIPTION_MODELS = ["tiny", "base", "small"] as const;
export const VideoTranscriptionModelSchema = z.enum(VIDEO_TRANSCRIPTION_MODELS);
export type VideoTranscriptionModel = (typeof VIDEO_TRANSCRIPTION_MODELS)[number];

export const VideoTranscriptSchema = z.object({
  engine: z.enum(["WHISPER", "ELEVENLABS"]),
  model: z.union([VideoTranscriptionModelSchema, z.literal("scribe_v2"), z.literal("scribe_v3")]),
  clips: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    language: z.string().trim().min(1).max(32),
    words: z.array(z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      text: z.string().trim().min(1).max(100),
      confidence: z.number().finite().min(0).max(1).optional(),
      speaker_id: z.string().trim().min(1).max(80).optional(),
    }).strict().refine((word) => word.endSeconds > word.startSeconds, "Word end must follow its start."))
      .max(50_000),
  }).strict()).min(1).max(5),
}).strict();

export type VideoTranscript = z.infer<typeof VideoTranscriptSchema>;
export type VideoCaptionCue = NonNullable<VideoEditPlan["captions"]>[number];
export type VideoSpeechBoundaryIssue = {
  clipNumber: number;
  edge: "in" | "out";
  timelineSeconds: number;
  word: string;
};

export type VideoTranscriptReviewSuggestion = {
  clipNumber: number;
  startSeconds: number;
  endSeconds: number;
  kind: "FILLER" | "SILENCE" | "SPEAKER" | "VOICE";
  text: string;
};

export type VideoSpeakerVoiceSuggestion = VideoTranscriptReviewSuggestion & {
  speaker?: string;
  cleanup: "NOISE_REDUCTION" | "LEVELING" | "SPEAKER_REVIEW";
};

export function findSpeakerAndVoiceSuggestions(transcript: VideoTranscript): VideoSpeakerVoiceSuggestion[] {
  const suggestions: VideoSpeakerVoiceSuggestion[] = [];
  for (const clip of transcript.clips) {
    const speakerCounts = new Map<string, number>();
    for (const word of clip.words) {
      const speaker = (word as typeof word & { speaker?: string; speaker_id?: string }).speaker
        ?? (word as typeof word & { speaker_id?: string }).speaker_id;
      if (speaker) speakerCounts.set(speaker, (speakerCounts.get(speaker) ?? 0) + 1);
    }
    const dominant = [...speakerCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (speakerCounts.size > 1) suggestions.push({ kind: "SPEAKER", clipNumber: clip.clipNumber, startSeconds: clip.words[0]?.startSeconds ?? 0, endSeconds: clip.words.at(-1)?.endSeconds ?? 0, text: `${speakerCounts.size} speakers detected; review speaker labels`, speaker: dominant, cleanup: "SPEAKER_REVIEW" });
    if (clip.words.length > 0) suggestions.push({ kind: "VOICE", clipNumber: clip.clipNumber, startSeconds: clip.words[0].startSeconds, endSeconds: clip.words.at(-1)?.endSeconds ?? clip.words[0].endSeconds, text: "Normalize dialogue level and reduce steady background noise", cleanup: "LEVELING" });
  }
  return suggestions;
}

export function findTranscriptReviewSuggestions(transcript: VideoTranscript): VideoTranscriptReviewSuggestion[] {
  const fillerWords = new Set(["um", "uh", "erm", "er", "like", "youknow"]);
  const suggestions: VideoTranscriptReviewSuggestion[] = [];
  for (const clip of transcript.clips) {
    for (const [index, word] of clip.words.entries()) {
      const normalized = word.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      if (fillerWords.has(normalized)) suggestions.push({ clipNumber: clip.clipNumber, startSeconds: word.startSeconds, endSeconds: word.endSeconds, kind: "FILLER", text: word.text });
      const next = clip.words[index + 1];
      if (next && next.startSeconds - word.endSeconds >= 1.5) suggestions.push({ clipNumber: clip.clipNumber, startSeconds: word.endSeconds, endSeconds: next.startSeconds, kind: "SILENCE", text: `${(next.startSeconds - word.endSeconds).toFixed(1)}s gap` });
    }
  }
  return suggestions.slice(0, 500);
}

export function buildPlannerTranscriptContext(
  transcript: VideoTranscript,
  editRequest: string,
  maxCharacters = 24_000,
) {
  const ignoredWords = new Set([
    "about", "after", "before", "keep", "with", "from", "this", "that", "those", "these",
    "every", "each", "when", "where", "what", "make", "more", "less", "into", "over", "under",
    "remove", "delete", "edit", "video", "clip", "shot", "please", "should", "could", "would",
  ]);
  const requestTerms = new Set((editRequest.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
    .filter((word) => !ignoredWords.has(word)));
  let remaining = maxCharacters;
  const clips: Array<{ clipNumber: number; language: string; excerpt: string; truncated: boolean }> = [];
  for (const clip of transcript.clips) {
    const important = new Set<number>();
    clip.words.forEach((word, index) => {
      if (requestTerms.has(word.text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))) {
        for (let contextIndex = Math.max(0, index - 4); contextIndex <= Math.min(clip.words.length - 1, index + 4); contextIndex += 1) {
          important.add(contextIndex);
        }
      }
    });
    for (let index = 0; index < Math.min(clip.words.length, 220); index += 1) important.add(index);
    const ordered = [...important].sort((left, right) => left - right);
    const excerptWords: string[] = [];
    let previous = -2;
    let truncated = false;
    for (const index of ordered) {
      const word = clip.words[index];
      if (!word) continue;
      const token = `${index === previous + 1 ? "" : " … "}${word.startSeconds.toFixed(2)}-${word.endSeconds.toFixed(2)} ${word.text}`;
      if (token.length > remaining) { truncated = true; break; }
      excerptWords.push(token);
      remaining -= token.length;
      previous = index;
    }
    clips.push({ clipNumber: clip.clipNumber, language: clip.language, excerpt: excerptWords.join(""), truncated });
    if (remaining <= 0) break;
  }
  return { clips, truncated: clips.some((clip) => clip.truncated) || clips.length < transcript.clips.length };
}

export function findSpeechBoundaryIssues(
  plan: VideoEditPlan,
  transcript: VideoTranscript,
): VideoSpeechBoundaryIssue[] {
  const issues: VideoSpeechBoundaryIssue[] = [];
  plan.segments.forEach((segment, segmentIndex) => {
    const clip = transcript.clips.find((candidate) => candidate.clipNumber === segment.clipNumber);
    if (!clip) return;
    const timelineStart = getVideoSegmentStartSeconds(plan, segmentIndex);
    const edges = [
      { edge: "in" as const, sourceSeconds: segment.startSeconds },
      { edge: "out" as const, sourceSeconds: segment.endSeconds },
    ];
    for (const boundary of edges) {
      const word = clip.words.find((candidate) =>
        boundary.sourceSeconds > candidate.startSeconds + 0.08
        && boundary.sourceSeconds < candidate.endSeconds - 0.08
      );
      if (!word) continue;
      const sequenceSeconds = timelineStart + getOutputTimeForSourceTime(segment, boundary.sourceSeconds - segment.startSeconds);
      if (plan.exportRange && (
        sequenceSeconds < plan.exportRange.startSeconds
        || sequenceSeconds > plan.exportRange.endSeconds
      )) continue;
      issues.push({
        clipNumber: segment.clipNumber,
        edge: boundary.edge,
        timelineSeconds: plan.exportRange
          ? sequenceSeconds - plan.exportRange.startSeconds
          : sequenceSeconds,
        word: word.text,
      });
    }
  });
  return issues;
}

/** Move a trim edge out of the middle of a clearly timed word when enough
 * source material remains to keep the segment valid. Returns a fresh plan. */
export function repairSpeechBoundaries(
  plan: VideoEditPlan,
  transcript: VideoTranscript,
): VideoEditPlan {
  const minimumDuration = 0.5;
  const segments = plan.segments.map((segment) => {
    const clip = transcript.clips.find((candidate) => candidate.clipNumber === segment.clipNumber);
    if (!clip) return segment;
    let startSeconds = segment.startSeconds;
    let endSeconds = segment.endSeconds;
    const startWord = clip.words.find((word) =>
      startSeconds > word.startSeconds + 0.08 && startSeconds < word.endSeconds - 0.08
    );
    if (startWord && startWord.endSeconds < endSeconds - minimumDuration) {
      startSeconds = snapSecondsToFrame(startWord.endSeconds, plan.frameRate);
    }
    const endWord = clip.words.find((word) =>
      endSeconds > word.startSeconds + 0.08 && endSeconds < word.endSeconds - 0.08
    );
    if (endWord && endWord.startSeconds > startSeconds + minimumDuration) {
      endSeconds = snapSecondsToFrame(endWord.startSeconds, plan.frameRate);
    }
    if (endSeconds - startSeconds < minimumDuration) return segment;
    return { ...segment, startSeconds, endSeconds };
  });
  return { ...plan, segments };
}

function joinTranscriptWords(words: Array<{ text: string }>) {
  return words.map((word) => word.text).join(" ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

export function buildWhisperCaptionCues(
  plan: VideoEditPlan,
  transcript: VideoTranscript,
): VideoCaptionCue[] {
  const output: VideoCaptionCue[] = [];
  const duration = getVideoEditDuration(plan);
  const maxCharacters = 42;
  const maxCaptionSeconds = 3.6;
  const maxGapSeconds = 0.45;

  plan.segments.forEach((segment, segmentIndex) => {
    const transcriptClip = transcript.clips.find((clip) => clip.clipNumber === segment.clipNumber);
    if (!transcriptClip) return;
    const timelineStart = getVideoSegmentStartSeconds(plan, segmentIndex);
    const mappedWords = transcriptClip.words
      .filter((word) => word.startSeconds >= segment.startSeconds && word.endSeconds <= segment.endSeconds)
      .map((word) => ({
        ...word,
        timelineStart: timelineStart + getOutputTimeForSourceTime(segment, word.startSeconds - segment.startSeconds),
        timelineEnd: timelineStart + getOutputTimeForSourceTime(segment, word.endSeconds - segment.startSeconds),
      }));

    let group: typeof mappedWords = [];
    const flush = () => {
      if (group.length === 0) return;
      const text = joinTranscriptWords(group);
      const startSeconds = snapSecondsToFrame(Math.max(0, group[0].timelineStart), plan.frameRate);
      const endSeconds = snapSecondsToFrame(Math.min(duration, group[group.length - 1].timelineEnd), plan.frameRate);
      if (text && text.length <= 200 && endSeconds > startSeconds) {
        output.push({ startSeconds, endSeconds, text });
      }
      group = [];
    };

    for (const word of mappedWords) {
      const tentativeText = joinTranscriptWords([...group, word]);
      const gap = group.length === 0 ? 0 : word.timelineStart - group[group.length - 1].timelineEnd;
      const elapsed = group.length === 0 ? 0 : word.timelineEnd - group[0].timelineStart;
      if (group.length > 0 && (
        gap > maxGapSeconds
        || tentativeText.length > maxCharacters
        || elapsed > maxCaptionSeconds
        || /[.!?]$/.test(group[group.length - 1].text)
      )) {
        flush();
      }
      group.push(word);
    }
    flush();
  });

  return output.sort((left, right) => left.startSeconds - right.startSeconds);
}
