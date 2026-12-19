import { describe, expect, it } from "vitest";
import {
  bitsToCode,
  buildTilePattern,
  buildVisibleWatermarkFilter,
  codeToBits,
  decodeBitsFromTileAverages,
  fingerprintCode,
  generateDeliveryCode,
  hammingDistance,
  majorityVote,
} from "@/lib/video-forensic-watermark";

describe("Gap 14 — delivery protection", () => {
  it("generates a 64-bit code and round-trips bits", () => {
    const code = generateDeliveryCode();
    expect(code).toMatch(/^[0-9a-f]{16}$/);
    const bits = codeToBits(code);
    expect(bits).toHaveLength(64);
    expect(bitsToCode(bits)).toBe(code);
  });

  it("builds a tiled pattern with +delta for 1 and -delta for 0", () => {
    const code = "8000000000000000";
    const tiles = buildTilePattern(code, 64, 64, 16, 3);
    expect(tiles.length).toBe(16);
    expect(tiles.some((t) => t.delta === 3)).toBe(true);
    expect(tiles.some((t) => t.delta === -3)).toBe(true);
  });

  it("majority vote recovers bits from noisy observations", () => {
    const observations = [
      [1, 0, 1, 1],
      [1, 0, 0, 1],
      [1, 1, 1, 1],
    ];
    expect(majorityVote(observations)).toEqual([1, 0, 1, 1]);
  });

  it("decodes bits from tile averages and measures hamming distance", () => {
    expect(decodeBitsFromTileAverages([2, -1, 0.5, -3])).toEqual([1, 0, 1, 0]);
    expect(hammingDistance([1, 0, 1], [1, 1, 1])).toBe(1);
  });

  it("fingerprints a code without exposing it", () => {
    const code = "0123456789abcdef";
    const fp = fingerprintCode(code);
    expect(fp).toHaveLength(16);
    expect(fp).not.toBe(code);
  });

  it("builds visible watermark filters", () => {
    expect(buildVisibleWatermarkFilter({ mode: "none", text: "x", opacity: 0.5, position: "corner", fontScale: 1 })).toBe("");
    const corner = buildVisibleWatermarkFilter({ mode: "client_label", text: "Client A", opacity: 0.5, position: "corner", fontScale: 1 });
    expect(corner).toContain("drawtext=text='Client A'");
    expect(corner).toContain("fontcolor=white@0.5");
    const tiled = buildVisibleWatermarkFilter({ mode: "tiled", text: "Client A", opacity: 0.4, position: "tile", fontScale: 1 });
    expect(tiled).toContain("mod(t*40");
  });
});
