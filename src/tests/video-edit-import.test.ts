import { describe, expect, it } from "vitest";
import { parseOtio, parseOtioJson } from "@/lib/video-edit-import";
import { buildOtio, type VideoEditInterchangeSource } from "@/lib/video-edit-interchange";
import { validateVideoEditPlan, type VideoEditPlan } from "@/lib/video-edit-plan";

const sources: VideoEditInterchangeSource[] = [
  { filename: "a.mp4", durationSeconds: 10 },
  { filename: "b.mp4", durationSeconds: 6 },
];

const plan: VideoEditPlan = validateVideoEditPlan({
  title: "Import test",
  aspectRatio: "16:9",
  frameRate: 30,
  quality: "preview",
  framing: "fit",
  style: "natural",
  audio: "original",
  musicVolume: 0.25,
  transition: "cut",
  transitionDurationSeconds: 0.3,
  segments: [
    { clipNumber: 1, startSeconds: 1, endSeconds: 4, speed: 1, volume: 0.8, hardCutAfter: true },
    { clipNumber: 2, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false },
  ],
  videoLayers: [],
  overlays: [],
  markers: [{ timeSeconds: 1.5, label: "Cue" }],
  tracks: [
    {
      id: "video-2",
      name: "V2",
      kind: "video",
      enabled: true,
      locked: false,
      solo: false,
      muted: false,
      clips: [{
        clipNumber: 2,
        sourceStartSeconds: 1,
        sourceEndSeconds: 3,
        timelineStartSeconds: 2.5,
        speed: 1,
        volume: 1,
      }],
    },
  ],
}, [10, 6]);

describe("OTIO import", () => {
  it("round-trips a plan through export and import", () => {
    const exported = buildOtio(plan, sources);
    const imported = parseOtio(exported, { filenames: ["a.mp4", "b.mp4"] });

    expect(imported.segments).toHaveLength(2);
    expect(imported.segments[0]).toMatchObject({
      clipNumber: 1,
      startSeconds: 1,
      endSeconds: 4,
      volume: 0.8,
    });
    expect(imported.segments[1]).toMatchObject({ clipNumber: 2, startSeconds: 0, endSeconds: 2 });
    expect(imported.tracks[0]).toMatchObject({ id: "video-1", kind: "video" });
    expect(imported.tracks[0]?.clips[0]).toMatchObject({
      clipNumber: 2,
      timelineStartSeconds: 2.5,
      sourceStartSeconds: 1,
      sourceEndSeconds: 3,
    });
    expect(imported.markers[0]?.label).toBe("Cue");
    expect(imported.transition).toBe("cut");
  });

  it("rebuilds a plan from the imported fields", () => {
    const imported = parseOtio(buildOtio(plan, sources), { filenames: ["a.mp4", "b.mp4"] });
    const rebuilt = validateVideoEditPlan({
      ...plan,
      segments: imported.segments,
      tracks: imported.tracks,
      markers: imported.markers,
    }, [10, 6]);
    expect(rebuilt.tracks?.[0]?.clips[0]?.timelineStartSeconds).toBe(2.5);
  });

  it("reports bad files and unmatched clips", () => {
    expect(() => parseOtioJson("{", { filenames: ["a.mp4"] })).toThrow(/not valid JSON/);
    expect(() => parseOtio({ OTIO_SCHEMA: "Timeline.1" }, { filenames: ["a.mp4"] }))
      .toThrow(/no tracks/);
    const unmatched = parseOtio({
      OTIO_SCHEMA: "Timeline.1",
      tracks: [{ OTIO_SCHEMA: "Track.1", name: "V1", kind: "Video", children: [
        {
          OTIO_SCHEMA: "Clip.1",
          name: "Unknown",
          source_range: { start_time: { rate: 30, value: 0 }, duration: { rate: 30, value: 30 } },
          media_reference: { target_url: "missing.mp4" },
        },
      ] }],
    }, { filenames: ["a.mp4"] });
    expect(unmatched.segments[0]?.clipNumber).toBe(1);
  });
});

import { buildFcpxml, buildXmeml } from "@/lib/video-edit-interchange";
import { parseFcpxml, parseFcpxmlTime, parseFcp7Xml, parseTimelineFile } from "@/lib/video-edit-import";

describe("Final Cut XML import", () => {
  it("round-trips FCPXML", () => {
    const xml = buildFcpxml(plan, sources, { width: 1280, height: 720 });
    const imported = parseFcpxml(xml, { filenames: ["a.mp4", "b.mp4"] });
    expect(imported.segments.length).toBeGreaterThanOrEqual(2);
    expect(imported.segments[0]?.clipNumber).toBe(1);
    expect(imported.segments[0]?.startSeconds).toBeCloseTo(1, 3);
    expect(imported.tracks[0]?.clips[0]?.timelineStartSeconds).toBeCloseTo(2.5, 3);
  });

  it("round-trips FCP7 XML", () => {
    const xml = buildXmeml(plan, sources);
    const imported = parseFcp7Xml(xml, { filenames: ["a.mp4", "b.mp4"] });
    expect(imported.frameRate).toBe(30);
    expect(imported.segments[0]?.clipNumber).toBe(1);
    expect(imported.segments[0]?.startSeconds).toBeCloseTo(1, 3);
    expect(imported.segments[1]?.clipNumber).toBe(2);
  });

  it("chooses the parser from the file content", () => {
    expect(parseTimelineFile(buildFcpxml(plan, sources, { width: 1280, height: 720 }), {
      filenames: ["a.mp4", "b.mp4"],
    }).segments.length).toBeGreaterThan(0);
    expect(parseTimelineFile(buildXmeml(plan, sources), {
      filenames: ["a.mp4", "b.mp4"],
    }).segments.length).toBeGreaterThan(0);
    expect(() => parseTimelineFile("<fcpxml version=\"1.9\"></fcpxml>", { filenames: ["a.mp4"] }))
      .toThrow(/spine/);
  });

  it("reads FCPXML time values", () => {
    expect(parseFcpxmlTime("1001/30000s", 30)).toBeCloseTo(0.033367, 5);
    expect(parseFcpxmlTime("5s", 30)).toBe(5);
    expect(parseFcpxmlTime("0s", 30)).toBe(0);
    expect(parseFcpxmlTime(undefined, 30)).toBe(0);
  });
});
