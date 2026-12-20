import { describe, it, expect } from "vitest";
import { scanWatchFolder, isNewerThan, isVideoFile } from "@/lib/video-edit-watch-folders";
import { buildObjectRemovalRequest, objectRemovalSupportedModes } from "@/lib/video-edit-object-removal";
import { buildLivePreviewFilters } from "@/lib/video-edit-live-preview";

describe("watch folders", () => {
  it("detects new video files", () => {
    const entries = [
      { name: "a.mp4", sizeBytes: 10, modifiedAt: "2026-02-01T00:00:00Z", mediaType: "video/mp4" },
      { name: "b.txt", sizeBytes: 10, modifiedAt: "2026-02-01T00:00:00Z", mediaType: "text/plain" },
    ];
    const result = scanWatchFolder(entries, "2026-01-01T00:00:00Z", []);
    expect(result.newFiles).toHaveLength(1);
    expect(result.newFiles[0].name).toBe("a.mp4");
    expect(result.skipped).toContain("b.txt");
  });
  it("skips known files", () => {
    const entries = [{ name: "a.mp4", sizeBytes: 10, modifiedAt: "2026-02-01T00:00:00Z", mediaType: "video/mp4" }];
    const result = scanWatchFolder(entries, "2026-01-01T00:00:00Z", ["a.mp4"]);
    expect(result.newFiles).toHaveLength(0);
  });
  it("checks newer", () => {
    expect(isNewerThan({ name: "x", sizeBytes: 1, modifiedAt: "2026-02-01T00:00:00Z", mediaType: "video/mp4" }, "2026-01-01T00:00:00Z")).toBe(true);
  });
  it("identifies video", () => {
    expect(isVideoFile({ name: "x", sizeBytes: 1, modifiedAt: "2026-02-01T00:00:00Z", mediaType: "video/mp4" })).toBe(true);
  });
});

describe("object removal", () => {
  it("builds a request", () => {
    const req = buildObjectRemovalRequest("https://img.png", { mode: "blur", outputFormat: "png" });
    expect(req.mode).toBe("blur");
    expect(req.sourceImageUrl).toBe("https://img.png");
  });
  it("lists modes", () => {
    expect(objectRemovalSupportedModes()).toContain("remove");
  });
});

describe("live preview", () => {
  it("returns filters for a plan", () => {
    const plan = { title: "t", segments: [{ grade: { contrast: 1.2, saturation: 1 }, effect: "none" }], masterVolume: 1 } as any;
    const filters = buildLivePreviewFilters(plan);
    expect(filters.some((f) => f.includes("contrast"))).toBe(true);
  });
  it("returns empty for null", () => {
    expect(buildLivePreviewFilters(null)).toEqual([]);
  });
});
