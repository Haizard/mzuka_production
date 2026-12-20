import { describe, it, expect, beforeEach } from "vitest";
import { reframeCrop, reframeCropFilter, aspectRatioValue } from "@/lib/video-edit-reframe";
import { savePlanRecovery, loadPlanRecovery, clearPlanRecovery } from "@/lib/video-edit-recovery";
import { recordRenderFailure, getRenderFailures, clearRenderFailures } from "@/lib/video-edit-telemetry";

describe("reframe", () => {
  it("crops horizontally for a wide source to 9:16", () => {
    const crop = reframeCrop(1920, 1080, "9:16");
    expect(crop.height).toBe(1080);
    expect(crop.width).toBeLessThan(1920);
    expect(crop.x).toBeGreaterThan(0);
  });
  it("crops vertically for a tall source to 16:9", () => {
    const crop = reframeCrop(1080, 1920, "16:9");
    expect(crop.width).toBe(1080);
    expect(crop.height).toBeLessThan(1920);
  });
  it("keeps full frame when aspects match", () => {
    const crop = reframeCrop(1920, 1080, "16:9");
    expect(crop).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  });
  it("builds a crop filter string", () => {
    expect(reframeCropFilter({ x: 10, y: 20, width: 100, height: 50 })).toBe("crop=100:50:10:20");
  });
  it("parses aspect ratio value", () => {
    expect(aspectRatioValue("16:9")).toBeCloseTo(16 / 9);
    expect(aspectRatioValue("1:1")).toBe(1);
  });
});

describe("plan recovery", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => { store[k] = v; },
        removeItem: (k: string) => { delete store[k]; },
        key: (i: number) => Object.keys(store)[i] ?? null,
        get length() { return Object.keys(store).length; },
        clear: () => { for (const k of Object.keys(store)) delete store[k]; },
      },
    };
  });
  it("round-trips a plan", () => {
    const plan = { title: "t" } as any;
    expect(savePlanRecovery("job1", plan)).toBe(true);
    const recovered = loadPlanRecovery("job1");
    expect(recovered?.plan).toEqual(plan);
    clearPlanRecovery("job1");
    expect(loadPlanRecovery("job1")).toBeNull();
  });
  it("returns null for missing job", () => {
    expect(loadPlanRecovery("nope")).toBeNull();
  });
});

describe("render telemetry", () => {
  beforeEach(() => clearRenderFailures());
  it("records and lists failures", () => {
    recordRenderFailure("j1", new Error("boom"), { step: "render" });
    const list = getRenderFailures();
    expect(list).toHaveLength(1);
    expect(list[0].message).toBe("boom");
    expect(list[0].jobId).toBe("j1");
  });
  it("handles non-Error values", () => {
    recordRenderFailure(null, "string failure");
    expect(getRenderFailures()[0].message).toBe("string failure");
  });
});
