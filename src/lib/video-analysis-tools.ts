type SearchableClip = {
  clipNumber: number;
  summary: string;
  highlights: Array<{ startSeconds: number; endSeconds: number; description: string }>;
  shots?: Array<{
    startSeconds: number;
    endSeconds: number;
    shotType: string;
    cameraMovement: string;
    subjectDescription: string;
    confidence: number;
  }>;
  dialogue?: Array<{ startSeconds: number; endSeconds: number; text: string; speaker?: string }>;
  audioHighlights?: Array<{ startSeconds: number; endSeconds: number; kind: string; description: string }>;
};

const RELATED_TERMS: Record<string, string[]> = {
  person: ["people", "human", "bride", "groom", "guest", "child", "man", "woman", "face"],
  wedding: ["bride", "groom", "ceremony", "ring", "vows", "bouquet", "reception", "dress"],
  emotion: ["smile", "laugh", "cry", "joy", "happy", "tear", "celebration", "embrace"],
  detail: ["close-up", "closeup", "macro", "hands", "ring", "flower", "object", "texture"],
  wide: ["establishing", "landscape", "panoramic", "location", "venue", "crowd"],
  movement: ["walking", "running", "dancing", "moving", "motion", "tracking", "pan", "tilt"],
  speech: ["talking", "speaking", "dialogue", "vows", "interview", "voice"],
  music: ["song", "beat", "rhythm", "dance", "performance", "instrument"],
};

export function searchVideoAnalysis(clips: SearchableClip[], query: string) {
  const terms = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!terms.length) return [];
  const expanded = new Set(terms);
  for (const term of terms) {
    for (const [key, related] of Object.entries(RELATED_TERMS)) {
      if (key === term || related.includes(term)) {
        expanded.add(key);
        related.forEach((item) => expanded.add(item));
      }
    }
  }
  const hits: Array<{ clipNumber: number; startSeconds: number; endSeconds: number; description: string; score: number }> = [];
  for (const clip of clips) {
    for (const shot of clip.shots ?? []) {
      const text = `${shot.shotType} ${shot.cameraMovement} ${shot.subjectDescription}`.toLowerCase();
      const matched = [...expanded].filter((term) => text.includes(term));
      const score = matched.length * 2 + shot.confidence;
      if (score > 0) hits.push({
        clipNumber: clip.clipNumber,
        startSeconds: shot.startSeconds,
        endSeconds: shot.endSeconds,
        description: `${shot.shotType}: ${shot.subjectDescription} (${shot.cameraMovement})`,
        score,
      });
    }
    for (const highlight of clip.highlights) {
      const text = highlight.description.toLowerCase();
      const matched = [...expanded].filter((term) => text.includes(term));
      if (matched.length) hits.push({
        clipNumber: clip.clipNumber,
        startSeconds: highlight.startSeconds,
        endSeconds: highlight.endSeconds,
        description: highlight.description,
        score: matched.length * 2,
      });
    }
    for (const cue of clip.dialogue ?? []) {
      const text = `${cue.speaker ?? ""} ${cue.text}`.toLowerCase();
      const matched = [...expanded].filter((term) => text.includes(term));
      if (matched.length) hits.push({
        clipNumber: clip.clipNumber,
        startSeconds: cue.startSeconds,
        endSeconds: cue.endSeconds,
        description: `${cue.speaker ? `${cue.speaker}: ` : ""}${cue.text}`,
        score: matched.length * 2.5,
      });
    }
    for (const cue of clip.audioHighlights ?? []) {
      const text = `${cue.kind} ${cue.description}`.toLowerCase();
      const matched = [...expanded].filter((term) => text.includes(term));
      if (matched.length) hits.push({
        clipNumber: clip.clipNumber,
        startSeconds: cue.startSeconds,
        endSeconds: cue.endSeconds,
        description: `${cue.kind.toLowerCase()}: ${cue.description}`,
        score: matched.length * 2,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.clipNumber - b.clipNumber || a.startSeconds - b.startSeconds).slice(0, 30);
}

export function summarizeVideoCoverage(clips: SearchableClip[]) {
  const shots = clips.flatMap((clip) => clip.shots ?? []);
  const normalizedType = (value: string) => value.toLowerCase();
  const has = (pattern: RegExp) => shots.some((shot) => pattern.test(`${shot.shotType} ${shot.subjectDescription}`));
  const categories = [
    { label: "Wide / establishing", present: has(/wide|establish|landscape|panoram/) },
    { label: "Medium / interaction", present: has(/medium|two.?shot|interact|conversation/) },
    { label: "Close-up / detail", present: has(/close.?up|detail|macro|hands|face|object/) },
    { label: "People / expressions", present: has(/person|people|bride|groom|guest|face|expression/) },
  ];
  const movementTypes = new Set(shots.map((shot) => normalizedType(shot.cameraMovement)).filter((value) => value && !/static|none|unknown/.test(value)));
  return {
    shotCount: shots.length,
    highlightCount: clips.reduce((total, clip) => total + clip.highlights.length, 0),
    categories,
    movementVariety: movementTypes.size,
    warnings: shots.length === 0
      ? ["No shot-level analysis is available. Run visual analysis for coverage checks."]
      : categories.filter((category) => !category.present).map((category) => `No ${category.label.toLowerCase()} detected in the analyzed footage.`),
  };
}
