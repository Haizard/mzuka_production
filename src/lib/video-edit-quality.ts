import { z } from "zod";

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

export const VideoEditQualityReportSchema = z.object({
  checkedAt: z.string().datetime(),
  overall: z.enum(["PASS", "WARN"]),
  checks: z.array(z.object({
    label: z.string().min(1).max(80),
    status: z.enum(["PASS", "WARN"]),
    detail: z.string().min(1).max(300),
  }).strict()).min(1).max(12),
  editorialReview: VideoEditEditorialReviewSchema.optional(),
  reviewNotice: z.string().trim().max(300).optional(),
}).strict();

export type VideoEditQualityReport = z.infer<typeof VideoEditQualityReportSchema>;

export interface VideoProbeSummary {
  duration: number;
  hasAudio: boolean;
  width?: number;
  height?: number;
  frameRate?: number;
}

export interface VideoAudioLoudnessSummary {
  integratedLufs?: number;
  truePeakDbfs?: number;
}

export function parseEbuR128Summary(stderr: string): VideoAudioLoudnessSummary {
  const integrated = [...stderr.matchAll(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS\b/gi)].at(-1)?.[1];
  const truePeak = [...stderr.matchAll(/\bPeak:\s*(-?\d+(?:\.\d+)?)\s*dBFS\b/gi)].at(-1)?.[1];
  return {
    ...(integrated !== undefined ? { integratedLufs: Number(integrated) } : {}),
    ...(truePeak !== undefined ? { truePeakDbfs: Number(truePeak) } : {}),
  };
}

export function createVideoEditQualityReport(input: {
  probe: VideoProbeSummary;
  expectedDuration: number;
  expectedSize: [number, number];
  expectedFrameRate: number;
  audioExpected: boolean;
  outputBytes: number;
  audioLoudness?: VideoAudioLoudnessSummary;
  speechBoundaryIssues?: Array<{
    clipNumber: number;
    edge: "in" | "out";
    timelineSeconds: number;
    word: string;
  }>;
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

  if (input.audioExpected) {
    const integrated = input.audioLoudness?.integratedLufs;
    const peak = input.audioLoudness?.truePeakDbfs;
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

  return VideoEditQualityReportSchema.parse({
    checkedAt: new Date().toISOString(),
    overall: checks.some((check) => check.status === "WARN") ? "WARN" : "PASS",
    checks,
  });
}
