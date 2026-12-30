import { describe, expect, it } from "vitest";
import {
  buildProceduralConcatList,
  buildProceduralPilotSceneSource,
  calculateFrameRanges,
  orderCompletedProceduralSegments,
  ProceduralPilotManifestSchema,
  validateProceduralSceneSource,
} from "@/lib/procedural-render";

describe("procedural browser render foundation", () => {
  it("creates resumable 24 fps frame ranges", () => {
    expect(calculateFrameRanges(120, 24)).toEqual([
      { frameStart: 0, frameEnd: 23 },
      { frameStart: 24, frameEnd: 47 },
      { frameStart: 48, frameEnd: 71 },
      { frameStart: 72, frameEnd: 95 },
      { frameStart: 96, frameEnd: 119 },
    ]);
  });

  it("assembles completed segment references in frame order and waits for every output", () => {
    const segments = [
      { frameStart: 24, frameEnd: 47, status: "COMPLETED", outputKey: "second.mp4", outputProvider: "LOCAL" },
      { frameStart: 0, frameEnd: 23, status: "COMPLETED", outputKey: "first.mp4", outputProvider: "LOCAL" },
    ];
    expect(orderCompletedProceduralSegments(segments, 48)?.map((segment) => segment.outputKey))
      .toEqual(["first.mp4", "second.mp4"]);
    expect(orderCompletedProceduralSegments([
      ...segments,
      { frameStart: 48, frameEnd: 71, status: "PROCESSING", outputKey: null, outputProvider: null },
    ], 72)).toBeNull();
    expect(orderCompletedProceduralSegments([
      segments[0]!,
      { ...segments[1]!, frameEnd: 22 },
    ], 48)).toBeNull();
  });

  it("builds the concat manifest in Windows-compatible frame order", () => {
    expect(buildProceduralConcatList([
      "C:\\render\\part-00000.mp4",
      "C:\\render\\part-00001.mp4",
    ])).toBe("file 'C:/render/part-00000.mp4'\nfile 'C:/render/part-00001.mp4'");
  });

  it("validates a bounded pilot manifest", () => {
    expect(ProceduralPilotManifestSchema.safeParse({
      schemaVersion: "1",
      runtimeVersion: "1",
      sceneId: "pilot",
      title: "Pilot",
      fps: 24,
      durationFrames: 120,
      resolution: { width: 1280, height: 720 },
      entry: "scene.js",
      deterministicSeed: 481516,
      assets: [],
    }).success).toBe(true);
  });

  it("provides a deterministic Three.js pilot scene", () => {
    const source = buildProceduralPilotSceneSource();
    expect(source).toContain("createProceduralScene");
    expect(source).toContain("renderFrame");
    expect(source).toContain("dispose");
  });

  it("accepts the bounded scene runtime entrypoint", async () => {
    expect(await validateProceduralSceneSource(buildProceduralPilotSceneSource()))
      .toEqual({ valid: true, errors: [] });
  });

  it("rejects network, dynamic-code, nondeterministic, and non-Three constructors", async () => {
    const source = `export function createProceduralScene({THREE,canvas,width,height,fps,seed}) {
      fetch("https://example.com");
      Math.random();
      new Date();
      return { renderFrame(frame) {} };
    }`;
    const result = await validateProceduralSceneSource(source);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/fetch|Math\\.random|Date|Constructors/);
  });

  it("rejects imports and additional module entrypoints", async () => {
    expect((await validateProceduralSceneSource(
      'import { readFile } from "node:fs"; export function createProceduralScene({THREE}) { return {}; }'
    )).valid).toBe(false);
    expect((await validateProceduralSceneSource(
      "export function createProceduralScene({THREE}) { return {}; } export const extra = 1;"
    )).valid).toBe(false);
  });

  it("rejects undeclared durationSeconds and accepts it when supplied by the runtime", async () => {
    const undeclared = `export function createProceduralScene({THREE,canvas,width,height,fps,seed}) {
      return { renderFrame(frame) { return frame / Math.max(1, durationSeconds * fps); } };
    }`;
    const undeclaredResult = await validateProceduralSceneSource(undeclared);
    expect(undeclaredResult.valid).toBe(false);
    expect(undeclaredResult.errors.join(" ")).toMatch(/durationSeconds/);

    const declared = `export function createProceduralScene({THREE,canvas,width,height,fps,seed,durationSeconds}) {
      return { renderFrame(frame) { return frame / Math.max(1, durationSeconds * fps); } };
    }`;
    expect(await validateProceduralSceneSource(declared)).toEqual({ valid: true, errors: [] });
  });
});
