export const VIDEO_STORY_DELIVERABLES = [
  {
    id: "vertical_teaser",
    label: "Vertical teaser",
    durationSeconds: 30,
    aspectRatio: "9:16" as const,
    look: "energetic social",
    brief: "Make a 30-second vertical teaser for mobile social. Open on the strongest emotional image, keep cuts purposeful and brisk, favor faces and movement, and finish on a memorable moment.",
  },
  {
    id: "cinematic_highlight",
    label: "Cinematic highlight",
    durationSeconds: 60,
    aspectRatio: "16:9" as const,
    look: "cinematic documentary",
    brief: "Make a 60-second widescreen highlight. Build a clear beginning, middle, and ending from the real events in the footage. Mix establishing images, reactions, close details, and natural pacing; keep the grade restrained and consistent.",
  },
  {
    id: "story_cutdown",
    label: "Story cutdown",
    durationSeconds: 15,
    aspectRatio: "9:16" as const,
    look: "warm editorial",
    brief: "Make a 15-second vertical story cutdown. Start immediately, use only the strongest moments, keep titles and faces within mobile safe areas, and make the last image feel like a deliberate ending.",
  },
] as const;

export function buildVideoStoryDeliverablePrompt(deliverableId: string, creativeDirection = "") {
  const deliverable = VIDEO_STORY_DELIVERABLES.find((item) => item.id === deliverableId);
  if (!deliverable) throw new Error("Unknown story deliverable.");
  const direction = creativeDirection.trim();
  return `${deliverable.brief}${direction ? ` Additional creative direction: ${direction}` : ""}`.slice(0, 2000);
}
