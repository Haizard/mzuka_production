import type { VideoEditPlan } from "@/lib/video-edit-plan";
import type { VideoTranscript } from "@/lib/video-transcript";

export type TranscriptEditMatch = {
  clipNumber: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
};

function normalizeToken(value: string) {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Finds exact consecutive transcript phrases without sending transcript text to a provider. */
export function findTranscriptPhraseMatches(transcript: VideoTranscript, phrase: string): TranscriptEditMatch[] {
  const wanted = phrase.trim().split(/\s+/).map(normalizeToken).filter(Boolean);
  if (!wanted.length) return [];
  const matches: TranscriptEditMatch[] = [];
  for (const clip of transcript.clips) {
    const tokens = clip.words.map((word) => normalizeToken(word.text));
    for (let index = 0; index <= tokens.length - wanted.length; index += 1) {
      if (!wanted.every((token, offset) => tokens[index + offset] === token)) continue;
      const first = clip.words[index];
      const last = clip.words[index + wanted.length - 1];
      if (!first || !last) continue;
      matches.push({ clipNumber: clip.clipNumber, startSeconds: first.startSeconds, endSeconds: last.endSeconds, text: clip.words.slice(index, index + wanted.length).map((word) => word.text).join(" ") });
      index += wanted.length - 1;
    }
  }
  return matches;
}

/**
 * Removes matched transcript phrases from the primary edit sequence. The worker
 * still validates the returned plan against measured source durations before it
 * can render, so this helper never creates an arbitrary FFmpeg instruction.
 */
export function removeTranscriptMatchesFromPlan(plan: VideoEditPlan, matches: TranscriptEditMatch[], minimumSeconds = 0.5): VideoEditPlan {
  if (!matches.length) return plan;
  const nextSegments: VideoEditPlan["segments"] = [];
  for (const segment of plan.segments) {
    let pieces = [segment];
    for (const match of matches.filter((item) => item.clipNumber === segment.clipNumber)) {
      const updated: VideoEditPlan["segments"] = [];
      for (const piece of pieces) {
        if (match.endSeconds <= piece.startSeconds || match.startSeconds >= piece.endSeconds) {
          updated.push(piece);
          continue;
        }
        const cutStart = Math.max(piece.startSeconds, match.startSeconds);
        const cutEnd = Math.min(piece.endSeconds, match.endSeconds);
        const leftEnd = Math.min(piece.endSeconds, cutStart);
        const rightStart = Math.max(piece.startSeconds, cutEnd);
        if (leftEnd - piece.startSeconds >= minimumSeconds) updated.push({ ...piece, endSeconds: leftEnd, hardCutAfter: false });
        if (piece.endSeconds - rightStart >= minimumSeconds) updated.push({ ...piece, startSeconds: rightStart });
      }
      pieces = updated;
    }
    nextSegments.push(...pieces);
  }
  if (!nextSegments.length || nextSegments.length > 12) return plan;
  return { ...plan, segments: nextSegments };
}

export type ShortFormRepurposeRequest = {
  name: "REEL" | "SHORT" | "STORY";
  aspectRatio: "9:16";
  prompt: string;
};

export function buildShortFormRepurposeRequests(title?: string): ShortFormRepurposeRequest[] {
  const label = title?.trim() || "the source edit";
  return [
    { name: "REEL", aspectRatio: "9:16", prompt: `Repurpose ${label} into a 30-second vertical Reel. Hook immediately, keep the strongest spoken or visual moments, remove silence, preserve complete words, and add readable captions.` },
    { name: "SHORT", aspectRatio: "9:16", prompt: `Repurpose ${label} into a 45-second vertical Short. Build a clear beginning, middle, and payoff, use the strongest moments, remove dead air, and keep captions inside the safe area.` },
    { name: "STORY", aspectRatio: "9:16", prompt: `Repurpose ${label} into a 15-second vertical Story teaser. Use one compelling hook, one supporting moment, a clean ending, and concise captions safe for mobile viewing.` },
  ];
}

export function buildAudioCleanupPlan(options: { denoise?: boolean; voiceIsolation?: boolean; speakerDetection?: boolean }) {
  return {
    denoise: options.denoise !== false,
    voiceIsolation: options.voiceIsolation !== false,
    speakerDetection: options.speakerDetection !== false,
    filters: [
      ...(options.denoise === false ? [] : ["afftdn"]),
      ...(options.voiceIsolation === false ? [] : ["highpass=80", "lowpass=12000", "acompressor"]),
      "loudnorm=I=-16:TP=-1.5:LRA=11",
    ],
  };
}
