import { describe, expect, it } from "vitest";
import { selectProceduralRerenderSegments } from "@/lib/procedural-ranges";

const segments = [
  { id: "a", frameStart: 0, frameEnd: 23, status: "COMPLETED", outputKey: "a.mp4", outputProvider: "LOCAL" },
  { id: "b", frameStart: 24, frameEnd: 47, status: "COMPLETED", outputKey: "b.mp4", outputProvider: "LOCAL" },
  { id: "c", frameStart: 48, frameEnd: 71, status: "COMPLETED", outputKey: "c.mp4", outputProvider: "LOCAL" },
];

describe("procedural range rerender selection", () => {
  it("selects exact one- or multi-segment boundaries from a complete version", () => {
    expect(selectProceduralRerenderSegments(segments, 24, 47, 72)?.map((segment) => segment.id))
      .toEqual(["b"]);
    expect(selectProceduralRerenderSegments(segments, 24, 71, 72)?.map((segment) => segment.id))
      .toEqual(["b", "c"]);
  });

  it("rejects partial chunk ranges, gaps, and segments with unavailable output", () => {
    expect(selectProceduralRerenderSegments(segments, 12, 47, 72)).toBeNull();
    expect(selectProceduralRerenderSegments(segments.filter((segment) => segment.id !== "b"), 0, 71, 72)).toBeNull();
    expect(selectProceduralRerenderSegments(
      segments.map((segment) => segment.id === "b" ? { ...segment, outputKey: null } : segment),
      0,
      71,
      72,
    )).toBeNull();
  });
});
