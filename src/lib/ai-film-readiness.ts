export type AiFilmReadinessStepStatus = "DONE" | "TODO" | "BLOCKED";

export type AiFilmPublishFixAction =
  | "queue_references"
  | "queue_keyframes"
  | "queue_shots"
  | "queue_assembly"
  | "queue_audio"
  | "approve_subtitles"
  | "queue_subtitles"
  | "queue_delivery"
  | "review_shots"
  | "edit_subtitles"
  | "approve_episode"
  | "plan_episode"
  | "complete_story";

export type AiFilmPublishReadinessStep = {
  key: "story" | "episode_plan" | "references" | "keyframes" | "voice" | "shots" | "assembly" | "audio" | "subtitles" | "delivery" | "approval";
  label: string;
  status: AiFilmReadinessStepStatus;
  detail: string;
  action?: AiFilmPublishFixAction;
  fixable: boolean;
};

type RefEntityLike = {
  name?: string | null;
  referenceAssetIds?: unknown;
  lockedReferenceAssetId?: string | null;
};

type ShotLike = {
  id?: string;
  shotNumber?: number | null;
  status?: string | null;
  keyframeAssetId?: string | null;
  selectedOutputKey?: string | null;
  durationSeconds?: number | null;
};

type SceneLike = {
  shots?: ShotLike[];
};

export type AiFilmEpisodeReadinessLike = {
  id: string;
  episodeNumber?: number | null;
  status?: string | null;
  targetRuntimeSeconds?: number | null;
  rawOutputKey?: string | null;
  outputKey?: string | null;
  audioFinishedAt?: Date | string | null;
  audioMixReport?: unknown;
  subtitleCues?: unknown;
  subtitlesReviewedAt?: Date | string | null;
  deliveryOutputKey?: string | null;
  deliveryReadyAt?: Date | string | null;
  deliveryManifest?: unknown;
  publicStatus?: string | null;
  scenes?: SceneLike[];
};

export type AiFilmVoiceRecordLike = {
  shotId?: string | null;
  episodeId?: string | null;
  consentStatus?: string | null;
  lipSyncStatus?: string | null;
};

export type AiFilmPublishReadiness = {
  steps: AiFilmPublishReadinessStep[];
  blockers: string[];
  fixableActions: AiFilmPublishFixAction[];
  readyToApprove: boolean;
  published: boolean;
  status: "DONE" | "READY" | "IN_PROGRESS" | "BLOCKED";
};

const VALID_LIP_SYNC = new Set(["READY", "IN_REVIEW", "APPROVED"]);

function hasReference(entity: RefEntityLike): boolean {
  if (entity.lockedReferenceAssetId && entity.lockedReferenceAssetId.trim().length > 0) return true;
  return Array.isArray(entity.referenceAssetIds) && entity.referenceAssetIds.some((value) => typeof value === "string" && value.trim().length > 0);
}

function missingReferenceNames(entities: Array<RefEntityLike> | undefined, fallback: string): string[] {
  return (entities ?? [])
    .filter((entity) => !hasReference(entity))
    .map((entity) => entity.name?.trim() || fallback);
}

function validSubtitleCues(value: unknown, durationLimit: number): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  const cues = value
    .map((cue) => {
      if (!cue || typeof cue !== "object" || Array.isArray(cue)) return null;
      const record = cue as Record<string, unknown>;
      if (typeof record.startSeconds !== "number" || !Number.isFinite(record.startSeconds) || record.startSeconds < 0) return null;
      if (typeof record.endSeconds !== "number" || !Number.isFinite(record.endSeconds) || record.endSeconds <= record.startSeconds) return null;
      if (typeof record.text !== "string" || record.text.trim().length === 0) return null;
      return { startSeconds: record.startSeconds, endSeconds: record.endSeconds };
    });
  if (cues.some((cue) => cue === null)) return false;
  const ordered = cues as Array<{ startSeconds: number; endSeconds: number }>;
  ordered.sort((a, b) => a.startSeconds - b.startSeconds);
  const withinDuration = ordered.every((cue) => cue.endSeconds <= durationLimit + 0.05);
  const noOverlap = ordered.every((cue, index) => index === 0 || cue.startSeconds >= ordered[index - 1]!.endSeconds - 0.05);
  return withinDuration && noOverlap;
}

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function hasNonEmptyCues(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

export function computeAiFilmEpisodePublishReadiness(input: {
  project: {
    approvedStoryAt?: Date | string | null;
    characters?: Array<RefEntityLike & { name?: string | null }>;
    locations?: Array<RefEntityLike & { name?: string | null }>;
    props?: Array<RefEntityLike & { name?: string | null }>;
  };
  episode: AiFilmEpisodeReadinessLike;
  voiceRecords?: AiFilmVoiceRecordLike[];
  activeTasks?: string[];
}): AiFilmPublishReadiness {
  const { project, episode } = input;
  const activeTasks = new Set(input.activeTasks ?? []);
  const steps: AiFilmPublishReadinessStep[] = [];

  steps.push({
    key: "story",
    label: "Story bible approved",
    status: project.approvedStoryAt ? "DONE" : "BLOCKED",
    detail: project.approvedStoryAt ? "The story bible is approved." : "Approve the story bible before generating this episode.",
    action: project.approvedStoryAt ? undefined : "complete_story",
    fixable: false,
  });

  const shots = (episode.scenes ?? []).flatMap((scene) => scene.shots ?? []);
  const shotsPlanned = (episode.scenes ?? []).length > 0 && (episode.scenes ?? []).every((scene) => (scene.shots ?? []).length > 0);
  steps.push({
    key: "episode_plan",
    label: "Episode planned",
    status: shotsPlanned ? "DONE" : episode.scenes && episode.scenes.length > 0 ? "BLOCKED" : "TODO",
    detail: shotsPlanned
      ? `${shots.length} shot plan(s) ready.`
      : (episode.scenes ?? []).length === 0
        ? "Create the episode breakdown and shot plan first."
        : "Finish storyboard shot planning for every scene.",
    action: shotsPlanned ? undefined : "plan_episode",
    fixable: false,
  });

  const missingRefs = [
    ...missingReferenceNames(project.characters, "Character"),
    ...missingReferenceNames(project.locations, "Location"),
    ...missingReferenceNames(project.props, "Prop"),
  ];
  steps.push({
    key: "references",
    label: "Reference images attached",
    status: missingRefs.length === 0 ? "DONE" : "TODO",
    detail: missingRefs.length === 0
      ? "All character, location, and prop references are attached or locked."
      : `Missing reference images for: ${missingRefs.join(", ")}.`,
    action: missingRefs.length === 0 ? undefined : "queue_references",
    fixable: missingRefs.length > 0,
  });

  const missingKeyframes = shots.filter((shot) => !shot.keyframeAssetId);
  steps.push({
    key: "keyframes",
    label: "Keyframes prepared",
    status: shots.length === 0
      ? "BLOCKED"
      : missingKeyframes.length === 0
        ? "DONE"
        : "TODO",
    detail: shots.length === 0
      ? "Keyframes need a shot plan first."
      : missingKeyframes.length === 0
        ? "Every shot has a keyframe or approved take."
        : `${missingKeyframes.length} shot(s) need keyframes (${missingKeyframes.slice(0, 6).map((shot) => `#${shot.shotNumber ?? "?"}`).join(", ")}${missingKeyframes.length > 6 ? "…" : ""}).`,
    action: shots.length > 0 && missingKeyframes.length > 0 ? "queue_keyframes" : undefined,
    fixable: shots.length > 0 && missingKeyframes.length > 0,
  });

  const shotIds = new Set(shots.map((shot) => shot.id).filter((id): id is string => Boolean(id)));
  const voiceRecords = (input.voiceRecords ?? []).filter((record) => record.shotId && shotIds.has(record.shotId));
  const declinedVoice = voiceRecords.filter((record) => record.consentStatus === "DECLINED");
  const pendingVoice = voiceRecords.filter((record) => record.consentStatus === "PENDING" || !VALID_LIP_SYNC.has(String(record.lipSyncStatus ?? "")));
  steps.push({
    key: "voice",
    label: "Voice consent & lip-sync",
    status: declinedVoice.length > 0 || pendingVoice.length > 0 ? "BLOCKED" : "DONE",
    detail: declinedVoice.length > 0
      ? `${declinedVoice.length} shot voice record(s) have declined likeness consent. Replace or remove them before generating.`
      : pendingVoice.length > 0
        ? `${pendingVoice.length} shot voice record(s) still need granted consent and ready lip-sync before dialogue shots can generate.`
        : "No blocking voice consent or lip-sync records.",
    fixable: false,
  });

  const approvedShots = shots.filter((shot) => shot.status === "APPROVED" && Boolean(shot.selectedOutputKey));
  const allShotsApproved = shots.length > 0 && approvedShots.length === shots.length;
  const reviewShots = shots.filter((shot) => shot.status === "REVIEW");
  const waitingShots = shots.filter((shot) => ["QUEUED", "GENERATING"].includes(String(shot.status ?? "")));
  const plannedShots = shots.filter((shot) => ["PLANNED", "FAILED"].includes(String(shot.status ?? "")));
  let shotsStep: AiFilmPublishReadinessStep;
  if (shots.length === 0) {
    shotsStep = { key: "shots", label: "Shot takes approved", status: "BLOCKED", detail: "No shots exist yet.", fixable: false };
  } else if (allShotsApproved) {
    shotsStep = { key: "shots", label: "Shot takes approved", status: "DONE", detail: `${shots.length} shot take(s) approved.`, fixable: false };
  } else if (reviewShots.length > 0) {
    shotsStep = {
      key: "shots",
      label: "Shot takes approved",
      status: "BLOCKED",
      detail: `${reviewShots.length} shot take(s) need human QA review/approval.`,
      action: "review_shots",
      fixable: false,
    };
  } else if (plannedShots.length > 0) {
    const refsReady = missingRefs.length === 0;
    shotsStep = {
      key: "shots",
      label: "Shot takes approved",
      status: refsReady ? "TODO" : "BLOCKED",
      detail: refsReady
        ? `${plannedShots.length} shot(s) still need video generation.`
        : `${plannedShots.length} shot(s) are waiting for missing reference images before generation.`,
      action: refsReady ? "queue_shots" : undefined,
      fixable: refsReady,
    };
  } else if (waitingShots.length > 0) {
    shotsStep = {
      key: "shots",
      label: "Shot takes approved",
      status: "BLOCKED",
      detail: `${waitingShots.length} shot(s) are queued or generating on the worker.`,
      fixable: false,
    };
  } else {
    shotsStep = {
      key: "shots",
      label: "Shot takes approved",
      status: "BLOCKED",
      detail: `${shots.length - approvedShots.length} shot(s) are not approved yet.`,
      fixable: false,
    };
  }
  steps.push(shotsStep);

  const assembled = Boolean(episode.rawOutputKey || episode.outputKey);
  if (assembled) {
    steps.push({ key: "assembly", label: "Episode assembled", status: "DONE", detail: "Episode video master exists.", fixable: false });
  } else if (allShotsApproved && activeTasks.has("ASSEMBLE_EPISODE")) {
    steps.push({ key: "assembly", label: "Episode assembled", status: "BLOCKED", detail: "Episode assembly is running on the worker.", fixable: false });
  } else if (allShotsApproved) {
    steps.push({ key: "assembly", label: "Episode assembled", status: "TODO", detail: "All shots are approved; queue episode assembly.", action: "queue_assembly", fixable: true });
  } else {
    steps.push({ key: "assembly", label: "Episode assembled", status: "BLOCKED", detail: "Waiting for every shot take to be approved.", action: "queue_assembly", fixable: false });
  }

  const audioReport = objectRecord(episode.audioMixReport);
  const audioOverall = typeof audioReport?.overall === "string" ? audioReport.overall : null;
  const audioPass = Boolean(episode.audioFinishedAt) && audioOverall === "PASS";
  if (audioPass) {
    steps.push({ key: "audio", label: "Audio finished & QC passed", status: "DONE", detail: "Episode audio mix passed QC.", fixable: false });
  } else if (!assembled) {
    steps.push({ key: "audio", label: "Audio finished & QC passed", status: "BLOCKED", detail: "Assemble the episode before finishing audio.", action: "queue_audio", fixable: false });
  } else if (activeTasks.has("FINISH_EPISODE_AUDIO")) {
    steps.push({ key: "audio", label: "Audio finished & QC passed", status: "BLOCKED", detail: "Audio finishing is running on the worker.", fixable: false });
  } else {
    steps.push({
      key: "audio",
      label: "Audio finished & QC passed",
      status: "TODO",
      detail: episode.audioFinishedAt ? "Audio QC did not pass; re-run audio finishing." : "Queue episode audio finishing and loudness QC.",
      action: "queue_audio",
      fixable: true,
    });
  }

  const audioDuration = typeof audioReport?.durationSeconds === "number" && Number.isFinite(audioReport.durationSeconds)
    ? audioReport.durationSeconds
    : (episode.targetRuntimeSeconds ?? 600) * 1.15;
  const cuesValid = validSubtitleCues(episode.subtitleCues, audioDuration);
  const subtitlesDone = Boolean(episode.subtitlesReviewedAt) && cuesValid;
  if (subtitlesDone) {
    steps.push({ key: "subtitles", label: "Subtitles reviewed", status: "DONE", detail: "Subtitle timing is reviewed and valid.", fixable: false });
  } else if (!audioPass) {
    steps.push({ key: "subtitles", label: "Subtitles reviewed", status: "BLOCKED", detail: "Waiting for audio finishing QC to pass.", fixable: false });
  } else if (activeTasks.has("GENERATE_EPISODE_SUBTITLES")) {
    steps.push({ key: "subtitles", label: "Subtitles reviewed", status: "BLOCKED", detail: "Subtitle generation is running on the worker.", fixable: false });
  } else if (cuesValid && !episode.subtitlesReviewedAt) {
    steps.push({ key: "subtitles", label: "Subtitles reviewed", status: "TODO", detail: "A valid subtitle draft exists; approve its timing.", action: "approve_subtitles", fixable: true });
  } else if (hasNonEmptyCues(episode.subtitleCues) && !cuesValid) {
    steps.push({ key: "subtitles", label: "Subtitles reviewed", status: "BLOCKED", detail: "Subtitle cues overlap or extend past the episode duration; fix timing before approving.", action: "edit_subtitles", fixable: false });
  } else {
    steps.push({ key: "subtitles", label: "Subtitles reviewed", status: "TODO", detail: "Generate a timed subtitle draft.", action: "queue_subtitles", fixable: true });
  }

  const manifest = objectRecord(episode.deliveryManifest);
  const qualityControl = objectRecord(manifest?.qualityControl);
  const deliveryQc = typeof qualityControl?.overall === "string" ? qualityControl.overall : null;
  const deliveryDone = Boolean(episode.deliveryReadyAt && episode.deliveryOutputKey && deliveryQc === "PASS");
  if (deliveryDone) {
    steps.push({ key: "delivery", label: "Delivery package QC passed", status: "DONE", detail: "Delivery MP4, subtitles, manifest, and QC passed.", fixable: false });
  } else if (!audioPass || !subtitlesDone) {
    steps.push({ key: "delivery", label: "Delivery package QC passed", status: "BLOCKED", detail: "Waiting for audio QC and reviewed subtitles.", action: "queue_delivery", fixable: false });
  } else if (activeTasks.has("PREPARE_EPISODE_DELIVERY")) {
    steps.push({ key: "delivery", label: "Delivery package QC passed", status: "BLOCKED", detail: "Delivery packaging is running on the worker.", fixable: false });
  } else {
    steps.push({
      key: "delivery",
      label: "Delivery package QC passed",
      status: "TODO",
      detail: episode.deliveryReadyAt || episode.deliveryOutputKey ? "Delivery QC did not pass; re-run packaging and QC." : "Build the delivery master, subtitles, hash manifest, and QC.",
      action: "queue_delivery",
      fixable: true,
    });
  }

  const published = episode.status === "APPROVED";
  if (published) {
    steps.push({
      key: "approval",
      label: "Episode approved for publish",
      status: "DONE",
      detail: `Episode approved (${(episode.publicStatus ?? "PRIVATE").toLowerCase()}).`,
      fixable: false,
    });
  } else if (deliveryDone) {
    steps.push({
      key: "approval",
      label: "Episode approved for publish",
      status: "TODO",
      detail: "Delivery QC passed. Click Approve episode to publish it and unlock the next episode.",
      action: "approve_episode",
      fixable: false,
    });
  } else {
    steps.push({
      key: "approval",
      label: "Episode approved for publish",
      status: "BLOCKED",
      detail: "Waiting for a passing delivery QC package.",
      fixable: false,
    });
  }

  const blockers = steps
    .filter((step) => step.status !== "DONE")
    .map((step) => `${step.label}: ${step.detail}`);
  const fixableActions = steps
    .filter((step) => step.status === "TODO" && step.fixable && step.action)
    .map((step) => step.action as AiFilmPublishFixAction);
  const readyToApprove = steps.every((step) => step.key === "approval" || step.status === "DONE");
  const status: AiFilmPublishReadiness["status"] = published
    ? "DONE"
    : readyToApprove
      ? "READY"
      : steps.some((step) => step.status === "TODO")
        ? "IN_PROGRESS"
        : "BLOCKED";

  return { steps, blockers, fixableActions, readyToApprove, published, status };
}
