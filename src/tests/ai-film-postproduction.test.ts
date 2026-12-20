import { describe, expect, it } from "vitest";
import {
  AiFilmSubtitleCuesSchema,
  buildAiFilmAudioFilter,
  buildAiFilmDeliveryManifest,
  buildAiFilmSrt,
  buildAiFilmVtt,
  buildScriptSubtitleDraft,
  formatSubtitleTime,
  groupAiFilmTranscriptWords,
  orderAndValidateAiFilmSubtitleCues,
} from "@/lib/ai-film-postproduction";

describe("AI Film episode post-production", () => {
  it("formats subtitle times and writes SRT and WebVTT cues", () => {
    const cues = [{ startSeconds: 1.25, endSeconds: 2.8, text: "We are ready.", speaker: "Maya" }];
    expect(formatSubtitleTime(3661.007, ",")).toBe("01:01:01,007");
    expect(buildAiFilmSrt(cues)).toContain("00:00:01,250 --> 00:00:02,800\nMaya: We are ready.");
    expect(buildAiFilmVtt(cues)).toContain("00:00:01.250 --> 00:00:02.800\n<v Maya>We are ready.");
  });

  it("groups transcript words into short, readable caption cues", () => {
    const cues = groupAiFilmTranscriptWords([
      { startSeconds: 0, endSeconds: 0.2, text: "We" },
      { startSeconds: 0.21, endSeconds: 0.45, text: "found" },
      { startSeconds: 0.46, endSeconds: 0.8, text: "it." },
      { startSeconds: 2, endSeconds: 2.2, text: "Finally!" },
    ]);
    expect(cues).toEqual([
      { startSeconds: 0, endSeconds: 0.8, text: "We found it." },
      { startSeconds: 2, endSeconds: 2.2, text: "Finally!" },
    ]);
  });

  it("builds script-timed dialogue drafts and validates cue bounds", () => {
    const cues = buildScriptSubtitleDraft([
      { durationSeconds: 5, dialogue: "[Maya] We should go." },
      { durationSeconds: 4, dialogue: null },
    ]);
    expect(cues[0]).toMatchObject({ startSeconds: 0.35, endSeconds: 4.65, text: "We should go." });
    expect(AiFilmSubtitleCuesSchema.safeParse(cues).success).toBe(true);
    expect(AiFilmSubtitleCuesSchema.safeParse([{ startSeconds: 2, endSeconds: 1, text: "Bad timing" }]).success).toBe(false);
  });

  it("rechecks subtitle order, overlap, and runtime before approval", () => {
    const unordered = [
      { startSeconds: 4, endSeconds: 5, text: "Second" },
      { startSeconds: 1, endSeconds: 2, text: "First" },
    ];
    expect(orderAndValidateAiFilmSubtitleCues(unordered, 6).valid).toBe(true);
    expect(orderAndValidateAiFilmSubtitleCues([
      { startSeconds: 1, endSeconds: 3, text: "One" },
      { startSeconds: 2.5, endSeconds: 4, text: "Two" },
    ], 6).noOverlap).toBe(false);
    expect(orderAndValidateAiFilmSubtitleCues([{ startSeconds: 5, endSeconds: 7, text: "Late" }], 6).withinDuration).toBe(false);
  });

  it("creates audio filters for delivery loudness and soundtrack mixing", () => {
    const filter = buildAiFilmAudioFilter({ targetLufs: -16, enhanceDialogue: true, hasMusic: true, musicVolume: 0.2 });
    expect(filter).toContain("amix=inputs=2");
    expect(filter).toContain("volume=0.200");
    expect(filter).toContain("loudnorm=I=-16:TP=-1.5");
    expect(filter).toContain("alimiter=");
  });

  it("describes the episode package and its required QC items", () => {
    const manifest = buildAiFilmDeliveryManifest({
      title: "Pilot", episodeNumber: 1, durationSeconds: 600, width: 3840, height: 2160,
      frameRate: 24, audioCodec: "AAC", subtitleLanguage: "en", subtitleCueCount: 80,
      loudnessTargetLufs: -16, videoFile: "pilot.mp4",
    });
    expect(manifest.video).toMatchObject({ container: "MP4", width: 3840, height: 2160 });
    expect(manifest.subtitles.formats).toContain("SRT");
    expect(manifest.qualityControl).toEqual({ videoStreamPresent: true, audioStreamPresent: true, subtitlesPresent: true });
  });
});
