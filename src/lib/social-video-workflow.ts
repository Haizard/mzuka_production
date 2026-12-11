export interface SocialCaptionCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export function buildSocialCaptionCues(script: string, durationSeconds: number): SocialCaptionCue[] {
  const words = script.trim().split(/\s+/).filter(Boolean);
  if (!words.length || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return [];
  const groups: string[] = [];
  let current: string[] = [];
  for (const word of words) {
    const candidate = [...current, word].join(" ");
    if (current.length && (current.length >= 7 || candidate.length > 42)) {
      groups.push(current.join(" "));
      current = [word];
    } else current.push(word);
  }
  if (current.length) groups.push(current.join(" "));
  const totalCharacters = groups.reduce((sum, text) => sum + text.length, 0);
  let cursor = 0;
  return groups.slice(0, 200).map((text, index, all) => {
    const startSeconds = cursor;
    const share = text.length / Math.max(1, totalCharacters);
    const proposedEnd = index === all.length - 1 ? durationSeconds : startSeconds + durationSeconds * share;
    const endSeconds = Math.min(durationSeconds, Math.max(startSeconds + 0.45, proposedEnd));
    cursor = endSeconds;
    return { startSeconds, endSeconds, text: text.slice(0, 200) };
  }).filter((cue) => cue.endSeconds > cue.startSeconds && cue.startSeconds < durationSeconds);
}

export function normalizeSocialBrandColor(color: unknown, fallback = "#FFFFFF") {
  return typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
}
