import { snapTransitionToFrame, type VideoEditPlan, type VideoEditTransition } from "@/lib/video-edit-plan";

export const VIDEO_STYLE_PRESETS = [
  { id: "documentary", label: "Documentary", description: "Natural color, direct cuts, unobtrusive captions." },
  { id: "warm_event", label: "Warm event", description: "Warm color, gentle dissolves, clear lower captions." },
  { id: "social_energy", label: "Social energy", description: "Vertical framing, crisp movement, readable mobile captions." },
  { id: "luxury_editorial", label: "Luxury editorial", description: "Warm restrained look, slower dissolves, refined serif captions." },
] as const;

export type VideoStylePresetId = typeof VIDEO_STYLE_PRESETS[number]["id"];

const PRESET_SETTINGS: Record<VideoStylePresetId, Pick<VideoEditPlan,
  "style" | "transition" | "transitionDurationSeconds" | "captionStyle" | "normalizeLoudness" | "aspectRatio"
>> = {
  documentary: {
    style: "natural", transition: "cut", transitionDurationSeconds: 0.3, aspectRatio: "16:9",
    captionStyle: { position: "bottom", fontFamily: "sans", fontSizeRatio: 0.045, fontWeight: 600, color: "#ffffff", outlineColor: "#000000", outlineWidth: 2, shadow: true },
    normalizeLoudness: true,
  },
  warm_event: {
    style: "warm", transition: "dissolve", transitionDurationSeconds: 0.45, aspectRatio: "16:9",
    captionStyle: { position: "bottom", fontFamily: "sans", fontSizeRatio: 0.05, fontWeight: 700, color: "#fff8e8", outlineColor: "#24180f", outlineWidth: 2, backgroundColor: "#24180f", backgroundOpacity: 0.38, shadow: true },
    normalizeLoudness: true,
  },
  social_energy: {
    style: "cinematic", transition: "smoothleft", transitionDurationSeconds: 0.25, aspectRatio: "9:16",
    captionStyle: { position: "bottom", fontFamily: "sans", fontSizeRatio: 0.065, fontWeight: 900, color: "#ffffff", outlineColor: "#000000", outlineWidth: 3, shadow: true },
    normalizeLoudness: true,
  },
  luxury_editorial: {
    style: "warm", transition: "dissolve", transitionDurationSeconds: 0.75, aspectRatio: "16:9",
    captionStyle: { position: "bottom", fontFamily: "serif", fontSizeRatio: 0.048, fontWeight: 600, color: "#fffaf1", outlineColor: "#211b15", outlineWidth: 1, shadow: true },
    normalizeLoudness: true,
  },
};

export function applyVideoStylePreset(plan: VideoEditPlan, presetId: VideoStylePresetId): VideoEditPlan {
  const settings = PRESET_SETTINGS[presetId];
  const transition = settings.transition as VideoEditTransition;
  return {
    ...plan,
    ...settings,
    transition,
    transitionDurationSeconds: snapTransitionToFrame(settings.transitionDurationSeconds, plan.frameRate),
    // Preserve the editor's current composition; a preset only changes its overall treatment.
    ...(plan.audio === "mute" ? { normalizeLoudness: false } : {}),
  };
}
