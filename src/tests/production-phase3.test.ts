import { describe, it, expect } from "vitest";
import { buildVoiceCloneRequest, voiceCloneEndpoint, isVoiceCloneConfigured } from "@/lib/video-edit-voice";
import { clampPan, positionToStereoPan, positionToVolume, buildStereoPanFilter, layoutChannelCount } from "@/lib/video-edit-spatial";
import { serializeProject, deserializeProject, mergeProjects, projectDiff } from "@/lib/video-edit-cloud-sync";
import { createVersion, listVersions, branchFromVersion } from "@/lib/video-edit-versions";

describe("voice clone", () => {
  it("builds a request", () => {
    const req = buildVoiceCloneRequest("https://a/b.wav", { targetLanguage: "Swahili", voiceId: "v1" });
    expect(req.provider).toBe("elevenlabs");
    expect(req.targetLanguage).toBe("Swahili");
    expect(req.outputFormat).toBe("mp3");
  });
  it("returns an endpoint", () => {
    expect(voiceCloneEndpoint("openai")).toContain("openai.com");
  });
  it("reports configured", () => {
    expect(isVoiceCloneConfigured("custom")).toBe(true);
  });
});

describe("spatial audio", () => {
  it("clamps pan", () => {
    expect(clampPan(5)).toBe(1);
    expect(clampPan(-5)).toBe(-1);
  });
  it("converts position to pan", () => {
    expect(positionToStereoPan({ id: "a", x: 0.5, y: 0 })).toBe(0.5);
  });
  it("volume attenuates with distance", () => {
    const near = positionToVolume({ id: "a", x: 0, y: 0 });
    const far = positionToVolume({ id: "b", x: 1, y: 1 });
    expect(near).toBeGreaterThan(far);
  });
  it("builds a pan filter", () => {
    const filter = buildStereoPanFilter([{ id: "1", x: -0.5, y: 0 }]);
    expect(filter).toContain("pan=stereo");
  });
  it("returns channel counts", () => {
    expect(layoutChannelCount("5.1")).toBe(6);
    expect(layoutChannelCount("stereo")).toBe(2);
  });
});

describe("cloud sync", () => {
  const plan = { title: "t", segments: [], markers: [] } as any;
  const proj = { id: "p1", name: "n", plan, updatedAt: "2026-01-01T00:00:00Z", version: 1 };
  it("round-trips", () => {
    const raw = serializeProject(proj);
    expect(deserializeProject(raw)?.id).toBe("p1");
  });
  it("merges by updatedAt", () => {
    const newer = { ...proj, updatedAt: "2026-02-01T00:00:00Z", version: 2 };
    expect(mergeProjects(proj, newer).version).toBe(2);
  });
  it("diffs changes", () => {
    const remote = { ...proj, plan: { ...plan, title: "changed" } };
    expect(projectDiff(proj, remote)).toContain("title");
  });
});

describe("versions", () => {
  const plan = { title: "t" } as any;
  it("creates and lists versions", () => {
    const v = createVersion("v1", plan);
    const list = listVersions([v]);
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("v1");
  });
  it("branches from a version", () => {
    const v = createVersion("v1", plan);
    const branch = branchFromVersion([v], v.id, "v2");
    expect(branch?.parentVersionId).toBe(v.id);
    expect(branch?.name).toBe("v2");
  });
  it("returns null for missing source", () => {
    expect(branchFromVersion([], "nope", "x")).toBeNull();
  });
});
