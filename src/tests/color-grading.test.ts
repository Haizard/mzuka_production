import { describe, expect, it } from "vitest";
import { wheelPositionToRgb } from "@/app/admin/video-editor/color-grading";

describe("colour wheel mapping", () => {
  it("returns no offset at the centre", () => {
    expect(wheelPositionToRgb(0, 0)).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("pushes red when dragged right and cyan when dragged left", () => {
    const right = wheelPositionToRgb(1, 0);
    expect(right.r).toBeGreaterThan(0);
    expect(right.g).toBeLessThan(0);
    expect(right.b).toBeLessThan(0);

    const left = wheelPositionToRgb(-1, 0);
    expect(left.r).toBeLessThan(0);
    expect(left.b).toBeGreaterThan(0);
  });

  it("pushes green upward and stays inside the legal range", () => {
    const up = wheelPositionToRgb(0, -1);
    expect(up.g).toBeGreaterThan(0);
    for (const channel of Object.values(up)) {
      expect(channel).toBeGreaterThanOrEqual(-1);
      expect(channel).toBeLessThanOrEqual(1);
    }
  });

  it("scales with distance from the centre", () => {
    const near = wheelPositionToRgb(0.25, 0);
    const far = wheelPositionToRgb(0.9, 0);
    expect(Math.abs(far.r)).toBeGreaterThan(Math.abs(near.r));
  });
});
