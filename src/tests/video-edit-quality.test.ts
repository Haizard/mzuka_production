import { describe, expect, it } from "vitest";
import { createVideoEditQualityReport, parseEbuR128Summary } from "@/lib/video-edit-quality";

describe("video edit render quality checks", () => {
  it("parses the final integrated loudness and peak from EBU R128 output", () => {
    expect(parseEbuR128Summary([
      "I: -21.0 LUFS",
      "Peak: -2.0 dBFS",
      "Summary:",
      "I: -15.5 LUFS",
      "Peak: -1.2 dBFS",
    ].join("\n"))).toEqual({ integratedLufs: -15.5, truePeakDbfs: -1.2 });
  });

  it("passes on-target loudness and warns when the mix is too hot", () => {
    const input = {
      probe: { duration: 5, hasAudio: true, width: 1280, height: 720, frameRate: 30 },
      expectedDuration: 5,
      expectedSize: [1280, 720] as [number, number],
      expectedFrameRate: 30,
      audioExpected: true,
      outputBytes: 100,
    };
    const passing = createVideoEditQualityReport({ ...input, audioLoudness: { integratedLufs: -16, truePeakDbfs: -1.2 } });
    const warning = createVideoEditQualityReport({ ...input, audioLoudness: { integratedLufs: -9, truePeakDbfs: -0.2 } });
    expect(passing.checks.find((check) => check.label === "Integrated loudness")?.status).toBe("PASS");
    expect(passing.checks.find((check) => check.label === "True peak")?.status).toBe("PASS");
    expect(warning.overall).toBe("WARN");
    expect(warning.checks.find((check) => check.label === "True peak")?.status).toBe("WARN");
  });
});
