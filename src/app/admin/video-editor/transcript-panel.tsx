"use client";

import { useMemo, useState } from "react";
import { findSilenceCandidates, isFillerWord, removeRangesFromPlan } from "@/lib/video-text-editing";
import type { VideoEditPlan } from "@/lib/video-edit-plan";
import type { VideoTranscript } from "@/lib/video-transcript";

interface TranscriptPanelProps {
  transcript: VideoTranscript | null;
  plan: VideoEditPlan | null;
  onPlanChange: (plan: VideoEditPlan) => void;
  onSeek?: (seconds: number) => void;
}

export function TranscriptPanel({ transcript, plan, onPlanChange, onSeek }: TranscriptPanelProps) {
  const [notice, setNotice] = useState<string | null>(null);

  const fillerRanges = useMemo(() => {
    if (!transcript) return [];
    const ranges: Array<{ clipNumber: number; startSeconds: number; endSeconds: number }> = [];
    for (const clip of transcript.clips) {
      for (const word of clip.words) {
        if (isFillerWord(word.text, clip.language)) {
          ranges.push({ clipNumber: clip.clipNumber, startSeconds: word.startSeconds, endSeconds: word.endSeconds });
        }
      }
    }
    return ranges;
  }, [transcript]);

  const silenceRanges = useMemo(() => {
    if (!transcript) return [];
    const ranges: Array<{ clipNumber: number; startSeconds: number; endSeconds: number }> = [];
    for (const clip of transcript.clips) {
      for (const gap of findSilenceCandidates(clip.words)) {
        ranges.push({ clipNumber: clip.clipNumber, startSeconds: gap.startSeconds, endSeconds: gap.endSeconds });
      }
    }
    return ranges;
  }, [transcript]);

  const applyRanges = (ranges: typeof fillerRanges, label: string) => {
    if (!plan || ranges.length === 0) {
      setNotice(ranges.length === 0 ? `No ${label} found.` : "No plan loaded.");
      return;
    }
    const { plan: nextPlan } = removeRangesFromPlan(plan, ranges);
    onPlanChange(nextPlan);
    setNotice(`Removed ${ranges.length} ${label}.`);
  };

  if (!transcript) {
    return (
      <section className="rounded-lg border border-zinc-700 bg-zinc-900/60 p-4" aria-label="Transcript">
        <h3 className="text-sm font-medium text-white">Transcript</h3>
        <p className="mt-2 text-xs text-zinc-500">No transcript for this job. Enable Whisper transcription when creating the edit.</p>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-lg border border-zinc-700 bg-zinc-900/60 p-4" aria-label="Transcript">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-white">Transcript</h3>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => applyRanges(fillerRanges, "filler words")}
            disabled={!plan || fillerRanges.length === 0}
            className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
          >
            Remove fillers ({fillerRanges.length})
          </button>
          <button
            type="button"
            onClick={() => applyRanges(silenceRanges, "silences")}
            disabled={!plan || silenceRanges.length === 0}
            className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
          >
            Remove silences ({silenceRanges.length})
          </button>
        </div>
      </div>
      {notice && <p className="text-xs text-emerald-300">{notice}</p>}
      <div className="max-h-64 space-y-3 overflow-auto text-xs">
        {transcript.clips.map((clip) => (
          <div key={clip.clipNumber}>
            <p className="mb-1 font-medium text-zinc-300">
              Clip {clip.clipNumber} · {clip.language}
            </p>
            <p className="leading-5 text-zinc-200">
              {clip.words.map((word, index) => (
                <button
                  key={`${clip.clipNumber}-${index}`}
                  type="button"
                  onClick={() => onSeek?.(word.startSeconds)}
                  className={`mr-1 inline rounded px-0.5 hover:bg-zinc-700 ${isFillerWord(word.text, clip.language) ? "text-amber-300" : "text-zinc-200"}`}
                  title={`${word.startSeconds.toFixed(2)}s - ${word.endSeconds.toFixed(2)}s`}
                >
                  {word.text}
                </button>
              ))}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
