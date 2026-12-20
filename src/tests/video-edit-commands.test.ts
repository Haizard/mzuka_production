import { describe, expect, it } from "vitest";
import {
  VIDEO_EDIT_COMMAND_NAMES,
  applyVideoEditCommand,
  applyVideoEditCommands,
  listVideoEditCommands,
  type VideoEditCommandContext,
} from "../lib/video-edit-commands";
import { buildTextOverlaySvg, createManualVideoEditPlan, validateVideoEditPlan } from "../lib/video-edit-plan";

const durations = [8, 3];
const context: VideoEditCommandContext = { durations, hasMusicTrack: false };
const base = validateVideoEditPlan(createManualVideoEditPlan(durations), durations);

function run(name: string, params: unknown) {
  return applyVideoEditCommand(base, name, params, context);
}

describe("video edit commands", () => {
  it("edits pen polygons and SVG paths", () => {
    const added = run("shape.add", {
      kind: "polygon",
      points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.3, y: 0.4 }],
      startSeconds: 0,
      endSeconds: 1,
    });
    expect(added.shapes?.[0]?.points).toHaveLength(3);

    const withCurve = applyVideoEditCommand(added, "shape.update", {
      index: 0,
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.5, y: 0.1 },
        { x: 0.5, y: 0.5 },
        { x: 0.1, y: 0.5 },
      ],
    }, context);
    expect(validateVideoEditPlan(withCurve, durations).shapes?.[0]?.points).toHaveLength(4);

    const asPath = applyVideoEditCommand(withCurve, "shape.update", {
      index: 0,
      kind: "path",
      path: "M 0.1 0.1 C 0.3 0.2 0.4 0.3 0.5 0.1 Z",
    }, context);
    expect(validateVideoEditPlan(asPath, durations).shapes?.[0]?.path).toContain("C 0.3");
  });

  it("rejects polygon and path geometry that cannot render", () => {
    expect(() => run("shape.add", {
      kind: "polygon",
      points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }],
      startSeconds: 0,
      endSeconds: 1,
    })).toThrow();

    expect(() => validateVideoEditPlan({
      ...base,
      shapes: [{
        kind: "path",
        path: 'M 0 0 L 1 1" onload="alert(1)',
        color: "#000000",
        opacity: 1,
        rotation: 0,
        startSeconds: 0,
        endSeconds: 1,
      }],
    }, durations)).toThrow(/unsupported characters/);
  });

  it("publishes a self-describing catalogue", () => {
    expect(VIDEO_EDIT_COMMAND_NAMES).toEqual(expect.arrayContaining([
      "segment.split",
      "segment.rippleDelete",
      "segment.trim",
      "segment.grade",
      "overlay.add",
      "shape.add",
      "marker.add",
      "export.range",
      "transition.set",
    ]));

    const catalogue = listVideoEditCommands();
    const split = catalogue.find((command) => command.name === "segment.split");
    expect(split?.summary).toMatch(/Split/);
    expect(JSON.stringify(split?.params)).toContain("timeSeconds");

    const overlay = catalogue.find((command) => command.name === "overlay.add");
    expect(JSON.stringify(overlay?.params)).toContain("fontFamily");
  });

  it("edits the cut, timing and look", () => {
    const split = run("segment.split", { timeSeconds: 1 });
    expect(split.segments.length).toBe(base.segments.length + 1);

    const deleted = run("segment.rippleDelete", { index: 0 });
    expect(deleted.segments.length).toBe(base.segments.length - 1);

    expect(run("segment.speed", { index: 0, speed: 1.5 }).segments[0].speed).toBe(1.5);
    expect(run("segment.volume", { index: 0, volume: 0.5 }).segments[0].volume).toBe(0.5);

    const trimmed = run("segment.trim", { index: 0, startSeconds: 1, endSeconds: 2.5 });
    expect(trimmed.segments[0]).toMatchObject({ startSeconds: 1, endSeconds: 2.5 });

    const graded = run("segment.grade", { index: 0, grade: { contrast: 1.4, saturation: 0.8 } });
    expect(graded.segments[0].grade).toMatchObject({ contrast: 1.4, saturation: 0.8 });
    expect(graded.segments[0].grade?.exposure).toBe(base.segments[0].grade?.exposure ?? 0);

    const effected = run("segment.effect", { index: 0, effect: "mono", intensity: 0.6 });
    expect(effected.segments[0].effect).toBe("mono");
    expect(effected.segments[0].effectIntensity).toBe(0.6);

    const transitioned = run("transition.set", { transition: "dissolve", durationSeconds: 0.75 });
    expect(transitioned.transition).toBe("dissolve");
    expect(transitioned.transitionDurationSeconds).toBe(0.75);

    expect(run("plan.style", { style: "cinematic" }).style).toBe("cinematic");
  });

  it("keeps existing grade values when patching only one field (no default reset)", () => {
    const graded = applyVideoEditCommand(base, "segment.grade", { index: 0, grade: { contrast: 1.4 } }, context);
    const patched = applyVideoEditCommand(graded, "segment.grade", { index: 0, grade: { exposure: 0.5 } }, context);
    expect(patched.segments[0]?.grade?.exposure).toBe(0.5);
    expect(patched.segments[0]?.grade?.contrast).toBe(1.4);
  });

  it("supports real motion fields and overlay style updates", () => {
    const motion = run("segment.motion", { index: 0, motion: { scale: 1.2, rotation: 5, opacity: 0.9 } });
    expect(motion.segments[0]?.motion).toMatchObject({ scale: 1.2, rotation: 5, opacity: 0.9 });
    expect(() => run("segment.motion", { index: 0, motion: { push: 0.1 } as never })).toThrow();

    const titled = run("overlay.add", { text: "Hi", startSeconds: 0, endSeconds: 2, fontFamily: "sans" });
    const updated = applyVideoEditCommand(titled, "overlay.update", { index: 0, fontSizeRatio: 0.08, outlineWidth: 3, fontFamily: "kit:brand-1" }, context);
    expect(updated.overlays[0]).toMatchObject({ fontSizeRatio: 0.08, outlineWidth: 3, fontFamily: "kit:brand-1" });
  });

  it("supports shape path add and clears speed timing conflicts on segment.update", () => {
    const shaped = run("shape.add", { kind: "path", path: "M 0.1 0.1 L 0.9 0.1 L 0.9 0.9 Z", startSeconds: 0, endSeconds: 1 });
    expect(shaped.shapes?.[0]?.path).toContain("M 0.1");
    const sped = run("segment.speed", { index: 0, speed: 1.5 });
    const updated = applyVideoEditCommand(sped, "segment.update", { index: 0, speed: 1.25 }, context);
    expect(updated.segments[0]?.speed).toBe(1.25);
    expect(updated.segments[0]?.speedCurve).toBeUndefined();
  });

  it("keeps curves, detail, LUT, log conversion, secondary and wheels in grade patches", () => {
    const gradePatch = {
      exposure: 0.4,
      curves: { master: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
      detail: { denoise: { temporal: 1, spatial: 1, method: "hqdn3d" as const }, sharpen: { amount: 0.4, radius: 3, threshold: 2 } },
      lut: { id: "phone-natural-look", intensity: 0.5 },
      logConversion: { fromLogMode: "slog3" as const, exposureOffset: 0.1, lutId: "sony-slog3-to-rec709" },
      secondary: { colors: ["r" as const], hue: 10, saturation: 0.2, intensity: 0.1 },
      wheels: {
        shadows: { r: 0.1, g: 0, b: 0 },
        midtones: { r: 0, g: 0.1, b: 0 },
        highlights: { r: 0, g: 0, b: 0.1 },
      },
    };
    const graded = applyVideoEditCommand(base, "segment.grade", { index: 0, grade: gradePatch }, context);
    expect(graded.segments[0]?.grade).toMatchObject(gradePatch);

    const patched = applyVideoEditCommand(graded, "segment.grade", { index: 0, grade: { contrast: 1.2 } }, context);
    expect(patched.segments[0]?.grade?.contrast).toBe(1.2);
    expect(patched.segments[0]?.grade?.curves?.master).toHaveLength(2);
    expect(patched.segments[0]?.grade?.detail?.sharpen?.amount).toBe(0.4);
    expect(patched.segments[0]?.grade?.lut?.id).toBe("phone-natural-look");
    expect(patched.segments[0]?.grade?.logConversion?.lutId).toBe("sony-slog3-to-rec709");
    expect(patched.segments[0]?.grade?.secondary?.colors).toEqual(["r"]);
    expect(patched.segments[0]?.grade?.wheels?.shadows.r).toBe(0.1);

    const updated = applyVideoEditCommand(base, "segment.update", { index: 0, grade: gradePatch }, context);
    expect(updated.segments[0]?.grade).toMatchObject(gradePatch);
  });

  it("adds titles, plates, markers and an export range", () => {
    const titled = run("overlay.add", {
      text: "Chapter one",
      startSeconds: 0,
      endSeconds: 2,
      fontFamily: "serif",
      uppercase: true,
      outlineWidth: 2,
    });
    expect(titled.overlays).toHaveLength(1);
    expect(titled.overlays[0]).toMatchObject({
      text: "Chapter one",
      position: "bottom",
      fontFamily: "serif",
      uppercase: true,
    });

    const plated = run("shape.add", {
      kind: "ellipse",
      x: 0.1,
      y: 0.6,
      width: 0.3,
      height: 0.2,
      startSeconds: 0,
      endSeconds: 2,
    });
    expect(plated.shapes?.[0]).toMatchObject({ kind: "ellipse", color: "#000000", opacity: 1, rotation: 0 });

    const marked = run("marker.add", { timeSeconds: 2, label: "Chorus" });
    expect(marked.markers.at(-1)).toEqual({ timeSeconds: 2, label: "Chorus" });

    const ranged = run("export.range", { startSeconds: 1, endSeconds: 3 });
    expect(ranged.exportRange).toEqual({ startSeconds: 1, endSeconds: 3 });
    expect(run("export.rangeClear", {}).exportRange).toBeUndefined();
  });

  it("rejects unknown commands and bad parameters with a usable message", () => {
    expect(() => run("segment.explode", {})).toThrow(/Unknown command "segment\.explode"/);
    expect(() => run("segment.split", { timeSeconds: "soon" })).toThrow(/Command segment\.split is invalid: timeSeconds/);
    expect(() => run("segment.rippleDelete", { index: 99 })).toThrow(/index/);
    expect(() => run("segment.trim", { index: 0, startSeconds: 3, endSeconds: 1 }))
      .toThrow(/must end after it starts/);
    expect(() => run("segment.grade", { index: 0, grade: { contrast: 9 } })).toThrow(/grade\.contrast/);
  });

  it("applies a sequence and validates the result against the sources", () => {
    const next = applyVideoEditCommands(
      base,
      [
        { name: "segment.split", params: { timeSeconds: 2 } },
        { name: "transition.set", params: { transition: "dissolve", durationSeconds: 0.5 } },
        { name: "overlay.add", params: { text: "Hello", startSeconds: 0, endSeconds: 1.5 } },
        { name: "export.range", params: { startSeconds: 0.5, endSeconds: 2.5 } },
      ],
      context
    );
    expect(next.segments.length).toBe(base.segments.length + 1);
    expect(next.overlays).toHaveLength(1);
    expect(next.exportRange).toEqual({ startSeconds: 0.5, endSeconds: 2.5 });

    expect(() => applyVideoEditCommands(base, [], context)).toThrow(/at least one command/);
    expect(() => applyVideoEditCommands(
      base,
      [{ name: "export.range", params: { startSeconds: 0, endSeconds: 600 } }],
      context
    )).toThrow(/within the rendered video/);
  });
});

describe("title typography", () => {
  it("carries tracking, italic and small caps into the title card", () => {
    const decorated = applyVideoEditCommand(base, "overlay.add", {
      text: "Opening",
      startSeconds: 0,
      endSeconds: 2,
      letterSpacing: 0.08,
      italic: true,
      smallCaps: true,
    }, context);

    const overlay = decorated.overlays[0]!;
    expect(overlay).toMatchObject({ letterSpacing: 0.08, italic: true, smallCaps: true });

    const svg = buildTextOverlaySvg(overlay.text, overlay.position, decorated.aspectRatio, decorated.quality, overlay);
    expect(svg).toContain("letter-spacing=");
    expect(svg).toContain('font-style="italic"');
    expect(svg).toContain("font-variant-caps");

    const updated = applyVideoEditCommand(decorated, "overlay.update", {
      index: 0,
      letterSpacing: -0.02,
      italic: false,
    }, context);
    expect(updated.overlays[0]).toMatchObject({ letterSpacing: -0.02, italic: false });
  });
});
