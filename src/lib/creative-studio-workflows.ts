export interface LongFormSectionRange {
  sectionNumber: number;
  startSeconds: number;
  endSeconds: number;
  handleStartSeconds: number;
  handleEndSeconds: number;
}

export function buildLongFormSectionRanges(
  durationSeconds: number,
  sectionSeconds: number,
  sceneTimes: number[],
  handleSeconds = 4,
  sceneSnapToleranceSeconds = 90,
): LongFormSectionRange[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error("Video duration must be positive.");
  if (!Number.isFinite(sectionSeconds) || sectionSeconds < 60) throw new Error("Section length must be at least one minute.");
  if (!Number.isFinite(handleSeconds) || handleSeconds < 0) throw new Error("Handle duration cannot be negative.");
  const validScenes = [...new Set(sceneTimes.filter((time) => Number.isFinite(time) && time > 0 && time < durationSeconds))].sort((a, b) => a - b);
  const boundaries = [0];
  while (boundaries.at(-1)! < durationSeconds) {
    const previous = boundaries.at(-1)!;
    const target = Math.min(previous + sectionSeconds, durationSeconds);
    if (target >= durationSeconds) { boundaries.push(durationSeconds); break; }
    const nearby = validScenes.filter((time) => time > previous + 60 && Math.abs(time - target) <= sceneSnapToleranceSeconds)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
    boundaries.push(nearby ?? target);
  }
  return boundaries.slice(0, -1).map((startSeconds, index) => {
    const endSeconds = boundaries[index + 1]!;
    return {
      sectionNumber: index + 1,
      startSeconds,
      endSeconds,
      handleStartSeconds: Math.max(0, startSeconds - handleSeconds),
      handleEndSeconds: Math.min(durationSeconds, endSeconds + handleSeconds),
    };
  });
}

export function buildMultipartChunkRanges(fileSize: number, partSize: number) {
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || !Number.isSafeInteger(partSize) || partSize <= 0) {
    throw new Error("File and part sizes must be positive safe integers.");
  }
  const count = Math.ceil(fileSize / partSize);
  return Array.from({ length: count }, (_, index) => ({
    partNumber: index + 1,
    start: index * partSize,
    end: Math.min(fileSize, (index + 1) * partSize),
  }));
}
