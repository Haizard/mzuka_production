export type ReframeCrop = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ReframeAnchor = "center" | "top" | "bottom" | "left" | "right";

const ASPECT_RATIOS: Record<string, number> = {
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "1:1": 1,
  "4:3": 4 / 3,
  "21:9": 21 / 9,
};

export function aspectRatioValue(aspect: string): number {
  if (ASPECT_RATIOS[aspect]) return ASPECT_RATIOS[aspect];
  const parts = aspect.split(":");
  if (parts.length === 2) {
    const w = Number(parts[0]);
    const h = Number(parts[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && h !== 0) return w / h;
  }
  const n = Number(aspect);
  return Number.isFinite(n) && n > 0 ? n : 16 / 9;
}

export function reframeCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetAspect: string,
  anchor: ReframeAnchor = "center"
): ReframeCrop {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { x: 0, y: 0, width: Math.max(1, sourceWidth), height: Math.max(1, sourceHeight) };
  }
  const target = aspectRatioValue(targetAspect);
  const source = sourceWidth / sourceHeight;

  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;
  if (source > target) {
    // source is wider: crop horizontally
    cropWidth = Math.round(sourceHeight * target);
    cropHeight = sourceHeight;
  } else if (source < target) {
    // source is taller: crop vertically
    cropWidth = sourceWidth;
    cropHeight = Math.round(sourceWidth / target);
  }

  // clamp to source bounds
  cropWidth = Math.max(1, Math.min(sourceWidth, cropWidth));
  cropHeight = Math.max(1, Math.min(sourceHeight, cropHeight));

  let x = 0;
  let y = 0;
  if (anchor === "center" || anchor === "top" || anchor === "bottom") {
    x = Math.round((sourceWidth - cropWidth) / 2);
  } else if (anchor === "left") {
    x = 0;
  } else if (anchor === "right") {
    x = sourceWidth - cropWidth;
  }
  if (anchor === "center" || anchor === "left" || anchor === "right") {
    y = Math.round((sourceHeight - cropHeight) / 2);
  } else if (anchor === "top") {
    y = 0;
  } else if (anchor === "bottom") {
    y = sourceHeight - cropHeight;
  }

  return { x, y, width: cropWidth, height: cropHeight };
}

export function reframeCropFilter(crop: ReframeCrop): string {
  return `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y}`;
}

/**
 * Fill the output frame and crop the overflow toward an anchor. Works for any
 * source aspect ratio because the scale keeps the source ratio, then FFmpeg
 * crops using the scaled input dimensions (iw / ih).
 */
export function reframeFillFilter(
  width: number,
  height: number,
  anchor: ReframeAnchor = "center"
): string {
  const x = anchor === "left" ? "0" : anchor === "right" ? "iw-ow" : "(iw-ow)/2";
  const y = anchor === "top" ? "0" : anchor === "bottom" ? "ih-oh" : "(ih-oh)/2";
  return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}:${x}:${y}`;
}
