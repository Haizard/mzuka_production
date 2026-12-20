import type { VideoEditPlan } from "@/lib/video-edit-plan";

export type TextEditRange = {
  clipNumber: number;
  startSeconds: number;
  endSeconds: number;
};

export type TextEditShift = {
  clipNumber: number;
  removedStartSeconds: number;
  removedEndSeconds: number;
  deltaSeconds: number;
};

export function removeRangesFromPlan(
  plan: VideoEditPlan,
  ranges: TextEditRange[],
  minimumSeconds = 0.5
): { plan: VideoEditPlan; shifts: TextEditShift[] } {
  const shifts: TextEditShift[] = [];
  const nextSegments: VideoEditPlan["segments"] = [];

  for (const segment of plan.segments) {
    let pieces = [segment];
    const relevant = ranges.filter((r) => r.clipNumber === segment.clipNumber);
    for (const range of relevant) {
      const updated: VideoEditPlan["segments"] = [];
      for (const piece of pieces) {
        if (range.endSeconds <= piece.startSeconds || range.startSeconds >= piece.endSeconds) {
          updated.push(piece);
          continue;
        }
        const cutStart = Math.max(piece.startSeconds, range.startSeconds);
        const cutEnd = Math.min(piece.endSeconds, range.endSeconds);
        const leftEnd = Math.min(piece.endSeconds, cutStart);
        const rightStart = Math.max(piece.startSeconds, cutEnd);
        if (leftEnd - piece.startSeconds >= minimumSeconds) {
          updated.push({ ...piece, endSeconds: leftEnd, hardCutAfter: false });
        }
        if (piece.endSeconds - rightStart >= minimumSeconds) {
          updated.push({ ...piece, startSeconds: rightStart });
        }
        shifts.push({
          clipNumber: segment.clipNumber,
          removedStartSeconds: cutStart,
          removedEndSeconds: cutEnd,
          deltaSeconds: cutEnd - cutStart,
        });
      }
      pieces = updated;
    }
    nextSegments.push(...pieces);
  }

  if (!nextSegments.length || nextSegments.length > 24) {
    return { plan, shifts: [] };
  }
  return { plan: { ...plan, segments: nextSegments }, shifts };
}

export const FILLER_WORDS_BY_LANGUAGE: Record<string, string[]> = {
  en: ["um", "uh", "erm", "er", "like", "youknow", "sortof", "kindof"],
  es: ["eh", "este", "pues", "o sea"],
  fr: ["euh", "ben", "du coup"],
};

export function getFillerWords(language: string): Set<string> {
  const key = language.toLowerCase().slice(0, 2);
  const words = FILLER_WORDS_BY_LANGUAGE[key] ?? [];
  return new Set(words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")));
}

export function isFillerWord(word: string, language: string): boolean {
  const normalized = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return getFillerWords(language).has(normalized);
}

export function intersectSilenceRanges(
  transcriptGaps: Array<{ startSeconds: number; endSeconds: number }>,
  silenceRanges: Array<{ startSeconds: number; endSeconds: number }>
): Array<{ startSeconds: number; endSeconds: number }> {
  const result: Array<{ startSeconds: number; endSeconds: number }> = [];
  for (const gap of transcriptGaps) {
    for (const silence of silenceRanges) {
      const start = Math.max(gap.startSeconds, silence.startSeconds);
      const end = Math.min(gap.endSeconds, silence.endSeconds);
      if (end - start >= 0.1) result.push({ startSeconds: start, endSeconds: end });
    }
  }
  return result;
}

export function findSilenceCandidates(
  words: Array<{ startSeconds: number; endSeconds: number }>,
  minGapSeconds = 0.7
): Array<{ startSeconds: number; endSeconds: number }> {
  const out: Array<{ startSeconds: number; endSeconds: number }> = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    const gap = words[i + 1].startSeconds - words[i].endSeconds;
    if (gap >= minGapSeconds) {
      out.push({ startSeconds: words[i].endSeconds, endSeconds: words[i + 1].startSeconds });
    }
  }
  return out;
}
