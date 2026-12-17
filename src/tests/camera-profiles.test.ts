import { describe, expect, it } from "vitest";
import {
  BUILT_IN_CAMERA_PROFILES,
  CameraProfileSchema,
  applyCameraProfileToPlan,
  buildCameraProfilePromptBlock,
  buildProfileGrade,
  captureCameraProfileSnapshots,
  clampGradeToProfileLimits,
  enforceCameraProfileAiRules,
  getCameraProfile,
  getCameraProfileFromPlan,
  getCameraProfileGradeBounds,
  parseStoredCameraProfile,
} from "@/lib/camera-profiles";
import {
  CameraLutManifestSchema,
  getCameraLutPaths,
  loadCameraLutManifest,
} from "@/lib/camera-luts";
import {
  VIDEO_EDIT_CODEC_OUTPUT,
  VideoEditGradeSchema,
  buildFfmpegArgs,
  buildSegmentLookFilters,
  parseVideoColorProbe,
  resolveVideoEditEncodeArgs,
  resolveVideoEditHdrPolicy,
  validateVideoEditPlan,
} from "@/lib/video-edit-plan";
import { getLogConversionCurvePoints } from "@/lib/video-log-conversion";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const basePlan = validateVideoEditPlan({
  title: "Preview",
  aspectRatio: "16:9",
  style: "natural",
  audio: "original",
  segments: [
    { clipNumber: 1, startSeconds: 0, endSeconds: 4 },
    { clipNumber: 2, startSeconds: 0, endSeconds: 4 },
  ],
  videoLayers: [],
  overlays: [],
  markers: [],
}, [4, 4], { hasMusicTrack: true });

describe("camera profiles", () => {
  it("ships valid built-in profiles with unique ids and slugs", () => {
    expect(BUILT_IN_CAMERA_PROFILES.length).toBeGreaterThanOrEqual(3);
    const ids = BUILT_IN_CAMERA_PROFILES.map((profile) => profile.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const profile of BUILT_IN_CAMERA_PROFILES) {
      expect(CameraProfileSchema.parse(profile)).toEqual(profile);
      expect(getCameraProfile(profile.id)).toEqual(profile);
      expect(getCameraProfile(profile.slug)).toEqual(profile);
    }
    expect(getCameraProfile("missing-profile")).toBeUndefined();
  });

  it("parses stored profile rows and keeps the row id and slug", () => {
    const source = BUILT_IN_CAMERA_PROFILES[0]!;
    const parsed = parseStoredCameraProfile({
      id: "studio-profile-1",
      slug: "studio-profile",
      definition: { ...source, id: "old-id", slug: "old-slug", isBuiltIn: true },
    });
    expect(parsed?.id).toBe("studio-profile-1");
    expect(parsed?.slug).toBe("studio-profile");
    expect(parsed?.isBuiltIn).toBe(false);
    expect(parseStoredCameraProfile({ id: "broken", slug: "broken", definition: { invalid: true } })).toBeUndefined();
  });

  it("rejects profile fields outside the allowed ranges", () => {
    const valid = BUILT_IN_CAMERA_PROFILES[0]!;
    expect(() => CameraProfileSchema.parse({
      ...valid,
      identity: { ...valid.identity, bitDepth: 9 },
    })).toThrow();
    expect(() => CameraProfileSchema.parse({
      ...valid,
      grade: {
        ...valid.grade,
        base: { ...valid.grade.base, exposure: 5 },
      },
    })).toThrow();
    expect(() => CameraProfileSchema.parse({ ...valid, slug: "Bad Slug" })).toThrow();
  });

  it("builds a schema-valid grade with log conversion, curves and detail in render order", () => {
    const profile = getCameraProfile("sony-fx3-slog3")!;
    const grade = buildProfileGrade(profile);
    expect(VideoEditGradeSchema.parse(grade)).toEqual(grade);
    expect(grade.logConversion?.fromLogMode).toBe("slog3");

    const filters = buildSegmentLookFilters({ grade });
    const order = [
      "curves=master='0.000/0.000 0.100/0.021", // log conversion first
      "eq=brightness=",
      "colorbalance=",
      "curves=master='0.000/0.000 0.250/0.220",
      "hqdn3d=",
      "unsharp=",
      "vignette=angle=",
    ].reduce<string[]>((positions, needle) => {
      const index = filters.indexOf(needle);
      expect(index, `missing ${needle} in ${filters}`).toBeGreaterThanOrEqual(0);
      positions.push(String(index));
      return positions;
    }, []);
    // Every found position must be in ascending order, so the filter string follows the documented chain.
    expect(order).toEqual([...order].sort((left, right) => Number(left) - Number(right)));
  });

  it("emits no conversion curve for Rec.709 and no filters for an untouched grade", () => {
    expect(getLogConversionCurvePoints("rec709", 0.5)).toEqual([]);
    expect(buildSegmentLookFilters({ grade: { ...buildProfileGrade(getCameraProfile("phone-8bit-natural")!) } }))
      .not.toContain("logConversion");
    const neutral = buildProfileGrade({
      ...getCameraProfile("phone-8bit-natural")!,
      grade: { base: {} },
    });
    expect(buildSegmentLookFilters({ grade: neutral })).toBe("");
  });

  it("supports per-channel curves, numeric detail and a LUT path", () => {
    const filters = buildSegmentLookFilters({
      grade: {
        exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0,
        highlights: 0, shadows: 0, vignette: 0,
        curves: {
          master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
          red: [{ x: 0, y: 0.05 }, { x: 1, y: 1 }],
          blue: [{ x: 0, y: 0 }, { x: 1, y: 0.95 }],
        },
        detail: {
          denoise: { temporal: 2, spatial: 1.5, method: "hqdn3d" },
          sharpen: { amount: 0.5, radius: 3, threshold: 2 },
          clarity: 0.2,
          dehaze: 0.3,
        },
        lut: { id: "warm-look", intensity: 0.7 },
      },
    }, { lutPaths: { "warm-look": "/tmp/luts/warm-look.cube" } });

    expect(filters).toContain("curves=master='0.000/0.000 1.000/1.000':r='0.000/0.050 1.000/1.000':b='0.000/0.000 1.000/0.950'");
    expect(filters).toContain("hqdn3d=1.50:1.13:2.00:1.50");
    expect(filters).toContain("unsharp=7:7:0.500:7:7:2.00");
    expect(filters).toContain("unsharp=9:9:0.160:9:9:0.2");
    expect(filters).toContain("eq=contrast=1.060:saturation=1.045:brightness=0.009");
    expect(filters).toContain("lut3d=file='/tmp/luts/warm-look.cube':interp=tetrahedral");
    // Unknown LUT ids emit no filter instead of guessing a path.
    expect(buildSegmentLookFilters({ grade: { ...buildProfileGrade(getCameraProfile("phone-8bit-natural")!), lut: { id: "unknown", intensity: 1 } } }))
      .not.toContain("lut3d");
  });

  it("clamps overrides to the profile limits", () => {
    const profile = getCameraProfile("phone-8bit-natural")!;
    const grade = buildProfileGrade(profile, {
      exposure: 2,
      saturation: 2,
      detail: {
        denoise: { temporal: 6, spatial: 6, method: "hqdn3d" },
        sharpen: { amount: 2, radius: 3, threshold: 2 },
      },
    });
    expect(grade.exposure).toBe(0.8);
    expect(grade.saturation).toBe(1.5);
    expect(grade.detail?.denoise?.temporal).toBe(3);
    expect(grade.detail?.denoise?.spatial).toBe(3);
    expect(grade.detail?.sharpen?.amount).toBe(0.5);

    const clamped = clampGradeToProfileLimits(profile, { ...grade, exposure: -2, vignette: 1 });
    expect(clamped.exposure).toBe(-0.8);
    expect(clamped.vignette).toBe(0.15);
  });

  it("applies a profile to the plan and keeps the result schema-valid", () => {
    const applied = applyCameraProfileToPlan(basePlan, "drone-hlg-10bit");
    expect(applied.cameraProfileId).toBe("drone-hlg-10bit");
    expect(applied.segments.every((segment) => segment.cameraProfileId === "drone-hlg-10bit")).toBe(true);
    expect(applied.segments.every((segment) => segment.grade?.logConversion?.fromLogMode === "hlg")).toBe(true);
    expect(applied.codec).toBe("hevc");
    expect(applied.audioChain?.highpassHz).toBe(120);
    expect(applied.normalizeLoudness).toBe(true);
    const validated = validateVideoEditPlan(applied, [4, 4], { hasMusicTrack: true });
    expect(validated.cameraProfileId).toBe("drone-hlg-10bit");
    // The timeline content is untouched.
    expect(validated.segments.map((segment) => [segment.startSeconds, segment.endSeconds]))
      .toEqual([[0, 4], [0, 4]]);
  });

  it("keeps user audio and codec choices, and can target one segment", () => {
    const customPlan = {
      ...basePlan,
      codec: "prores" as const,
      audioChain: { highpassHz: 60 },
    };
    const applied = applyCameraProfileToPlan(customPlan, "sony-fx3-slog3", { segmentIndexes: [1] });
    expect(applied.codec).toBe("prores");
    expect(applied.audioChain?.highpassHz).toBe(60);
    expect(applied.audioChain?.limiter).toBe(true);
    expect(applied.segments[0]?.grade).toBeUndefined();
    expect(applied.segments[0]?.cameraProfileId).toBeUndefined();
    expect(applied.segments[1]?.cameraProfileId).toBe("sony-fx3-slog3");
  });

  it("preserves existing clip grade values when asked and clamps them", () => {
    const existingPlan = {
      ...basePlan,
      segments: [
        { ...basePlan.segments[0]!, grade: { ...basePlan.segments[0]!.grade, exposure: 1.8, contrast: 1.2 } },
        basePlan.segments[1]!,
      ],
    };
    const applied = applyCameraProfileToPlan(existingPlan, "phone-8bit-natural", {
      segmentIndexes: [0],
      preserveExistingGrade: true,
    });
    expect(applied.segments[0]?.grade?.exposure).toBe(0.8);
    expect(applied.segments[0]?.grade?.contrast).toBe(1.2);
  });

  it("rejects an unknown profile id and builds an AI prompt block", () => {
    expect(() => applyCameraProfileToPlan(basePlan, "no-such-profile")).toThrow("Unknown camera profile");
    const block = buildCameraProfilePromptBlock(getCameraProfile("sony-fx3-slog3")!);
    expect(block).toContain("Do not emit grade values");
    expect(block).toContain("Never use these effects: inverted, posterize, chromatic");
    expect(block).toContain("Preferred output codec: h264.");
    const noRules = buildCameraProfilePromptBlock({
      ...getCameraProfile("phone-8bit-natural")!,
      ai: undefined,
    });
    expect(noRules).toContain("Preferred output codec: h264.");
    expect(buildCameraProfilePromptBlock({
      ...getCameraProfile("phone-8bit-natural")!,
      ai: undefined,
      output: undefined,
    })).toBeUndefined();
  });

  it("ships a valid LUT manifest whose files exist and resolve to local paths", () => {
    const baseDir = join(process.cwd(), "assets", "luts");
    const manifest = CameraLutManifestSchema.parse(JSON.parse(readFileSync(join(baseDir, "manifest.json"), "utf8")));
    expect(loadCameraLutManifest(baseDir)).toEqual(manifest.luts);
    for (const entry of manifest.luts) {
      const path = join(baseDir, entry.file);
      expect(existsSync(path), `${entry.file} is missing`).toBe(true);
      expect(readFileSync(path, "utf8")).toContain(`LUT_3D_SIZE`);
    }
    const paths = getCameraLutPaths(baseDir);
    expect(paths["sony-slog3-to-rec709"]).toBe(join(baseDir, "sony-slog3-to-rec709.cube"));
    expect(paths["dji-hlg-to-rec709"]).toBe(join(baseDir, "dji-hlg-to-rec709.cube"));
  });

  it("uses a log conversion LUT path before falling back to the sampled curve", () => {
    const profile = getCameraProfile("sony-fx3-slog3")!;
    const grade = buildProfileGrade(profile);
    const lutPath = "/tmp/luts/sony-slog3-to-rec709.cube";
    const withLut = buildSegmentLookFilters({ grade }, {
      lutPaths: { "sony-slog3-to-rec709": lutPath },
    });
    expect(withLut.startsWith(`lut3d=file='${lutPath}':interp=tetrahedral`)).toBe(true);
    expect(withLut).not.toContain("curves=master='0.000/0.000 0.100/0.021");
    const fallback = buildSegmentLookFilters({ grade });
    expect(fallback.startsWith("curves=master='0.000/0.000 0.100/0.021")).toBe(true);
  });

  it("applies profile encode settings within legal ranges and falls back to today's args", () => {
    const profile = getCameraProfile("drone-hlg-10bit")!;
    const resolved = resolveVideoEditEncodeArgs({}, profile);
    expect(resolved.codec).toBe("hevc");
    expect(resolved.videoArgs).toContain("libx265");
    expect(resolved.videoArgs).toContain("24");
    expect(resolved.audioArgs).toEqual(["-c:a", "aac", "-b:a", "128k"]);
    expect(resolved.warnings).toEqual([]);

    const custom = resolveVideoEditEncodeArgs({}, {
      output: { codec: "h264", crf: 10, bitrateMbps: undefined, pixFmt: "yuv420p10le", encodePreset: "medium", hdr: "pq", hdrMasteringDisplay: "G(1.0,1.0)G(0.0,0.0)B(1.0,0.0)", audioBitrateKbps: 192 },
    });
    expect(custom.videoArgs).toContain("16"); // CRF clamped to the H.264 floor
    expect(custom.videoArgs).toContain("-preset");
    expect(custom.videoArgs[custom.videoArgs.indexOf("-preset") + 1]).toBe("medium");
    expect(custom.videoArgs[custom.videoArgs.indexOf("-pix_fmt") + 1]).toBe("yuv420p"); // 10-bit rejected for H.264
    expect(custom.audioArgs[custom.audioArgs.indexOf("-b:a") + 1]).toBe("192k");
    expect(custom.containerArgs).toEqual(expect.arrayContaining([
      "-color_trc", "smpte2084", "-colorspace", "bt2020nc", "-master-display", "G(1.0,1.0)G(0.0,0.0)B(1.0,0.0)",
    ]));
    expect(custom.warnings.join(" ")).toContain("clamped to 16");
    expect(custom.warnings.join(" ")).toContain("not legal for h264");

    const bitrate = resolveVideoEditEncodeArgs({ codec: "h264_vt" }, {
      output: { codec: "h264_vt", bitrateMbps: 12 },
    });
    expect(bitrate.videoArgs[bitrate.videoArgs.indexOf("-b:v") + 1]).toBe("12M");

    // A user codec choice wins and skips profile encode settings.
    const userCodec = resolveVideoEditEncodeArgs({ codec: "prores" }, profile);
    expect(userCodec.codec).toBe("prores");
    expect(userCodec.videoArgs).toEqual(VIDEO_EDIT_CODEC_OUTPUT.prores.videoArgs);
    expect(userCodec.warnings.join(" ")).toContain("overrides profile codec");

    // No profile gives the exact legacy table entry.
    const fallback = resolveVideoEditEncodeArgs({});
    expect(fallback.videoArgs).toEqual(VIDEO_EDIT_CODEC_OUTPUT.h264.videoArgs);
    expect(fallback.audioArgs).toEqual(VIDEO_EDIT_CODEC_OUTPUT.h264.audioArgs);
  });

  it("renders the new camera-mic audio chain filters in order", () => {
    const audioPlan = validateVideoEditPlan({
      ...basePlan,
      segments: [basePlan.segments[0]!],
      audioChain: {
        gainTrimDb: -3,
        highpassHz: 80,
        lowpassHz: 16000,
        humHz: "50",
        denoise: true,
        denoiseStrength: 0.5,
        deEsser: true,
        compressor: true,
        limiter: true,
      },
    }, [4, 4], { hasMusicTrack: true });
    const args = buildFfmpegArgs(audioPlan, ["/tmp/a.mp4"], [true], "/tmp/out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain("volume=0.7079,highpass=f=80,lowpass=f=16000,equalizer=f=50:width_type=q:width=10:g=-30,equalizer=f=100:width_type=q:width=10:g=-24");
    expect(graph).toContain("afftdn=nr=15:nf=-25");
    expect(graph).toContain(",deesser,acompressor=");
  });

  it("fills camera-mic audio fields only when the plan left them unset", () => {
    const profile = getCameraProfile("sony-fx3-slog3")!;
    const applied = applyCameraProfileToPlan(basePlan, profile.id);
    expect(applied.audioChain?.humHz).toBe("50");
    expect(applied.audioChain?.deEsser).toBe(true);
    expect(applied.audioChain?.denoiseStrength).toBe(0.5);
    const custom = applyCameraProfileToPlan({
      ...basePlan,
      audioChain: { humHz: "60", deEsser: false, denoiseStrength: 0.2 },
    }, profile.id);
    expect(custom.audioChain?.humHz).toBe("60");
    expect(custom.audioChain?.deEsser).toBe(false);
    expect(custom.audioChain?.denoiseStrength).toBe(0.2);
  });

  it("strips AI grade and blocked effects for a locked camera profile", () => {
    const profile = getCameraProfile("sony-fx3-slog3")!;
    const aiPlan: typeof basePlan = {
      ...basePlan,
      segments: [
        {
          ...basePlan.segments[0]!,
          grade: { ...basePlan.segments[0]!.grade, exposure: 1.5, contrast: 1.6 },
          effect: "inverted" as const,
          effectIntensity: 0.9,
        },
        { ...basePlan.segments[1]!, effect: "vintage" as const },
      ],
    };
    const enforced = enforceCameraProfileAiRules(aiPlan, profile);
    expect(enforced.cameraProfileId).toBe(profile.id);
    for (const segment of enforced.segments) {
      expect(segment.effect).not.toBe("inverted");
      expect(segment.grade?.logConversion?.fromLogMode).toBe("slog3");
      expect(segment.grade?.exposure).toBe(0);
    }
    expect(validateVideoEditPlan(enforced, [4, 4], { hasMusicTrack: true }).cameraProfileId).toBe(profile.id);

    const unlocked = enforceCameraProfileAiRules(aiPlan, {
      ...profile,
      ai: { avoidEffects: ["inverted"] },
    });
    expect(unlocked.segments[0]?.grade?.exposure).toBe(1.5);
    expect(unlocked.segments[0]?.effect).toBe("none");
    expect(unlocked.segments[1]?.effect).toBe("vintage");
  });

  it("applies a per-clip profile override without changing the sequence profile, codec or audio", () => {
    const plan = {
      ...basePlan,
      audioChain: { humHz: "60" as const },
    };
    const applied = applyCameraProfileToPlan(plan, "sony-fx3-slog3", {
      segmentIndexes: [1],
      linkPlan: false,
      applyAudio: false,
      applyOutput: false,
    });
    expect(applied.cameraProfileId).toBeUndefined();
    expect(applied.segments[0]?.cameraProfileId).toBeUndefined();
    expect(applied.segments[0]?.grade).toBeUndefined();
    expect(applied.segments[1]?.cameraProfileId).toBe("sony-fx3-slog3");
    expect(applied.segments[1]?.grade?.logConversion?.fromLogMode).toBe("slog3");
    expect(applied.codec).toBeUndefined();
    expect(applied.audioChain?.humHz).toBe("60");
    expect(applied.audioChain?.highpassHz).toBeUndefined();
    expect(applied.audioChain?.deEsser).toBeUndefined();
  });

  it("reports slider bounds from the profile limits", () => {
    const profile = getCameraProfile("phone-8bit-natural")!;
    expect(getCameraProfileGradeBounds(profile, "exposure")).toEqual({ min: -0.8, max: 0.8 });
    expect(getCameraProfileGradeBounds(profile, "saturation")).toEqual({ min: 0.5, max: 1.5 });
    expect(getCameraProfileGradeBounds(profile, "vignette")).toEqual({ min: 0, max: 0.15 });
    expect(getCameraProfileGradeBounds(profile, "contrast")).toEqual({ min: 0.5, max: 2 });
  });

  it("freezes profile snapshots on the plan and resolves them before edited live profiles", () => {
    const original = {
      ...getCameraProfile("sony-fx3-slog3")!,
      id: "studio-snapshot",
      slug: "studio-snapshot",
      name: "Studio Original",
      isBuiltIn: false,
    };
    const applied = applyCameraProfileToPlan(basePlan, original.id, { storedProfiles: [original] });
    const captured = captureCameraProfileSnapshots(applied, [original]);
    expect(captured.cameraProfileSnapshots).toHaveLength(1);
    expect(captured.cameraProfileSnapshots?.[0]?.id).toBe(original.id);

    const edited = {
      ...original,
      name: "Studio Edited",
      grade: { ...original.grade, base: { ...original.grade.base, saturation: 1.6 } },
    };
    const frozen = getCameraProfileFromPlan(captured, original.id, [edited]);
    expect(frozen?.name).toBe("Studio Original");
    expect(frozen?.grade.base?.saturation).toBe(original.grade.base?.saturation);
    expect(getCameraProfileFromPlan(captured, original.id, [])?.name).toBe("Studio Original");
    expect(validateVideoEditPlan(captured, [4, 4], { hasMusicTrack: true }).cameraProfileSnapshots?.[0]?.slug).toBe(original.slug);
  });

  it("parses HDR colour tags from the FFmpeg probe banner", () => {
    const hlg = parseVideoColorProbe(
      "Stream #0:0: Video: hevc (Main 10), yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67), 3840x2160 [SAR 1:1 DAR 16:9], 30 fps"
    );
    expect(hlg).toMatchObject({
      pixelFormat: "yuv420p10le",
      bitDepth: 10,
      colorTransfer: "arib-std-b67",
      colorPrimaries: "bt2020",
      colorMatrix: "bt2020nc",
      colorRange: "tv",
      hdrMode: "hlg",
    });
    const pq = parseVideoColorProbe(
      "Stream #0:0: Video: prores (HQ), yuv422p10le(tv, bt2020nc/bt2020/smpte2084), 3840x2160, 25 fps"
    );
    expect(pq.hdrMode).toBe("pq");
    expect(pq.colorTransfer).toBe("smpte2084");
    const sdr = parseVideoColorProbe(
      "Stream #0:0: Video: h264 (High), yuv420p(tv, bt709, progressive), 1920x1080, 30 fps"
    );
    expect(sdr).toMatchObject({ pixelFormat: "yuv420p", bitDepth: 8, colorTransfer: "bt709", hdrMode: "sdr" });
  });

  it("tone maps HDR sources to SDR and tags HDR pass-through output", () => {
    const hdrProfile = {
      ...getCameraProfile("drone-hlg-10bit")!,
      output: {
        ...getCameraProfile("drone-hlg-10bit")!.output!,
        hdr: "hlg" as const,
        pixFmt: "yuv420p10le",
      },
    };
    const pass = resolveVideoEditHdrPolicy(hdrProfile, ["hlg", "hlg"]);
    expect(pass.outputHdr).toBe("hlg");
    expect(pass.toneMapSources).toEqual([false, false]);

    const mismatch = resolveVideoEditHdrPolicy(hdrProfile, ["sdr", "hlg"]);
    expect(mismatch.outputHdr).toBe("sdr");
    expect(mismatch.toneMapSources).toEqual([false, true]);
    expect(mismatch.warnings.join(" ")).toContain("needs HDR sources");

    const appliedHdr = applyCameraProfileToPlan(basePlan, hdrProfile.id);
    const passArgs = buildFfmpegArgs(appliedHdr, ["/tmp/a.mp4", "/tmp/b.mp4"], [false, false], "/tmp/out.mp4", {
      cameraProfile: hdrProfile,
      sourceHdr: ["hlg", "hlg"],
    });
    expect(passArgs[passArgs.indexOf("-color_trc") + 1]).toBe("arib-std-b67");
    expect(passArgs[passArgs.indexOf("-pix_fmt") + 1]).toBe("yuv420p10le");
    const passGraph = passArgs[passArgs.indexOf("-filter_complex") + 1]!;
    expect(passGraph).toContain("format=yuv420p10le[v0]");
    expect(passGraph).not.toContain("tonemap=hable");

    const sdrProfile = getCameraProfile("drone-hlg-10bit")!;
    const appliedSdr = applyCameraProfileToPlan(basePlan, sdrProfile.id);
    const toneArgs = buildFfmpegArgs(appliedSdr, ["/tmp/a.mp4", "/tmp/b.mp4"], [false, false], "/tmp/out.mp4", {
      cameraProfile: sdrProfile,
      sourceHdr: ["hlg", "pq"],
    });
    const toneGraph = toneArgs[toneArgs.indexOf("-filter_complex") + 1]!;
    expect(toneGraph).toContain("zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,");
    expect(toneArgs).not.toContain("-color_trc");

    const sdrSource = resolveVideoEditEncodeArgs({}, hdrProfile, ["sdr"]);
    expect(sdrSource.containerArgs).not.toContain("-color_trc");
    expect(sdrSource.warnings.join(" ")).toContain("needs HDR sources");
  });

  it("passes the profile encode settings and LUT paths through buildFfmpegArgs", () => {
    const profile = getCameraProfile("drone-hlg-10bit")!;
    const applied = applyCameraProfileToPlan(basePlan, profile.id);
    const lutPaths = getCameraLutPaths();
    const args = buildFfmpegArgs(applied, ["/tmp/a.mp4", "/tmp/b.mp4"], [false, false], "/tmp/out.mp4", {
      cameraProfile: profile,
      lutPaths,
    });
    expect(args).toEqual(expect.arrayContaining(["-c:v", "libx265", "-crf", "24"]));
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain("lut3d=file='");
    expect(graph).toContain("dji-hlg-to-rec709.cube");
  });
});
