import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { describe, expect, it } from "vitest";
import { applyVideoEditCommand } from "@/lib/video-edit-commands";
import {
  buildFfmpegArgs,
  getRenderableTracks,
  getVideoEditDuration,
  snapSecondsToFrame,
  validateVideoEditPlan,
  type VideoEditPlan,
} from "@/lib/video-edit-plan";
import {
  addEditAt,
  createTrack,
  extractTrackRange,
  flattenNestedSequence,
  insertTrackClip,
  liftTrackRange,
  nestTrackRange,
  getTrackPatchTarget,
  insertTrackClipWithSyncLock,
  overwriteTrackClips,
  patchTrackTargeting,
  resolveMulticamCuts,
  rippleSyncLockedTracks,
  slipTrackClip,
  threePointEdit,
  trimTrackClipSource,
  trackClipDuration,
  trackClipEnd,
  type TrackClip,
} from "@/lib/video-edit-multitrack";

function runFfmpeg(args: string[], acceptFailure = false) {
  if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");

  return new Promise<string>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 || acceptFailure) resolve(stderr);
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr}`));
    });
  });
}

const basePlan: VideoEditPlan = {
  title: "Multi-track edit",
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
    { clipNumber: 1, startSeconds: 0, endSeconds: 2, speed: 1, volume: 1, hardCutAfter: false },
  ],
  videoLayers: [],
  overlays: [],
  markers: [],
};

function clip(overrides: Partial<TrackClip> = {}): TrackClip {
  return {
    clipNumber: 1,
    sourceStartSeconds: 0,
    sourceEndSeconds: 2,
    timelineStartSeconds: 0,
    speed: 1,
    volume: 1,
    ...overrides,
  };
}

describe("multi-track timeline", () => {
  it("trims, splits and preserves material around an overwrite", () => {
    const clips = [clip({ timelineStartSeconds: 0, sourceStartSeconds: 0, sourceEndSeconds: 10 })];
    const incoming = clip({
      clipNumber: 2,
      timelineStartSeconds: 0,
      sourceStartSeconds: 1,
      sourceEndSeconds: 3,
    });

    const overwritten = overwriteTrackClips(clips, incoming, 4);
    expect(overwritten).toHaveLength(3);
    expect(overwritten[0]).toMatchObject({
      timelineStartSeconds: 0,
      sourceStartSeconds: 0,
      sourceEndSeconds: 4,
    });
    expect(overwritten[1]).toMatchObject({
      timelineStartSeconds: 4,
      clipNumber: 2,
      sourceStartSeconds: 1,
      sourceEndSeconds: 3,
    });
    expect(overwritten[2]).toMatchObject({
      timelineStartSeconds: 6,
      sourceStartSeconds: 6,
      sourceEndSeconds: 10,
    });
    expect(overwritten.map(trackClipEnd)).toEqual([4, 6, 10]);
  });

  it("ripples later clips right on insert and splits material at the playhead", () => {
    const clips = [
      clip({ timelineStartSeconds: 0, sourceStartSeconds: 0, sourceEndSeconds: 4 }),
      clip({ clipNumber: 2, timelineStartSeconds: 4, sourceStartSeconds: 0, sourceEndSeconds: 2 }),
    ];

    const inserted = insertTrackClip(
      clips,
      clip({ clipNumber: 3, sourceStartSeconds: 0, sourceEndSeconds: 1 }),
      2
    );

    expect(inserted.map((entry) => entry.timelineStartSeconds)).toEqual([0, 2, 3, 5]);
    expect(inserted[1]).toMatchObject({ clipNumber: 3, sourceEndSeconds: 1 });
    expect(inserted[2]).toMatchObject({ clipNumber: 1, sourceStartSeconds: 2, sourceEndSeconds: 4 });
    expect(inserted[3]).toMatchObject({ clipNumber: 2, sourceStartSeconds: 0 });
    expect(inserted[3].timelineStartSeconds).toBe(5);
  });

  it("leaves a gap on lift and closes it on extract", () => {
    const clips = [
      clip({ timelineStartSeconds: 0, sourceStartSeconds: 0, sourceEndSeconds: 5 }),
      clip({ clipNumber: 2, timelineStartSeconds: 5, sourceStartSeconds: 0, sourceEndSeconds: 3 }),
    ];

    const lifted = liftTrackRange(clips, 2, 4);
    expect(lifted.map((entry) => [entry.timelineStartSeconds, entry.sourceStartSeconds, entry.sourceEndSeconds]))
      .toEqual([[0, 0, 2], [4, 4, 5], [5, 0, 3]]);

    const extracted = extractTrackRange(clips, 2, 4);
    expect(extracted.map(trackClipEnd)).toEqual([2, 3, 6]);
    expect(extracted[2]).toMatchObject({ timelineStartSeconds: 3, clipNumber: 2 });
  });

  it("splits a clip at the playhead without changing its coverage", () => {
    const clips = [clip({ timelineStartSeconds: 1, sourceStartSeconds: 2, sourceEndSeconds: 6 })];
    const edited = addEditAt(clips, 3);
    expect(edited).toHaveLength(2);
    expect(edited[0]).toMatchObject({ timelineStartSeconds: 1, sourceStartSeconds: 2, sourceEndSeconds: 4 });
    expect(edited[1]).toMatchObject({ timelineStartSeconds: 3, sourceStartSeconds: 4, sourceEndSeconds: 6 });
    expect(trackClipDuration(edited[0])).toBeCloseTo(2, 6);
  });

  it("honours frame-aligned edit points", () => {
    const clips = [clip({ timelineStartSeconds: 0, sourceStartSeconds: 0, sourceEndSeconds: 2 })];
    const result = threePointEdit(clips, clip({ clipNumber: 2, sourceEndSeconds: 1 }), "overwrite", 1.017, 30);
    const placed = result.find((entry) => entry.clipNumber === 2);
    expect(placed?.timelineStartSeconds).toBe(snapSecondsToFrame(1.017, 30));
    expect(placed?.timelineStartSeconds).toBeCloseTo(31 / 30, 6);
  });

  it("resolves multicam cuts to ordinary synced clips", () => {
    const cuts = resolveMulticamCuts({
      angleClipNumbers: [1, 2],
      cuts: [
        { atSeconds: 0, angle: 0 },
        { atSeconds: 1.5, angle: 1 },
        { atSeconds: 3, angle: 0 },
      ],
      sourceEndSeconds: 6,
      frameRate: 30,
    });

    expect(cuts.map((entry) => entry.clipNumber)).toEqual([1, 2, 1]);
    expect(cuts.map((entry) => entry.sourceStartSeconds)).toEqual([0, 1.5, 3]);
    expect(cuts.map((entry) => entry.sourceEndSeconds)).toEqual([1.5, 3, 6]);
    expect(cuts.map((entry) => entry.timelineStartSeconds)).toEqual([0, 1.5, 3]);
  });

  it("rejects a multicam cut that names a missing angle", () => {
    expect(() => resolveMulticamCuts({
      angleClipNumbers: [1],
      cuts: [{ atSeconds: 0, angle: 3 }],
      sourceEndSeconds: 4,
    })).toThrow(/camera angle 4/);
  });

  it("nests a range into a compound sequence and flattens it back", () => {
    const clips = [
      clip({ timelineStartSeconds: 0, sourceStartSeconds: 0, sourceEndSeconds: 2 }),
      clip({ clipNumber: 2, timelineStartSeconds: 2, sourceStartSeconds: 0, sourceEndSeconds: 2 }),
      clip({ clipNumber: 3, timelineStartSeconds: 4, sourceStartSeconds: 0, sourceEndSeconds: 1 }),
    ];

    const { sequence, remaining } = nestTrackRange(clips, {
      trackId: "video-2",
      name: "Montage",
      startSeconds: 2,
      endSeconds: 4,
    });

    expect(remaining).toHaveLength(2);
    expect(sequence.clips).toHaveLength(1);
    expect(sequence.clips[0]).toMatchObject({ timelineStartSeconds: 0, clipNumber: 2 });
    expect(flattenNestedSequence(sequence)[0]?.timelineStartSeconds).toBe(2);

    const planWithNest = validateVideoEditPlan({
      ...basePlan,
      tracks: [{
        id: "video-2",
        name: "V2",
        kind: "video",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [],
      }],
      nestedSequences: [{
        id: "nest-1",
        name: "Montage",
        trackId: "video-2",
        timelineStartSeconds: 0.5,
        clips: [{ clipNumber: 2, sourceStartSeconds: 0, sourceEndSeconds: 1, timelineStartSeconds: 0.5, speed: 1, volume: 1 }],
      }],
    }, [4, 4]);

    const flattened = getRenderableTracks(planWithNest);
    expect(flattened[0]?.clips).toHaveLength(1);
    expect(flattened[0]?.clips[0]?.timelineStartSeconds).toBe(1);
    expect(planWithNest.nestedSequences).toHaveLength(1);
  });

  it("rejects overlapping clips and clips outside the program", () => {
    const track = {
      id: "video-2",
      name: "V2",
      kind: "video" as const,
      enabled: true,
      locked: false,
      solo: false,
      muted: false,
      clips: [
        { clipNumber: 1, sourceStartSeconds: 0, sourceEndSeconds: 1, timelineStartSeconds: 0.5, speed: 1, volume: 1 },
        { clipNumber: 1, sourceStartSeconds: 0, sourceEndSeconds: 1, timelineStartSeconds: 1, speed: 1, volume: 1 },
      ],
    };

    expect(() => validateVideoEditPlan({ ...basePlan, tracks: [track] }, [4]))
      .toThrow(/overlapping clips/);

    expect(() => validateVideoEditPlan({
      ...basePlan,
      tracks: [{ ...track, clips: [{ ...track.clips[0], timelineStartSeconds: 3 }] }],
    }, [4])).toThrow(/within the rendered video/);
  });

  it("builds composite and mix filters for video and audio tracks", () => {
    const planWithTracks = validateVideoEditPlan({
      ...basePlan,
      tracks: [
        {
          id: "video-2",
          name: "V2",
          kind: "video",
          enabled: true,
          locked: false,
          solo: false,
          muted: false,
          opacity: 0.5,
          clips: [{
            clipNumber: 2,
            sourceStartSeconds: 0,
            sourceEndSeconds: 1,
            timelineStartSeconds: 0.5,
            speed: 1,
            volume: 1,
            effect: "mono",
          }],
        },
        {
          id: "audio-2",
          name: "A2",
          kind: "audio",
          enabled: true,
          locked: false,
          solo: false,
          muted: false,
          volume: 0.8,
          pan: 0.5,
          clips: [{
            clipNumber: 2,
            sourceStartSeconds: 0,
            sourceEndSeconds: 1,
            timelineStartSeconds: 1,
            speed: 1,
            volume: 0.5,
          }],
        },
      ],
    }, [4, 4]);

    const args = buildFfmpegArgs(planWithTracks, ["/tmp/a.mp4", "/tmp/b.mp4"], [false, true], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("colorchannelmixer=aa=0.500[tv0_0]");
    expect(graph).toContain("[tv0_0]overlay=0:0:eof_action=pass");
    expect(graph).toContain("hue=s=0");
    expect(graph).toContain("volume=0.500");
    expect(graph).toContain("volume=0.800");
    expect(graph).toContain("pan=stereo|c0=0.500*c0|c1=1.000*c1");
    expect(graph).toContain("adelay=delays=1000:all=1[ta1_0]");
    expect(graph).toContain(
      "amix=inputs=2:duration=first:dropout_transition=0:normalize=0[atracks]"
    );
  });

  it("skips muted, disabled and non-solo tracks", () => {
    const planWithTracks = validateVideoEditPlan({
      ...basePlan,
      tracks: [
        {
          id: "video-2",
          name: "V2",
          kind: "video",
          enabled: true,
          locked: false,
          solo: true,
          muted: false,
          clips: [{ clipNumber: 2, sourceStartSeconds: 0, sourceEndSeconds: 1, timelineStartSeconds: 0, speed: 1, volume: 1 }],
        },
        {
          id: "video-3",
          name: "V3",
          kind: "video",
          enabled: true,
          locked: false,
          solo: false,
          muted: false,
          clips: [{ clipNumber: 2, sourceStartSeconds: 0, sourceEndSeconds: 1, timelineStartSeconds: 1, speed: 1, volume: 1 }],
        },
        {
          id: "audio-2",
          name: "A2",
          kind: "audio",
          enabled: true,
          locked: false,
          solo: false,
          muted: true,
          clips: [{ clipNumber: 2, sourceStartSeconds: 0, sourceEndSeconds: 1, timelineStartSeconds: 0, speed: 1, volume: 1 }],
        },
      ],
    }, [4, 4]);

    const args = buildFfmpegArgs(planWithTracks, ["/tmp/a.mp4", "/tmp/b.mp4"], [false, true], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("[tv0_0]");
    expect(graph).not.toContain("[tv1_0]");
    expect(graph).not.toContain("adely");
  });

  it("builds insert, send, bus effect and automation chains", () => {
    const mixPlan = validateVideoEditPlan({
      ...basePlan,
      audioBuses: [{
        id: "verb",
        name: "Plate verb",
        kind: "fx",
        faderDb: -6,
        reverb: { decaySeconds: 1.2, wet: 0.35 },
      }, {
        id: "drumsub",
        name: "Drum submix",
        kind: "submix",
      }],
      tracks: [{
        id: "audio-2",
        name: "A2",
        kind: "audio",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        volume: 0.7,
        automation: "write",
        inserts: [
          { type: "highpass", frequency: 90 },
          { type: "compressor", thresholdDb: -20, ratio: 3, attackMs: 8, releaseMs: 180 },
          { type: "deesser" },
          { type: "limiter" },
        ],
        sends: [{ busId: "verb", levelDb: -10 }, { busId: "drumsub", levelDb: -6 }],
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 2,
          timelineStartSeconds: 0,
          speed: 1,
          volume: 0.5,
        }],
      }],
    }, [2]);

    const args = buildFfmpegArgs(mixPlan, ["/tmp/a.mp4"], [true], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];

    expect(graph).toContain("highpass=f=90");
    expect(graph).toContain("acompressor=threshold=-20.0dB:ratio=3.00:attack=8.0:release=180");
    expect(graph).toContain("deesser");
    expect(graph).toContain("alimiter=limit=0.95");
    expect(graph).toContain("asplit=3[trk0route0][trk0route1][trk0route2]");
    expect(graph).toContain("volume=0.3162[trk0send0]");
    expect(graph).toContain("volume=0.5012[trk0send1]");
    expect(graph).toContain("aecho=0.8:0.9:1200|1800:0.4|0.2");
    expect(graph).toContain("amix=inputs=2:weights=1 0.350:normalize=0[bus0mixed]");
    expect(graph).toContain("volume=0.5012[bus0fader]");
    expect(graph).toContain("amix=inputs=4:duration=first");
  });

  it("mutes and solos mix buses", () => {
    const base = {
      ...basePlan,
      audioBuses: [
        { id: "verb", name: "Verb", kind: "fx" as const, faderDb: -6, reverb: { decaySeconds: 0.8, wet: 0.3 } },
        { id: "sub", name: "Sub", kind: "submix" as const },
      ],
      tracks: [{
        id: "audio-2",
        name: "A2",
        kind: "audio" as const,
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        output: "sub",
        sends: [{ busId: "verb", levelDb: -10 }],
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 1,
          timelineStartSeconds: 0,
          speed: 1,
          volume: 1,
        }],
      }],
    };

    const graphFor = (buses: typeof base.audioBuses) => {
      const plan = validateVideoEditPlan({ ...base, audioBuses: buses }, [2]);
      const args = buildFfmpegArgs(plan, ["/tmp/a.mp4"], [true], "/tmp/out.mp4");
      return args[args.indexOf("-filter_complex") + 1]!;
    };

    const both = graphFor(base.audioBuses);
    expect(both).toContain("bus0in");
    expect(both).toContain("bus1in");

    const muted = graphFor([
      { ...base.audioBuses[0]! },
      { ...base.audioBuses[1]!, muted: true },
    ]);
    expect(muted).toContain("bus0in");
    expect(muted).not.toContain("bus1in");

    const soloVerb = graphFor([
      { ...base.audioBuses[0]!, solo: true },
      { ...base.audioBuses[1]! },
    ]);
    expect(soloVerb).toContain("bus0in");
    expect(soloVerb).not.toContain("bus1in");

    // A bus that feeds the soloed bus stays active.
    const soloSub = graphFor([
      { ...base.audioBuses[0]!, output: "sub" },
      { ...base.audioBuses[1]!, solo: true },
    ]);
    expect(soloSub).toContain("bus0in");
    expect(soloSub).toContain("bus1in");
  });

  it("applies bus mute and solo commands", () => {
    const plan = validateVideoEditPlan({
      ...basePlan,
      audioBuses: [{ id: "verb", name: "Verb", kind: "fx" }],
    }, [2]);
    const context = { durations: [2], hasMusicTrack: false };

    const muted = applyVideoEditCommand(plan, "bus.mute", { busId: "verb", muted: true }, context);
    expect(muted.audioBuses?.[0]?.muted).toBe(true);

    const soloed = applyVideoEditCommand(plan, "bus.solo", { busId: "verb", solo: true }, context);
    expect(soloed.audioBuses?.[0]?.solo).toBe(true);

    expect(() => applyVideoEditCommand(plan, "bus.mute", { busId: "nope", muted: true }, context))
      .toThrow(/does not exist/);
  });

  it("records and plays back fader automation", () => {
    const automated = validateVideoEditPlan({
      ...basePlan,
      tracks: [{
        id: "audio-2",
        name: "A2",
        kind: "audio",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        automation: "latch",
        volumeKeyframes: [
          { atSeconds: 0, volume: 0.2 },
          { atSeconds: 1, volume: 1 },
        ],
        clips: [{
          clipNumber: 1,
          sourceStartSeconds: 0,
          sourceEndSeconds: 2,
          timelineStartSeconds: 0,
          speed: 1,
          volume: 1,
        }],
      }],
    }, [2]);

    const args = buildFfmpegArgs(automated, ["/tmp/a.mp4"], [true], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("[trk0sum]volume='if(lt(t,1.000)");
    expect(graph).toContain(":eval=frame[trk0fader]");
  });

  it("rejects unknown buses, duplicate buses and unordered fader keyframes", () => {
    const audioTrack = {
      id: "audio-2",
      name: "A2",
      kind: "audio" as const,
      enabled: true,
      locked: false,
      solo: false,
      muted: false,
      clips: [],
    };

    expect(() => validateVideoEditPlan({
      ...basePlan,
      tracks: [{ ...audioTrack, sends: [{ busId: "missing", levelDb: -6 }] }],
    }, [2])).toThrow(/unknown mix bus/);

    expect(() => validateVideoEditPlan({
      ...basePlan,
      audioBuses: [
        { id: "a", name: "A", kind: "submix" },
        { id: "a", name: "A again", kind: "submix" },
      ],
    }, [2])).toThrow(/defined twice/);

    expect(() => validateVideoEditPlan({
      ...basePlan,
      tracks: [{
        ...audioTrack,
        volumeKeyframes: [{ atSeconds: 1, volume: 1 }, { atSeconds: 0.5, volume: 0.5 }],
      }],
    }, [2])).toThrow(/ascending time order/);
  });

  it("renders inserts, sends, a reverb bus and a submix in ffmpeg", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-mixer-test-"));
    try {
      const input = join(workspace, "a.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=2",
        "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000",
        "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        input,
      ]);

      const mixPlan = validateVideoEditPlan({
        ...basePlan,
        audioBuses: [
          { id: "verb", name: "Verb", kind: "fx", faderDb: -6, reverb: { decaySeconds: 0.8, wet: 0.3 } },
          { id: "delay", name: "Slap", kind: "fx", delay: { timeMs: 120, feedback: 0.25, wet: 0.2 } },
          { id: "sub", name: "Submix", kind: "submix", faderDb: -3 },
        ],
        tracks: [
          {
            id: "audio-2",
            name: "A2",
            kind: "audio",
            enabled: true,
            locked: false,
            solo: false,
            muted: false,
            volume: 0.8,
            inserts: [
              { type: "highpass", frequency: 100 },
              { type: "compressor", thresholdDb: -18, ratio: 4 },
            ],
            sends: [{ busId: "verb", levelDb: -8 }, { busId: "delay", levelDb: -12 }],
            clips: [{
              clipNumber: 1,
              sourceStartSeconds: 0,
              sourceEndSeconds: 2,
              timelineStartSeconds: 0,
              speed: 1,
              volume: 0.9,
            }],
          },
          {
            id: "audio-3",
            name: "A3",
            kind: "audio",
            enabled: true,
            locked: false,
            solo: false,
            muted: false,
            output: "sub",
            clips: [{
              clipNumber: 1,
              sourceStartSeconds: 0,
              sourceEndSeconds: 2,
              timelineStartSeconds: 0,
              speed: 1,
              volume: 0.4,
            }],
          },
        ],
      }, [2]);

      const output = join(workspace, "mixer.mp4");
      await runFfmpeg(buildFfmpegArgs(mixPlan, [input], [true], output));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const metadata = await runFfmpeg(
        ["-hide_banner", "-i", output, "-t", "0", "-f", "null", "-"],
        true
      );
      expect(metadata).toMatch(/Duration:\s*00:00:02\.00/);
      expect(metadata).toMatch(/Audio: aac/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }, 60_000);

  it("patches the next clip to the chosen video and audio track", () => {
    const tracks = [
      createTrack("video", 0),
      createTrack("video", 1),
      createTrack("audio", 0),
    ];

    expect(getTrackPatchTarget(tracks, undefined, "video")).toBe("video-1");
    const targeting = patchTrackTargeting(undefined, tracks[1]!);
    expect(targeting.videoTrackId).toBe("video-2");
    expect(targeting.audioTrackId).toBeUndefined();
    expect(getTrackPatchTarget(tracks, targeting, "video")).toBe("video-2");

    const patchedAudio = patchTrackTargeting(targeting, tracks[2]!);
    expect(patchedAudio).toEqual({ videoTrackId: "video-2", audioTrackId: "audio-1" });
    expect(getTrackPatchTarget(tracks, { audioTrackId: "gone" }, "audio")).toBe("audio-1");
  });

  it("ripples only sync-locked tracks on insert", () => {
    const tracks = [
      { ...createTrack("video", 0), clips: [
        clip({ timelineStartSeconds: 0, sourceStartSeconds: 0, sourceEndSeconds: 2 }),
        clip({ clipNumber: 2, timelineStartSeconds: 2, sourceStartSeconds: 0, sourceEndSeconds: 2 }),
      ] },
      { ...createTrack("video", 1), syncLock: true, clips: [
        clip({ clipNumber: 2, timelineStartSeconds: 3, sourceStartSeconds: 0, sourceEndSeconds: 1 }),
      ] },
      { ...createTrack("video", 2), clips: [
        clip({ clipNumber: 2, timelineStartSeconds: 3, sourceStartSeconds: 0, sourceEndSeconds: 1 }),
      ] },
    ];

    const rippled = rippleSyncLockedTracks(tracks, "video-1", 2, 1, 30);
    expect(rippled[1]?.clips[0]?.timelineStartSeconds).toBe(4);
    expect(rippled[2]?.clips[0]?.timelineStartSeconds).toBe(3);

    const inserted = insertTrackClipWithSyncLock(
      tracks,
      "video-1",
      clip({ clipNumber: 3, sourceEndSeconds: 1, timelineStartSeconds: 0 }),
      2,
      30
    );
    expect(inserted[0]?.clips.map((entry) => entry.timelineStartSeconds)).toEqual([0, 2, 3]);
    expect(inserted[0]?.clips[1]?.clipNumber).toBe(3);
    expect(inserted[1]?.clips[0]?.timelineStartSeconds).toBe(4);
    expect(inserted[2]?.clips[0]?.timelineStartSeconds).toBe(3);
  });

  it("trims a track clip edge and slips its source", () => {
    const original = clip({ timelineStartSeconds: 5, sourceStartSeconds: 2, sourceEndSeconds: 6 });

    const trimmedIn = trimTrackClipSource(original, "in", 3, 10, 30);
    expect(trimmedIn.sourceStartSeconds).toBe(3);
    expect(trimmedIn.sourceEndSeconds).toBe(6);
    expect(trimmedIn.timelineStartSeconds).toBe(6);

    const trimmedOut = trimTrackClipSource(original, "out", 4, 10, 30);
    expect(trimmedOut.sourceEndSeconds).toBe(4);
    expect(trimmedOut.timelineStartSeconds).toBe(5);

    const slipped = slipTrackClip(clip({ sourceStartSeconds: 0, sourceEndSeconds: 2 }), 1, 5, 30);
    expect(slipped.sourceStartSeconds).toBe(1);
    expect(slipped.sourceEndSeconds).toBe(3);
    expect(slipped.timelineStartSeconds).toBe(0);

    const clamped = slipTrackClip(clip({ sourceStartSeconds: 3, sourceEndSeconds: 5 }), 5, 5, 30);
    expect(clamped.sourceStartSeconds).toBe(3);
    expect(clamped.sourceEndSeconds).toBe(5);
  });

  it("applies track clip trim and slip commands", () => {
    const plan: VideoEditPlan = {
      ...basePlan,
      tracks: [{
        id: "video-2",
        name: "V2",
        kind: "video",
        enabled: true,
        locked: false,
        solo: false,
        muted: false,
        clips: [clip({ timelineStartSeconds: 1, sourceStartSeconds: 0, sourceEndSeconds: 2 })],
      }],
    };
    const context = { durations: [6], hasMusicTrack: false };

    const trimmed = applyVideoEditCommand(
      plan,
      "trackClip.trim",
      { trackId: "video-2", clipIndex: 0, edge: "out", deltaSeconds: -1 },
      context
    );
    expect(trimmed.tracks?.[0]?.clips[0]?.sourceEndSeconds).toBe(1);

    const slipped = applyVideoEditCommand(
      plan,
      "trackClip.slip",
      { trackId: "video-2", clipIndex: 0, deltaSeconds: 2 },
      context
    );
    expect(slipped.tracks?.[0]?.clips[0]?.sourceStartSeconds).toBe(2);
    expect(slipped.tracks?.[0]?.clips[0]?.sourceEndSeconds).toBe(4);

    expect(() => applyVideoEditCommand(
      plan,
      "trackClip.slip",
      { trackId: "video-9", clipIndex: 0, deltaSeconds: 1 },
      context
    )).toThrow(/has no clip/);
  });

  it("rejects a plan that patches a missing or wrong-kind track", () => {
    const track = {
      id: "video-2",
      name: "V2",
      kind: "video" as const,
      enabled: true,
      locked: false,
      solo: false,
      muted: false,
      clips: [],
    };

    expect(() => validateVideoEditPlan({
      ...basePlan,
      tracks: [track],
      targeting: { videoTrackId: "video-9" },
    }, [2])).toThrow(/does not exist/);

    expect(() => validateVideoEditPlan({
      ...basePlan,
      tracks: [track],
      targeting: { audioTrackId: "video-2" },
    }, [2])).toThrow(/is a video track/);

    const accepted = validateVideoEditPlan({
      ...basePlan,
      tracks: [{ ...track, syncLock: true }],
      targeting: { videoTrackId: "video-2" },
    }, [2]);
    expect(accepted.targeting?.videoTrackId).toBe("video-2");
    expect(accepted.tracks?.[0]?.syncLock).toBe(true);
  });

  it("renders video-track composites and audio-track mixes in ffmpeg", async () => {
    if (!ffmpegPath) throw new Error("ffmpeg-static has no binary for this platform.");
    const workspace = await mkdtemp(join(tmpdir(), "mg-video-multitrack-test-"));
    try {
      const first = join(workspace, "a.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=2",
        "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000",
        "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        first,
      ]);
      const second = join(workspace, "b.mp4");
      await runFfmpeg([
        "-y", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=orange:s=320x240:r=30:d=2",
        "-f", "lavfi", "-i", "sine=frequency=660:sample_rate=48000",
        "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        second,
      ]);

      const multitrack = validateVideoEditPlan({
        ...basePlan,
        tracks: [
          {
            id: "video-2",
            name: "V2",
            kind: "video",
            enabled: true,
            locked: false,
            solo: false,
            muted: false,
            opacity: 1,
            clips: [{
              clipNumber: 2,
              sourceStartSeconds: 0,
              sourceEndSeconds: 1,
              timelineStartSeconds: 0.5,
              speed: 1,
              volume: 1,
              grade: {
                exposure: 0.1,
                contrast: 1,
                saturation: 1,
                temperature: 0,
                tint: 0,
                highlights: 0,
                shadows: 0,
                vignette: 0,
              },
            }],
          },
          {
            id: "audio-2",
            name: "A2",
            kind: "audio",
            enabled: true,
            locked: false,
            solo: false,
            muted: false,
            volume: 0.6,
            clips: [{
              clipNumber: 2,
              sourceStartSeconds: 0.5,
              sourceEndSeconds: 1.5,
              timelineStartSeconds: 0.5,
              speed: 1,
              volume: 0.7,
            }],
          },
        ],
      }, [2, 2]);

      expect(getVideoEditDuration(multitrack)).toBe(2);
      const output = join(workspace, "multitrack.mp4");
      await runFfmpeg(buildFfmpegArgs(multitrack, [first, second], [true, true], output));
      expect((await stat(output)).size).toBeGreaterThan(0);
      await runFfmpeg(["-v", "error", "-i", output, "-f", "null", "-"]);
      const metadata = await runFfmpeg(
        ["-hide_banner", "-i", output, "-t", "0", "-f", "null", "-"],
        true
      );
      expect(metadata).toMatch(/Duration:\s*00:00:02\.00/);
      expect(metadata).toMatch(/Audio: aac/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }, 60_000);
});
