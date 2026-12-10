import { z } from "zod";
import {
  getVideoEditDuration,
  getVideoSegmentStartSeconds,
  snapSecondsToFrame,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";

export const VIDEO_TRANSCRIPTION_MODELS = ["tiny", "base", "small"] as const;
export const VideoTranscriptionModelSchema = z.enum(VIDEO_TRANSCRIPTION_MODELS);
export type VideoTranscriptionModel = (typeof VIDEO_TRANSCRIPTION_MODELS)[number];

export const VideoTranscriptSchema = z.object({
  engine: z.literal("WHISPER"),
  model: VideoTranscriptionModelSchema,
  clips: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    language: z.string().trim().min(1).max(32),
    words: z.array(z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      text: z.string().trim().min(1).max(100),
      confidence: z.number().finite().min(0).max(1).optional(),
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
      const sequenceSeconds = timelineStart + (boundary.sourceSeconds - segment.startSeconds) / segment.speed;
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
        timelineStart: timelineStart + (word.startSeconds - segment.startSeconds) / segment.speed,
        timelineEnd: timelineStart + (word.endSeconds - segment.startSeconds) / segment.speed,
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
