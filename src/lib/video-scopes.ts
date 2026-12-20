/**
 * Pure scope math shared by the browser program monitor and the worker.
 * Both sides call `analyzeVideoScopeFrame` on the same 192x108 RGB sample, so
 * a rendered-file scope report can be compared with the live preview scopes.
 */

export const VIDEO_SCOPE_SAMPLE_WIDTH = 192;
export const VIDEO_SCOPE_SAMPLE_HEIGHT = 108;
export const VIDEO_SCOPE_COLUMNS = 64;
export const VIDEO_SCOPE_ROWS = 64;
export const VIDEO_SCOPE_VECTOR_SIZE = 48;
export const VIDEO_SCOPE_HISTOGRAM_BINS = 64;

/** Luma at or above this value counts as a clipped highlight pixel. */
export const VIDEO_SCOPE_CLIP_HIGH_LUMA = 250 / 255;
/** Luma at or below this value counts as a crushed black pixel. */
export const VIDEO_SCOPE_CLIP_LOW_LUMA = 5 / 255;

export interface VideoScopeBins {
  luma: number[];
  r: number[];
  g: number[];
  b: number[];
  vector: number[];
}

export interface VideoScopeStats {
  /** Mean luma, 0..1. */
  meanLuma: number;
  /** Mean saturation (chroma / value), 0..1. */
  meanSaturation: number;
  /** Percent of pixels with luma at or above 250/255. */
  clippedHighlightsPct: number;
  /** Percent of pixels with luma at or below 5/255. */
  crushedBlacksPct: number;
  /** Percent of hard-clipped, saturated pixels (colour clipping risk). */
  outOfGamutPct: number;
  /** 64-bin luma histogram, normalized so the values sum to 1. */
  histogram: number[];
}

export interface VideoScopeFrameStats extends VideoScopeStats {
  timeSeconds: number;
}

export interface VideoScopeReport {
  sampledFrames: number;
  perFrame: VideoScopeFrameStats[];
  summary: VideoScopeStats & { bins: VideoScopeBins };
}

function emptyBins(): VideoScopeBins {
  return {
    luma: new Array(VIDEO_SCOPE_COLUMNS * VIDEO_SCOPE_ROWS).fill(0),
    r: new Array(VIDEO_SCOPE_COLUMNS * VIDEO_SCOPE_ROWS).fill(0),
    g: new Array(VIDEO_SCOPE_COLUMNS * VIDEO_SCOPE_ROWS).fill(0),
    b: new Array(VIDEO_SCOPE_COLUMNS * VIDEO_SCOPE_ROWS).fill(0),
    vector: new Array(VIDEO_SCOPE_VECTOR_SIZE * VIDEO_SCOPE_VECTOR_SIZE).fill(0),
  };
}

/**
 * Compute scope bins and summary stats for one RGB frame.
 * `data` is RGBA (browser canvas ImageData, channels = 4) or RGB24 (worker
 * raw frame, channels = 3).
 */
export function analyzeVideoScopeFrame(
  data: ArrayLike<number>,
  width: number = VIDEO_SCOPE_SAMPLE_WIDTH,
  height: number = VIDEO_SCOPE_SAMPLE_HEIGHT,
  channels: 3 | 4 = 4
): { stats: VideoScopeStats; bins: VideoScopeBins } {
  const bins = emptyBins();
  const histogramCounts = new Array<number>(VIDEO_SCOPE_HISTOGRAM_BINS).fill(0);
  const totalPixels = Math.max(1, width * height);
  let lumaSum = 0;
  let saturationSum = 0;
  let clipped = 0;
  let crushed = 0;
  let outOfGamut = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const offset = index * channels;
      const rByte = data[offset] ?? 0;
      const gByte = data[offset + 1] ?? 0;
      const bByte = data[offset + 2] ?? 0;
      const r = rByte / 255;
      const g = gByte / 255;
      const b = bByte / 255;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maximum = Math.max(r, g, b);
      const minimum = Math.min(r, g, b);
      const saturation = maximum > 0 ? (maximum - minimum) / maximum : 0;
      lumaSum += luma;
      saturationSum += saturation;
      if (luma >= VIDEO_SCOPE_CLIP_HIGH_LUMA) clipped += 1;
      if (luma <= VIDEO_SCOPE_CLIP_LOW_LUMA) crushed += 1;
      if (maximum * 255 >= 250 && saturation >= 0.5) outOfGamut += 1;
      histogramCounts[Math.min(VIDEO_SCOPE_HISTOGRAM_BINS - 1, Math.floor(luma * VIDEO_SCOPE_HISTOGRAM_BINS))] += 1;

      const columnIndex = Math.min(VIDEO_SCOPE_COLUMNS - 1, Math.floor((x / width) * VIDEO_SCOPE_COLUMNS));
      const lumaRow = Math.min(VIDEO_SCOPE_ROWS - 1, Math.floor((1 - luma) * VIDEO_SCOPE_ROWS));
      const rRow = Math.min(VIDEO_SCOPE_ROWS - 1, Math.floor(((255 - rByte) / 255) * VIDEO_SCOPE_ROWS));
      const gRow = Math.min(VIDEO_SCOPE_ROWS - 1, Math.floor(((255 - gByte) / 255) * VIDEO_SCOPE_ROWS));
      const bRow = Math.min(VIDEO_SCOPE_ROWS - 1, Math.floor(((255 - bByte) / 255) * VIDEO_SCOPE_ROWS));
      bins.luma[columnIndex * VIDEO_SCOPE_ROWS + lumaRow] += 1;
      bins.r[columnIndex * VIDEO_SCOPE_ROWS + rRow] += 1;
      bins.g[columnIndex * VIDEO_SCOPE_ROWS + gRow] += 1;
      bins.b[columnIndex * VIDEO_SCOPE_ROWS + bRow] += 1;

      const cb = (b - luma) * 0.5389;
      const cr = (r - luma) * 0.635;
      const vx = Math.max(0, Math.min(VIDEO_SCOPE_VECTOR_SIZE - 1, Math.round((cb + 0.5) * (VIDEO_SCOPE_VECTOR_SIZE - 1))));
      const vy = Math.max(0, Math.min(VIDEO_SCOPE_VECTOR_SIZE - 1, Math.round((0.5 - cr) * (VIDEO_SCOPE_VECTOR_SIZE - 1))));
      bins.vector[vy * VIDEO_SCOPE_VECTOR_SIZE + vx] += 1;
    }
  }

  const histogram = histogramCounts.map((count) => count / totalPixels);
  return {
    stats: {
      meanLuma: lumaSum / totalPixels,
      meanSaturation: saturationSum / totalPixels,
      clippedHighlightsPct: (clipped / totalPixels) * 100,
      crushedBlacksPct: (crushed / totalPixels) * 100,
      outOfGamutPct: (outOfGamut / totalPixels) * 100,
      histogram,
    },
    bins,
  };
}

/** Combine per-frame samples into the compact report stored on the job. */
export function aggregateVideoScopeReport(
  samples: Array<{ timeSeconds: number; stats: VideoScopeStats; bins: VideoScopeBins }>
): VideoScopeReport {
  if (samples.length === 0) {
    throw new Error("A scope report needs at least one frame sample.");
  }
  const total = samples.length;
  const sumHistogram = new Array<number>(VIDEO_SCOPE_HISTOGRAM_BINS).fill(0);
  const sumBins = emptyBins();
  let meanLuma = 0;
  let meanSaturation = 0;
  let clippedHighlightsPct = 0;
  let crushedBlacksPct = 0;
  let outOfGamutPct = 0;
  for (const sample of samples) {
    meanLuma += sample.stats.meanLuma;
    meanSaturation += sample.stats.meanSaturation;
    clippedHighlightsPct += sample.stats.clippedHighlightsPct;
    crushedBlacksPct += sample.stats.crushedBlacksPct;
    outOfGamutPct += sample.stats.outOfGamutPct;
    for (let index = 0; index < VIDEO_SCOPE_HISTOGRAM_BINS; index += 1) {
      sumHistogram[index] += sample.stats.histogram[index] ?? 0;
    }
    for (let index = 0; index < sumBins.luma.length; index += 1) {
      sumBins.luma[index] += sample.bins.luma[index] ?? 0;
      sumBins.r[index] += sample.bins.r[index] ?? 0;
      sumBins.g[index] += sample.bins.g[index] ?? 0;
      sumBins.b[index] += sample.bins.b[index] ?? 0;
    }
    for (let index = 0; index < sumBins.vector.length; index += 1) {
      sumBins.vector[index] += sample.bins.vector[index] ?? 0;
    }
  }
  return {
    sampledFrames: total,
    perFrame: samples.map((sample) => ({ timeSeconds: sample.timeSeconds, ...sample.stats })),
    summary: {
      meanLuma: meanLuma / total,
      meanSaturation: meanSaturation / total,
      clippedHighlightsPct: clippedHighlightsPct / total,
      crushedBlacksPct: crushedBlacksPct / total,
      outOfGamutPct: outOfGamutPct / total,
      histogram: sumHistogram.map((value) => value / total),
      bins: sumBins,
    },
  };
}

/** L1 distance between two normalized histograms, 0 (same) to 1 (no overlap). */
export function histogramDistance(first: number[], second: number[]): number {
  const length = Math.max(first.length, second.length);
  let totalFirst = 0;
  let totalSecond = 0;
  for (let index = 0; index < length; index += 1) {
    totalFirst += first[index] ?? 0;
    totalSecond += second[index] ?? 0;
  }
  if (totalFirst <= 0 || totalSecond <= 0) return 0;
  let difference = 0;
  for (let index = 0; index < length; index += 1) {
    difference += Math.abs((first[index] ?? 0) / totalFirst - (second[index] ?? 0) / totalSecond);
  }
  return Math.min(1, difference / 2);
}
