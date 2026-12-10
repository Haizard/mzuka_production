import { z } from "zod";

export const VideoVisualAnalysisSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
  audioSummary: z.string().trim().max(2000).optional(),
  clips: z.array(z.object({
    clipNumber: z.number().int().min(1).max(5),
    summary: z.string().trim().min(1).max(800),
    highlights: z.array(z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      description: z.string().trim().min(1).max(400),
    }).strict()).max(12),
    shots: z.array(z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      shotType: z.string().trim().min(1).max(80),
      cameraMovement: z.string().trim().min(1).max(100),
      subjectDescription: z.string().trim().min(1).max(240),
      confidence: z.number().finite().min(0).max(1),
    }).strict().refine((shot) => shot.endSeconds > shot.startSeconds, "Shot end must follow its start.")).max(100).optional(),
    dialogue: z.array(z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      text: z.string().trim().min(1).max(500),
      speaker: z.string().trim().min(1).max(80).optional(),
    }).strict()).max(100).optional(),
    audioHighlights: z.array(z.object({
      startSeconds: z.number().finite().min(0),
      endSeconds: z.number().finite().positive(),
      kind: z.enum(["MUSIC", "BEAT", "SOUND", "SILENCE"]),
      description: z.string().trim().min(1).max(300),
    }).strict()).max(40).optional(),
  }).strict()).min(1).max(5),
}).strict();

export type VideoVisualAnalysis = z.infer<typeof VideoVisualAnalysisSchema>;

export function validateVideoVisualAnalysis(input: unknown, durations: number[]) {
  const analysis = VideoVisualAnalysisSchema.parse(input);
  const seenClips = new Set<number>();

  for (const clip of analysis.clips) {
    const duration = durations[clip.clipNumber - 1];
    if (duration === undefined || seenClips.has(clip.clipNumber)) {
      throw new Error("The video analysis references an unavailable or duplicate source clip.");
    }
    seenClips.add(clip.clipNumber);
    for (const highlight of clip.highlights) {
      if (highlight.endSeconds <= highlight.startSeconds || highlight.endSeconds > duration) {
        throw new Error(`The video analysis returned invalid timestamps for clip ${clip.clipNumber}.`);
      }
    }
    for (const shot of clip.shots ?? []) {
      if (shot.endSeconds <= shot.startSeconds || shot.endSeconds > duration) {
        throw new Error(`The video analysis returned invalid shot timestamps for clip ${clip.clipNumber}.`);
      }
    }
    for (const cue of clip.dialogue ?? []) {
      if (cue.endSeconds <= cue.startSeconds || cue.endSeconds > duration) {
        throw new Error(`The transcript returned invalid timestamps for clip ${clip.clipNumber}.`);
      }
    }
    for (const cue of clip.audioHighlights ?? []) {
      if (cue.endSeconds <= cue.startSeconds || cue.endSeconds > duration) {
        throw new Error(`The audio analysis returned invalid timestamps for clip ${clip.clipNumber}.`);
      }
    }
  }
  return analysis;
}
