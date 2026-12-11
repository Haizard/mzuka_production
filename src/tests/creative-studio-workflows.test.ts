import { describe, expect, it } from "vitest";
import { buildLongFormSectionRanges, buildMultipartChunkRanges } from "@/lib/creative-studio-workflows";

describe("creative studio workflow ranges", () => {
  it("snaps section targets to nearby scene cuts and preserves overlap handles", () => {
    const sections = buildLongFormSectionRanges(1500, 600, [598, 1198], 4);
    expect(sections.map((section) => [section.startSeconds, section.endSeconds])).toEqual([[0, 598], [598, 1198], [1198, 1500]]);
    expect(sections[1]).toMatchObject({ handleStartSeconds: 594, handleEndSeconds: 1202 });
    expect(sections.at(-1)?.handleEndSeconds).toBe(1500);
  });

  it("keeps sections contiguous when no scene boundaries are supplied", () => {
    const sections = buildLongFormSectionRanges(1250, 600, []);
    expect(sections.map((section) => section.endSeconds)).toEqual([600, 1200, 1250]);
    expect(sections[0]?.handleEndSeconds).toBe(604);
    expect(sections[1]?.handleStartSeconds).toBe(596);
  });

  it("covers every byte exactly once in multipart uploads", () => {
    expect(buildMultipartChunkRanges(10, 4)).toEqual([
      { partNumber: 1, start: 0, end: 4 },
      { partNumber: 2, start: 4, end: 8 },
      { partNumber: 3, start: 8, end: 10 },
    ]);
    expect(() => buildMultipartChunkRanges(0, 4)).toThrow();
  });
});
