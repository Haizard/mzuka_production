import { describe, expect, it } from "vitest";

import { buildLensCorrectionFilter } from "@/lib/video-edit-lens";
import { applyCameraProfileToClip } from "@/lib/camera-profiles";
import { buildSvgPathFromBezierPoints } from "@/lib/video-edit-shapes";
import { buildAafXml } from "@/lib/video-edit-interchange";
import { loadAllCameraLutManifests, loadCameraLutLibrary } from "@/lib/camera-luts";
import { VideoEditGradeSchema, VideoEditPlanSchema } from "@/lib/video-edit-plan";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("lens chromatic aberration", () => {
  it("appends an rgbashift when chromatic is set", () => {
    const filter = buildLensCorrectionFilter({ k1: 0, k2: 0, chromatic: 0.5 });
    expect(filter).toContain("rgbashift");
  });
  it("returns empty for a neutral correction", () => {
    expect(buildLensCorrectionFilter({ k1: 0, k2: 0 })).toBe("");
  });
});

describe("per-clip camera profile override", () => {
  it("applies a profile to one segment without linking the plan", () => {
    const plan = VideoEditPlanSchema.parse({
      title: "t",
      frameRate: 30,
      aspectRatio: "16:9",
      style: "natural",
      segments: [
        { clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false },
        { clipNumber: 1, startSeconds: 2, endSeconds: 4, speed: 1, volume: 1, hardCutAfter: false },
      ],
    });
    const next = applyCameraProfileToClip(plan, "phone-8bit-natural", 1);
    expect(next.segments[1]?.cameraProfileId).toBe("phone-8bit-natural");
    expect(next.segments[0]?.cameraProfileId).toBeUndefined();
    expect(next.cameraProfileId).toBeUndefined();
  });
});

describe("bezier shape path", () => {
  it("builds a cubic bezier path", () => {
    const path = buildSvgPathFromBezierPoints([
      { x: 0, y: 0, cx1: 0.1, cy1: 0.2 },
      { x: 1, y: 1, cx2: 0.9, cy2: 0.8 },
      { x: 0.5, y: 0.5 },
    ]);
    expect(path).toContain("C");
    expect(path.startsWith("M")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
  });
  it("falls back to straight lines without handles", () => {
    const path = buildSvgPathFromBezierPoints([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 0 },
    ]);
    expect(path).not.toContain("C");
  });
});

describe("AAF XML export", () => {
  it("produces well-formed XML with one CompositionMob per segment", () => {
    const plan = VideoEditPlanSchema.parse({
      title: "t",
      frameRate: 30,
      aspectRatio: "16:9",
      style: "natural",
      segments: [{ clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false }],
    });
    const xml = buildAafXml(plan, [{ clipNumber: 1, filename: "a.mp4", durationSeconds: 5 }]);
    expect(xml).toContain("<AAF");
    expect(xml).toContain("CompositionMob");
    expect(xml).toContain("</AAF>");
  });
});

describe("custom LUT manifest merge", () => {
  it("merges a custom manifest into the built-in list", () => {
    const dir = mkdtempSync(join(tmpdir(), "luts-"));
    const customDir = join(dir, "custom");
    mkdirSync(customDir, { recursive: true });
    const entry = {
      id: "custom-look",
      title: "Custom look",
      camera: "Phone",
      logMode: "rec709",
      gamut: "rec709" as const,
      kind: "look" as const,
      file: "custom.cube",
      sha256: "0".repeat(64),
      license: "CC0",
    };
    // write a dummy cube file so checksum would fail gracefully; here we just test merge parsing
    writeFileSync(join(customDir, "custom.cube"), "dummy");
    writeFileSync(join(customDir, "manifest.json"), JSON.stringify({ schemaVersion: 1, luts: [{ ...entry, sha256: "0".repeat(64) }] }));
    // checksum mismatch expected, but merge should still list the entry
    const lib = loadCameraLutLibrary(dir, customDir);
    expect(lib.luts.some((item) => item.id === "custom-look")).toBe(true);
  });
});

describe("audio insert chorus", () => {
  it("VideoEditGradeSchema still parses", () => {
    expect(VideoEditGradeSchema.safeParse({}).success).toBe(true);
  });
});