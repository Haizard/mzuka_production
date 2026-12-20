const DEFAULT_FRAME_FRACTIONS = [0.05, 0.3, 0.55, 0.8];
const MAX_SCENE_MARKERS = 24;

function sampleEvenly(values: number[], limit: number) {
  if (values.length <= limit) return values;
  return Array.from({ length: limit }, (_, index) =>
    values[Math.round(index * (values.length - 1) / (limit - 1))]
  );
}

export function parseSceneChangeTimes(stderr: string, durationSeconds: number) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Storyboard duration must be positive.");
  }

  const parsed = Array.from(stderr.matchAll(/pts_time:([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g))
    .map((match) => Number(match[1]))
    .filter((time) => Number.isFinite(time) && time > 0 && time < durationSeconds);
  const distinct = parsed.filter((time, index) =>
    index === 0 || time - parsed[index - 1] >= 0.35
  );
  return sampleEvenly(distinct, MAX_SCENE_MARKERS);
}

export function chooseStoryboardFrameTimes(durationSeconds: number, sceneTimes: number[]) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Storyboard duration must be positive.");
  }

  const margin = Math.min(0.05, durationSeconds / 4);
  const earliest = margin;
  const latest = Math.max(earliest, durationSeconds - margin);
  const scenes = sceneTimes
    .filter((time) => Number.isFinite(time) && time > 0 && time < durationSeconds)
    .map((time) => Math.min(latest, Math.max(earliest, time + 0.12)))
    .sort((left, right) => left - right)
    .filter((time, index, values) => index === 0 || time - values[index - 1] >= 0.25);
  const candidates = [...scenes];

  for (const fraction of DEFAULT_FRAME_FRACTIONS) {
    if (candidates.length >= 4) break;
    const time = Math.min(latest, Math.max(earliest, durationSeconds * fraction));
    if (candidates.every((candidate) => Math.abs(candidate - time) >= 0.25)) {
      candidates.push(time);
    }
  }

  const sorted = [...new Set(candidates)].sort((left, right) => left - right);
  const sampled = sampleEvenly(sorted, 4);
  return sampled.map((time) => Number(time.toFixed(2)));
}
