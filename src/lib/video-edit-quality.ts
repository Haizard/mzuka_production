import { z } from "zod";
import { histogramDistance, type VideoScopeReport } from "@/lib/video-scopes";


export const VideoEditEditorialReviewSchema = z.object({
  summary: z.string().trim().min(1).max(1200),
  issues: z.array(z.object({
    startSeconds: z.number().finite().min(0).optional(),
    endSeconds: z.number().finite().positive().optional(),
    category: z.enum(["PACING", "CONTINUITY", "FRAMING", "AUDIO", "CAPTIONS", "EXPOSURE", "OTHER"]),
    severity: z.enum(["NOTE", "CHECK"]),
    description: z.string().trim().min(1).max(400),
  }).strict().refine((issue) =>
    issue.startSeconds === undefined || issue.endSeconds === undefined || issue.endSeconds > issue.startSeconds,
    "Review issue end must be after its start."
  )).max(20),
}).strict();
export type VideoEditEditorialReview = z.infer<typeof VideoEditEditorialReviewSchema>;

export const VideoScopeStatsSchema = z.object({
  meanLuma: z.number().min(0).max(1),
  meanSaturation: z.number().min(0).max(1),
  clippedHighlightsPct: z.number().min(0).max(100),
  crushedBlacksPct: z.number().min(0).max(100),
  outOfGamutPct: z.number().min(0).max(100),
  histogram: z.array(z.number().min(0)).length(64),
}).strict();

export const VideoScopeBinsSchema = z.object({
  luma: z.array(z.number().min(0)),
  r: z.array(z.number().min(0)),
  g: z.array(z.number().min(0)),
  b: z.array(z.number().min(0)),
  vector: z.array(z.number().min(0)),
}).strict();

export const VideoScopeReportSchema = z.object({
  sampledFrames: z.number().int().min(1).max(60),
  perFrame: z.array(VideoScopeStatsSchema.extend({ timeSeconds: z.number().min(0) })).min(1).max(60),
  summary: VideoScopeStatsSchema.extend({ bins: VideoScopeBinsSchema }),
}).strict();

export const VideoColorPipelineSchema = z.object({
  sourceSpaces: z.array(z.string().min(1).max(80)).max(8),
  outputSpace: z.string().min(1).max(80),
  toneMapped: z.boolean(),
  label: z.string().min(1).max(120),
  warnings: z.array(z.string().min(1).max(240)).max(12),
}).strict();

export const VideoEditQualityReportSchema = z.object({
  checkedAt: z.string().datetime(),
  overall: z.enum(["PASS", "WARN"]),
  checks: z.array(z.object({
    label: z.string().min(1).max(80),
    status: z.enum(["PASS", "WARN"]),
    detail: z.string().min(1).max(300),
  }).strict()).min(1).max(16),
  editorialReview: VideoEditEditorialReviewSchema.optional(),
  reviewNotice: z.string().trim().max(300).optional(),
  colorPipeline: VideoColorPipelineSchema.optional(),
  scopes: VideoScopeReportSchema.optional(),
  /** Gap 6: measured loudness/true peak proof against the chosen target. */
  loudness: z.object({
    targetLufs: z.number(),
    targetTruePeakDb: z.number(),
    measuredLufs: z.number().nullable(),
    truePeakDb: z.number().nullable(),
    pass: z.boolean(),
  }).strict().optional(),
}).strict();

export type VideoEditQualityReport = z.infer<typeof VideoEditQualityReportSchema>;

export interface VideoProbeSummary {
  duration: number;
  hasAudio: boolean;
  width?: number;
  height?: number;
  frameRate?: number;
  pixelFormat?: string;
  bitDepth?: number;
  colorTransfer?: string;
  colorPrimaries?: string;
  colorMatrix?: string;
  colorRange?: string;
  hdrMode?: "sdr" | "hlg" | "pq";
}

export interface VideoAudioLoudnessSummary {
  integratedLufs?: number;
  truePeakDbfs?: number;
}

export interface VideoVisualDefectSummary {
  blackSegments: Array<{ start: number; end: number }>;
  freezeSegments: Array<{ start: number; end: number }>;
}

export function parseFfmpegVisualDefects(stderr: string): VideoVisualDefectSummary {
  const blackSegments: VideoVisualDefectSummary["blackSegments"] = [];
  const freezeSegments: VideoVisualDefectSummary["freezeSegments"] = [];
  for (const match of stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)) {
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) blackSegments.push({ start, end });
  }
  let freezeStart: number | undefined;
  for (const match of stderr.matchAll(/freeze_(start|end):\s*([\d.]+)/g)) {
    const time = Number(match[2]);
    if (!Number.isFinite(time)) continue;
    if (match[1] === "start") freezeStart = time;
    else if (freezeStart !== undefined && time >= freezeStart) {
      freezeSegments.push({ start: freezeStart, end: time });
      freezeStart = undefined;
    }
  }
  return { blackSegments, freezeSegments };
}

export function createVisualDefectChecks(defects: VideoVisualDefectSummary) {
  const midSequenceBlack = defects.blackSegments.filter((segment) => segment.end - segment.start >= 1.5);
  const longFreezes = defects.freezeSegments.filter((segment) => segment.end - segment.start >= 2);
  const formatSegments = (segments: Array<{ start: number; end: number }>) => segments.slice(0, 3)
    .map((segment) => `${segment.start.toFixed(1)}–${segment.end.toFixed(1)}s`).join(", ");
  return [
    {
      label: "Black frames",
      status: midSequenceBlack.length ? "WARN" as const : "PASS" as const,
      detail: midSequenceBlack.length
        ? `Detected ${midSequenceBlack.length} black segment(s) lasting at least 1.5 seconds: ${formatSegments(midSequenceBlack)}. Check for unintended gaps.`
        : "No black segment lasting at least 1.5 seconds was detected.",
    },
    {
      label: "Frozen frames",
      status: longFreezes.length ? "WARN" as const : "PASS" as const,
      detail: longFreezes.length
        ? `Detected ${longFreezes.length} freeze(s) lasting at least 2 seconds: ${formatSegments(longFreezes)}. Check whether they are intentional.`
        : "No freeze lasting at least 2 seconds was detected.",
    },
  ];
}

export function parseEbuR128Summary(stderr: string): VideoAudioLoudnessSummary {
  const integrated = [...stderr.matchAll(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS\b/gi)].at(-1)?.[1];
  const truePeak = [...stderr.matchAll(/\bPeak:\s*(-?\d+(?:\.\d+)?)\s*dBFS\b/gi)].at(-1)?.[1];
  return {
    ...(integrated !== undefined ? { integratedLufs: Number(integrated) } : {}),
    ...(truePeak !== undefined ? { truePeakDbfs: Number(truePeak) } : {}),
  };
}

/** Thresholds that turn rendered-file scope numbers into a WARN check. */
export const VIDEO_COLOR_CHECK_THRESHOLDS = {
  clippedHighlightsPct: 2,
  crushedBlacksPct: 5,
  outOfGamutPct: 1,
  /** Histogram L1 distance from an approved render that triggers a warning. */
  approvedHistogramDistance: 0.15,
} as const;

/** Human label for a source or output colour space. */
export function describeVideoColorSpace(probe: VideoProbeSummary): string {
  const bitDepth = probe.bitDepth ? `, ${probe.bitDepth}-bit` : "";
  if (probe.hdrMode === "pq" || probe.colorTransfer === "smpte2084") {
    return `BT.2020 PQ HDR${bitDepth}`;
  }
  if (probe.hdrMode === "hlg" || probe.colorTransfer === "arib-std-b67") {
    return `BT.2020 HLG HDR${bitDepth}`;
  }
  if (probe.colorPrimaries === "bt2020") return `BT.2020 SDR${bitDepth}`;
  return `Rec.709 SDR${bitDepth}`;
}

export function createVideoEditQualityReport(input: {
  probe: VideoProbeSummary;
  expectedDuration: number;
  expectedSize: [number, number];
  expectedFrameRate: number;
  audioExpected: boolean;
  outputBytes: number;
  audioLoudness?: VideoAudioLoudnessSummary;
  /** Gap 6: chosen loudness target; omitted keeps the legacy −16 LUFS check. */
  loudnessTarget?: { lufs: number; truePeakDb: number; lra: number };
  speechBoundaryIssues?: Array<{
    clipNumber: number;
    edge: "in" | "out";
    timelineSeconds: number;
    word: string;
  }>;
  visualDefects?: VideoVisualDefectSummary;
  colorPolicy?: {
    outputHdr: "sdr" | "hlg" | "pq";
    toneMapSources: boolean[];
    warnings: string[];
    /** Labels for the colour space of each source input. */
    sourceSpaces?: string[];
  };
  /** Scope report measured on the encoded output file. */
  scopes?: VideoScopeReport;
  /** Average histogram of an approved render, for comparison. */
  approvedHistogram?: number[];
}): VideoEditQualityReport {
  const checks: VideoEditQualityReport["checks"] = [];
  const frameTolerance = 2 / Math.max(1, input.expectedFrameRate);
  const durationDelta = Math.abs(input.probe.duration - input.expectedDuration);
  checks.push({
    label: "Sequence duration",
    status: durationDelta <= frameTolerance ? "PASS" : "WARN",
    detail: durationDelta <= frameTolerance
      ? `Rendered ${input.probe.duration.toFixed(2)} seconds as planned.`
      : `Expected ${input.expectedDuration.toFixed(2)} seconds; rendered ${input.probe.duration.toFixed(2)} seconds.`,
  });

  let loudnessProof: VideoEditQualityReport["loudness"];
  if (input.audioExpected) {
    const integrated = input.audioLoudness?.integratedLufs;
    const peak = input.audioLoudness?.truePeakDbfs;
    const target = input.loudnessTarget;
    if (target) {
      const pass = integrated !== undefined && Number.isFinite(integrated)
        && Math.abs(integrated - target.lufs) <= 1
        && peak !== undefined && Number.isFinite(peak) && peak <= target.truePeakDb + 0.05;
      loudnessProof = {
        targetLufs: target.lufs,
        targetTruePeakDb: target.truePeakDb,
        measuredLufs: integrated !== undefined && Number.isFinite(integrated) ? integrated : null,
        truePeakDb: peak !== undefined && Number.isFinite(peak) ? peak : null,
        pass,
      };
      checks.push({
        label: "Integrated loudness",
        status: pass ? "PASS" : "WARN",
        detail: integrated !== undefined && Number.isFinite(integrated)
          ? `Measured ${integrated.toFixed(1)} LUFS; target is ${target.lufs} LUFS ±1.`
          : "Could not measure integrated loudness on the rendered audio.",
      });
      checks.push({
        label: "True peak",
        status: peak !== undefined && Number.isFinite(peak) && peak <= target.truePeakDb + 0.05 ? "PASS" : "WARN",
        detail: peak !== undefined && Number.isFinite(peak)
          ? `Measured ${peak.toFixed(1)} dBFS; target is at or below ${target.truePeakDb} dBFS.`
          : "Could not measure the rendered audio peak.",
      });
    } else {
      checks.push({
        label: "Integrated loudness",
        status: integrated !== undefined && Number.isFinite(integrated) && Math.abs(integrated + 16) <= 2 ? "PASS" : "WARN",
        detail: integrated !== undefined && Number.isFinite(integrated)
          ? `Measured ${integrated.toFixed(1)} LUFS; target is −16 LUFS ±2.`
          : "Could not measure integrated loudness on the rendered audio.",
      });
      checks.push({
        label: "True peak",
        status: peak !== undefined && Number.isFinite(peak) && peak <= -1 ? "PASS" : "WARN",
        detail: peak !== undefined && Number.isFinite(peak)
          ? `Measured ${peak.toFixed(1)} dBFS; target is at or below −1 dBFS.`
          : "Could not measure the rendered audio peak.",
      });
    }
  }

  const dimensionsMatch = input.probe.width === input.expectedSize[0]
    && input.probe.height === input.expectedSize[1];
  checks.push({
    label: "Output dimensions",
    status: dimensionsMatch ? "PASS" : "WARN",
    detail: input.probe.width && input.probe.height
      ? `Rendered ${input.probe.width}×${input.probe.height}; expected ${input.expectedSize[0]}×${input.expectedSize[1]}.`
      : "FFmpeg could not read the output dimensions.",
  });

  const frameRateMatch = input.probe.frameRate === undefined
    || Math.abs(input.probe.frameRate - input.expectedFrameRate) < 0.1;
  checks.push({
    label: "Frame rate",
    status: frameRateMatch && input.probe.frameRate !== undefined ? "PASS" : "WARN",
    detail: input.probe.frameRate === undefined
      ? `Requested ${input.expectedFrameRate} fps; output rate could not be read.`
      : `Rendered ${input.probe.frameRate.toFixed(3)} fps; requested ${input.expectedFrameRate} fps.`,
  });

  const audioMatch = input.probe.hasAudio === input.audioExpected;
  checks.push({
    label: "Audio stream",
    status: audioMatch ? "PASS" : "WARN",
    detail: audioMatch
      ? (input.audioExpected ? "Expected audio stream is present." : "Output is muted as requested.")
      : (input.audioExpected ? "No audio stream was found, but the plan expects audio." : "An audio stream is present although the plan requested mute."),
  });

  checks.push({
    label: "File integrity",
    status: input.outputBytes > 0 ? "PASS" : "WARN",
    detail: input.outputBytes > 0 ? `Output file is ${input.outputBytes.toLocaleString()} bytes.` : "Output file is empty.",
  });

  if (input.speechBoundaryIssues) {
    const issues = input.speechBoundaryIssues;
    const examples = issues.slice(0, 3).map((issue) =>
      `Clip ${issue.clipNumber} ${issue.edge} at ${issue.timelineSeconds.toFixed(2)}s (“${issue.word}”)`
    );
    const detail = issues.length === 0
      ? "No selected cut point falls inside a Whisper-timed word."
      : `${issues.length} selected cut point${issues.length === 1 ? "" : "s"} split a Whisper-timed word: ${examples.join("; ")}${issues.length > examples.length ? "; and more" : ""}.`;
    checks.push({
      label: "Speech cut boundaries",
      status: issues.length === 0 ? "PASS" : "WARN",
      detail: detail.slice(0, 300),
    });
  }

  let colorPipeline: VideoEditQualityReport["colorPipeline"];
  if (input.colorPolicy) {
    const policy = input.colorPolicy;
    const actualTransfer = input.probe.colorTransfer;
    const expectedTransfer = policy.outputHdr === "pq"
      ? "smpte2084"
      : policy.outputHdr === "hlg"
        ? "arib-std-b67"
        : "bt709";
    const toneMapped = policy.toneMapSources.filter(Boolean).length;
    const actualIsHdr = actualTransfer === "smpte2084" || actualTransfer === "arib-std-b67";
    const transferMatches = policy.outputHdr === "sdr" ? !actualIsHdr : actualTransfer === expectedTransfer;
    const status = transferMatches && policy.warnings.length === 0 ? "PASS" as const : "WARN" as const;
    const parts = [
      policy.outputHdr === "sdr" ? "SDR output" : `HDR output (${policy.outputHdr})`,
      toneMapped > 0 ? `${toneMapped} HDR source${toneMapped === 1 ? "" : "s"} tone mapped to SDR` : undefined,
      actualTransfer ? `output transfer ${actualTransfer}` : "output transfer not reported",
      input.probe.pixelFormat ? `pixel format ${input.probe.pixelFormat}` : undefined,
      ...(policy.warnings.length > 0 ? policy.warnings : []),
      ...(transferMatches ? [] : [`expected output transfer ${expectedTransfer}`]),
    ].filter(Boolean);
    checks.push({
      label: "Colour pipeline",
      status,
      detail: parts.join("; ").slice(0, 300),
    });

    const anyToneMapped = policy.toneMapSources.some(Boolean);
    const outputSpace = describeVideoColorSpace(input.probe);
    const sourceSpaces = [...new Set(policy.sourceSpaces ?? [])];
    const label = anyToneMapped && policy.outputHdr === "sdr"
      ? "HDR source, SDR output — tone mapped"
      : policy.outputHdr === "sdr"
        ? "SDR source, SDR output"
        : `HDR output (${policy.outputHdr.toUpperCase()})`;
    colorPipeline = VideoColorPipelineSchema.parse({
      sourceSpaces: sourceSpaces.length > 0 ? sourceSpaces : ["Source colour space not reported"],
      outputSpace,
      toneMapped: anyToneMapped,
      label,
      warnings: policy.warnings.map((warning) => warning.slice(0, 240)),
    });
  }

  if (input.scopes) {
    const summary = input.scopes.summary;
    const thresholds = VIDEO_COLOR_CHECK_THRESHOLDS;
    const problems: string[] = [];
    if (summary.clippedHighlightsPct > thresholds.clippedHighlightsPct) {
      problems.push(`${summary.clippedHighlightsPct.toFixed(1)}% of sampled pixels are clipped highlights (limit ${thresholds.clippedHighlightsPct}%)`);
    }
    if (summary.crushedBlacksPct > thresholds.crushedBlacksPct) {
      problems.push(`${summary.crushedBlacksPct.toFixed(1)}% of sampled pixels are crushed blacks (limit ${thresholds.crushedBlacksPct}%)`);
    }
    if (summary.outOfGamutPct > thresholds.outOfGamutPct) {
      problems.push(`${summary.outOfGamutPct.toFixed(1)}% of sampled pixels are colour-clipped or out of gamut (limit ${thresholds.outOfGamutPct}%)`);
    }
    if (input.approvedHistogram && input.approvedHistogram.length > 0) {
      const distance = histogramDistance(input.approvedHistogram, summary.histogram);
      if (distance > thresholds.approvedHistogramDistance) {
        problems.push(`average luma histogram differs from the approved render (distance ${distance.toFixed(2)})`);
      }
    }
    checks.push({
      label: "Colour levels (rendered file)",
      status: problems.length === 0 ? "PASS" : "WARN",
      detail: problems.length === 0
        ? `Rendered-file scopes are clean: ${summary.clippedHighlightsPct.toFixed(1)}% clipped highlights, ${summary.crushedBlacksPct.toFixed(1)}% crushed blacks, ${summary.outOfGamutPct.toFixed(1)}% colour-clipped.`
        : problems.join("; ").slice(0, 300),
    });
  }

  if (input.visualDefects) checks.push(...createVisualDefectChecks(input.visualDefects));

  return VideoEditQualityReportSchema.parse({
    checkedAt: new Date().toISOString(),
    overall: checks.some((check) => check.status === "WARN") ? "WARN" : "PASS",
    checks,
    ...(colorPipeline ? { colorPipeline } : {}),
    ...(input.scopes ? { scopes: input.scopes } : {}),
    ...(loudnessProof ? { loudness: loudnessProof } : {}),
  });
}
