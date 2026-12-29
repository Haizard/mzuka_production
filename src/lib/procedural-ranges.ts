export const DEFAULT_PROCEDURAL_CHUNK_FRAMES = 240;

export function calculateFrameRanges(durationFrames: number, chunkFrames = DEFAULT_PROCEDURAL_CHUNK_FRAMES) {
  const ranges: Array<{ frameStart: number; frameEnd: number }> = [];
  for (let frameStart = 0; frameStart < durationFrames; frameStart += chunkFrames) {
    ranges.push({ frameStart, frameEnd: Math.min(durationFrames - 1, frameStart + chunkFrames - 1) });
  }
  return ranges;
}

export function orderCompletedProceduralSegments<T extends {
  frameStart: number;
  frameEnd: number;
  status: string;
  outputKey: string | null;
  outputProvider: string | null;
}>(tasks: T[], expectedFrameCount: number) {
  if (tasks.length === 0 || tasks.some((task) =>
    task.status !== "COMPLETED" || !task.outputKey || !task.outputProvider
  )) {
    return null;
  }
  const ordered = [...tasks].sort((left, right) => left.frameStart - right.frameStart);
  let nextFrame = 0;
  for (const task of ordered) {
    if (task.frameStart !== nextFrame || task.frameEnd < task.frameStart) return null;
    nextFrame = task.frameEnd + 1;
  }
  return nextFrame === expectedFrameCount ? ordered : null;
}

export function selectProceduralRerenderSegments<T extends {
  frameStart: number;
  frameEnd: number;
  status: string;
  outputKey: string | null;
  outputProvider: string | null;
}>(tasks: T[], frameStart: number, frameEnd: number, expectedFrameCount: number) {
  if (
    !Number.isSafeInteger(frameStart)
    || !Number.isSafeInteger(frameEnd)
    || frameStart < 0
    || frameEnd < frameStart
    || frameEnd >= expectedFrameCount
  ) {
    return null;
  }
  const ordered = orderCompletedProceduralSegments(tasks, expectedFrameCount);
  if (!ordered) return null;
  const selected = ordered.filter((task) => task.frameStart <= frameEnd && task.frameEnd >= frameStart);
  if (selected[0]?.frameStart !== frameStart || selected.at(-1)?.frameEnd !== frameEnd) return null;
  return selected;
}
