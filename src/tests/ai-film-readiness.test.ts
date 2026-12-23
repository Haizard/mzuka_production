import { describe, expect, it } from "vitest";
import { computeAiFilmEpisodePublishReadiness, type AiFilmEpisodeReadinessLike } from "@/lib/ai-film-readiness";

const baseProject = {
  approvedStoryAt: "2026-12-23T10:00:00.000Z",
  characters: [{ name: "Maya", referenceAssetIds: ["img-1"], lockedReferenceAssetId: null }],
  locations: [{ name: "Harbor", referenceAssetIds: ["img-loc"], lockedReferenceAssetId: null }],
  props: [{ name: "Compass", referenceAssetIds: ["img-2"], lockedReferenceAssetId: null }],
};

function buildEpisode(overrides: Partial<AiFilmEpisodeReadinessLike> = {}): AiFilmEpisodeReadinessLike {
  return {
    id: "episode-1",
    episodeNumber: 1,
    status: "OUTLINE",
    targetRuntimeSeconds: 120,
    rawOutputKey: null,
    outputKey: null,
    audioFinishedAt: null,
    audioMixReport: null,
    subtitleCues: null,
    subtitlesReviewedAt: null,
    deliveryOutputKey: null,
    deliveryReadyAt: null,
    deliveryManifest: null,
    publicStatus: "PRIVATE",
    scenes: [
      {
        shots: [
          { id: "shot-1", shotNumber: 1, status: "APPROVED", selectedOutputKey: "out/shots/1.mp4", keyframeAssetId: "kf-1", durationSeconds: 5 },
        ],
      },
    ],
    ...overrides,
  };
}

describe("AI film publish readiness preset", () => {
  it("identifies missing location references and blocks shot generation until refs are ready", () => {
    const readiness = computeAiFilmEpisodePublishReadiness({
      project: { ...baseProject, locations: [{ name: "Harbor", referenceAssetIds: [], lockedReferenceAssetId: null }] },
      episode: buildEpisode({ scenes: [{ shots: [{ id: "shot-1", shotNumber: 1, status: "PLANNED", keyframeAssetId: "kf-1", selectedOutputKey: null }] }] }),
    });
    expect(readiness.steps.find((step) => step.key === "references")?.status).toBe("TODO");
    expect(readiness.fixableActions).toContain("queue_references");
    expect(readiness.steps.find((step) => step.key === "shots")?.status).toBe("BLOCKED");
    expect(readiness.fixableActions).not.toContain("queue_shots");
    expect(readiness.status).toBe("IN_PROGRESS");
  });

  it("queues assembly only after every shot is approved with a selected take", () => {
    const readiness = computeAiFilmEpisodePublishReadiness({ project: baseProject, episode: buildEpisode() });
    expect(readiness.fixableActions).toEqual(["queue_assembly"]);
    expect(readiness.steps.find((step) => step.key === "assembly")?.status).toBe("TODO");
  });

  it("offers subtitle approval for a valid unreviewed draft and never auto-approves the episode", () => {
    const readiness = computeAiFilmEpisodePublishReadiness({
      project: baseProject,
      episode: buildEpisode({
        status: "DELIVERY_REVIEW",
        rawOutputKey: "raw.mp4",
        outputKey: "master.mp4",
        audioFinishedAt: "2026-12-23T11:00:00.000Z",
        audioMixReport: { overall: "PASS", durationSeconds: 120 },
        subtitleCues: [{ startSeconds: 0.5, endSeconds: 2.5, text: "Hello" }],
      }),
    });
    expect(readiness.steps.find((step) => step.key === "subtitles")?.status).toBe("TODO");
    expect(readiness.fixableActions).toEqual(["approve_subtitles"]);
    expect(readiness.fixableActions).not.toContain("approve_episode");
    expect(readiness.readyToApprove).toBe(false);
  });

  it("reaches READY when delivery QC passes and waits for human episode approval", () => {
    const readiness = computeAiFilmEpisodePublishReadiness({
      project: baseProject,
      episode: buildEpisode({
        status: "DELIVERY_REVIEW",
        rawOutputKey: "raw.mp4",
        outputKey: "master.mp4",
        audioFinishedAt: "2026-12-23T11:00:00.000Z",
        audioMixReport: { overall: "PASS", durationSeconds: 120 },
        subtitleCues: [{ startSeconds: 0.5, endSeconds: 2.5, text: "Hello" }],
        subtitlesReviewedAt: "2026-12-23T11:10:00.000Z",
        deliveryOutputKey: "delivery.mp4",
        deliveryReadyAt: "2026-12-23T11:20:00.000Z",
        deliveryManifest: { qualityControl: { overall: "PASS" } },
      }),
    });
    expect(readiness.status).toBe("READY");
    expect(readiness.readyToApprove).toBe(true);
    expect(readiness.fixableActions).toEqual([]);
    expect(readiness.steps.find((step) => step.key === "approval")?.status).toBe("TODO");
  });

  it("treats declined voice consent as a hard blocker and marks published episodes DONE", () => {
    const blocked = computeAiFilmEpisodePublishReadiness({
      project: baseProject,
      episode: buildEpisode(),
      voiceRecords: [{ shotId: "shot-1", episodeId: "episode-1", consentStatus: "DECLINED", lipSyncStatus: "READY" }],
    });
    expect(blocked.steps.find((step) => step.key === "voice")?.status).toBe("BLOCKED");
    expect(blocked.blockers.join(" ")).toMatch(/declined likeness consent/);
    expect(blocked.readyToApprove).toBe(false);
    expect(blocked.status).not.toBe("READY");

    const done = computeAiFilmEpisodePublishReadiness({
      project: baseProject,
      episode: buildEpisode({
        status: "APPROVED",
        rawOutputKey: "raw.mp4",
        outputKey: "master.mp4",
        audioFinishedAt: "2026-12-23T11:00:00.000Z",
        audioMixReport: { overall: "PASS", durationSeconds: 120 },
        subtitleCues: [{ startSeconds: 0.5, endSeconds: 2.5, text: "Hello" }],
        subtitlesReviewedAt: "2026-12-23T11:10:00.000Z",
        deliveryOutputKey: "delivery.mp4",
        deliveryReadyAt: "2026-12-23T11:20:00.000Z",
        deliveryManifest: { qualityControl: { overall: "PASS" } },
        publicStatus: "PUBLISHED",
      }),
    });
    expect(done.status).toBe("DONE");
    expect(done.blockers).toEqual([]);
  });
});
