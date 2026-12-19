import { createHash, randomBytes } from "node:crypto";

export const FORENSIC_WATERMARK_VERSION = 1;
export const FORENSIC_CODE_BITS = 64;

export type WatermarkTile = { x: number; y: number; delta: number };

/** Generate a unique delivery code (hex string) mapped to a delivery record. */
export function generateDeliveryCode(): string {
  return randomBytes(8).toString("hex");
}

/** Convert a delivery code to a fixed-length bit array (MSB first). */
export function codeToBits(code: string): number[] {
  const bytes = Buffer.from(code, "hex");
  const bits: number[] = [];
  for (const byte of bytes) {
    for (let i = 7; i >= 0; i -= 1) bits.push((byte >> i) & 1);
  }
  // pad/truncate to FORENSIC_CODE_BITS
  while (bits.length < FORENSIC_CODE_BITS) bits.push(0);
  return bits.slice(0, FORENSIC_CODE_BITS);
}

/** Convert a bit array back to a hex code (best-effort). */
export function bitsToCode(bits: number[]): string {
  const out: number[] = [];
  for (let i = 0; i < FORENSIC_CODE_BITS; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) {
      byte = (byte << 1) | (bits[i + j] ? 1 : 0);
    }
    out.push(byte);
  }
  return Buffer.from(out).toString("hex");
}

/** Build a tiled brightness pattern for a frame. Each set bit adds +delta, clear bit -delta. */
export function buildTilePattern(
  code: string,
  frameWidth: number,
  frameHeight: number,
  tileSize = 16,
  delta = 3
): WatermarkTile[] {
  const bits = codeToBits(code);
  const tilesX = Math.max(1, Math.floor(frameWidth / tileSize));
  const tilesY = Math.max(1, Math.floor(frameHeight / tileSize));
  const totalTiles = tilesX * tilesY;
  const tiles: WatermarkTile[] = [];
  // repeat bits across tiles for redundancy
  for (let t = 0; t < totalTiles; t += 1) {
    const bit = bits[t % bits.length];
    const tx = t % tilesX;
    const ty = Math.floor(t / tilesX);
    tiles.push({
      x: tx * tileSize,
      y: ty * tileSize,
      delta: bit === 1 ? delta : -delta,
    });
  }
  return tiles;
}

/** Majority vote across multiple observations per bit. */
export function majorityVote(observations: number[][]): number[] {
  if (!observations.length) return [];
  const bitCount = observations[0].length;
  const result: number[] = [];
  for (let i = 0; i < bitCount; i += 1) {
    let ones = 0;
    for (const obs of observations) {
      if (obs[i]) ones += 1;
    }
    result.push(ones > observations.length / 2 ? 1 : 0);
  }
  return result;
}

/** Hamming distance between two bit arrays. */
export function hammingDistance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let d = 0;
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) d += 1;
  return d + Math.abs(a.length - b.length);
}

/** Decode a code from a set of tile deltas averaged across frames. */
export function decodeBitsFromTileAverages(averages: number[], tileSize = 16): number[] {
  // averages: per-tile mean brightness delta; sign gives bit
  return averages.map((v) => (v >= 0 ? 1 : 0));
}

/** Fingerprint a delivery code for registry lookup without exposing raw code. */
export function fingerprintCode(code: string): string {
  return createHash("sha256").update(code).digest("hex").slice(0, 16);
}

export const VISIBLE_WATERMARK_POSITIONS = ["corner", "tile", "moving"] as const;
export type VisibleWatermarkPosition = (typeof VISIBLE_WATERMARK_POSITIONS)[number];

export type VisibleWatermarkConfig = {
  mode: "none" | "client_label" | "tiled";
  text: string;
  opacity: number;
  position: VisibleWatermarkPosition;
  fontScale: number;
};

export function buildVisibleWatermarkFilter(config: VisibleWatermarkConfig): string {
  if (config.mode === "none" || !config.text.trim()) return "";
  const opacity = Math.max(0.05, Math.min(1, config.opacity));
  const size = Math.max(8, Math.round(24 * config.fontScale));
  if (config.mode === "tiled") {
    return `drawtext=text='${config.text.replace(/'/g, "\\'")}':fontsize=${size}:fontcolor=white@${opacity}:x='mod(t*40\\,w)':y='mod(t*20\\,h)':shadowcolor=black@${opacity / 2}:shadowx=1:shadowy=1`;
  }
  const x = config.position === "corner" ? "w-tw-24" : "24";
  const y = config.position === "corner" ? "h-th-24" : "24";
  return `drawtext=text='${config.text.replace(/'/g, "\\'")}':fontsize=${size}:fontcolor=white@${opacity}:x=${x}:y=${y}:shadowcolor=black@${opacity / 2}:shadowx=1:shadowy=1`;
}
