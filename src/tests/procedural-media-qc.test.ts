import { describe, expect, it } from "vitest";
import { validateProceduralVideoProbe } from "@/lib/procedural-media-qc";

const expected = { width: 1280, height: 720, fps: 24, frameCount: 120 };
const validProbe = {
  format: { duration: "5.000000" },
  streams: [{
    codec_type: "video",
    codec_name: "h264",
    width: 1280,
    height: 720,
    pix_fmt: "yuv420p",
    r_frame_rate: "24/1",
    avg_frame_rate: "24/1",
    nb_frames: "120",
  }],
};

describe("procedural media quality control", () => {
  it("accepts a complete H.264 preview that matches its render profile", () => {
    expect(validateProceduralVideoProbe(validProbe, expected)).toMatchObject({
      durationSeconds: 5,
      width: 1280,
      height: 720,
      frameRate: 24,
      frameCount: 120,
      codec: "h264",
      pixelFormat: "yuv420p",
    });
  });

  it("rejects missing streams, mismatched dimensions, and incomplete frame ranges", () => {
    expect(() => validateProceduralVideoProbe({ format: { duration: "5" }, streams: [] }, expected))
      .toThrow(/no valid video stream/);
    expect(() => validateProceduralVideoProbe({
      ...validProbe,
      streams: [{ ...validProbe.streams[0], width: 1920 }],
    }, expected)).toThrow(/dimensions/);
    expect(() => validateProceduralVideoProbe({
      ...validProbe,
      streams: [{ ...validProbe.streams[0], nb_frames: "116" }],
    }, expected)).toThrow(/contains 116 frames/);
  });

  it("rejects unexpected codecs and frame rates", () => {
    expect(() => validateProceduralVideoProbe({
      ...validProbe,
      streams: [{ ...validProbe.streams[0], codec_name: "vp9" }],
    }, expected)).toThrow(/codec must be H.264/);
    expect(() => validateProceduralVideoProbe({
      ...validProbe,
      streams: [{ ...validProbe.streams[0], avg_frame_rate: "30/1" }],
    }, expected)).toThrow(/frame rate/);
  });
});
