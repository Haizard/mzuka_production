import { describe, expect, it } from "vitest";
import { buildSocialCaptionCues, normalizeSocialBrandColor } from "@/lib/social-video-workflow";

describe("social campaign delivery helpers", () => {
  it("splits narration into readable, sequential caption cues inside the output duration", () => {
    const cues = buildSocialCaptionCues("A brighter cup of coffee for every morning. Make the day yours with our new blend.", 20);
    expect(cues.length).toBeGreaterThan(1);
    expect(cues[0]?.startSeconds).toBe(0);
    expect(cues.at(-1)?.endSeconds).toBe(20);
    expect(cues.every((cue) => cue.endSeconds > cue.startSeconds && cue.text.length <= 42)).toBe(true);
    expect(cues.slice(1).every((cue, index) => cue.startSeconds >= cues[index]!.endSeconds)).toBe(true);
  });

  it("handles empty narration and invalid durations", () => {
    expect(buildSocialCaptionCues("", 15)).toEqual([]);
    expect(buildSocialCaptionCues("Hello world", 0)).toEqual([]);
  });

  it("accepts valid brand hex colors and repairs invalid values", () => {
    expect(normalizeSocialBrandColor("#edc75a")).toBe("#edc75a");
    expect(normalizeSocialBrandColor("gold")).toBe("#FFFFFF");
  });
});
