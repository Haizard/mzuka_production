"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CheckCircle2,
  Film,
  LoaderCircle,
  Music2,
  Plus,
  Pause,
  Play,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import {
  approveVideoEditAction,
  createAiVideoEditRevisionAction,
  createVideoEditBatchAction,
  createVideoEditJobAction,
  createVideoEditRevisionAction,
  controlVideoEditJobAction,
  getVideoEditJobAction,
  getVideoEditWorkspaceAction,
  retryFailedVideoEditJobAction,
  saveVideoEditPlanCheckpointAction,
  saveVideoEditPlanDraftAction,
  submitVideoEditPlanAction,
} from "./actions";
import { SourceStoryboard } from "./source-storyboard";
import { getVideoEditDuration } from "@/lib/video-edit-plan";

interface VideoOption {
  id: string;
  filename: string;
  sizeBytes: string | null;
}

interface VideoGallery {
  id: string;
  title: string;
  videos: VideoOption[];
}

interface VideoEditJobSummary {
  id: string;
  prompt: string;
  status: string;
  progress: number;
  galleryTitle: string;
  createdAt: string;
}

interface VideoEditWorkspace {
  canApprove: boolean;
  aiProviders: { BEDROCK: boolean; GEMINI: boolean };
  galleries: VideoGallery[];
  jobs: VideoEditJobSummary[];
}

interface EditPlan {
  title: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  quality: "preview" | "high" | "4k";
  framing: "fit" | "fill";
  style: "natural" | "warm" | "cinematic";
  audio: "original" | "mute" | "music" | "mix";
  musicVolume: number;
  transition: "cut" | "fade" | "dissolve";
  transitionDurationSeconds: number;
  segments: Array<{
    clipNumber: number;
    startSeconds: number;
    endSeconds: number;
    speed: number;
    volume: number;
  }>;
  overlays: Array<{
    text: string;
    startSeconds: number;
    endSeconds: number;
    position: "top" | "center" | "bottom";
  }>;
}

interface VideoEditJobDetail {
  id: string;
  status: string;
  progress: number;
  error: string | null;
  plan: EditPlan | null;
  sourceDurations: number[] | null;
  hasMusicTrack: boolean;
  outputFilename: string | null;
  outputMediaAssetId: string | null;
  previewUrl: string | null;
  checkpoints?: PlanCheckpoint[];
}

interface PlanCheckpoint {
  name: string;
  createdAt: string;
  plan: EditPlan;
}

type ExportQuality = EditPlan["quality"];

function formatBytes(bytes: string | null) {
  if (!bytes) return "Size unavailable";
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "Size unavailable";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)} GB`;
  return `${(value / 1_000_000).toFixed(0)} MB`;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = (seconds % 60).toFixed(1).padStart(4, "0");
  return `${minutes}:${remainder.padStart(4, "0")}`;
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").toLowerCase();
}

export default function AdminVideoEditorPage() {
  const [workspace, setWorkspace] = useState<VideoEditWorkspace | null>(null);
  const [selectedGalleryId, setSelectedGalleryId] = useState("");
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);
  const [planningMode, setPlanningMode] = useState<"AI" | "MANUAL">("AI");
  const [aiProvider, setAiProvider] = useState<"BEDROCK" | "GEMINI">("BEDROCK");
  const [prompt, setPrompt] = useState("");
  const [revisionPrompt, setRevisionPrompt] = useState("");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobDetail, setJobDetail] = useState<VideoEditJobDetail | null>(null);
  const [editedPlan, setEditedPlan] = useState<EditPlan | null>(null);
  const [planCheckpoints, setPlanCheckpoints] = useState<PlanCheckpoint[]>([]);
  const [checkpointName, setCheckpointName] = useState("");
  const [planSaveStatus, setPlanSaveStatus] = useState<"saved" | "unsaved" | "saving" | "error">("saved");
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);
  const [isUploadingMusic, setIsUploadingMusic] = useState(false);
  const [isRevising, setIsRevising] = useState(false);
  const [isAiRevising, setIsAiRevising] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isSavingCheckpoint, setIsSavingCheckpoint] = useState(false);
  const [batchQualities, setBatchQualities] = useState<ExportQuality[]>([]);
  const [isBatching, setIsBatching] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [isControllingJob, setIsControllingJob] = useState(false);
  const planRef = useRef<EditPlan | null>(null);
  const planHistoryRef = useRef<{ past: EditPlan[]; future: EditPlan[] }>({ past: [], future: [] });
  const lastSavedPlanRef = useRef<string | null>(null);
  const autosaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeJobIdRef = useRef<string | null>(null);

  const updatePlanDraft = (
    update: EditPlan | null | ((current: EditPlan | null) => EditPlan | null)
  ) => {
    const current = planRef.current;
    const next = typeof update === "function" ? update(current) : update;
    if (next === current) return;
    if (current && next) {
      const past = [...planHistoryRef.current.past, current].slice(-50);
      planHistoryRef.current = { past, future: [] };
    }
    planRef.current = next;
    setEditedPlan(next);
    setCanUndo(planHistoryRef.current.past.length > 0);
    setCanRedo(planHistoryRef.current.future.length > 0);
    setPlanSaveStatus("unsaved");
  };

  const resetPlanDraft = useCallback((plan: EditPlan | null, checkpoints: PlanCheckpoint[] = []) => {
    planRef.current = plan;
    setEditedPlan(plan);
    planHistoryRef.current = { past: [], future: [] };
    setCanUndo(false);
    setCanRedo(false);
    setPlanCheckpoints(checkpoints);
    lastSavedPlanRef.current = plan ? JSON.stringify(plan) : null;
    setPlanSaveStatus("saved");
  }, []);

  const undoPlan = () => {
    const history = planHistoryRef.current;
    const previous = history.past.pop();
    if (!previous) return;
    if (planRef.current) history.future.unshift(planRef.current);
    planRef.current = previous;
    setEditedPlan(previous);
    setCanUndo(history.past.length > 0);
    setCanRedo(history.future.length > 0);
    setPlanSaveStatus("unsaved");
  };

  const redoPlan = () => {
    const history = planHistoryRef.current;
    const next = history.future.shift();
    if (!next) return;
    if (planRef.current) history.past.push(planRef.current);
    planRef.current = next;
    setEditedPlan(next);
    setCanUndo(history.past.length > 0);
    setCanRedo(history.future.length > 0);
    setPlanSaveStatus("unsaved");
  };

  useEffect(() => {
    activeJobIdRef.current = activeJobId;
  }, [activeJobId]);

  const loadWorkspace = useCallback(async () => {
    try {
      const result = await getVideoEditWorkspaceAction();
      setWorkspace(result);
      setAiProvider((current) =>
        result.aiProviders[current]
          ? current
          : result.aiProviders.GEMINI
            ? "GEMINI"
            : "BEDROCK"
      );
      setSelectedGalleryId((current) =>
        result.galleries.some((gallery) => gallery.id === current)
          ? current
          : result.galleries[0]?.id ?? ""
      );
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not load the video editor.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadWorkspace);
  }, [loadWorkspace]);

  useEffect(() => {
    if (jobDetail?.status !== "AWAITING_PLAN_REVIEW" || !activeJobId || !editedPlan) return;
    const serialized = JSON.stringify(editedPlan);
    if (serialized === lastSavedPlanRef.current) return;
    const jobId = activeJobId;
    const timer = setTimeout(() => {
      const save = async () => {
        const result = await saveVideoEditPlanDraftAction({ jobId, plan: editedPlan });
        if (activeJobIdRef.current !== jobId) return;
        if (!result.success) {
          setPlanSaveStatus("error");
          setPageError(`Autosave failed: ${result.error}`);
          return;
        }
        lastSavedPlanRef.current = serialized;
        setPlanSaveStatus(JSON.stringify(planRef.current) === serialized ? "saved" : "unsaved");
      };
      setPlanSaveStatus("saving");
      autosaveQueueRef.current = autosaveQueueRef.current.then(save, save).catch((error: unknown) => {
        if (activeJobIdRef.current !== jobId) return;
        setPlanSaveStatus("error");
        setPageError(error instanceof Error ? `Autosave failed: ${error.message}` : "Autosave failed.");
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [activeJobId, editedPlan, jobDetail?.status]);

  useEffect(() => {
    if (!activeJobId || ["PAUSED", "CANCELLED", "AWAITING_PLAN_REVIEW", "AWAITING_REVIEW", "APPROVED", "FAILED"].includes(jobDetail?.status ?? "")) {
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const refresh = async () => {
      try {
        const result = await getVideoEditJobAction(activeJobId);
        if (!active) return;
        if (!result.success) {
          setPageError(result.error);
        } else {
          setJobDetail(result.job);
          if (result.job.status === "AWAITING_PLAN_REVIEW") {
            resetPlanDraft(result.job.plan, result.job.checkpoints ?? []);
          }
          if (["PAUSED", "CANCELLED", "AWAITING_REVIEW", "APPROVED", "FAILED"].includes(result.job.status)) {
            void loadWorkspace();
            return;
          }
        }
      } catch (error) {
        if (active) setPageError(error instanceof Error ? error.message : "Could not refresh the edit job.");
      }

      if (active) timer = setTimeout(refresh, 2500);
    };

    void refresh();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [activeJobId, jobDetail?.status, loadWorkspace, resetPlanDraft]);

  const selectedGallery = workspace?.galleries.find((gallery) => gallery.id === selectedGalleryId);

  const handleGalleryChange = (galleryId: string) => {
    setSelectedGalleryId(galleryId);
    setSelectedVideoIds([]);
  };

  const handleToggleVideo = (videoId: string) => {
    setSelectedVideoIds((current) =>
      current.includes(videoId)
        ? current.filter((id) => id !== videoId)
        : current.length < 5
          ? [...current, videoId]
          : current
    );
  };

  const uploadMusicFile = async (jobId: string, file: File) => {
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const mimeTypes: Record<string, string> = {
      mp3: "audio/mpeg",
      wav: "audio/wav",
      m4a: "audio/mp4",
      aac: "audio/aac",
      ogg: "audio/ogg",
    };
    const contentType = mimeTypes[extension];
    if (!contentType || file.size <= 0 || file.size > 100_000_000) {
      setPageError("Choose a non-empty MP3, WAV, M4A, AAC, or OGG soundtrack under 100 MB.");
      return false;
    }

    setIsUploadingMusic(true);
    setPageError(null);
    try {
      const response = await fetch(`/api/admin/video-editor/jobs/${encodeURIComponent(jobId)}/music`, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      const payload = await response.json().catch(() => null) as { error?: unknown } | null;
      if (!response.ok) {
        const message = typeof payload?.error === "string" ? payload.error : "Could not upload the soundtrack.";
        setPageError(message);
        const current = await getVideoEditJobAction(jobId);
        if (current.success) setJobDetail(current.job);
        return false;
      }

      setMusicFile(null);
      setJobDetail((current) => current ? {
        ...current,
        status: "QUEUED",
        hasMusicTrack: true,
        error: null,
      } : current);
      await loadWorkspace();
      return true;
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not upload the soundtrack.");
      return false;
    } finally {
      setIsUploadingMusic(false);
    }
  };

  const handleCreateEdit = async () => {
    setIsSubmitting(true);
    setPageError(null);
    try {
      const selectedMusicFile = musicFile;
      const result = await createVideoEditJobAction({
        galleryId: selectedGalleryId,
        sourceAssetIds: selectedVideoIds,
        planningMode,
        prompt: planningMode === "AI" ? prompt : "",
        aiProvider: planningMode === "AI" ? aiProvider : undefined,
        hasMusicTrack: Boolean(selectedMusicFile),
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }

      setActiveJobId(result.jobId);
      setBatchQualities([]);
      setBatchNotice(null);
      setJobDetail({
        id: result.jobId,
        status: selectedMusicFile ? "AWAITING_UPLOAD" : "QUEUED",
        progress: 0,
        error: null,
        plan: null,
        sourceDurations: null,
        hasMusicTrack: false,
        outputFilename: null,
        outputMediaAssetId: null,
        previewUrl: null,
      });
      setPrompt("");
      if (selectedMusicFile) {
        const uploaded = await uploadMusicFile(result.jobId, selectedMusicFile);
        if (!uploaded) return;
      } else {
        await loadWorkspace();
      }
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not queue the edit.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenJob = (job: VideoEditJobSummary) => {
    setActiveJobId(job.id);
    setBatchQualities([]);
    setBatchNotice(null);
    setJobDetail({
      id: job.id,
      status: job.status,
      progress: job.progress,
      error: null,
      plan: null,
      sourceDurations: null,
      hasMusicTrack: false,
      outputFilename: null,
      outputMediaAssetId: null,
      previewUrl: null,
    });
    if (["AWAITING_UPLOAD", "QUEUED", "PROCESSING", "PAUSED", "CANCELLED", "AWAITING_PLAN_REVIEW", "AWAITING_REVIEW", "APPROVED", "FAILED"].includes(job.status)) {
      void getVideoEditJobAction(job.id).then((result) => {
        if (result.success) {
          setJobDetail(result.job);
          resetPlanDraft(result.job.plan, result.job.checkpoints ?? []);
        }
        else setPageError(result.error);
      }).catch((error: unknown) => {
        setPageError(error instanceof Error ? error.message : "Could not load the selected edit.");
      });
    }
  };

  const updateSegment = (index: number, patch: Partial<EditPlan["segments"][number]>) => {
    updatePlanDraft((current) => current ? {
      ...current,
      segments: current.segments.map((segment, segmentIndex) =>
        segmentIndex === index ? { ...segment, ...patch } : segment
      ),
    } : current);
  };

  const moveSegment = (index: number, offset: -1 | 1) => {
    updatePlanDraft((current) => {
      if (!current) return current;
      const target = index + offset;
      if (target < 0 || target >= current.segments.length) return current;
      const segments = [...current.segments];
      [segments[index], segments[target]] = [segments[target], segments[index]];
      return { ...current, segments };
    });
  };

  const addSegment = () => {
    if (!editedPlan || !jobDetail?.sourceDurations?.length || editedPlan.segments.length >= 12) return;
    const endSeconds = Math.min(5, jobDetail.sourceDurations[0]);
    if (endSeconds < 0.5) {
      setPageError("The first source clip is too short to add a segment. Change an existing segment instead.");
      return;
    }
    updatePlanDraft({
      ...editedPlan,
      segments: [...editedPlan.segments, { clipNumber: 1, startSeconds: 0, endSeconds, speed: 1, volume: 1 }],
    });
    setPageError(null);
  };

  const updateOverlay = (index: number, patch: Partial<EditPlan["overlays"][number]>) => {
    updatePlanDraft((current) => current ? {
      ...current,
      overlays: current.overlays.map((overlay, overlayIndex) =>
        overlayIndex === index ? { ...overlay, ...patch } : overlay
      ),
    } : current);
  };

  const addOverlay = () => {
    if (!editedPlan || editedPlan.overlays.length >= 8) return;
    const endSeconds = Math.min(3, getVideoEditDuration(editedPlan));
    if (endSeconds < 0.1) {
      setPageError("The rendered timeline is too short to add a caption.");
      return;
    }
    updatePlanDraft({
      ...editedPlan,
      overlays: [...editedPlan.overlays, {
        text: "",
        startSeconds: 0,
        endSeconds,
        position: "bottom",
      }],
    });
    setPageError(null);
  };

  const handleSubmitPlan = async () => {
    if (!activeJobId || !planRef.current) return;
    setIsSubmittingPlan(true);
    setPageError(null);
    try {
      await autosaveQueueRef.current;
      const submittedPlan = planRef.current;
      if (!submittedPlan) return;
      const result = await submitVideoEditPlanAction({ jobId: activeJobId, plan: submittedPlan });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setJobDetail((current) => current ? {
        ...current,
        status: "QUEUED",
        progress: 45,
        plan: submittedPlan,
      } : current);
      lastSavedPlanRef.current = JSON.stringify(submittedPlan);
      setPlanSaveStatus("saved");
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not submit the edited timeline.");
    } finally {
      setIsSubmittingPlan(false);
    }
  };

  const handleSaveCheckpoint = async () => {
    if (!activeJobId || !editedPlan) return;
    const name = checkpointName.trim();
    if (!name) {
      setPageError("Enter a name for this timeline checkpoint.");
      return;
    }
    setIsSavingCheckpoint(true);
    setPageError(null);
    try {
      const result = await saveVideoEditPlanCheckpointAction({
        jobId: activeJobId,
        plan: editedPlan,
        name,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setPlanCheckpoints(result.checkpoints);
      setCheckpointName("");
      lastSavedPlanRef.current = JSON.stringify(editedPlan);
      setPlanSaveStatus("saved");
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not save this checkpoint.");
    } finally {
      setIsSavingCheckpoint(false);
    }
  };

  const handleBatchExport = async () => {
    const plan = editedPlan ?? jobDetail?.plan;
    if (!activeJobId || !plan || batchQualities.length === 0) return;
    setIsBatching(true);
    setPageError(null);
    setBatchNotice(null);
    try {
      const result = await createVideoEditBatchAction({
        jobId: activeJobId,
        plan,
        qualities: batchQualities,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setBatchNotice(`Queued ${result.jobs.length} export job${result.jobs.length === 1 ? "" : "s"}. Each output will need its own review.`);
      setBatchQualities([]);
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not queue batch exports.");
    } finally {
      setIsBatching(false);
    }
  };

  const handleControlJob = async (operation: "pause" | "resume" | "cancel") => {
    if (!activeJobId) return;
    if (operation === "cancel" && !window.confirm("Cancel this video edit? A cancelled job cannot be resumed.")) return;
    setIsControllingJob(true);
    setPageError(null);
    try {
      const result = await controlVideoEditJobAction({ jobId: activeJobId, operation });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setJobDetail((current) => current ? { ...current, status: result.status } : current);
      if (operation === "resume") setBatchNotice("Job resumed and queued. Rendering will restart from the beginning.");
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not update the job state.");
    } finally {
      setIsControllingJob(false);
    }
  };

  const toggleBatchQuality = (quality: ExportQuality) => {
    setBatchQualities((current) =>
      current.includes(quality)
        ? current.filter((value) => value !== quality)
        : [...current, quality]
    );
  };

  const handleRestoreCheckpoint = (checkpoint: PlanCheckpoint) => {
    updatePlanDraft(checkpoint.plan);
    setPageError(null);
  };

  const handleReviseTimeline = async () => {
    if (!activeJobId) return;
    setIsRevising(true);
    setPageError(null);
    try {
      const result = await createVideoEditRevisionAction(activeJobId);
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setActiveJobId(result.jobId);
      setBatchQualities([]);
      setBatchNotice(null);
      resetPlanDraft(result.plan);
      setJobDetail({
        id: result.jobId,
        status: "AWAITING_PLAN_REVIEW",
        progress: 45,
        error: null,
        plan: result.plan,
        sourceDurations: result.sourceDurations,
        hasMusicTrack: jobDetail?.hasMusicTrack ?? false,
        outputFilename: null,
        outputMediaAssetId: null,
        previewUrl: null,
      });
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not create an edit revision.");
    } finally {
      setIsRevising(false);
    }
  };

  const handleRetryEdit = async () => {
    if (!activeJobId) return;
    setIsRetrying(true);
    setPageError(null);
    try {
      const result = await retryFailedVideoEditJobAction(activeJobId);
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setJobDetail((current) => current ? {
        ...current,
        status: "QUEUED",
        progress: 0,
        error: null,
      } : current);
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not retry this edit.");
    } finally {
      setIsRetrying(false);
    }
  };

  const handleAiRevision = async () => {
    if (!activeJobId) return;
    setIsAiRevising(true);
    setPageError(null);
    try {
      const result = await createAiVideoEditRevisionAction({
        jobId: activeJobId,
        prompt: revisionPrompt,
        aiProvider,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setRevisionPrompt("");
      setActiveJobId(result.jobId);
      setBatchQualities([]);
      setBatchNotice(null);
      setJobDetail({
        id: result.jobId,
        status: "QUEUED",
        progress: 0,
        error: null,
        plan: null,
        sourceDurations: null,
        hasMusicTrack: jobDetail?.hasMusicTrack ?? false,
        outputFilename: null,
        outputMediaAssetId: null,
        previewUrl: null,
      });
      resetPlanDraft(null);
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not queue the AI revision.");
    } finally {
      setIsAiRevising(false);
    }
  };

  const handleApprove = async () => {
    if (!activeJobId) return;
    setIsApproving(true);
    setPageError(null);
    try {
      const result = await approveVideoEditAction(activeJobId);
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setJobDetail((current) => current ? {
        ...current,
        status: "APPROVED",
        outputMediaAssetId: result.assetId,
      } : current);
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not approve this edit.");
    } finally {
      setIsApproving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-zinc-400">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" /> Loading video editor…
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-400">
            <Sparkles className="h-4 w-4" /> MG AI WORKSPACE
          </div>
          <h1 className="text-2xl font-semibold text-white md:text-3xl">AI Video Editor</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            Describe the cut you want. The worker creates a private preview for review; approval adds it to the gallery as a draft.
          </p>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-400">
          Your media stays in private storage and is processed by FFmpeg. AI receives your prompt and clip durations, never media bytes.
        </div>
      </header>

      {pageError && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-900/70 bg-red-950/30 p-3 text-sm text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {pageError}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)]">
        <section className="space-y-5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Film className="h-4 w-4 text-amber-400" /> Create an edit
          </div>

          <label className="block space-y-2 text-sm">
            <span className="text-zinc-300">Planning mode</span>
            <select
              value={planningMode}
              onChange={(event) => {
                if (event.target.value === "AI" || event.target.value === "MANUAL") {
                  setPlanningMode(event.target.value);
                }
              }}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-white outline-none focus:border-amber-500"
            >
              <option value="AI">AI-assisted edit plan</option>
              <option value="MANUAL">Manual starter cut — no AI call</option>
            </select>
            <span className="block text-xs text-zinc-500">
              {planningMode === "AI"
                ? "AI creates and renders a private preview from your prompt. You can revise the result before approval."
                : "Creates a starter timeline from up to six seconds of each selected clip. You can edit it before rendering."}
            </span>
          </label>

          {planningMode === "AI" && (
            <label className="block space-y-2 text-sm">
              <span className="text-zinc-300">AI planner</span>
              <select
                value={aiProvider}
                onChange={(event) => {
                  if (event.target.value === "BEDROCK" || event.target.value === "GEMINI") {
                    setAiProvider(event.target.value);
                  }
                }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-white outline-none focus:border-amber-500"
              >
                <option value="BEDROCK" disabled={!workspace?.aiProviders.BEDROCK}>
                  AWS Bedrock{workspace?.aiProviders.BEDROCK ? "" : " — not configured"}
                </option>
                <option value="GEMINI" disabled={!workspace?.aiProviders.GEMINI}>
                  Google Gemini{workspace?.aiProviders.GEMINI ? "" : " — add GEMINI_API_KEY"}
                </option>
              </select>
              {!workspace?.aiProviders.BEDROCK && !workspace?.aiProviders.GEMINI && (
                <span className="block text-xs text-amber-300">
                  Configure Bedrock credentials or GEMINI_API_KEY for AI planning. Manual starter cuts work without AI credentials.
                </span>
              )}
            </label>
          )}

          <label className="block space-y-2 text-sm">
            <span className="text-zinc-300">Gallery</span>
            <select
              value={selectedGalleryId}
              onChange={(event) => handleGalleryChange(event.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-white outline-none focus:border-amber-500"
              disabled={!workspace?.galleries.length}
            >
              {workspace?.galleries.length ? workspace.galleries.map((gallery) => (
                <option key={gallery.id} value={gallery.id}>{gallery.title}</option>
              )) : <option value="">No galleries with video assets</option>}
            </select>
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-zinc-300">Source videos</span>
              <span className="text-xs text-zinc-500">{selectedVideoIds.length}/5 selected</span>
            </div>
            {selectedGallery?.videos.length ? (
              <div className="max-h-[34rem] space-y-2 overflow-y-auto">
                {selectedGallery.videos.map((video) => {
                  const checked = selectedVideoIds.includes(video.id);
                  return (
                    <div key={video.id} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 hover:border-zinc-700">
                      <div className="flex items-center gap-3">
                        <input
                          id={`source-video-${video.id}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleVideo(video.id)}
                          disabled={!checked && selectedVideoIds.length >= 5}
                          className="h-4 w-4 accent-amber-500"
                        />
                        <label htmlFor={`source-video-${video.id}`} className="min-w-0 flex-1 cursor-pointer truncate text-sm text-zinc-200">
                          {video.filename}
                        </label>
                        <span className="shrink-0 text-xs text-zinc-500">{formatBytes(video.sizeBytes)}</span>
                      </div>
                      {checked && <SourceStoryboard assetId={video.id} filename={video.filename} />}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-800 p-5 text-center text-sm text-zinc-500">
                Upload video assets to a gallery before creating an edit.
              </div>
            )}
          </div>

          <label className="block space-y-2 text-sm">
            <span className="flex items-center gap-2 text-zinc-300">
              <Music2 className="h-4 w-4 text-amber-400" /> Optional soundtrack
            </span>
            <input
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg"
              onChange={(event) => setMusicFile(event.target.files?.[0] ?? null)}
              className="block w-full text-sm text-zinc-400 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-800 file:px-3 file:py-2 file:text-xs file:text-zinc-200"
            />
            <span className="block text-xs text-zinc-500">
              MP3, WAV, M4A, AAC, or OGG · up to 100 MB. You can choose original audio, music only, or a mix.
            </span>
          </label>

          {planningMode === "AI" && (
            <label className="block space-y-2 text-sm">
              <span className="text-zinc-300">Editing prompt</span>
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={2000}
                rows={5}
                placeholder="Example: Create a 30-second vertical highlight. Start with the establishing shot, use the strongest moments from each clip, keep natural audio, and give it a warm cinematic grade."
                className="w-full resize-y rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white outline-none placeholder:text-zinc-600 focus:border-amber-500"
              />
              <span className="block text-right text-xs text-zinc-500">{prompt.length}/2000</span>
            </label>
          )}

          <button
            type="button"
            onClick={handleCreateEdit}
            disabled={isSubmitting || (planningMode === "AI" && (!workspace?.aiProviders[aiProvider] || prompt.trim().length < 10)) || !selectedGalleryId || selectedVideoIds.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? <LoaderCircle className="h-4 w-4 animate-spin" />
              : planningMode === "AI" ? <Sparkles className="h-4 w-4" /> : <Film className="h-4 w-4" />}
            {planningMode === "AI" ? "Queue AI edit" : "Create manual cut"}
          </button>
        </section>

        <section className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950/70 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Edit status</h2>
            {jobDetail && (
              <span className="rounded-full border border-zinc-700 px-2.5 py-1 text-xs capitalize text-zinc-300">
                {statusLabel(jobDetail.status)}
              </span>
            )}
          </div>

          {jobDetail ? (
            <div className="space-y-4">
              {["QUEUED", "PROCESSING"].includes(jobDetail.status) && (
                <div>
                  <div className="mb-2 flex justify-between text-xs text-zinc-400">
                    <span>{jobDetail.status === "QUEUED" ? "Waiting for worker" : "Rendering preview"}</span>
                    <span>{jobDetail.progress}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${jobDetail.progress}%` }} />
                  </div>
                </div>
              )}

              {jobDetail.status === "PAUSED" && (
                <p className="text-sm text-amber-200">
                  Paused. Resuming restarts rendering from the beginning using the saved timeline.
                </p>
              )}

              {["QUEUED", "PROCESSING"].includes(jobDetail.status) && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleControlJob("pause")}
                    disabled={isControllingJob}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-700 px-3 py-2 text-sm text-amber-200 disabled:opacity-50"
                  >
                    {isControllingJob ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />}
                    Pause
                  </button>
                </div>
              )}

              {jobDetail.status === "PAUSED" && (
                <button
                  type="button"
                  onClick={() => void handleControlJob("resume")}
                  disabled={isControllingJob}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 px-3 py-2 text-sm text-emerald-200 disabled:opacity-50"
                >
                  {isControllingJob ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  Resume
                </button>
              )}

              {["AWAITING_UPLOAD", "QUEUED", "PROCESSING", "PAUSED", "AWAITING_PLAN_REVIEW"].includes(jobDetail.status) && (
                <button
                  type="button"
                  onClick={() => void handleControlJob("cancel")}
                  disabled={isControllingJob}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-900 px-3 py-2 text-sm text-red-300 disabled:opacity-50"
                >
                  {isControllingJob ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                  Cancel job
                </button>
              )}

              {jobDetail.error && (
                <div role="alert" className="rounded-lg border border-red-900/70 bg-red-950/30 p-3 text-sm text-red-300">
                  {jobDetail.error}
                </div>
              )}

              {jobDetail.status === "FAILED" && (
                <button
                  type="button"
                  onClick={handleRetryEdit}
                  disabled={isRetrying}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-700 px-4 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-950/40 disabled:opacity-50"
                >
                  {isRetrying ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                  Retry edit
                </button>
              )}

              {jobDetail.status === "AWAITING_UPLOAD" && (
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-sm text-zinc-300">This job is waiting for its soundtrack upload.</p>
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg"
                    onChange={(event) => setMusicFile(event.target.files?.[0] ?? null)}
                    className="block w-full text-sm text-zinc-400 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-800 file:px-3 file:py-2 file:text-xs file:text-zinc-200"
                  />
                  <button
                    type="button"
                    onClick={() => musicFile && void uploadMusicFile(jobDetail.id, musicFile)}
                    disabled={!musicFile || isUploadingMusic}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
                  >
                    {isUploadingMusic ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Upload soundtrack
                  </button>
                </div>
              )}

              {jobDetail.previewUrl && (
                <video
                  key={jobDetail.previewUrl}
                  controls
                  preload="metadata"
                  src={jobDetail.previewUrl}
                  className="aspect-video w-full rounded-lg bg-black"
                />
              )}

              {jobDetail.plan && (
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <div>
                    <h3 className="font-medium text-white">{jobDetail.plan.title}</h3>
                    <p className="mt-1 text-xs capitalize text-zinc-400">
                      {jobDetail.plan.quality} · {jobDetail.plan.aspectRatio} · {jobDetail.plan.framing} framing · {jobDetail.plan.style} grade · {jobDetail.plan.transition} transition · {jobDetail.plan.audio} audio
                    </p>
                  </div>
                  {jobDetail.status === "AWAITING_PLAN_REVIEW" && editedPlan && jobDetail.sourceDurations ? (
                    <div className="space-y-3">
                      <p className="text-xs text-zinc-400">
                        Adjust the cut, playback speed, transitions, soundtrack, and timed text before rendering. Preview limit: 120 seconds.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                        <button
                          type="button"
                          onClick={undoPlan}
                          disabled={!canUndo}
                          className="inline-flex items-center gap-1.5 rounded border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                        >
                          <Undo2 className="h-3.5 w-3.5" /> Undo
                        </button>
                        <button
                          type="button"
                          onClick={redoPlan}
                          disabled={!canRedo}
                          className="inline-flex items-center gap-1.5 rounded border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                        >
                          <Redo2 className="h-3.5 w-3.5" /> Redo
                        </button>
                        <span role="status" aria-live="polite" className={`text-xs ${
                          planSaveStatus === "error" ? "text-red-300" :
                            planSaveStatus === "saved" ? "text-emerald-300" : "text-zinc-400"
                        }`}>
                          {planSaveStatus === "saving" ? "Saving…" :
                            planSaveStatus === "saved" ? "Draft saved" :
                              planSaveStatus === "error" ? "Save failed" : "Unsaved changes"}
                        </span>
                        <span className="hidden h-4 border-l border-zinc-700 sm:block" />
                        <input
                          type="text"
                          value={checkpointName}
                          maxLength={60}
                          onChange={(event) => setCheckpointName(event.target.value)}
                          placeholder="Checkpoint name"
                          aria-label="Checkpoint name"
                          className="min-w-32 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveCheckpoint()}
                          disabled={isSavingCheckpoint || !checkpointName.trim() || planCheckpoints.length >= 20}
                          className="inline-flex items-center gap-1.5 rounded border border-amber-600/70 px-2.5 py-1.5 text-xs font-medium text-amber-200 disabled:opacity-40"
                        >
                          {isSavingCheckpoint ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
                          Save checkpoint
                        </button>
                      </div>
                      {planCheckpoints.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-zinc-500">Restore checkpoint:</span>
                          {planCheckpoints.map((checkpoint, index) => (
                            <button
                              key={`${checkpoint.createdAt}-${index}`}
                              type="button"
                              onClick={() => handleRestoreCheckpoint(checkpoint)}
                              title={`Restore checkpoint saved ${new Date(checkpoint.createdAt).toLocaleString()}`}
                              className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                            >
                              {checkpoint.name}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Export title</span>
                          <input
                            type="text"
                            maxLength={80}
                            value={editedPlan.title}
                            onChange={(event) => updatePlanDraft((current) => current ? {
                              ...current,
                              title: event.target.value,
                            } : current)}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Aspect ratio</span>
                          <select
                            value={editedPlan.aspectRatio}
                            onChange={(event) => {
                              const aspectRatio = event.target.value;
                              if (aspectRatio === "16:9" || aspectRatio === "9:16" || aspectRatio === "1:1") {
                                updatePlanDraft((current) => current ? { ...current, aspectRatio } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value="16:9">16:9 Landscape</option>
                            <option value="9:16">9:16 Vertical</option>
                            <option value="1:1">1:1 Square</option>
                          </select>
                        </label>
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Render quality</span>
                          <select
                            value={editedPlan.quality}
                            onChange={(event) => {
                              const quality = event.target.value;
                              if (quality === "preview" || quality === "high" || quality === "4k") {
                                updatePlanDraft((current) => current ? { ...current, quality } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value="preview">720p preview</option>
                            <option value="high">1080p Full HD</option>
                            <option value="4k">4K UHD</option>
                          </select>
                        </label>
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Color grade</span>
                          <select
                            value={editedPlan.style}
                            onChange={(event) => {
                              const style = event.target.value;
                              if (style === "natural" || style === "warm" || style === "cinematic") {
                                updatePlanDraft((current) => current ? { ...current, style } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value="natural">Natural</option>
                            <option value="warm">Warm</option>
                            <option value="cinematic">Cinematic</option>
                          </select>
                        </label>
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Frame</span>
                          <select
                            value={editedPlan.framing}
                            onChange={(event) => {
                              const framing = event.target.value;
                              if (framing === "fit" || framing === "fill") {
                                updatePlanDraft((current) => current ? { ...current, framing } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value="fit">Fit — show entire clip</option>
                            <option value="fill">Fill — crop to frame</option>
                          </select>
                        </label>
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Transition</span>
                          <select
                            value={editedPlan.transition}
                            onChange={(event) => {
                              const transition = event.target.value;
                              if (transition === "cut" || transition === "fade" || transition === "dissolve") {
                                updatePlanDraft((current) => current ? { ...current, transition } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value="cut">Hard cut</option>
                            <option value="fade">Fade</option>
                            <option value="dissolve">Dissolve</option>
                          </select>
                        </label>
                        {editedPlan.transition !== "cut" && (
                          <label className="space-y-1 text-xs text-zinc-400">
                            <span>Transition duration (sec)</span>
                            <input
                              type="number"
                              min={0.1}
                              max={1.5}
                              step={0.1}
                              value={editedPlan.transitionDurationSeconds}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                transitionDurationSeconds: Number(event.target.value),
                              } : current)}
                              className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                            />
                          </label>
                        )}
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Audio</span>
                          <select
                            value={editedPlan.audio}
                            onChange={(event) => {
                              const audio = event.target.value;
                              if (audio === "original" || audio === "mute" || audio === "music" || audio === "mix") {
                                updatePlanDraft((current) => current ? { ...current, audio } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value="original">Original clip audio</option>
                            <option value="mute">Mute</option>
                            {jobDetail.hasMusicTrack && (
                              <>
                                <option value="music">Music only</option>
                                <option value="mix">Mix original + music</option>
                              </>
                            )}
                          </select>
                        </label>
                        {jobDetail.hasMusicTrack && ["music", "mix"].includes(editedPlan.audio) && (
                          <label className="space-y-1 text-xs text-zinc-400">
                            <span>Music volume ({Math.round(editedPlan.musicVolume * 100)}%)</span>
                            <input
                              type="range"
                              min={0}
                              max={2}
                              step={0.05}
                              value={editedPlan.musicVolume}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                musicVolume: Number(event.target.value),
                              } : current)}
                              className="w-full accent-amber-500"
                            />
                          </label>
                        )}
                      </div>
                      <div className="space-y-2">
                        {editedPlan.segments.map((segment, index) => (
                          <div key={`${index}-${segment.clipNumber}`} className="grid gap-3 rounded-lg border border-zinc-800 p-3 sm:grid-cols-[auto_minmax(90px,1fr)_minmax(90px,1fr)_auto] sm:items-end">
                            <span className="pb-2 text-xs font-medium text-zinc-400">#{index + 1}</span>
                            <label className="space-y-1 text-xs text-zinc-400">
                              <span>Clip</span>
                              <select
                                value={segment.clipNumber}
                                onChange={(event) => {
                                  const clipNumber = Number(event.target.value);
                                  const duration = jobDetail.sourceDurations?.[clipNumber - 1] ?? 0;
                                  updateSegment(index, {
                                    clipNumber,
                                    startSeconds: 0,
                                    endSeconds: Math.min(5, duration),
                                  });
                                }}
                                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                              >
                                {(jobDetail.sourceDurations ?? []).map((duration, clipIndex) => (
                                  <option key={clipIndex} value={clipIndex + 1}>
                                    {clipIndex + 1} ({formatTime(duration)})
                                  </option>
                                ))}
                              </select>
                            </label>
                            <div className="grid grid-cols-4 gap-2">
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>In (sec)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={jobDetail.sourceDurations?.[segment.clipNumber - 1] ?? 0}
                                  step={0.1}
                                  value={segment.startSeconds}
                                  onChange={(event) => updateSegment(index, { startSeconds: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Out (sec)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={jobDetail.sourceDurations?.[segment.clipNumber - 1] ?? 0}
                                  step={0.1}
                                  value={segment.endSeconds}
                                  onChange={(event) => updateSegment(index, { endSeconds: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Speed (×)</span>
                                <input
                                  type="number"
                                  min={0.25}
                                  max={2}
                                  step={0.05}
                                  value={segment.speed}
                                  onChange={(event) => updateSegment(index, { speed: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Clip volume</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={2}
                                  step={0.05}
                                  value={segment.volume}
                                  onChange={(event) => updateSegment(index, { volume: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                            </div>
                            <div className="flex items-center justify-end gap-1">
                              <button type="button" aria-label={`Move segment ${index + 1} up`} onClick={() => moveSegment(index, -1)} disabled={index === 0} className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30">
                                <ArrowUp className="h-4 w-4" />
                              </button>
                              <button type="button" aria-label={`Move segment ${index + 1} down`} onClick={() => moveSegment(index, 1)} disabled={index === editedPlan.segments.length - 1} className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30">
                                <ArrowDown className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove segment ${index + 1}`}
                                onClick={() => updatePlanDraft((current) => current ? {
                                  ...current,
                                  segments: current.segments.filter((_, segmentIndex) => segmentIndex !== index),
                                } : current)}
                                disabled={editedPlan.segments.length <= 1}
                                className="rounded p-1.5 text-red-300 hover:bg-zinc-800 disabled:opacity-30"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-2 rounded-lg border border-zinc-800 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-zinc-300">Titles and timed captions</span>
                          <button
                            type="button"
                            onClick={addOverlay}
                            disabled={editedPlan.overlays.length >= 8}
                            className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add text
                          </button>
                        </div>
                        {editedPlan.overlays.map((overlay, index) => (
                          <div key={index} className="grid gap-2 sm:grid-cols-[minmax(120px,1fr)_75px_75px_100px_auto]">
                            <input
                              type="text"
                              maxLength={120}
                              value={overlay.text}
                              onChange={(event) => updateOverlay(index, { text: event.target.value })}
                              placeholder="Text to display"
                              aria-label={`Caption text ${index + 1}`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white"
                            />
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              value={overlay.startSeconds}
                              onChange={(event) => updateOverlay(index, { startSeconds: Number(event.target.value) })}
                              aria-label={`Caption start time ${index + 1}`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            />
                            <input
                              type="number"
                              min={0.1}
                              step={0.1}
                              value={overlay.endSeconds}
                              onChange={(event) => updateOverlay(index, { endSeconds: Number(event.target.value) })}
                              aria-label={`Caption end time ${index + 1}`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            />
                            <select
                              value={overlay.position}
                              onChange={(event) => {
                                const position = event.target.value;
                                if (position === "top" || position === "center" || position === "bottom") {
                                  updateOverlay(index, { position });
                                }
                              }}
                              aria-label={`Caption position ${index + 1}`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            >
                              <option value="top">Top</option>
                              <option value="center">Center</option>
                              <option value="bottom">Bottom</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => updatePlanDraft((current) => current ? {
                                ...current,
                                overlays: current.overlays.filter((_, overlayIndex) => overlayIndex !== index),
                              } : current)}
                              aria-label={`Remove caption ${index + 1}`}
                              className="rounded p-1.5 text-red-300 hover:bg-zinc-800"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                        {editedPlan.overlays.length > 0 && (
                          <p className="text-xs text-zinc-500">Each text overlay has a maximum of 120 characters. Times are measured on the finished timeline.</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={addSegment}
                          disabled={editedPlan.segments.length >= 12}
                          className="inline-flex items-center gap-1 rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add segment
                        </button>
                        <button
                          type="button"
                          onClick={handleSubmitPlan}
                          disabled={isSubmittingPlan}
                          className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-black transition hover:bg-amber-400 disabled:opacity-50"
                        >
                          {isSubmittingPlan ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                          Render edited timeline
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {jobDetail.plan.segments.map((segment, index) => (
                        <div key={`${segment.clipNumber}-${index}`} className="flex justify-between text-xs text-zinc-300">
                          <span>Clip {segment.clipNumber}</span>
                          <span>{formatTime(segment.startSeconds)} – {formatTime(segment.endSeconds)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {batchNotice && (
                <p role="status" className="rounded-lg border border-emerald-900/70 bg-emerald-950/30 p-3 text-sm text-emerald-300">
                  {batchNotice}
                </p>
              )}

              {["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW"].includes(jobDetail.status) && (editedPlan ?? jobDetail.plan) && (
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <div>
                    <h3 className="text-sm font-medium text-white">Batch export profiles</h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      Queue separate 720p, 1080p, or 4K outputs from this validated timeline. Each output is reviewed independently.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-4">
                    {([
                      ["preview", "720p preview"],
                      ["high", "1080p Full HD"],
                      ["4k", "4K UHD"],
                    ] as const).map(([quality, label]) => (
                      <label key={quality} className="inline-flex items-center gap-2 text-xs text-zinc-300">
                        <input
                          type="checkbox"
                          checked={batchQualities.includes(quality)}
                          onChange={() => toggleBatchQuality(quality)}
                          className="accent-amber-500"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleBatchExport()}
                    disabled={isBatching || batchQualities.length === 0}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-600/70 px-3 py-2 text-sm font-medium text-amber-200 disabled:opacity-40"
                  >
                    {isBatching ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                    Queue selected exports
                  </button>
                </div>
              )}

              {jobDetail.status === "AWAITING_REVIEW" && workspace?.canApprove && (
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={isApproving}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  {isApproving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Approve as gallery draft
                </button>
              )}

              {jobDetail.status === "AWAITING_REVIEW" && (
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <label className="block space-y-2 text-sm">
                    <span className="text-zinc-300">Ask AI for a revision</span>
                    <textarea
                      value={revisionPrompt}
                      onChange={(event) => setRevisionPrompt(event.target.value)}
                      maxLength={2000}
                      rows={3}
                      placeholder="Example: Make the opening shorter, switch to a vertical crop, and keep the original audio."
                      className="w-full resize-y rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none placeholder:text-zinc-600 focus:border-amber-500"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleAiRevision}
                      disabled={isAiRevising || revisionPrompt.trim().length < 10 || !workspace?.aiProviders[aiProvider]}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-amber-400 disabled:opacity-50"
                    >
                      {isAiRevising ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      Create AI revision
                    </button>
                    <button
                      type="button"
                      onClick={handleReviseTimeline}
                      disabled={isRevising}
                      className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {isRevising ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                      Revise timeline manually
                    </button>
                  </div>
                </div>
              )}

              {jobDetail.status === "APPROVED" && (
                <p className="flex items-center gap-2 text-sm text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Added to the gallery as a draft; it is not released to clients.
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-zinc-800 p-5 text-sm text-zinc-500">
              Queue an edit or select a recent job to see its progress and preview.
            </p>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-5">
        <h2 className="mb-4 text-sm font-semibold text-white">Recent edits</h2>
        {workspace?.jobs.length ? (
          <div className="divide-y divide-zinc-800">
            {workspace.jobs.map((job) => (
              <button
                key={job.id}
                type="button"
                onClick={() => handleOpenJob(job)}
                className="grid w-full gap-2 py-3 text-left transition hover:bg-zinc-900/60 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:px-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm text-zinc-200">{job.prompt}</span>
                  <span className="mt-1 block text-xs text-zinc-500">{job.galleryTitle}</span>
                </span>
                <span className="text-xs capitalize text-zinc-400">{statusLabel(job.status)}</span>
                <span className="text-xs text-zinc-500">{new Date(job.createdAt).toLocaleString()}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No edits have been requested yet.</p>
        )}
      </section>
    </div>
  );
}
