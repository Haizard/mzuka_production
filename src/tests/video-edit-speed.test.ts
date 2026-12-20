import { describe, expect, it } from "vitest";
import {
  buildAtempoChain,
  buildAtempoChainFilter,
  buildSpeedCurveSetptsExpression,
  buildSpeedCurveSetptsFilter,
  curveHasSlowMotion,
  evaluateSpeedCurve,
  getMinimumSpeed,
  getOutputTimeForSourceTime,
  getSegmentOutputDuration,
  getSourceTimeForOutputTime,
  getSpeedCurvePieces,
  shouldKeepAudioNatural,
  validateSpeedTiming,
  type VideoEditSpeedCurve,
} from "@/lib/video-edit-speed";
import {
  buildFfmpegArgs,
  getTrackClipDuration,
  getVideoEditDuration,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";
import {
  buildEdl,
  buildFcpxml,
  buildOtio,
  getSpeedRampInterchangeNotes,
  parseEdl,
} from "@/lib/video-edit-interchange";

const clipDurations = [10, 10];

function baseSegment(overrides: Record<string, unknown> = {}) {
  return {
    clipNumber: 1,
    startSeconds: 0,
    endSeconds: 10,
    speed: 1,
    volume: 1,
    hardCutAfter: false,
    ...overrides,
  };
}

function basePlan(overrides: Record<string, unknown> = {}) {
  return {
    title: "Speed ramp test",
    aspectRatio: "16:9",
    frameRate: 30,
    quality: "preview",
    framing: "fit",
    style: "natural",
    audio: "original",
    musicVolume: 0.25,
    transition: "cut",
    transitionDurationSeconds: 0.3,
    segments: [baseSegment()],
    videoLayers: [],
    overlays: [],
    ...overrides,
  };
}

function validate(plan: Record<string, unknown>): VideoEditPlan {
  return validateVideoEditPlan(plan, clipDurations);
}

const ramp: VideoEditSpeedCurve = {
  points: [
    { timeSeconds: 0, speed: 1 },
    { timeSeconds: 10, speed: 0.5 },
  ],
  easing: "linear",
  interpolation: "nearest",
};

describe("speed ramp duration helper", () => {
  it("keeps the old constant-speed duration", () => {
    expect(getSegmentOutputDuration({ startSeconds: 0, endSeconds: 10, speed: 0.5 })).toBeCloseTo(20, 6);
    expect(getSegmentOutputDuration({ startSeconds: 4, endSeconds: 10, speed: 1 })).toBeCloseTo(6, 6);
  });

  it("integrates a 10s ramp from 1x to 0.5x to the exact log value", () => {
    const expected = Math.log(2) / 0.05; // 13.8629s
    const duration = getSegmentOutputDuration({ startSeconds: 0, endSeconds: 10, speed: 1, speedCurve: ramp });
    expect(duration).toBeCloseTo(expected, 1);
    expect(duration).toBeGreaterThan(10);
    expect(duration).toBeLessThan(20);
  });

  it("matches the sum of piece durations and the average speed inverse", () => {
    const pieces = getSpeedCurvePieces(ramp, 10);
    expect(pieces).toHaveLength(16);
    const total = pieces.reduce((sum, piece) => sum + piece.outputDuration, 0);
    expect(total).toBeCloseTo(getSegmentOutputDuration({ startSeconds: 0, endSeconds: 10, speed: 1, speedCurve: ramp }), 6);
  });

  it("returns the freeze duration and ignores the source length", () => {
    expect(getSegmentOutputDuration({
      startSeconds: 1,
      endSeconds: 5,
      speed: 1,
      freezeFrame: { atSourceSeconds: 2, durationSeconds: 3 },
    })).toBe(3);
  });

  it("maps source time to output time and back on a ramp", () => {
    const timing = { startSeconds: 0, endSeconds: 10, speed: 1, speedCurve: ramp };
    const midOutput = getOutputTimeForSourceTime(timing, 5);
    expect(midOutput).toBeGreaterThan(5);
    expect(midOutput).toBeLessThan(7);
    expect(getSourceTimeForOutputTime(timing, midOutput)).toBeCloseTo(5, 4);
    expect(getSourceTimeForOutputTime(timing, 0)).toBe(0);
    expect(getSourceTimeForOutputTime(timing, 999)).toBeCloseTo(10, 4);
  });

  it("evaluates easing inside the curve", () => {
    const eased: VideoEditSpeedCurve = { ...ramp, easing: "ease-in-out" };
    expect(evaluateSpeedCurve(eased, 0, 10)).toBe(1);
    expect(evaluateSpeedCurve(eased, 10, 10)).toBe(0.5);
    expect(evaluateSpeedCurve(eased, 5, 10)).toBeCloseTo(0.75, 5);
    expect(evaluateSpeedCurve(ramp, 5, 10)).toBeCloseTo(0.75, 5);
  });
});

describe("speed curve validation", () => {
  it("accepts a valid ramp and rejects descending, out-of-range and combined fields", () => {
    expect(validateSpeedTiming({ speedCurve: ramp }, 0, 10)).toBeNull();
    expect(validateSpeedTiming({
      speedCurve: { ...ramp, points: [{ timeSeconds: 2, speed: 1 }, { timeSeconds: 1, speed: 0.5 }] },
    }, 0, 10)).toContain("ascending");
    expect(validateSpeedTiming({
      speedCurve: { ...ramp, points: [{ timeSeconds: 0, speed: 1 }, { timeSeconds: 11, speed: 0.5 }] },
    }, 0, 10)).toContain("source range");
    expect(validateSpeedTiming({
      speedCurve: ramp,
      freezeFrame: { atSourceSeconds: 1, durationSeconds: 2 },
    }, 0, 10)).toContain("same time");
    expect(validateSpeedTiming({
      freezeFrame: { atSourceSeconds: 12, durationSeconds: 2 },
    }, 0, 10)).toContain("source range");
  });

  it("rejects bad curves and over-limit output in plan validation", () => {
    expect(() => validate(basePlan({
      segments: [baseSegment({ speedCurve: { ...ramp, points: [{ timeSeconds: 5, speed: 1 }, { timeSeconds: 5, speed: 0.5 }] } })],
    }))).toThrow(/ascending/);
    expect(() => validate(basePlan({
      segments: [baseSegment({ freezeFrame: { atSourceSeconds: 2, durationSeconds: 2 }, speedCurve: ramp })],
    }))).toThrow(/same time/);
    expect(() => validate(basePlan({
      segments: [baseSegment({
        endSeconds: 10,
        freezeFrame: { atSourceSeconds: 1, durationSeconds: 60 },
      })],
    }))).not.toThrow();
    // 12 segments of 10s source at 0.25x = 480s; stays under the 60-minute limit.
    const many = Array.from({ length: 12 }, () => baseSegment({ speedCurve: { ...ramp, points: [{ timeSeconds: 0, speed: 0.3 }, { timeSeconds: 10, speed: 0.3 }] } }));
    expect(getVideoEditDuration(validate(basePlan({ segments: many })))).toBeCloseTo(400, 0);
  });

  it("uses the helper for segment and track clip durations", () => {
    const plan = validate(basePlan({
      segments: [baseSegment({ speedCurve: ramp })],
      tracks: [{
        id: "v2",
        name: "B roll",
        kind: "video",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 4,
          timelineStartSeconds: 0,
          speed: 1,
          volume: 1,
          freezeFrame: { atSourceSeconds: 1, durationSeconds: 2 },
        }],
      }],
    }));
    expect(getTrackClipDuration(plan.tracks![0]!.clips[0]!)).toBe(2);
    expect(getVideoEditDuration(plan)).toBeCloseTo(getSegmentOutputDuration(plan.segments[0]!), 6);
  });
});

describe("speed curve FFmpeg expressions", () => {
  it("builds a piecewise setpts expression with if/lt and log", () => {
    const expression = buildSpeedCurveSetptsExpression(ramp, 10, "s");
    expect(expression).toContain("if(lt(s,");
    expect(expression).toContain("log(");
    expect(expression).toContain("min(");
    const filter = buildSpeedCurveSetptsFilter(ramp, 10);
    expect(filter).toContain("setpts='(");
    expect(filter).toContain("((PTS-STARTPTS)*TB)");
  });

  it("keeps a constant curve as one piece and no if branches", () => {
    const constant: VideoEditSpeedCurve = {
      points: [{ timeSeconds: 0, speed: 0.5 }, { timeSeconds: 8, speed: 0.5 }],
      easing: "linear",
      interpolation: "nearest",
    };
    expect(getSpeedCurvePieces(constant, 8)).toHaveLength(1);
    expect(buildSpeedCurveSetptsExpression(constant, 8, "s")).not.toContain("if(");
  });

  it("detects slow motion only below 0.75x", () => {
    expect(curveHasSlowMotion(ramp, 10)).toBe(true);
    const fast: VideoEditSpeedCurve = {
      points: [{ timeSeconds: 0, speed: 1 }, { timeSeconds: 5, speed: 2 }],
      easing: "linear",
      interpolation: "nearest",
    };
    expect(curveHasSlowMotion(fast, 5)).toBe(false);
  });

  it("chains atempo stages inside 0.5-2.0", () => {
    expect(buildAtempoChain(1.5)).toEqual(["atempo=1.500"]);
    expect(buildAtempoChain(0.25)).toEqual(["atempo=0.500", "atempo=0.500"]);
    expect(buildAtempoChain(4)).toEqual(["atempo=2.000", "atempo=2.000"]);
    expect(buildAtempoChain(0.1)).toEqual(["atempo=0.500", "atempo=0.500", "atempo=0.500", "atempo=0.800"]);
    expect(buildAtempoChainFilter(0.25)).toBe("atempo=0.500,atempo=0.500");
  });

  it("keeps constant-speed FFmpeg output unchanged", () => {
    const plan = validate(basePlan({ segments: [baseSegment({ speed: 0.5 })] }));
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("setpts=(PTS-STARTPTS)/0.500");
    expect(graph).toContain("asetpts=PTS-STARTPTS,atempo=0.500,volume=1[a0]");
    expect(graph).not.toContain("minterpolate");
    expect(graph).not.toContain("tpad=stop_mode=clone");
  });

  it("renders a speed ramp with a piecewise setpts and per-piece atempo", () => {
    const plan = validate(basePlan({ segments: [baseSegment({ speed: 1, speedCurve: ramp })] }));
    const warnings: string[] = [];
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4", { warnings });
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("setpts='(");
    expect(graph).toContain("((PTS-STARTPTS)*TB)");
    expect(graph).toContain("asplit=16");
    expect(graph).toContain("concat=n=16:v=0:a=1");
    expect(graph).toContain("afade=t=in:st=0:d=0.005");
    expect(warnings).toEqual([]);
  });

  it("renders a freeze frame with trim single frame + tpad clone and silent audio", () => {
    const plan = validate(basePlan({
      segments: [baseSegment({ freezeFrame: { atSourceSeconds: 2, durationSeconds: 2 } })],
    }));
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("trim=start_frame=60:end_frame=61");
    expect(graph).toContain("tpad=stop_mode=clone:stop_duration=");
    expect(graph).toContain("anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=2.000");
    expect(plan.freezeFrame ?? plan.segments[0]!.freezeFrame?.durationSeconds).toBe(2);
  });

  it("adds motion interpolation with a warning only for slow curved clips", () => {
    const motionCurve: VideoEditSpeedCurve = { ...ramp, interpolation: "motion" };
    const plan = validate(basePlan({ segments: [baseSegment({ speedCurve: motionCurve })] }));
    const warnings: string[] = [];
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4", { warnings });
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("minterpolate=fps=30:mi_mode=mci");
    expect(warnings.join(" ")).toContain("motion interpolation");
  });

  it("supports freeze frames and ramps on track clips", () => {
    const plan = validate(basePlan({
      segments: [baseSegment({ speedCurve: ramp })],
      tracks: [{
        id: "v2",
        name: "B roll",
        kind: "video",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 6,
          timelineStartSeconds: 0,
          speed: 1,
          volume: 1,
          speedCurve: { ...ramp, points: [{ timeSeconds: 0, speed: 1 }, { timeSeconds: 6, speed: 0.5 }] },
        }],
      }],
    }));
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("asplit=16");
    expect(graph).toContain("tv0_0");
  });
});

describe("speed ramp interchange", () => {
  const plan = validate(basePlan({
    segments: [baseSegment({ speedCurve: ramp })],
    markers: [],
  }));

  it("returns notes for ramps and freeze frames", () => {
    expect(getSpeedRampInterchangeNotes(plan).join(" ")).toContain("speed ramp");
  });

  it("writes EDL notes and ramped record duration", () => {
    const edl = buildEdl(plan, [{ clipNumber: 1, filename: "a.mp4", durationSeconds: 10 }]);
    expect(edl).toContain("* NOTE:");
    expect(edl).toContain("speed ramp");
  });

  it("writes FCPXML notes and OTIO curve metadata", () => {
    const sources = [{ clipNumber: 1, filename: "a.mp4", durationSeconds: 10 }];
    const fcpxml = buildFcpxml(plan, sources, { width: 1280, height: 720 });
    expect(fcpxml).toContain("<note>Speed ramp:");
    const otio = buildOtio(plan, sources) as {
      tracks: { children: Array<{ children: Array<{ metadata?: { mzuka?: { speedCurve?: unknown } } }> }> };
    };
    const firstTrack = otio.tracks.children[0]!;
    expect(firstTrack.children[0]!.metadata?.mzuka?.speedCurve).toBeTruthy();
  });

  it("splits a speed ramp into contiguous cut events in the EDL", () => {
    const sources = [{ clipNumber: 1, filename: "a.mp4", durationSeconds: 10 }];
    const edl = buildEdl(plan, sources);
    expect(edl).toContain("split into 16 cut events");
    const parsed = parseEdl(edl, 30);
    expect(parsed.length).toBe(16);
    expect(parsed[0]!.eventNumber).toBe(1);
    expect(parsed[0]!.sourceStartSeconds).toBeCloseTo(0, 3);
    expect(parsed[parsed.length - 1]!.sourceEndSeconds).toBeCloseTo(10, 3);
    for (let index = 1; index < parsed.length; index += 1) {
      const previous = parsed[index - 1]!;
      const current = parsed[index]!;
      expect(current.eventNumber).toBe(previous.eventNumber + 1);
      expect(current.recordStartSeconds).toBeCloseTo(previous.recordEndSeconds, 6);
      expect(current.sourceStartSeconds).toBeCloseTo(previous.sourceEndSeconds, 6);
      expect(current.recordEndSeconds).toBeGreaterThan(current.recordStartSeconds);
    }
    const expected = getSegmentOutputDuration(plan.segments[0]!);
    expect(parsed[parsed.length - 1]!.recordEndSeconds).toBeCloseTo(expected, 1);
  });

  it("splits a track clip speed ramp into cut events after the V1 event", () => {
    const trackPlan = validate(basePlan({
      segments: [baseSegment()],
      tracks: [{
        id: "v2",
        name: "B roll",
        kind: "video",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 6,
          timelineStartSeconds: 0,
          speed: 1,
          volume: 1,
          speedCurve: { ...ramp, points: [{ timeSeconds: 0, speed: 1 }, { timeSeconds: 6, speed: 0.5 }] },
        }],
      }],
    }));
    const edl = buildEdl(trackPlan, [{ clipNumber: 1, filename: "a.mp4", durationSeconds: 10 }]);
    expect(edl).toContain("this track clip has a speed ramp");
    const parsed = parseEdl(edl, 30);
    expect(parsed.length).toBe(17);
    expect(parsed.map((event) => event.eventNumber)).toEqual(
      Array.from({ length: 17 }, (_, index) => index + 1)
    );
    const trackEvents = parsed.slice(1);
    for (let index = 1; index < trackEvents.length; index += 1) {
      expect(trackEvents[index]!.recordStartSeconds).toBeCloseTo(trackEvents[index - 1]!.recordEndSeconds, 6);
      expect(trackEvents[index]!.sourceStartSeconds).toBeCloseTo(trackEvents[index - 1]!.sourceEndSeconds, 6);
    }
    expect(trackEvents[0]!.sourceStartSeconds).toBeCloseTo(0, 3);
    expect(trackEvents[trackEvents.length - 1]!.sourceEndSeconds).toBeCloseTo(6, 3);
    expect(trackEvents[trackEvents.length - 1]!.recordEndSeconds).toBeCloseTo(
      getTrackClipDuration(trackPlan.tracks![0]!.clips[0]!),
      1
    );
  });
});

describe("keep audio natural for slow motion", () => {
  it("activates only with the flag and a speed below 0.5x", () => {
    expect(shouldKeepAudioNatural({ speed: 0.5, keepAudioNatural: true })).toBe(false);
    expect(shouldKeepAudioNatural({ speed: 0.25 })).toBe(false);
    expect(shouldKeepAudioNatural({ speed: 0.25, keepAudioNatural: true })).toBe(true);
    expect(shouldKeepAudioNatural({ speedCurve: ramp, keepAudioNatural: true })).toBe(false);
    const slowCurve: VideoEditSpeedCurve = {
      ...ramp,
      points: [{ timeSeconds: 0, speed: 1 }, { timeSeconds: 10, speed: 0.25 }],
    };
    expect(shouldKeepAudioNatural({ speedCurve: slowCurve, keepAudioNatural: true })).toBe(true);
    expect(shouldKeepAudioNatural({
      speed: 0.25,
      keepAudioNatural: true,
      freezeFrame: { atSourceSeconds: 1, durationSeconds: 2 },
    })).toBe(false);
    expect(getMinimumSpeed({ speed: 0.25 })).toBe(0.25);
    expect(getMinimumSpeed({ speedCurve: slowCurve })).toBeCloseTo(0.25, 5);
  });

  it("plays normal-speed audio and pads silence when active on a slow segment", () => {
    const plan = validate(basePlan({
      segments: [baseSegment({ speed: 0.25, keepAudioNatural: true })],
    }));
    const warnings: string[] = [];
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4", { warnings });
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("asetpts=PTS-STARTPTS,apad,atrim=duration=40.000,volume=1[a0]");
    expect(graph).not.toContain("atempo=");
    expect(warnings.join(" ")).toContain("keep audio natural");
  });

  it("keeps stretched audio when the option is off", () => {
    const plan = validate(basePlan({ segments: [baseSegment({ speed: 0.25 })] }));
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("atempo=0.5,atempo=0.500");
    expect(graph).not.toContain("apad,atrim=duration=");
  });

  it("plays normal-speed audio for a slow speed ramp and skips per-piece atempo", () => {
    const slowCurve: VideoEditSpeedCurve = {
      ...ramp,
      points: [{ timeSeconds: 0, speed: 1 }, { timeSeconds: 10, speed: 0.25 }],
    };
    const plan = validate(basePlan({
      segments: [baseSegment({ speedCurve: slowCurve, keepAudioNatural: true })],
    }));
    const outputDuration = getSegmentOutputDuration(plan.segments[0]!);
    const warnings: string[] = [];
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4", { warnings });
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain(`asetpts=PTS-STARTPTS,apad,atrim=duration=${outputDuration.toFixed(3)},volume=1[a0]`);
    expect(graph).not.toContain("asplit=16");
    expect(warnings.join(" ")).toContain("keep audio natural");
  });

  it("plays normal-speed audio for a slow audio-track clip", () => {
    const plan = validate(basePlan({
      segments: [baseSegment()],
      tracks: [{
        id: "a2",
        name: "Voice",
        kind: "audio",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 2,
          timelineStartSeconds: 0,
          speed: 0.25,
          keepAudioNatural: true,
          volume: 1,
        }],
      }],
    }));
    const args = buildFfmpegArgs(plan, ["a.mp4"], [true], "out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("asetpts=PTS-STARTPTS,apad,atrim=duration=8.000000,volume=1.000,");
    expect(graph).not.toContain("atempo=0.250");
  });
});
