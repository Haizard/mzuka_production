import { describe, it, expect } from "vitest";
import { computeColourStatsFromBuffer } from "@/lib/video-edit-frame-stats";

describe("frame stats", () => {
  it("computes stats from a solid colour frame", () => {
    const width = 4;
    const height = 4;
    const frameCount = 1;
    const buf = Buffer.alloc(width * height * 3 * frameCount);
    for (let i = 0; i < width * height; i++) {
      buf[i * 3] = 200; // R
      buf[i * 3 + 1] = 100; // G
      buf[i * 3 + 2] = 50; // B
    }
    const stats = computeColourStatsFromBuffer(buf, width, height, frameCount);
    expect(stats.frameCount).toBe(1);
    expect(stats.meanR).toBe(200);
    expect(stats.meanG).toBe(100);
    expect(stats.meanB).toBe(50);
    expect(stats.clippedHighlightsPct).toBe(0);
  });
  it("detects clipped highlights", () => {
    const width = 2;
    const height = 2;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      buf[i * 3] = 255;
      buf[i * 3 + 1] = 255;
      buf[i * 3 + 2] = 255;
    }
    const stats = computeColourStatsFromBuffer(buf, width, height, 1);
    expect(stats.clippedHighlightsPct).toBe(100);
  });
  it("handles empty buffer gracefully", () => {
    const stats = computeColourStatsFromBuffer(Buffer.alloc(0), 4, 4, 1);
    expect(stats.frameCount).toBe(0);
  });
});
