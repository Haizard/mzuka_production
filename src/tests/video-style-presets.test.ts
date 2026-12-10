import { describe, expect, it } from "vitest";
import { applyVideoStylePreset, VIDEO_STYLE_PRESETS } from "@/lib/video-style-presets";
import { validateVideoEditPlan } from "@/lib/video-edit-plan";

const plan = validateVideoEditPlan({
  title: "Preview", aspectRatio: "16:9", style: "natural", audio: "original",
  segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 4 }], videoLayers: [], overlays: [], markers: [],
}, [4], { hasMusicTrack: false });

describe("video style presets", () => {
  it("provides four distinct production treatments", () => {
    expect(VIDEO_STYLE_PRESETS).toHaveLength(4);
    expect(applyVideoStylePreset(plan, "social_energy").aspectRatio).toBe("9:16");
    expect(applyVideoStylePreset(plan, "luxury_editorial").captionStyle?.fontFamily).toBe("serif");
  });

  it("preserves timeline content and keeps the result schema-valid", () => {
    const styled = applyVideoStylePreset(plan, "warm_event");
    expect(styled.segments).toEqual(plan.segments);
    expect(styled.transition).toBe("dissolve");
    expect(styled.captionStyle?.backgroundOpacity).toBe(0.38);
    expect(validateVideoEditPlan(styled, [4], { hasMusicTrack: false })).toEqual(styled);
  });
});
