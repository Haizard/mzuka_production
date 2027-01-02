"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { t } from "@/lib/i18n";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CheckCircle2,
  Clapperboard,
  Film,
  Home,
  LoaderCircle,
  Music2,
  Plus,
  Pause,
  Play,
  Redo2,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import {
  approveVideoEditAction,
  createAiVideoEditRevisionAction,
  createVideoGenerationJobAction,
  createVideoEditBatchAction,
  createVideoEditJobAction,
  createVideoEditorPresetAction,
  createVideoEditRevisionAction,
  controlVideoEditJobAction,
  deleteVideoEditorPresetAction,
  getVideoEditJobAction,
  getVideoEditWorkspaceAction,
  saveVideoEditorStudioDefaultsAction,
  uploadVideoDirectAction,
  retryFailedVideoEditJobAction,
  saveVideoEditPlanCheckpointAction,
  saveVideoEditPlanDraftAction,
  submitVideoEditPlanAction,
  translateVideoCaptionsAction,
  matchVideoEditorCamerasAction,
  saveVideoEditPlanVersionAction,
  deleteVideoEditPlanVersionAction,
  saveVideoEditCloudSnapshotAction,
  loadVideoEditCloudSnapshotAction,
  applyObjectRemovalAction,
  publishVideoEditJobAction,
  cloneVideoEditVoiceAction,
  getVideoDeliveryPackageAction,
  requestVideoProxyAction,
  searchVideoEditorSourcesAction,
} from "./actions";
import {
  DEFAULT_VIDEO_EDITOR_LAYOUT,
  LAYOUT_STORAGE_KEY,
  VIDEO_EDITOR_PANELS,
  VIDEO_EDITOR_WORKSPACES,
  getWorkspaceLayout,
  isPanelVisible,
  parseStoredVideoEditorLayout,
  serializeVideoEditorLayout,
  toggleVideoEditorPanel,
  type VideoEditorLayout,
  type VideoEditorPanelId,
} from "@/lib/video-editor-workspaces";
import { AudioMixer } from "./audio-mixer";
import { AdvancedAiPanel } from "./advanced-ai-panel";
import { ColorGrading } from "./color-grading";
import { LoudnessMeter } from "./loudness-meter";
import { SourceStoryboard } from "./source-storyboard";
import { searchVideoAnalysis, summarizeVideoCoverage } from "@/lib/video-analysis-tools";
import { buildVideoStoryDeliverablePrompt, VIDEO_STORY_DELIVERABLES } from "@/lib/video-story-deliverables";
import { applyVideoStylePreset, VIDEO_STYLE_PRESETS, type VideoStylePresetId } from "@/lib/video-style-presets";
import { applyCameraProfileToPlan, BUILT_IN_CAMERA_PROFILES, clampGradeToProfileLimits, getCameraProfile, getCameraProfileGradeBounds, type CameraProfile } from "@/lib/camera-profiles";
import { CameraProfileManager } from "./camera-profile-manager";
import { VideoScopes } from "./video-scopes";
import { RenderedScopes } from "./rendered-scopes";
import { TimelineOverview } from "./timeline-overview";
import { SpeedRampEditor } from "./speed-ramp-editor";
import { BrandKitPanel } from "./brand-kit-panel";
import { MulticamSyncPanel } from "./multicam-sync-panel";
import { ReviewLinksPanel, type ReviewCommentMarker } from "./review-links-panel";
import QueueHealthBanner from "./queue-health-banner";
import { ExportPresetsPanel } from "./export-presets-panel";
import { ProductionToolsPanel } from "./production-tools-panel";
import { TranscriptPanel } from "./transcript-panel";
import { StudioSettingsHub } from "./studio-settings";
import { StudioHome } from "./studio-home";
import { applyBrandKitToPlan, type BrandKitSnapshot } from "@/lib/brand-kits";
import { LOUDNESS_PRESETS, buildSpeechChainPreset, type LoudnessPresetId } from "@/lib/video-edit-dialogue";
import { applySyncOffsets } from "@/lib/video-edit-sync";
import { savePlanRecovery, loadPlanRecovery, clearPlanRecovery } from "@/lib/video-edit-recovery";
import { buildPublishRequest } from "@/lib/video-edit-publish";
import { createVersion, branchFromVersion, type PlanVersion } from "@/lib/video-edit-versions";
import { buildLivePreviewFilters, buildLivePreviewCssFilter } from "@/lib/video-edit-live-preview";
import { deserializeProject } from "@/lib/video-edit-cloud-sync";
import { getRenderFailures } from "@/lib/video-edit-telemetry";
import {
  KEEP_AUDIO_NATURAL_BELOW_SPEED,
  getEffectiveSpeedAtSourceTime,
  getMinimumSpeed,
  getOutputTimeForSourceTime,
  getSegmentOutputDuration,
  type VideoEditFreezeFrame,
  type VideoEditSpeedCurve,
} from "@/lib/video-edit-speed";
import {
  NEUTRAL_VIDEO_EDIT_GRADE,
  NEUTRAL_VIDEO_EDIT_MOTION,
  VIDEO_BLEND_OPTIONS,
  VIDEO_EDIT_AUTOMATION_MODES,
  VIDEO_EDIT_CODEC_OPTIONS,
  VIDEO_EDIT_TRANSITION_OPTIONS,
  VIDEO_EFFECT_OPTIONS,
  formatCaptions,
  getFramesPerSecond,
  getMinimumSegmentDuration,
  getTrackClipDuration,
  getVideoEditDuration,
  getVideoEditOutputSize,
  getVideoSegmentStartSeconds,
  parseCaptions,
  rollVideoEditCut,
  rollVideoEditLayer,
  slipVideoEditLayer,
  slipVideoEditSegment,
  splitVideoEditPlanAtTime,
  snapSecondsToFrame,
  snapTransitionToFrame,
  type VideoEditAudioInsert,
  type VideoEditBlendMode,
  type VideoEditCodec,
  type VideoEditCaptionStyle,
  type VideoEditEffect,
  type VideoEditGrade,
  type VideoEditMotion,
  type VideoEditMotionKeyframe,
  type VideoEditPlan,
  type VideoEditPlanSnapshot,
  type VideoEditTransition,
} from "@/lib/video-edit-plan";
import {
  addEditAt,
  createTrack,
  flattenNestedSequence,
  insertTrackClipWithSyncLock,
  nestTrackRange,
  patchTrackTargeting,
  slipTrackClip,
  threePointEdit,
  trimTrackClipSource,
  type ThreePointMode,
} from "@/lib/video-edit-multitrack";
import { parseTimelineFile } from "@/lib/video-edit-import";
import type { VideoEditQualityReport } from "@/lib/video-edit-quality";
import { getExportPreset, validateExportPresetForPlan } from "@/lib/video-export-presets";
import { buildWhisperCaptionCues, findSpeechBoundaryIssues, findTranscriptReviewSuggestions, repairSpeechBoundaries, type VideoTranscript } from "@/lib/video-transcript";
import {
  buildAafXml,
  buildEdl,
  buildFcpxml,
  buildOtio,
  buildScc,
  buildXmeml,
  formatTimecode,
  parseEdl,
  edlSegmentsToPlanSegments,
  type VideoEditInterchangeSource,
} from "@/lib/video-edit-interchange";

interface VideoOption {
  id: string;
  filename: string;
  sizeBytes: string | null;
  proxyStatus: string | null;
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

interface VideoGenerationJobSummary {
  id: string;
  galleryId: string;
  videoEditJobId: string | null;
  task: "GENERATE" | "EDIT";
  sourceMediaAssetId: string | null;
  galleryTitle: string;
  prompt: string;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
  progress: number;
  error: string | null;
  mediaAssetId: string | null;
  createdAt: string;
}

interface VideoEditWorkspace {
  canApprove: boolean;
  whisperAvailable: boolean;
  videoGenerationAvailable: boolean;
  aiProviders: { TEXT: boolean; MINIMAX_M4: boolean; GEMINI: boolean };
  galleries: VideoGallery[];
  jobs: VideoEditJobSummary[];
  generatedShots: VideoGenerationJobSummary[];
  presets: VideoEditorPresetSummary[];
  cameraProfiles: CameraProfile[];
  cameraProfileStorageAvailable: boolean;
  brandKits?: BrandKitSummary[];
}

interface BrandKitSummary {
  id: string;
  name: string;
  version: number;
  clientId: string | null;
  lockedFields: string[];
  tokens: { primary: string; secondary: string; accent: string; background: string; text: string; headingFontId?: string; bodyFontId?: string };
  assets: Array<{ id: string; kind: string; name: string; mimeType: string; storageProvider: "LOCAL" | "R2" | "S3"; storageKey: string; meta: Record<string, unknown> }>;
}

interface VideoEditorPresetSummary {
  id: string;
  name: string;
  settings: {
    stylePreset?: VideoStylePresetId;
    aspectRatio: EditPlan["aspectRatio"];
    quality: EditPlan["quality"];
    framing?: EditPlan["framing"];
    style?: EditPlan["style"];
    audio?: EditPlan["audio"];
    captionStyle?: VideoEditCaptionStyle | null;
    branding?: { overlays: Array<Record<string, unknown>> };
  };
  scope?: "private" | "studio";
  clientId?: string | null;
  brandKitId?: string | null;
  version?: number;
  createdById?: string;
  updatedAt: string;
}

type EditTrackClip = {
  clipNumber: number;
  sourceStartSeconds: number;
  sourceEndSeconds: number;
  timelineStartSeconds: number;
  speed: number;
  speedCurve?: VideoEditSpeedCurve;
  freezeFrame?: VideoEditFreezeFrame;
  keepAudioNatural?: boolean;
  volume: number;
  pan?: number;
  muted?: boolean;
  grade?: VideoEditGrade;
  effect?: VideoEditEffect;
  effectIntensity?: number;
  cameraProfileId?: string;
  motion?: VideoEditMotion;
  lensCorrection?: { k1: number; k2: number; k3?: number; aspect?: number; chromatic?: number };
};

type EditTrack = {
  id: string;
  name: string;
  kind: "video" | "audio";
  enabled: boolean;
  locked: boolean;
  solo: boolean;
  muted: boolean;
  syncLock?: boolean;
  volume?: number;
  pan?: number;
  opacity?: number;
  inserts?: VideoEditAudioInsert[];
  sends?: Array<{ busId: string; levelDb: number }>;
  output?: string;
  automation?: (typeof VIDEO_EDIT_AUTOMATION_MODES)[number];
  volumeKeyframes?: Array<{ atSeconds: number; volume: number }>;
  clips: EditTrackClip[];
};

type EditAudioBus = {
  id: string;
  name: string;
  kind: "submix" | "fx";
  output?: string;
  muted?: boolean;
  solo?: boolean;
  faderDb?: number;
  reverb?: { decaySeconds: number; wet: number };
  delay?: { timeMs: number; feedback: number; wet: number };
};

type EditNestedSequence = {
  id: string;
  name: string;
  trackId: string;
  timelineStartSeconds: number;
  clips: EditTrackClip[];
};

interface EditPlan {
  title: string;
  summary?: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  frameRate: 23.976 | 24 | 25 | 29.97 | 30 | 50 | 59.94 | 60;
  quality: "preview" | "high" | "4k";
  renderSource?: "proxy" | "original";
  framing: "fit" | "fill";
  style: "natural" | "warm" | "cinematic";
  audio: "original" | "mute" | "music" | "mix";
  musicVolume: number;
  transition: VideoEditTransition;
  transitionDurationSeconds: number;
  codec?: VideoEditCodec;
  cameraProfileId?: string;
  cameraProfileSnapshots?: VideoEditPlanSnapshot[];
  exportRange?: { startSeconds: number; endSeconds: number };
  masterVolume?: number;
  normalizeLoudness?: boolean;
  captions?: Array<{
    startSeconds: number;
    endSeconds: number;
    text: string;
    speaker?: string;
  }>;
  captionStyle?: VideoEditCaptionStyle;
  audioChain?: {
    gainTrimDb?: number;
    highpassHz?: number;
    lowpassHz?: number;
    humHz?: "50" | "60" | "none";
    eq?: Array<{ frequency: number; gain: number; width?: number }>;
    compressor?: boolean;
    limiter?: boolean;
    deEsser?: boolean | { frequencyHz: number; thresholdDb: number };
    denoise?: boolean;
    denoiseStrength?: number;
    voiceIsolation?: { mode: "off" | "arnndn" | "cloud"; strength: number; model?: "bd" | "mp" | "slr" };
    deReverb?: { strength: number };
    noisePrint?: { assetKey: string; reductionDb: number; noiseFloorDb?: number };
    loudnessTarget?: { lufs: number; truePeakDb: number; lra: number };
  };
  duckMusic?: boolean;
  duckAmountDb?: number;
  brandKitId?: string;
  brandKitVersion?: number;
  brandKitSnapshot?: BrandKitSnapshot;
  images?: Array<{ assetKey: string; x: number; y: number; widthRatio: number; opacity: number; startSeconds?: number; endSeconds?: number }>;
  segments: Array<{
    clipNumber: number;
    startSeconds: number;
    endSeconds: number;
    speed: number;
    speedCurve?: VideoEditSpeedCurve;
    freezeFrame?: VideoEditFreezeFrame;
    keepAudioNatural?: boolean;
    stabilize?: { mode: "none" | "standard" | "strong"; cropMode: "crop" | "pad" | "none" };
    lensCorrection?: { k1: number; k2: number; k3?: number; aspect?: number; chromatic?: number };
    volume: number;
    hardCutAfter: boolean;
    grade?: VideoEditGrade;
    cameraProfileId?: string;
    effect?: VideoEditEffect;
    motion?: VideoEditMotion;
    keyframes?: VideoEditMotionKeyframe[];
    effectIntensity?: number;
    pan?: number;
    fadeInSeconds?: number;
    fadeOutSeconds?: number;
    volumeKeyframes?: Array<{ atSeconds: number; volume: number }>;
  }>;
  videoLayers: Array<{
    clipNumber: number;
    sourceStartSeconds: number;
    sourceEndSeconds: number;
    timelineStartSeconds: number;
    speed: number;
    scale: number;
    position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
    blend?: VideoEditBlendMode;
  }>;
  tracks?: EditTrack[];
  targeting?: { videoTrackId?: string; audioTrackId?: string };
  nestedSequences?: EditNestedSequence[];
  audioBuses?: EditAudioBus[];
  overlays: Array<{
    text: string;
    startSeconds: number;
    endSeconds: number;
    position: "top" | "center" | "bottom";
    fontFamily?: string;
    fontSizeRatio?: number;
    fontWeight?: 400 | 600 | 700 | 900;
    color?: string;
    uppercase?: boolean;
    align?: "left" | "center" | "right";
    offsetX?: number;
    offsetY?: number;
    outlineColor?: string;
    outlineWidth?: number;
    backgroundColor?: string;
    backgroundOpacity?: number;
    shadow?: boolean;
    letterSpacing?: number;
    italic?: boolean;
    smallCaps?: boolean;
  }>;
  shapes?: Array<{
    kind: "rect" | "ellipse" | "polygon" | "path";
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    points?: Array<{ x: number; y: number }>;
    path?: string;
    color: string;
    opacity: number;
    rotation: number;
    startSeconds: number;
    endSeconds: number;
  }>;
  markers: Array<{
    timeSeconds: number;
    label: string;
  }>;
}

interface VideoEditJobDetail {
  id: string;
  galleryId?: string;
  status: string;
  progress: number;
  error: string | null;
  plan: EditPlan | null;
  visualAnalysis?: {
    summary: string;
    audioSummary?: string;
    clips: Array<{
      clipNumber: number;
      summary: string;
      highlights: Array<{
        startSeconds: number;
        endSeconds: number;
        description: string;
      }>;
      shots?: Array<{
        startSeconds: number;
        endSeconds: number;
        shotType: string;
        cameraMovement: string;
        subjectDescription: string;
        confidence: number;
      }>;
      dialogue?: Array<{
        startSeconds: number;
        endSeconds: number;
        text: string;
        speaker?: string;
      }>;
      audioHighlights?: Array<{
        startSeconds: number;
        endSeconds: number;
        kind: "MUSIC" | "BEAT" | "SOUND" | "SILENCE";
        description: string;
      }>;
    }>;
  } | null;
  transcript?: VideoTranscript | null;
  qualityReport?: VideoEditQualityReport | null;
  matchReport?: unknown;
  planVersions?: unknown;
  cloudSync?: unknown;
  runReport?: unknown;
  voiceCloneUrl?: string | null;
  sourceDurations: number[] | null;
  sourceAssetIds: string[] | null;
  hasMusicTrack: boolean;
  outputFilename: string | null;
  outputMediaAssetId: string | null;
  previewUrl: string | null;
  previousPreviewUrl?: string | null;
  revisionOfJobId?: string | null;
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

function downloadTextFile(filename: string, contents: string, mimeType: string) {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const MOTION_SLIDERS: Array<{
  key: keyof VideoEditMotion;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "scale", label: "Zoom", min: 1, max: 2, step: 0.01 },
  { key: "panX", label: "Pan X", min: -1, max: 1, step: 0.01 },
  { key: "panY", label: "Pan Y", min: -1, max: 1, step: 0.01 },
  { key: "rotation", label: "Rotation", min: -45, max: 45, step: 1 },
  { key: "opacity", label: "Opacity", min: 0, max: 1, step: 0.01 },
];

const MOTION_KEYFRAME_CHANNELS: Array<{
  key: "scale" | "panX" | "panY" | "rotation" | "opacity";
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "scale", label: "Zoom", min: 1, max: 2, step: 0.01 },
  { key: "panX", label: "Pan X", min: -1, max: 1, step: 0.01 },
  { key: "panY", label: "Pan Y", min: -1, max: 1, step: 0.01 },
  { key: "rotation", label: "Rotation", min: -45, max: 45, step: 1 },
  { key: "opacity", label: "Opacity", min: 0, max: 1, step: 0.01 },
];

type NumericGradeKey =
  | "exposure" | "contrast" | "saturation" | "temperature" | "tint"
  | "highlights" | "shadows" | "vignette" | "whites" | "blacks" | "vibrance";

const GRADE_SLIDERS: Array<{
  key: NumericGradeKey;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "exposure", label: "Exposure", min: -2, max: 2, step: 0.05 },
  { key: "contrast", label: "Contrast", min: 0.5, max: 2, step: 0.01 },
  { key: "saturation", label: "Saturation", min: 0, max: 2, step: 0.01 },
  { key: "temperature", label: "Temperature", min: -1, max: 1, step: 0.01 },
  { key: "tint", label: "Tint", min: -1, max: 1, step: 0.01 },
  { key: "highlights", label: "Highlights", min: -1, max: 1, step: 0.01 },
  { key: "shadows", label: "Shadows", min: -1, max: 1, step: 0.01 },
  { key: "vignette", label: "Vignette", min: 0, max: 1, step: 0.01 },
  { key: "whites", label: "Whites", min: -1, max: 1, step: 0.01 },
  { key: "blacks", label: "Blacks", min: -1, max: 1, step: 0.01 },
  { key: "vibrance", label: "Vibrance", min: -1, max: 1, step: 0.01 },
];

export default function AdminVideoEditorPage() {
  const [workspace, setWorkspace] = useState<VideoEditWorkspace | null>(null);
  const [selectedGalleryId, setSelectedGalleryId] = useState("");
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);
  const [draggingShapePoint, setDraggingShapePoint] = useState<{ shapeIndex: number; pointIndex: number } | null>(null);
  const [trimLooping, setTrimLooping] = useState(false);
  const [shuttleRate, setShuttleRate] = useState(0);
  const shuttleTimerRef = useRef<number | null>(null);
  const shuttleRateRef = useRef(0);
  const [trimMonitorIndex, setTrimMonitorIndex] = useState<number | null>(null);
  const [trimTrackClip, setTrimTrackClip] = useState<{ trackId: string; clipIndex: number } | null>(null);
  const [activeSourceAssetId, setActiveSourceAssetId] = useState<string | null>(null);
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceSearchKind, setSourceSearchKind] = useState<"ALL" | "VISUAL" | "AUDIO" | "TRANSCRIPT">("ALL");
  const [sourceSearchRemote, setSourceSearchRemote] = useState<Array<{ kind: "VISUAL" | "AUDIO" | "TRANSCRIPT"; clipNumber: number; startSeconds: number; endSeconds?: number; text: string; speaker?: string }>>([]);
  const [sourceSearchBusy, setSourceSearchBusy] = useState(false);
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [sourceSeekTarget, setSourceSeekTarget] = useState<number | null>(null);
  const [planningMode, setPlanningMode] = useState<"AI" | "MANUAL">("AI");
  const aiProvider = "GEMINI" as const;
  const visualProvider = "GEMINI" as const;
  const [useVisualUnderstanding, setUseVisualUnderstanding] = useState(false);
  const [useWhisperTranscription, setUseWhisperTranscription] = useState(false);
  const [whisperModel, setWhisperModel] = useState<"tiny" | "base" | "small">("base");
  const [prompt, setPrompt] = useState("");
  const [revisionPrompt, setRevisionPrompt] = useState("");
  const [generationPrompt, setGenerationPrompt] = useState("");
  const [generationTask, setGenerationTask] = useState<"GENERATE" | "EDIT">("GENERATE");
  const [stylePreset, setStylePreset] = useState<VideoStylePresetId>("warm_event");
  const [cameraProfileId, setCameraProfileId] = useState<string>(BUILT_IN_CAMERA_PROFILES[0]!.id);
  const [loudnessPreset, setLoudnessPreset] = useState<"social" | "web" | "broadcast" | "cinema">("social");
  const [studioDefaultsHydrated, setStudioDefaultsHydrated] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [presetScope, setPresetScope] = useState<"private" | "studio">("private");
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [generationDuration, setGenerationDuration] = useState(6);
  const [generationAspectRatio, setGenerationAspectRatio] = useState<"16:9" | "9:16">("16:9");
  const [generationResolution, setGenerationResolution] = useState<"720p" | "1080p" | "4k">("4k");
  const [isGeneratingShot, setIsGeneratingShot] = useState(false);
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [studioMode, setStudioMode] = useState<"home" | "editor" | "ai">("home");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [jobDetail, setJobDetail] = useState<VideoEditJobDetail | null>(null);
  const [deliveryQc, setDeliveryQc] = useState<{ loading: boolean; data: null | { status: string; reason?: string | null; presetId: string; qc: any; files: any[]; createdAt: string }; error: string | null }>({ loading: false, data: null, error: null });
  useEffect(() => { setDeliveryQc({ loading: false, data: null, error: null }); }, [activeJobId]);
  const [reviewComments, setReviewComments] = useState<ReviewCommentMarker[]>([]);
  const [matchReferenceClip, setMatchReferenceClip] = useState(1);
  const [matchTargetClips, setMatchTargetClips] = useState<number[]>([2]);
  const [matchStrength, setMatchStrength] = useState(1);
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchNotice, setMatchNotice] = useState<string | null>(null);
  const [editedPlan, setEditedPlan] = useState<EditPlan | null>(null);
  const [planCheckpoints, setPlanCheckpoints] = useState<PlanCheckpoint[]>([]);
  const [planVersions, setPlanVersions] = useState<PlanVersion[]>([]);
  const [checkpointName, setCheckpointName] = useState("");
  const [captionDraft, setCaptionDraft] = useState("");
  const [planSaveStatus, setPlanSaveStatus] = useState<"saved" | "unsaved" | "saving" | "error">("saved");
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [trackSources, setTrackSources] = useState<Record<string, number>>({});
  const [splitLeft, setSplitLeft] = useState(260);
  const [splitRight, setSplitRight] = useState(300);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("mg.video-editor.splits");
      if (saved) {
        const parsed = JSON.parse(saved) as { left?: number; right?: number };
        if (typeof parsed.left === "number") setSplitLeft(Math.max(180, Math.min(520, parsed.left)));
        if (typeof parsed.right === "number") setSplitRight(Math.max(180, Math.min(520, parsed.right)));
      }
    } catch {
      // ignore malformed saved splitter sizes
    }
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem("mg.video-editor.splits", JSON.stringify({ left: splitLeft, right: splitRight }));
    } catch {
      // ignore storage failures
    }
  }, [splitLeft, splitRight]);
  const [nestRanges, setNestRanges] = useState<Record<string, { start: number; end: number }>>({});
  const [pageError, setPageError] = useState<string | null>(null);
  const [editorLayout, setEditorLayout] = useState<VideoEditorLayout>(DEFAULT_VIDEO_EDITOR_LAYOUT);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingDirect, setIsUploadingDirect] = useState(false);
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
  const [captionNotice, setCaptionNotice] = useState<string | null>(null);
  const [captionTargetLanguage, setCaptionTargetLanguage] = useState("Swahili");
  const [isTranslatingCaptions, setIsTranslatingCaptions] = useState(false);
  const [isControllingJob, setIsControllingJob] = useState(false);
  const planRef = useRef<EditPlan | null>(null);
  const programVideoRef = useRef<HTMLVideoElement>(null);
  const planHistoryRef = useRef<{ past: EditPlan[]; future: EditPlan[] }>({ past: [], future: [] });
  const lastSavedPlanRef = useRef<string | null>(null);
  const storedCameraProfiles = workspace?.cameraProfiles ?? [];
  const availableCameraProfiles = [...BUILT_IN_CAMERA_PROFILES, ...storedCameraProfiles];
  const findAvailableCameraProfile = (id?: string) => id ? getCameraProfile(id, storedCameraProfiles) : undefined;
  const timelineProfileLabels = Object.fromEntries(availableCameraProfiles.map((profile) => [
    profile.id,
    `${profile.identity.cameraModel} Â· ${profile.identity.logMode.toUpperCase()}`,
  ]));
  const clampClipGrade = (plan: EditPlan, segment: EditPlan["segments"][number], grade: VideoEditGrade) => {
    const profile = findAvailableCameraProfile(segment.cameraProfileId ?? plan.cameraProfileId);
    return profile ? clampGradeToProfileLimits(profile, grade) : grade;
  };

  useEffect(() => {
    if (!availableCameraProfiles.some((profile) => profile.id === cameraProfileId)) {
      setCameraProfileId(availableCameraProfiles[0]?.id ?? "");
    }
  }, [availableCameraProfiles, cameraProfileId]);

  useEffect(() => {
    try {
      setEditorLayout(parseStoredVideoEditorLayout(window.localStorage.getItem(LAYOUT_STORAGE_KEY)));
    } catch {
      // Storage can be unavailable; the default workspace still applies.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, serializeVideoEditorLayout(editorLayout));
    } catch {
      // Keep the in-memory layout when persistence is blocked.
    }
  }, [editorLayout]);

  const panelClass = (panelId: VideoEditorPanelId, base: string) =>
    isPanelVisible(editorLayout, panelId) ? base : `${base} hidden`;
  const autosaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeJobIdRef = useRef<string | null>(null);
  const edlInputRef = useRef<HTMLInputElement>(null);
  const otioInputRef = useRef<HTMLInputElement>(null);
  const directUploadInputRef = useRef<HTMLInputElement>(null);
  const projectJsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const versions = jobDetail?.planVersions;
    setPlanVersions(Array.isArray(versions) ? versions as PlanVersion[] : []);
  }, [jobDetail?.id, jobDetail?.planVersions]);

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

  const handleImportEdl = useCallback(async (file: File) => {
    if (!editedPlan || !jobDetail?.sourceDurations?.length) return;
    try {
      const text = await file.text();
      const parsed = parseEdl(text, editedPlan.frameRate);
      const segments = edlSegmentsToPlanSegments(parsed, jobDetail.sourceDurations);
      if (segments.length === 0) {
        setPageError("No EDL events found in the selected file.");
        return;
      }
      updatePlanDraft({ ...editedPlan, segments });
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not import the EDL file.");
    }
  }, [editedPlan, jobDetail?.sourceDurations, updatePlanDraft]);

  const handleImportOtio = useCallback(async (file: File) => {
    if (!editedPlan) return;
    try {
      const text = await file.text();
      const imported = parseTimelineFile(text, {
        filenames: [],
        frameRate: editedPlan.frameRate,
      });
      updatePlanDraft({
        ...editedPlan,
        segments: imported.segments,
        tracks: imported.tracks.length > 0 ? imported.tracks : editedPlan.tracks,
        markers: imported.markers,
        transition: imported.transition,
        transitionDurationSeconds: imported.transitionDurationSeconds,
      });
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not import the OTIO file.");
    }
  }, [editedPlan, updatePlanDraft]);

  const resetPlanDraft = useCallback((plan: EditPlan | null, checkpoints: PlanCheckpoint[] = []) => {
    const normalizedPlan = plan ? {
      ...plan,
      markers: plan.markers ?? [],
      captions: plan.captions ?? [],
      codec: plan.codec ?? "h264",
      masterVolume: plan.masterVolume ?? 1,
      normalizeLoudness: plan.normalizeLoudness ?? false,
      segments: plan.segments.map((segment) => ({
        ...segment,
        hardCutAfter: segment.hardCutAfter ?? false,
        effect: segment.effect ?? "none",
        grade: segment.grade ?? { ...NEUTRAL_VIDEO_EDIT_GRADE },
      })),
      videoLayers: plan.videoLayers.map((layer) => ({ ...layer, blend: layer.blend ?? "normal" })),
      tracks: (plan.tracks ?? []).map((track) => ({
        ...track,
        enabled: track.enabled ?? true,
        locked: track.locked ?? false,
        solo: track.solo ?? false,
        muted: track.muted ?? false,
        syncLock: track.syncLock ?? false,
        clips: track.clips.map((clip) => ({
          ...clip,
          speed: clip.speed ?? 1,
          volume: clip.volume ?? 1,
        })),
      })),
      nestedSequences: plan.nestedSequences ?? [],
      audioBuses: plan.audioBuses ?? [],
    } : null;
    planRef.current = normalizedPlan;
    setEditedPlan(normalizedPlan);
    planHistoryRef.current = { past: [], future: [] };
    setCanUndo(false);
    setCanRedo(false);
    setPlanCheckpoints(checkpoints);
    lastSavedPlanRef.current = normalizedPlan ? JSON.stringify(normalizedPlan) : null;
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

  useEffect(() => {
    const jobId = new URLSearchParams(window.location.search).get("job");
    if (jobId) {
      setActiveJobId(jobId);
      setStudioMode("editor");
    }
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("mg.video-editor.defaults");
      if (raw) {
        const parsed = JSON.parse(raw) as { stylePreset?: string; cameraProfileId?: string; loudnessPreset?: string };
        if (VIDEO_STYLE_PRESETS.some((preset) => preset.id === parsed.stylePreset)) {
          setStylePreset(parsed.stylePreset as VideoStylePresetId);
        }
        if (typeof parsed.cameraProfileId === "string") {
          setCameraProfileId(parsed.cameraProfileId);
        }
        if (parsed.loudnessPreset === "social" || parsed.loudnessPreset === "web" || parsed.loudnessPreset === "broadcast" || parsed.loudnessPreset === "cinema") {
          setLoudnessPreset(parsed.loudnessPreset);
        }
      }
    } catch {
      // Ignore unreadable studio defaults and keep the built-in look.
    } finally {
      setStudioDefaultsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!studioDefaultsHydrated) return;
    const payload = { stylePreset, cameraProfileId, loudnessPreset };
    try {
      window.localStorage.setItem("mg.video-editor.defaults", JSON.stringify(payload));
    } catch {
      // Keep defaults in memory when storage is blocked.
    }
    const timer = window.setTimeout(() => {
      void saveVideoEditorStudioDefaultsAction(payload).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [studioDefaultsHydrated, stylePreset, cameraProfileId, loudnessPreset]);

  useEffect(() => {
    if (!settingsOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [settingsOpen]);

  const loadWorkspace = useCallback(async () => {
    try {
      const result = await getVideoEditWorkspaceAction();
      setWorkspace(result);
      if (result.studioDefaults) {
        if (result.studioDefaults.stylePreset && VIDEO_STYLE_PRESETS.some((preset) => preset.id === result.studioDefaults?.stylePreset)) {
          setStylePreset(result.studioDefaults.stylePreset as VideoStylePresetId);
        }
        if (typeof result.studioDefaults.cameraProfileId === "string" && result.studioDefaults.cameraProfileId) {
          setCameraProfileId(result.studioDefaults.cameraProfileId);
        }
        if (result.studioDefaults.loudnessPreset === "social" || result.studioDefaults.loudnessPreset === "web" || result.studioDefaults.loudnessPreset === "broadcast" || result.studioDefaults.loudnessPreset === "cinema") {
          setLoudnessPreset(result.studioDefaults.loudnessPreset);
        }
      }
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

  const saveProductionPreset = async () => {
    if (!editedPlan || !presetName.trim()) return;
    setIsSavingPreset(true);
    setPresetNotice(null);
    try {
      const result = await createVideoEditorPresetAction({
        name: presetName,
        scope: presetScope,
        settings: {
          stylePreset,
          aspectRatio: editedPlan.aspectRatio,
          quality: editedPlan.quality,
          framing: editedPlan.framing,
          style: editedPlan.style,
          audio: editedPlan.audio,
          captionStyle: editedPlan.captionStyle ?? null,
          branding: { overlays: editedPlan.overlays ?? [] },
        },
      });
      if (!result.success) {
        setPresetNotice(result.error);
        return;
      }
      setPresetName("");
      setPresetNotice(`Saved â€œ${result.preset.name}â€.`);
      await loadWorkspace();
    } catch (error) {
      setPresetNotice(error instanceof Error ? error.message : "Could not save the preset.");
    } finally {
      setIsSavingPreset(false);
    }
  };

  const applyProductionPreset = (preset: VideoEditorPresetSummary) => {
    if (!editedPlan) return;
    const settings = preset.settings;
    if (settings.stylePreset) setStylePreset(settings.stylePreset);
    updatePlanDraft((current) => current ? {
      ...current,
      aspectRatio: settings.aspectRatio,
      quality: settings.quality,
      ...(settings.framing ? { framing: settings.framing } : {}),
      ...(settings.style ? { style: settings.style } : {}),
      ...(settings.audio ? { audio: settings.audio } : {}),
      ...(settings.captionStyle ? { captionStyle: settings.captionStyle } : {}),
      ...(settings.branding ? { overlays: settings.branding.overlays as EditPlan["overlays"] } : {}),
    } : current);
    setPresetNotice(`Applied â€œ${preset.name}â€. Review the draft before rendering.`);
  };

  const deleteProductionPreset = async (presetId: string) => {
    const result = await deleteVideoEditorPresetAction(presetId);
    if (!result.success) {
      setPresetNotice(result.error);
      return;
    }
    setPresetNotice("Preset deleted.");
    await loadWorkspace();
  };

  useEffect(() => {
    void Promise.resolve().then(loadWorkspace);
  }, [loadWorkspace]);

  useEffect(() => {
    if (!workspace?.generatedShots.some((shot) => shot.status === "QUEUED" || shot.status === "PROCESSING")) return;
    const timer = setTimeout(() => void loadWorkspace(), 5_000);
    return () => clearTimeout(timer);
  }, [workspace?.generatedShots, loadWorkspace]);

  useEffect(() => {
    const hasPendingProxy = workspace?.galleries?.some((gallery) =>
      gallery.videos.some((video) => video.proxyStatus && ["QUEUED", "RUNNING", "STALE"].includes(video.proxyStatus))
    );
    if (!hasPendingProxy) return;
    const timer = setTimeout(() => void loadWorkspace(), 10_000);
    return () => clearTimeout(timer);
  }, [workspace?.galleries, loadWorkspace]);

  useEffect(() => {
    const attachedShotReady = workspace?.generatedShots.some((shot) =>
      shot.status === "COMPLETED"
      && shot.videoEditJobId === activeJobId
      && shot.mediaAssetId
      && !jobDetail?.sourceAssetIds?.includes(shot.mediaAssetId)
    );
    if (!activeJobId || jobDetail?.status !== "AWAITING_PLAN_REVIEW" || !attachedShotReady) return;
    let active = true;
    void getVideoEditJobAction(activeJobId).then((result) => {
      if (!active || !result.success) return;
      setJobDetail((current) => current ? {
        ...current,
        sourceAssetIds: result.job.sourceAssetIds,
        sourceDurations: result.job.sourceDurations,
      } : current);
    }).catch((error: unknown) => {
      if (active) setPageError(error instanceof Error ? error.message : "Could not refresh generated source clips.");
    });
    return () => { active = false; };
  }, [activeJobId, jobDetail?.sourceAssetIds, jobDetail?.status, workspace?.generatedShots]);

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
    if (!activeJobId || !editedPlan) return;
    savePlanRecovery(activeJobId, editedPlan, planHistoryRef.current);
  }, [activeJobId, editedPlan]);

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
  const attachGeneratedShotToCurrentDraft = Boolean(
    activeJobId
    && jobDetail?.status === "AWAITING_PLAN_REVIEW"
    && jobDetail.galleryId === selectedGalleryId
    && (jobDetail.sourceAssetIds?.length ?? 0) < 5
  );
  const activeSourceVideo = selectedGallery?.videos.find((video) => video.id === activeSourceAssetId)
    ?? selectedGallery?.videos[0]
    ?? null;
  const analysisSearchHits = jobDetail?.visualAnalysis
    ? searchVideoAnalysis(jobDetail.visualAnalysis.clips, sourceSearch)
    : [];
  const analysisCoverage = jobDetail?.visualAnalysis
    ? summarizeVideoCoverage(jobDetail.visualAnalysis.clips)
    : null;

  const handleGalleryChange = (galleryId: string) => {
    setSelectedGalleryId(galleryId);
    setSelectedVideoIds([]);
    setActiveSourceAssetId(null);
  };

  const handleGenerateShot = async () => {
    if (!selectedGalleryId) return;
    setIsGeneratingShot(true);
    setPageError(null);
    setGenerationNotice(null);
    try {
      const result = await createVideoGenerationJobAction({
        galleryId: selectedGalleryId,
        ...(attachGeneratedShotToCurrentDraft && activeJobId ? { videoEditJobId: activeJobId } : {}),
        task: generationTask,
        ...(generationTask === "EDIT" && activeSourceVideo ? { sourceMediaAssetId: activeSourceVideo.id } : {}),
        prompt: generationPrompt,
        durationSeconds: generationDuration,
        aspectRatio: generationAspectRatio,
        resolution: generationResolution,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setGenerationPrompt("");
      setGenerationNotice(generationTask === "EDIT"
        ? "AI source edit queued. The resulting clip will be added to this gallery for comparison."
        : attachGeneratedShotToCurrentDraft
        ? "Shot queued. It will be added to the open draft as another source when generation finishes."
        : "Shot queued. It will appear in this gallery when generation finishes.");
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not queue the generated shot.");
    } finally {
      setIsGeneratingShot(false);
    }
  };

  const handleAddGeneratedShotAsSource = (shot: VideoGenerationJobSummary) => {
    if (!shot.mediaAssetId) return;
    handleGalleryChange(shot.galleryId);
    setSelectedVideoIds([shot.mediaAssetId]);
    setActiveSourceAssetId(shot.mediaAssetId);
    setPlanningMode("AI");
    setPrompt("Build a polished short edit using this AI-generated shot. Preserve its original motion and sound, and add an intentional opening and ending.");
    setGenerationNotice("Generated shot selected as the source for a new edit.");
  };

  const handleDirectUpload = async (file: File) => {
    setIsUploadingDirect(true);
    setPageError(null);
    let uploadStorageProvider: "LOCAL" | "S3" | "R2" | null = null;
    try {
      const result = await uploadVideoDirectAction({
        filename: file.name,
        filetype: file.type || "video/mp4",
        sizeBytes: file.size,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      uploadStorageProvider = result.storageProvider;
      const reportUploadFailure = async (response: Response) => {
        if (response.status === 413 && uploadStorageProvider === "LOCAL") {
          return "This deployment is sending the video through its server and hit Vercelâ€™s upload limit. Set VIDEO_EDIT_STORAGE_PROVIDER=r2 in Vercel and redeploy so the browser uploads directly to Cloudflare R2.";
        }
        const detail = (await response.text().catch(() => "")).trim().slice(0, 300);
        return `Video upload failed (${response.status}${response.statusText ? ` ${response.statusText}` : ""}).${detail ? ` ${detail}` : ""}`;
      };
      if (result.storageProvider === "LOCAL") {
        const response = await fetch(result.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "video/mp4" },
          body: file,
        });
        if (!response.ok) {
          setPageError(await reportUploadFailure(response));
          return;
        }
      } else {
        const response = await fetch(result.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "video/mp4" },
          body: file,
        });
        if (!response.ok) {
          setPageError(await reportUploadFailure(response));
          return;
        }
      }
      await loadWorkspace();
      setSelectedGalleryId(result.galleryId);
      setSelectedVideoIds([result.mediaAssetId]);
      setActiveSourceAssetId(result.mediaAssetId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not upload the video.";
      setPageError(uploadStorageProvider === "R2" && message.toLowerCase().includes("fetch")
        ? "Could not reach Cloudflare R2 from this browser. Check the bucket CORS policy allows PUT requests from this siteâ€™s origin."
        : message);
    } finally {
      setIsUploadingDirect(false);
      if (directUploadInputRef.current) directUploadInputRef.current.value = "";
    }
  };

  const handleToggleVideo = (videoId: string) => {
    const isSelected = selectedVideoIds.includes(videoId);
    setSelectedVideoIds((current) =>
      current.includes(videoId)
        ? current.filter((id) => id !== videoId)
        : current.length < 5
          ? [...current, videoId]
          : current
    );
    if (!isSelected) {
      setActiveSourceAssetId(videoId);
    } else if (activeSourceAssetId === videoId) {
      setActiveSourceAssetId(
        selectedVideoIds.find((id) => id !== videoId)
          ?? selectedGallery?.videos.find((video) => video.id !== videoId)?.id
          ?? null
      );
    }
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
        visualUnderstanding: planningMode === "AI" && useVisualUnderstanding,
        visualProvider: planningMode === "AI" && useVisualUnderstanding ? visualProvider : undefined,
        whisperTranscription: useWhisperTranscription,
        whisperModel,
        hasMusicTrack: Boolean(selectedMusicFile),
        stylePreset,
        cameraProfileId,
        loudnessPreset,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }

      setActiveJobId(result.jobId);
      setStudioMode("editor");
      setBatchQualities([]);
      setBatchNotice(null);
      setJobDetail({
        id: result.jobId,
        status: selectedMusicFile ? "AWAITING_UPLOAD" : "QUEUED",
        progress: 0,
        error: null,
        plan: null,
        sourceDurations: null,
        sourceAssetIds: null,
        hasMusicTrack: false,
        outputFilename: null,
        outputMediaAssetId: null,
        previewUrl: null,
      });
      setPrompt("");
      setUseVisualUnderstanding(false);
      setUseWhisperTranscription(false);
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

  const handleCreateStoryDeliverables = async () => {
    if (planningMode !== "AI" || selectedVideoIds.length === 0) return;
    setIsSubmitting(true);
    setPageError(null);
    setBatchNotice(null);
    const created: string[] = [];
    const selectedMusicFile = musicFile;
    try {
      for (const deliverable of VIDEO_STORY_DELIVERABLES) {
        const result = await createVideoEditJobAction({
          galleryId: selectedGalleryId,
          sourceAssetIds: selectedVideoIds,
          planningMode: "AI",
          prompt: buildVideoStoryDeliverablePrompt(deliverable.id, prompt),
          aiProvider,
          visualUnderstanding: useVisualUnderstanding,
          visualProvider: useVisualUnderstanding ? visualProvider : undefined,
          whisperTranscription: useWhisperTranscription,
          whisperModel,
          hasMusicTrack: Boolean(selectedMusicFile),
          stylePreset,
          cameraProfileId,
          loudnessPreset,
        });
        if (!result.success) throw new Error(result.error);
        created.push(result.jobId);
        if (selectedMusicFile) {
          setActiveJobId(result.jobId);
          const uploaded = await uploadMusicFile(result.jobId, selectedMusicFile);
          if (!uploaded) throw new Error(`Soundtrack upload stopped after ${created.length} of ${VIDEO_STORY_DELIVERABLES.length} deliverables were queued.`);
        }
      }
      const finalJobId = created.at(-1);
      if (finalJobId) {
        setActiveJobId(finalJobId);
        setStudioMode("editor");
        const latest = await getVideoEditJobAction(finalJobId);
        if (latest.success) setJobDetail(latest.job);
      }
      setBatchNotice(`Queued ${created.length} AI story versions. Each render is a separate preview and needs review.`);
      await loadWorkspace();
    } catch (error) {
      setPageError(error instanceof Error ? `${error.message} ${created.length} of ${VIDEO_STORY_DELIVERABLES.length} deliverables were queued.` : `Could not finish the story set. ${created.length} deliverables were queued.`);
      if (created.length) setActiveJobId(created.at(-1) ?? null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenJob = (job: VideoEditJobSummary) => {
    setActiveJobId(job.id);
    setStudioMode("editor");
    setBatchQualities([]);
    setBatchNotice(null);
    setJobDetail({
      id: job.id,
      status: job.status,
      progress: job.progress,
      error: null,
      plan: null,
      sourceDurations: null,
      sourceAssetIds: null,
      hasMusicTrack: false,
      outputFilename: null,
      outputMediaAssetId: null,
      previewUrl: null,
    });
    if (["AWAITING_UPLOAD", "QUEUED", "PROCESSING", "PAUSED", "CANCELLED", "AWAITING_PLAN_REVIEW", "AWAITING_REVIEW", "APPROVED", "FAILED"].includes(job.status)) {
      void getVideoEditJobAction(job.id).then((result) => {
        if (result.success) {
          setJobDetail(result.job);
          const recovered = (!result.job.plan) ? loadPlanRecovery(result.job.id) : null;
          resetPlanDraft(recovered?.plan ?? result.job.plan, result.job.checkpoints ?? []);
          if (recovered) setPageError("Restored an unsaved draft from this browser. Review before rendering.");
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

  const reorderSegments = (from: number, to: number) => {
    updatePlanDraft((current) => {
      if (!current || from < 0 || to < 0 || from >= current.segments.length || to >= current.segments.length) {
        return current;
      }
      const segments = [...current.segments];
      const moved = segments[from];
      if (!moved) return current;
      segments.splice(from, 1);
      segments.splice(to, 0, moved);
      return { ...current, segments };
    });
  };

  const trimSegment = (index: number, startSeconds: number, endSeconds: number) => {
    const segment = editedPlan?.segments[index];
    const sourceDuration = segment
      ? jobDetail?.sourceDurations?.[segment.clipNumber - 1]
      : undefined;
    if (!segment || sourceDuration === undefined || !editedPlan) return;

    const minLength = getMinimumSegmentDuration(editedPlan.frameRate);
    const start = snapSecondsToFrame(
      Math.max(0, Math.min(startSeconds, endSeconds - minLength)),
      editedPlan.frameRate
    );
    const end = Math.min(
      snapSecondsToFrame(Math.min(endSeconds, sourceDuration), editedPlan.frameRate),
      Math.floor(sourceDuration * getFramesPerSecond(editedPlan.frameRate) + 1e-6) /
        getFramesPerSecond(editedPlan.frameRate)
    );
    if (end - start < 0.5) {
      setPageError("A timeline segment must be at least half a second long.");
      return;
    }
    updateSegment(index, { startSeconds: start, endSeconds: end });
  };

  const splitSegmentAtPlayhead = (timeSeconds: number) => {
    const current = planRef.current;
    if (!current) return;
    try {
      updatePlanDraft(splitVideoEditPlanAtTime(current, timeSeconds));
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not split the timeline clip.");
    }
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
      segments: [...editedPlan.segments, {
        clipNumber: 1,
        startSeconds: 0,
        endSeconds,
        speed: 1,
        volume: 1,
        hardCutAfter: false,
      }],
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

  const updateShape = (index: number, patch: Partial<NonNullable<EditPlan["shapes"]>[number]>) => {
    updatePlanDraft((current) => current ? {
      ...current,
      shapes: (current.shapes ?? []).map((shape, shapeIndex) =>
        shapeIndex === index ? { ...shape, ...patch } : shape
      ),
    } : current);
  };

  const changeShapeKind = (
    index: number,
    kind: NonNullable<EditPlan["shapes"]>[number]["kind"]
  ) => {
    const shape = planRef.current?.shapes?.[index];
    if (!shape) return;
    const clamp = (value: number) => Math.max(0, Math.min(1, Number(value.toFixed(3))));
    const x = shape.x ?? 0.1;
    const y = shape.y ?? 0.1;
    const width = shape.width ?? 0.4;
    const height = shape.height ?? 0.14;
    if (kind === "polygon") {
      const points = shape.points && shape.points.length >= 3
        ? shape.points
        : [
          { x, y },
          { x: clamp(x + width), y },
          { x: clamp(x + width), y: clamp(y + height) },
          { x, y: clamp(y + height) },
        ];
      updateShape(index, { kind, points });
      return;
    }
    if (kind === "path") {
      updateShape(index, {
        kind,
        path: shape.path ??
          `M ${x} ${y} L ${(x + width).toFixed(3)} ${y} L ${(x + width).toFixed(3)} ${(y + height).toFixed(3)} Z`,
      });
      return;
    }
    updateShape(index, { kind });
  };

  const moveShapePoint = (
    event: React.PointerEvent<SVGSVGElement>,
    shapeIndex: number
  ) => {
    if (!draggingShapePoint || draggingShapePoint.shapeIndex !== shapeIndex) return;
    const shape = planRef.current?.shapes?.[shapeIndex];
    if (!shape?.points) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    updateShape(shapeIndex, {
      points: shape.points.map((point, pointIndex) =>
        pointIndex === draggingShapePoint.pointIndex
          ? { x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) }
          : point
      ),
    });
  };

  const addShape = () => {
    const current = planRef.current;
    if (!current) return;
    const shapes = current.shapes ?? [];
    if (shapes.length >= 8) return;
    const duration = getVideoEditDuration(current);
    updatePlanDraft({
      ...current,
      shapes: [...shapes, {
        kind: "rect",
        x: 0.1,
        y: 0.62,
        width: 0.4,
        height: 0.14,
        color: "#000000",
        opacity: 0.5,
        rotation: 0,
        startSeconds: 0,
        endSeconds: Math.min(3, duration),
      }],
    });
    setPageError(null);
  };

  const removeShape = (index: number) => {
    updatePlanDraft((current) => current ? {
      ...current,
      shapes: (current.shapes ?? []).filter((_, shapeIndex) => shapeIndex !== index),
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

  const importCaptions = (text: string, mode: "replace" | "append") => {
    const current = planRef.current;
    if (!current) return;
    const duration = getVideoEditDuration(current);
    const parsed = parseCaptions(text)
      .map((caption) => ({
        startSeconds: snapSecondsToFrame(Math.min(caption.startSeconds, duration), current.frameRate),
        endSeconds: snapSecondsToFrame(Math.min(caption.endSeconds, duration), current.frameRate),
        text: caption.text,
      }))
      .filter((caption) => caption.endSeconds > caption.startSeconds);
    if (parsed.length === 0) {
      setPageError("No caption cues were found in that text. Paste or upload an SRT or WebVTT file.");
      return;
    }
    const captions = (mode === "replace" ? parsed : [...(current.captions ?? []), ...parsed])
      .slice(0, 200);
    updatePlanDraft({ ...current, captions });
    setPageError(null);
  };

  const addAnalyzedDialogueCaptions = () => {
    const current = planRef.current;
    const analysis = jobDetail?.visualAnalysis;
    if (!current || !analysis) return;

    const duration = getVideoEditDuration(current);
    const existing = current.captions ?? [];
    const generated: NonNullable<EditPlan["captions"]> = [];
    let skipped = 0;

    current.segments.forEach((segment, segmentIndex) => {
      const sourceDialogue = analysis.clips.find((clip) => clip.clipNumber === segment.clipNumber)?.dialogue ?? [];
      const timelineStart = getVideoSegmentStartSeconds(current, segmentIndex);
      for (const cue of sourceDialogue) {
        const sourceStart = Math.max(cue.startSeconds, segment.startSeconds);
        const sourceEnd = Math.min(cue.endSeconds, segment.endSeconds);
        if (sourceEnd - sourceStart < 0.08) continue;

        const startSeconds = snapSecondsToFrame(
          Math.max(0, timelineStart + getOutputTimeForSourceTime(segment, sourceStart - segment.startSeconds)),
          current.frameRate,
        );
        const endSeconds = snapSecondsToFrame(
          Math.min(duration, timelineStart + getOutputTimeForSourceTime(segment, sourceEnd - segment.startSeconds)),
          current.frameRate,
        );
        const text = cue.text.trim();
        if (!text || text.length > 200 || endSeconds <= startSeconds) {
          skipped += 1;
          continue;
        }

        const overlaps = [...existing, ...generated].some((caption) =>
          startSeconds < caption.endSeconds && endSeconds > caption.startSeconds
        );
        if (overlaps) {
          skipped += 1;
          continue;
        }
        generated.push({ startSeconds, endSeconds, text, ...(cue.speaker ? { speaker: cue.speaker } : {}) });
      }
    });

    const captions = [...existing, ...generated]
      .sort((left, right) => left.startSeconds - right.startSeconds)
      .slice(0, 200);
    const capped = Math.max(0, existing.length + generated.length - captions.length);
    updatePlanDraft({ ...current, captions });
    setCaptionNotice(
      generated.length > 0
        ? `Added ${generated.length} dialogue caption${generated.length === 1 ? "" : "s"}${skipped + capped > 0 ? `; skipped ${skipped + capped} overlapping, long, or over-limit cue${skipped + capped === 1 ? "" : "s"}` : ""}. Review the text and timings below.`
        : "No dialogue captions could be added without overlapping existing cues. Remove or adjust the conflicting captions and try again.",
    );
    setPageError(null);
  };

  const addWhisperTranscriptCaptions = () => {
    const current = planRef.current;
    const transcript = jobDetail?.transcript;
    if (!current || !transcript) return;
    const existing = current.captions ?? [];
    const candidates = buildWhisperCaptionCues(current, transcript);
    const additions: NonNullable<EditPlan["captions"]> = [];
    let skipped = 0;
    for (const cue of candidates) {
      if ([...existing, ...additions].some((caption) =>
        cue.startSeconds < caption.endSeconds && cue.endSeconds > caption.startSeconds
      )) {
        skipped += 1;
        continue;
      }
      if (existing.length + additions.length >= 200) {
        skipped += 1;
        continue;
      }
      additions.push(cue);
    }
    if (additions.length === 0) {
      setCaptionNotice("No Whisper captions could be added. Check for existing caption overlaps or an empty transcript.");
      return;
    }
    updatePlanDraft({
      ...current,
      captions: [...existing, ...additions].sort((left, right) => left.startSeconds - right.startSeconds),
    });
    setCaptionNotice(
      `Added ${additions.length} Whisper caption${additions.length === 1 ? "" : "s"}${skipped > 0 ? `; skipped ${skipped} overlapping or over-limit cue${skipped === 1 ? "" : "s"}` : ""}. Review and edit the text and timings below.`,
    );
    setPageError(null);
  };

  const updateCaption = (
    index: number,
    patch: Partial<NonNullable<EditPlan["captions"]>[number]>
  ) => {
    updatePlanDraft((current) => current ? {
      ...current,
      captions: (current.captions ?? []).map((caption, captionIndex) =>
        captionIndex === index ? { ...caption, ...patch } : caption
      ),
    } : current);
  };

  const removeCaption = (index: number) => {
    updatePlanDraft((current) => current ? {
      ...current,
      captions: (current.captions ?? []).filter((_, captionIndex) => captionIndex !== index),
    } : current);
  };

  const translateCaptions = async () => {
    const current = planRef.current;
    if (!current?.captions?.length) return;
    setIsTranslatingCaptions(true);
    setPageError(null);
    try {
      const result = await translateVideoCaptionsAction({
        captions: current.captions,
        targetLanguage: captionTargetLanguage,
        aiProvider,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      updatePlanDraft((draft) => draft ? { ...draft, captions: result.captions } : draft);
      setCaptionNotice(`Translated ${result.captions.length} cues into ${captionTargetLanguage}. Review the wording and timings before rendering.`);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not translate these captions.");
    } finally {
      setIsTranslatingCaptions(false);
    }
  };

  const repairTranscriptCuts = () => {
    const current = planRef.current;
    const transcript = jobDetail?.transcript;
    if (!current || !transcript) return;
    const before = findSpeechBoundaryIssues(current, transcript).length;
    const repaired = repairSpeechBoundaries(current, transcript);
    const after = findSpeechBoundaryIssues(repaired, transcript).length;
    updatePlanDraft(repaired);
    setCaptionNotice(after < before
      ? `Moved ${before - after} cut${before - after === 1 ? "" : "s"} to a word boundary. Review the new trim points before rendering.`
      : "No speech cut could be repaired without creating a too-short clip.");
  };

  const handleSlipSegment = (index: number, deltaSeconds: number) => {
    const current = planRef.current;
    const durations = jobDetail?.sourceDurations;
    if (!current || !durations) return;
    try {
      updatePlanDraft(slipVideoEditSegment(current, index, deltaSeconds, durations));
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not slip this clip.");
    }
  };

  const handleSlipTrackClip = (trackId: string, clipIndex: number, deltaSeconds: number) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    const clip = track?.clips[clipIndex];
    const sourceDuration = clip ? jobDetail?.sourceDurations?.[clip.clipNumber - 1] : undefined;
    if (!current || !track || !clip || sourceDuration === undefined) return;
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((entry) => entry.id === trackId
        ? {
          ...entry,
          clips: entry.clips.map((item, index) => index === clipIndex
            ? slipTrackClip(item, deltaSeconds, sourceDuration, current.frameRate)
            : item),
        }
        : entry),
    });
  };

  const handleTrimTrackClip = (trackId: string, clipIndex: number, edge: "in" | "out", sourceSeconds: number) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    const clip = track?.clips[clipIndex];
    const sourceDuration = clip ? jobDetail?.sourceDurations?.[clip.clipNumber - 1] : undefined;
    if (!current || !track || !clip || sourceDuration === undefined) return;
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((entry) => entry.id === trackId
        ? {
          ...entry,
          clips: entry.clips.map((item, index) => index === clipIndex
            ? trimTrackClipSource(item, edge, sourceSeconds, sourceDuration, current.frameRate)
            : item),
        }
        : entry),
    });
  };

  const handleRollCut = (boundaryIndex: number, deltaSeconds: number) => {
    const current = planRef.current;
    const durations = jobDetail?.sourceDurations;
    if (!current || !durations) return;
    try {
      updatePlanDraft(rollVideoEditCut(current, boundaryIndex, deltaSeconds, durations));
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not roll this cut.");
    }
  };

  const handleLayerSlip = (index: number, deltaSeconds: number) => {
    const current = planRef.current;
    const durations = jobDetail?.sourceDurations;
    if (!current || !durations) return;
    try {
      updatePlanDraft(slipVideoEditLayer(current, index, deltaSeconds, durations));
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not slip this B-roll layer.");
    }
  };

  const handleLayerRoll = (index: number, edge: "in" | "out", deltaSeconds: number) => {
    const current = planRef.current;
    const durations = jobDetail?.sourceDurations;
    if (!current || !durations) return;
    try {
      updatePlanDraft(rollVideoEditLayer(current, index, edge, deltaSeconds, durations));
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not roll this B-roll layer.");
    }
  };

  const setSegmentKeyframes = (
    segmentIndex: number,
    keyframes: VideoEditMotionKeyframe[] | undefined
  ) => {
    updatePlanDraft((current) => current ? {
      ...current,
      segments: current.segments.map((segment, index) => index === segmentIndex
        ? { ...segment, keyframes }
        : segment),
    } : current);
  };

  const addMotionKeyframe = (segmentIndex: number) => {
    const current = planRef.current;
    const segment = current?.segments[segmentIndex];
    if (!current || !segment) return;
    const existing = segment.keyframes ?? [];
    if (existing.length >= 12) return;
    const duration = getSegmentOutputDuration(segment);
    const previousAt = existing.length === 0 ? 0 : existing[existing.length - 1].atSeconds;
    const nextAt = existing.length === 0
      ? 0
      : snapSecondsToFrame(Math.min(duration, previousAt + Math.max(0.5, duration / 2)), current.frameRate);
    if (existing.length > 0 && nextAt <= previousAt + 1e-3) {
      setPageError("No room left for another keyframe on this clip.");
      return;
    }
    const motion = segment.motion ?? NEUTRAL_VIDEO_EDIT_MOTION;
    const keyframe: VideoEditMotionKeyframe = existing.length === 0
      ? { atSeconds: 0, scale: 1, panX: 0, panY: 0, rotation: 0, opacity: 1, easing: "linear" }
      : { atSeconds: nextAt, ...motion, easing: "linear" };
    setSegmentKeyframes(segmentIndex, [...existing, keyframe]);
    setPageError(null);
  };

  const updateMotionKeyframe = (
    segmentIndex: number,
    keyframeIndex: number,
    patch: Partial<VideoEditMotionKeyframe>
  ) => {
    const current = planRef.current;
    const segment = current?.segments[segmentIndex];
    if (!current || !segment?.keyframes) return;
    setSegmentKeyframes(
      segmentIndex,
      segment.keyframes.map((keyframe, index) => index === keyframeIndex
        ? { ...keyframe, ...patch }
        : keyframe)
    );
  };

  const removeMotionKeyframe = (segmentIndex: number, keyframeIndex: number) => {
    const current = planRef.current;
    const segment = current?.segments[segmentIndex];
    if (!current || !segment?.keyframes) return;
    const remaining = segment.keyframes.filter((_, index) => index !== keyframeIndex);
    setSegmentKeyframes(segmentIndex, remaining.length >= 2 ? remaining : undefined);
  };

  const buildInterchangeSources = (plan: EditPlan): VideoEditInterchangeSource[] => {
    const videos = selectedGallery?.videos ?? [];
    return Array.from(new Set(plan.segments.map((segment) => segment.clipNumber))).map((clipNumber) => {
      const videoId = selectedVideoIds[clipNumber - 1];
      const video = videos.find((candidate) => candidate.id === videoId);
      return {
        clipNumber,
        filename: video?.filename ?? `clip-${clipNumber}.mp4`,
        durationSeconds: jobDetail?.sourceDurations?.[clipNumber - 1] ?? 0,
      };
    });
  };

  const handleInterchangeExport = (format: "edl" | "fcpxml" | "xmeml" | "otio" | "scc" | "aaf") => {
    const plan = planRef.current ?? jobDetail?.plan;
    if (!plan) return;
    const sources = buildInterchangeSources(plan);
    const safeTitle = (plan.title || "timeline").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "timeline";
    if (format === "aaf") {
      try {
        downloadTextFile(`${safeTitle}.aaf.xml`, buildAafXml(plan, sources), "application/xml");
        setPageError(null);
      } catch (error) {
        setPageError(error instanceof Error ? error.message : "Could not export AAF.");
      }
      return;
    }
    if (format === "scc") {
      try {
        downloadTextFile(`${safeTitle}.scc`, buildScc(plan), "text/plain");
        setPageError(null);
      } catch (error) {
        setPageError(error instanceof Error ? error.message : "Could not export SCC captions.");
      }
      return;
    }
    if (format === "edl") {
      downloadTextFile(`${safeTitle}.edl`, buildEdl(plan, sources), "text/plain");
      return;
    }
    if (format === "fcpxml" || format === "xmeml") {
      const [width, height] = getVideoEditOutputSize(plan.aspectRatio, plan.quality);
      downloadTextFile(
        `${safeTitle}.${format}`,
        format === "fcpxml"
          ? buildFcpxml(plan, sources, { width, height })
          : buildXmeml(plan, sources, { width, height }),
        "application/xml"
      );
      return;
    }
    downloadTextFile(
      `${safeTitle}.otio`,
      `${JSON.stringify(buildOtio(plan, sources), null, 2)}\n`,
      "application/json"
    );
  };

  const handlePublishExport = async (platform: "youtube" | "tiktok" | "instagram" | "vimeo" | "facebook") => {
    const plan = planRef.current ?? jobDetail?.plan;
    if (!plan || !jobDetail?.id) return;
    if (platform === "vimeo" || platform === "facebook") {
      setPageError("Publishing supports YouTube, TikTok and Instagram.");
      return;
    }
    const upper = platform === "youtube" ? "YOUTUBE" : platform === "tiktok" ? "TIKTOK" : "INSTAGRAM";
    const result = await publishVideoEditJobAction({
      jobId: jobDetail.id,
      platforms: [upper],
      title: plan.title,
      caption: plan.summary ?? "",
    });
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    setPageError(`Queued ${result.count} publish job(s) for ${platform}.`);
  };

  const handleVoiceClone = async () => {
    if (!jobDetail?.id) return;
    if (!window.confirm("Clone the approved render audio with the configured ElevenLabs voice?")) return;
    const result = await cloneVideoEditVoiceAction({ jobId: jobDetail.id });
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    setJobDetail((current) => current ? { ...current, voiceCloneUrl: result.url } : current);
    setPageError("Voice clone finished. Use the download link to get the audio.");
  };

  const handleObjectRemovalApply = async (segmentIndex: number, region: { x: number; y: number; width: number; height: number } | null) => {
    if (!jobDetail?.id) return;
    const result = await applyObjectRemovalAction({ jobId: jobDetail.id, segmentIndex, region });
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    updatePlanDraft(result.plan as unknown as EditPlan);
    setPageError(region ? `Object removal applied to segment ${segmentIndex + 1}.` : `Object removal cleared from segment ${segmentIndex + 1}.`);
  };

  const handleScanWatchFolder = async () => {
    if (!selectedGalleryId) return;
    try {
      const response = await fetch(`/api/admin/video-editor/watch-folder?galleryId=${encodeURIComponent(selectedGalleryId)}&since=${encodeURIComponent(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())}`);
      const payload = await response.json().catch(() => null) as { newFiles?: Array<{ name: string }>; error?: string } | null;
      if (!response.ok) {
        setPageError(payload?.error ?? "Could not scan the watch folder.");
        return;
      }
      const count = payload?.newFiles?.length ?? 0;
      setPageError(count > 0 ? `Found ${count} new video(s) in the last 24 hours.` : "No new videos found.");
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not scan the watch folder.");
    }
  };

  const handleShowRenderFailures = () => {
    const report = jobDetail?.runReport as { failure?: { message?: string; at?: string } } | null;
    if (report?.failure?.message) {
      setPageError(`Last render failure${report.failure.at ? ` (${new Date(report.failure.at).toLocaleString()})` : ""}: ${report.failure.message}`);
      return;
    }
    setPageError(jobDetail?.error ? `Last render error: ${jobDetail.error}` : "No render failure is recorded for this job.");
  };

  const handleExportProjectJson = async () => {
    const plan = planRef.current ?? editedPlan;
    if (!plan || !activeJobId) return;
    const result = await saveVideoEditCloudSnapshotAction({ jobId: activeJobId, plan });
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    setPageError(`Saved cloud snapshot v${result.snapshot.version}.`);
  };

  const handlePullCloudSnapshot = async () => {
    if (!activeJobId) return;
    const result = await loadVideoEditCloudSnapshotAction(activeJobId);
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    const snapshot = result.snapshot as { plan?: unknown; version?: number };
    const parsed = deserializeProject(JSON.stringify(snapshot));
    if (!parsed) {
      setPageError("The cloud snapshot is invalid.");
      return;
    }
    updatePlanDraft(parsed.plan as unknown as EditPlan);
    setPageError(`Loaded cloud snapshot${snapshot.version ? ` v${snapshot.version}` : ""}.`);
  };

  const handleImportProjectJson = async (file: File) => {
    try {
      const text = await file.text();
      const project = deserializeProject(text);
      if (!project) {
        setPageError("Could not read the project file.");
        return;
      }
      updatePlanDraft(project.plan);
      setPageError(`Imported project â€œ${project.name}â€.`);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not import the project.");
    }
  };

  const handleDownloadCaptions = (format: "srt" | "vtt") => {
    const plan = planRef.current ?? jobDetail?.plan;
    if (!plan) return;
    const captions = plan.captions ?? [];
    if (captions.length === 0) return;
    const safeTitle = (plan.title || "captions").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "captions";
    downloadTextFile(
      `${safeTitle}.${format}`,
      formatCaptions(captions, format),
      format === "srt" ? "application/x-subrip" : "text/vtt"
    );
  };

  const addTimelineMarker = (timeSeconds: number) => {
    const current = planRef.current;
    const markers = current?.markers ?? [];
    if (!current || markers.length >= 50) return;
    updatePlanDraft({
      ...current,
      markers: [
        ...markers,
        {
          timeSeconds: snapSecondsToFrame(timeSeconds, current.frameRate),
          label: `Marker ${markers.length + 1}`,
        },
      ],
    });
  };

  const renameTimelineMarker = (index: number, label: string) => {
    updatePlanDraft((current) => current ? {
      ...current,
      markers: (current.markers ?? []).map((marker, markerIndex) =>
        markerIndex === index ? { ...marker, label } : marker
      ),
    } : current);
  };

  const removeTimelineMarker = (index: number) => {
    updatePlanDraft((current) => current ? {
      ...current,
      markers: (current.markers ?? []).filter((_, markerIndex) => markerIndex !== index),
    } : current);
  };

  const updateVideoLayer = (
    index: number,
    patch: Partial<EditPlan["videoLayers"][number]>
  ) => {
    updatePlanDraft((current) => current ? {
      ...current,
      videoLayers: current.videoLayers.map((layer, layerIndex) =>
        layerIndex === index ? { ...layer, ...patch } : layer
      ),
    } : current);
  };

  const addVideoLayer = () => {
    if (!editedPlan || !jobDetail?.sourceDurations?.length || editedPlan.videoLayers.length >= 6) return;
    const sourceDuration = jobDetail.sourceDurations[0];
    let sourceEndSeconds = Math.min(
      snapSecondsToFrame(Math.min(3, sourceDuration), editedPlan.frameRate),
      Math.floor(sourceDuration * getFramesPerSecond(editedPlan.frameRate) + 1e-6) /
        getFramesPerSecond(editedPlan.frameRate)
    );
    if (sourceEndSeconds < 0.5 && sourceDuration >= 0.5) sourceEndSeconds = sourceDuration;
    if (sourceEndSeconds < 0.5) {
      setPageError("The first source clip is too short to add a B-roll layer.");
      return;
    }
    updatePlanDraft({
      ...editedPlan,
      videoLayers: [...editedPlan.videoLayers, {
        clipNumber: 1,
        sourceStartSeconds: 0,
        sourceEndSeconds,
        timelineStartSeconds: 0,
        speed: 1,
        scale: 0.3,
        position: "top-right",
      }],
    });
    setPageError(null);
  };

  const programPlayheadSeconds = () => {
    const time = programVideoRef.current?.currentTime;
    return Number.isFinite(time) && typeof time === "number" && time > 0 ? time : 0;
  };

  /**
   * J/K/L shuttle transport. Forward shuttle uses native playback rate; reverse
   * shuttle steps the playhead back on a timer because browsers do not play
   * video at a negative rate.
   */
  const stopShuttle = useCallback(() => {
    if (shuttleTimerRef.current !== null) {
      window.clearInterval(shuttleTimerRef.current);
      shuttleTimerRef.current = null;
    }
    const video = programVideoRef.current;
    if (video) {
      video.pause();
      video.playbackRate = 1;
    }
    shuttleRateRef.current = 0;
    setShuttleRate(0);
  }, []);

  const startShuttle = useCallback((rate: number) => {
    if (shuttleTimerRef.current !== null) {
      window.clearInterval(shuttleTimerRef.current);
      shuttleTimerRef.current = null;
    }
    const video = programVideoRef.current;
    if (!video) return;
    if (rate === 0) {
      stopShuttle();
      return;
    }
    shuttleRateRef.current = rate;
    setShuttleRate(rate);
    if (rate > 0) {
      video.playbackRate = rate;
      void video.play().catch(() => {
        shuttleRateRef.current = 0;
        setShuttleRate(0);
      });
      return;
    }
    video.pause();
    const frameStep = 1 / getFramesPerSecond(jobDetail?.plan?.frameRate ?? 30);
    shuttleTimerRef.current = window.setInterval(() => {
      const current = programVideoRef.current;
      if (!current) return;
      const next = current.currentTime - frameStep * Math.abs(rate) * 2;
      if (next <= 0) {
        current.currentTime = 0;
        stopShuttle();
        return;
      }
      current.currentTime = next;
    }, 50);
  }, [jobDetail?.plan?.frameRate, stopShuttle]);

  const stepProgramFrames = useCallback((frames: number) => {
    const video = programVideoRef.current;
    if (!video) return;
    stopShuttle();
    const frameStep = 1 / getFramesPerSecond(jobDetail?.plan?.frameRate ?? 30);
    video.currentTime = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + frames * frameStep));
  }, [jobDetail?.plan?.frameRate, stopShuttle]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable
      )) return;
      if (!programVideoRef.current) return;
      const key = event.key.toLowerCase();
      if (key === "j") {
        event.preventDefault();
        if (event.shiftKey) { stepProgramFrames(-1); return; }
        const next = shuttleRateRef.current < 0 ? shuttleRateRef.current * 2 : -1;
        startShuttle(Math.max(-8, next));
        return;
      }
      if (key === "k" || key === " ") {
        event.preventDefault();
        stopShuttle();
        return;
      }
      if (key === "l") {
        event.preventDefault();
        if (event.shiftKey) { stepProgramFrames(1); return; }
        const next = shuttleRateRef.current > 0 ? shuttleRateRef.current * 2 : 1;
        startShuttle(Math.min(8, next));
        return;
      }
      if (key === "home") {
        event.preventDefault();
        stopShuttle();
        if (programVideoRef.current) programVideoRef.current.currentTime = 0;
        return;
      }
      if (key === "end") {
        event.preventDefault();
        stopShuttle();
        const video = programVideoRef.current;
        if (video && Number.isFinite(video.duration)) video.currentTime = video.duration;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (shuttleTimerRef.current !== null) {
        window.clearInterval(shuttleTimerRef.current);
        shuttleTimerRef.current = null;
      }
    };
  }, [startShuttle, stepProgramFrames, stopShuttle]);

  const addTrack = (kind: "video" | "audio") => {
    const current = planRef.current;
    if (!current) return;
    const tracks = current.tracks ?? [];
    if (tracks.length >= 6) {
      setPageError("A sequence can hold up to six extra tracks above V1/A1.");
      return;
    }
    const track = createTrack(kind, tracks.filter((entry) => entry.kind === kind).length);
    updatePlanDraft({ ...current, tracks: [...tracks, track] });
    setPageError(null);
  };

  const updateTrack = (trackId: string, patch: Partial<EditTrack>) => {
    updatePlanDraft((current) => current ? {
      ...current,
      tracks: (current.tracks ?? []).map((track) =>
        track.id === trackId ? { ...track, ...patch } : track
      ),
    } : current);
  };

  const setTrackFlag = (
    trackId: string,
    key: "enabled" | "muted" | "solo" | "locked" | "syncLock",
    value: boolean
  ) => {
    const patch: Partial<EditTrack> = key === "enabled"
      ? { enabled: value }
      : key === "muted"
        ? { muted: value }
        : key === "solo"
          ? { solo: value }
          : key === "syncLock"
            ? { syncLock: value }
            : { locked: value };
    updateTrack(trackId, patch);
  };

  /** Source patching: the patched track receives the next inserted clip. */
  const patchTrack = (trackId: string) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    if (!current || !track) return;
    updatePlanDraft({ ...current, targeting: patchTrackTargeting(current.targeting, track) });
    setPageError(null);
  };

  const insertTrackClipAtPlayhead = (trackId: string) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    const sourceDurations = jobDetail?.sourceDurations;
    if (!current || !track || !sourceDurations?.length) return;
    if (track.locked) {
      setPageError("Unlock the track before editing it.");
      return;
    }
    const sourceIndex = trackSources[trackId] ?? 1;
    const sourceDuration = sourceDurations[sourceIndex - 1] ?? 0;
    if (sourceDuration < 0.5) {
      setPageError("The selected source clip is too short for a track clip.");
      return;
    }
    const frameRate = current.frameRate;
    const endSeconds = Math.min(
      snapSecondsToFrame(Math.min(3, sourceDuration), frameRate),
      Math.floor(sourceDuration * getFramesPerSecond(frameRate) + 1e-6) / getFramesPerSecond(frameRate)
    );
    const outputDuration = getVideoEditDuration(current);
    if (endSeconds > outputDuration) {
      setPageError("That source clip is longer than the rendered sequence.");
      return;
    }
    const timelineStart = Math.min(
      snapSecondsToFrame(programPlayheadSeconds(), frameRate),
      Math.max(0, outputDuration - endSeconds)
    );
    const incoming: EditTrackClip = {
      clipNumber: sourceIndex,
      sourceStartSeconds: 0,
      sourceEndSeconds: endSeconds,
      timelineStartSeconds: timelineStart,
      speed: 1,
      volume: 1,
    };
    updatePlanDraft({
      ...current,
      tracks: insertTrackClipWithSyncLock(current.tracks ?? [], trackId, incoming, timelineStart, frameRate),
    });
    setPageError(null);
  };

  const setTrackFader = (trackId: string, value: number) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    if (!current || !track) return;
    const patch: Partial<EditTrack> = { volume: value };
    const automation = track.automation ?? "off";
    if (automation === "write" || automation === "touch" || automation === "latch") {
      const atSeconds = snapSecondsToFrame(programPlayheadSeconds(), current.frameRate);
      const tolerance = 0.5 / getFramesPerSecond(current.frameRate);
      const keyframes = (track.volumeKeyframes ?? [])
        .filter((keyframe) => Math.abs(keyframe.atSeconds - atSeconds) > tolerance);
      keyframes.push({ atSeconds, volume: value });
      keyframes.sort((left, right) => left.atSeconds - right.atSeconds);
      if (keyframes.length < 2) {
        keyframes.push({ atSeconds: Math.max(0.5, atSeconds + 0.5), volume: value });
        keyframes.sort((left, right) => left.atSeconds - right.atSeconds);
      }
      patch.volumeKeyframes = keyframes.slice(0, 12);
    }
    updateTrack(trackId, patch);
  };

  const addBus = () => {
    const current = planRef.current;
    if (!current) return;
    const buses = current.audioBuses ?? [];
    if (buses.length >= 4) {
      setPageError("Up to four mix buses are supported.");
      return;
    }
    const index = buses.length + 1;
    updatePlanDraft({
      ...current,
      audioBuses: [...buses, { id: `bus-${index}`, name: `Bus ${index}`, kind: "fx" }],
    });
    setPageError(null);
  };

  const updateBus = (busId: string, patch: Partial<EditAudioBus>) => {
    updatePlanDraft((current) => current ? {
      ...current,
      audioBuses: (current.audioBuses ?? []).map((bus) =>
        bus.id === busId ? { ...bus, ...patch } : bus
      ),
    } : current);
  };

  const removeBus = (busId: string) => {
    updatePlanDraft((current) => current ? {
      ...current,
      audioBuses: (current.audioBuses ?? []).filter((bus) => bus.id !== busId),
      tracks: (current.tracks ?? []).map((track) => ({
        ...track,
        sends: (track.sends ?? []).filter((send) => send.busId !== busId),
        output: track.output === busId ? undefined : track.output,
      })),
    } : current);
  };

  const startSplitterDrag = (side: "left" | "right", event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = side === "left" ? splitLeft : splitRight;
    const onMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const next = side === "left" ? startWidth + delta : startWidth - delta;
      const clamped = Math.max(180, Math.min(520, next));
      if (side === "left") setSplitLeft(clamped);
      else setSplitRight(clamped);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const removeTrack = (trackId: string) => {
    updatePlanDraft((current) => current ? {
      ...current,
      tracks: (current.tracks ?? []).filter((track) => track.id !== trackId),
      nestedSequences: (current.nestedSequences ?? []).filter((nest) => nest.trackId !== trackId),
    } : current);
  };

  const nestTrackRangeAt = (trackId: string, startSeconds: number, endSeconds: number) => {
    const current = planRef.current;
    if (!current) return;
    const track = (current.tracks ?? []).find((item) => item.id === trackId);
    if (!track) return;
    try {
      const { sequence, remaining } = nestTrackRange(track.clips, {
        trackId,
        name: `${track.name} nest`,
        startSeconds,
        endSeconds,
        frameRate: current.frameRate,
      });
      updatePlanDraft({
        ...current,
        tracks: (current.tracks ?? []).map((item) => item.id === trackId ? { ...item, clips: remaining } : item),
        nestedSequences: [...(current.nestedSequences ?? []), sequence],
      });
      setPageError(null);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Could not nest this track range.");
    }
  };

  const unnestSequence = (sequenceId: string) => {
    const current = planRef.current;
    if (!current) return;
    const sequence = (current.nestedSequences ?? []).find((item) => item.id === sequenceId);
    if (!sequence) return;
    const track = (current.tracks ?? []).find((item) => item.id === sequence.trackId);
    if (!track) return;
    const restored = flattenNestedSequence(sequence, current.frameRate);
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((item) => item.id === sequence.trackId
        ? { ...item, clips: [...item.clips, ...restored].sort((left, right) => left.timelineStartSeconds - right.timelineStartSeconds) }
        : item),
      nestedSequences: (current.nestedSequences ?? []).filter((item) => item.id !== sequenceId),
    });
    setPageError(null);
  };

  const updateTrackClip = (
    trackId: string,
    clipIndex: number,
    patch: Partial<EditTrackClip>
  ) => {
    updatePlanDraft((current) => current ? {
      ...current,
      tracks: (current.tracks ?? []).map((track) => track.id === trackId
        ? {
          ...track,
          clips: track.clips.map((clip, index) => index === clipIndex ? { ...clip, ...patch } : clip),
        }
        : track),
    } : current);
  };

  const removeTrackClip = (trackId: string, clipIndex: number) => {
    updatePlanDraft((current) => current ? {
      ...current,
      tracks: (current.tracks ?? []).map((track) => track.id === trackId
        ? { ...track, clips: track.clips.filter((_, index) => index !== clipIndex) }
        : track),
    } : current);
  };

  const addTrackClipAtPlayhead = (trackId: string) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    const sourceDurations = jobDetail?.sourceDurations;
    if (!current || !track || !sourceDurations?.length) return;
    if (track.locked) {
      setPageError("Unlock the track before editing it.");
      return;
    }
    const sourceIndex = trackSources[trackId] ?? 1;
    const sourceDuration = sourceDurations[sourceIndex - 1] ?? 0;
    if (sourceDuration < 0.5) {
      setPageError("The selected source clip is too short for a track clip.");
      return;
    }
    const frameRate = current.frameRate;
    const exactEnd = Math.min(
      snapSecondsToFrame(Math.min(3, sourceDuration), frameRate),
      Math.floor(sourceDuration * getFramesPerSecond(frameRate) + 1e-6) / getFramesPerSecond(frameRate)
    );
    const clipDuration = exactEnd;
    const outputDuration = getVideoEditDuration(current);
    if (clipDuration > outputDuration) {
      setPageError("That source clip is longer than the rendered sequence.");
      return;
    }
    const timelineStart = Math.min(
      snapSecondsToFrame(programPlayheadSeconds(), frameRate),
      Math.max(0, outputDuration - clipDuration)
    );
    const incoming: EditTrackClip = {
      clipNumber: sourceIndex,
      sourceStartSeconds: 0,
      sourceEndSeconds: exactEnd,
      timelineStartSeconds: timelineStart,
      speed: 1,
      volume: 1,
    };
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((entry) => entry.id === trackId
        ? { ...entry, clips: threePointEdit(entry.clips, incoming, "overwrite", timelineStart, frameRate) }
        : entry),
    });
    setPageError(null);
  };

  const addEditAtPlayhead = (trackId: string) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    if (!current || !track) return;
    if (track.locked) {
      setPageError("Unlock the track before editing it.");
      return;
    }
    const edited = addEditAt(track.clips, programPlayheadSeconds(), current.frameRate);
    if (edited.length === track.clips.length) {
      setPageError("Move the program playhead inside a clip on that track before adding an edit.");
      return;
    }
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((entry) =>
        entry.id === trackId ? { ...entry, clips: edited } : entry
      ),
    });
    setPageError(null);
  };

  /**
   * Multicam angle switch: splits the track at the playhead and remaps every
   * clip after it to the selected angle. Synced angles are the normal case, and
   * because the result is ordinary clips the cut stays editable.
   */
  const cutTrackToAngleAtPlayhead = (trackId: string, angleClipNumber: number) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    if (!current || !track) return;
    if (track.locked) {
      setPageError("Unlock the track before editing it.");
      return;
    }
    const frameRate = current.frameRate;
    const time = snapSecondsToFrame(programPlayheadSeconds(), frameRate);
    const angleDuration = jobDetail?.sourceDurations?.[angleClipNumber - 1] ?? 0;
    const clips = addEditAt(track.clips, time, frameRate).map((clip) => {
      if (clip.timelineStartSeconds < time - 1e-6) return clip;
      return { ...clip, clipNumber: angleClipNumber };
    });
    const tooShort = clips.some((clip) =>
      clip.timelineStartSeconds >= time - 1e-6 &&
      (clip.sourceStartSeconds >= angleDuration - 1e-3 ||
        clip.sourceEndSeconds - clip.sourceStartSeconds < 0.5)
    );
    if (tooShort) {
      setPageError("That camera angle is shorter than the material after the playhead.");
      return;
    }
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((entry) =>
        entry.id === trackId ? { ...entry, clips } : entry
      ),
    });
    setPageError(null);
  };

  const moveTrackClipToPlayhead = (trackId: string, clipIndex: number, mode: ThreePointMode) => {
    const current = planRef.current;
    const track = current?.tracks?.find((entry) => entry.id === trackId);
    if (!current || !track) return;
    if (track.locked) {
      setPageError("Unlock the track before editing it.");
      return;
    }
    const moving = track.clips[clipIndex];
    if (!moving) return;
    const remaining = track.clips.filter((_, index) => index !== clipIndex);
    const clips = threePointEdit(
      remaining,
      moving,
      mode,
      snapSecondsToFrame(programPlayheadSeconds(), current.frameRate),
      current.frameRate
    );
    updatePlanDraft({
      ...current,
      tracks: (current.tracks ?? []).map((entry) =>
        entry.id === trackId ? { ...entry, clips } : entry
      ),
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

  const handleCreateVersion = async (name: string) => {
    if (!editedPlan || !activeJobId) return;
    const result = await saveVideoEditPlanVersionAction({
      jobId: activeJobId,
      name: name.trim() || `Version ${planVersions.length + 1}`,
      plan: editedPlan,
    });
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    setPlanVersions(result.versions as PlanVersion[]);
    setPageError(null);
  };

  const handleDeleteVersion = async (versionId: string) => {
    if (!activeJobId) return;
    const result = await deleteVideoEditPlanVersionAction({ jobId: activeJobId, versionId });
    if (!result.success) {
      setPageError(result.error);
      return;
    }
    setPlanVersions(result.versions as PlanVersion[]);
  };

  const handleRestoreVersion = (version: PlanVersion) => {
    if (!version.plan) return;
    updatePlanDraft(version.plan);
    setPageError(`Restored version â€œ${version.name}â€.`);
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
      setStudioMode("editor");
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
        sourceAssetIds: jobDetail?.sourceAssetIds ?? selectedVideoIds,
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

  const buildReviewRevisionPrompt = () => {
    const review = jobDetail?.qualityReport?.editorialReview;
    if (!review) return null;
    const notes = review.issues.map((issue) => {
      const timing = issue.startSeconds === undefined
        ? ""
        : `At ${formatTime(issue.startSeconds)}${issue.endSeconds === undefined ? "" : `â€“${formatTime(issue.endSeconds)}`}: `;
      return `- ${timing}${issue.description}`;
    });
    return `Revise the video using these advisory review notes. Fix likely defects while preserving the current creative direction and all choices not mentioned. Review the new render before approval.\n\n${review.summary}\n${notes.join("\n")}`.slice(0, 2000);
  };

  const handleAiRevision = async (promptOverride?: string) => {
    if (!activeJobId) return;
    const prompt = (promptOverride ?? revisionPrompt).trim();
    if (prompt.length < 10) return;
    setIsAiRevising(true);
    setPageError(null);
    try {
      const result = await createAiVideoEditRevisionAction({
        jobId: activeJobId,
        prompt,
        aiProvider,
      });
      if (!result.success) {
        setPageError(result.error);
        return;
      }
      setRevisionPrompt("");
      setActiveJobId(result.jobId);
      setStudioMode("editor");
      setBatchQualities([]);
      setBatchNotice(null);
      setJobDetail({
        id: result.jobId,
        status: "QUEUED",
        progress: 0,
        error: null,
        plan: null,
        sourceDurations: null,
        sourceAssetIds: null,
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

  const switchStudioMode = (mode: "home" | "editor" | "ai") => {
    setStudioMode(mode);
    window.setTimeout(() => window.scrollTo({ top: 0 }), 0);
  };

  const handleStartNewEdit = () => {
    setStudioMode("editor");
    window.setTimeout(() => {
      document.getElementById("video-workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-zinc-400">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" /> Loading video editorâ€¦
      </div>
    );
  }

  return (
    <div className="video-editor-pro min-h-dvh space-y-5 p-3 text-zinc-100 md:p-6">
      <header className="ve-topbar flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-white/10 bg-gradient-to-r from-zinc-950 via-[#1b160f] to-zinc-950 px-4 py-3 shadow-xl shadow-black/30 md:px-5">
        <div className="flex items-center gap-2.5 text-xs font-semibold tracking-wide text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-200 to-amber-500 text-[10px] font-black text-black shadow-md shadow-amber-950/40">MG</span>
          <span className="leading-tight">MG STUDIO<span className="block text-[9px] font-normal tracking-[0.18em] text-zinc-500">AI POST PRODUCTION</span></span>
        </div>
        <nav aria-label="Editor modes" className="flex items-center gap-1 rounded-xl border border-white/5 bg-black/45 p-1 text-xs">
          {([
            ["home", "Home", Home],
            ["editor", "Editor", Clapperboard],
            ["ai", "AI Tools", Wand2],
          ] as const).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              onClick={() => switchStudioMode(mode)}
              aria-pressed={studioMode === mode}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-medium transition ${
                studioMode === mode
                  ? "bg-gradient-to-r from-amber-300 to-amber-500 text-black shadow-md shadow-amber-950/30"
                  : "text-zinc-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <span className="truncate text-xs font-medium text-zinc-200">
            {jobDetail?.plan?.title ?? selectedGallery?.title ?? (studioMode === "home" ? "Studio overview" : "Untitled studio session")}
          </span>
          {jobDetail && (
            <span className="shrink-0 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] capitalize text-amber-200">
              {statusLabel(jobDetail.status)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-haspopup="dialog"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-medium text-zinc-200 transition hover:border-amber-400/50 hover:bg-amber-400/10 hover:text-amber-100"
          >
            <Settings2 className="h-4 w-4" />
            <span className="hidden sm:inline">Studio settings</span>
          </button>
          <Link href="/admin/ai-film" className="inline-flex items-center gap-2 rounded-xl border border-amber-700/60 bg-amber-400/10 px-3 py-2 text-[11px] font-semibold text-amber-200 transition hover:border-amber-400 hover:bg-amber-400/15"><Film className="h-4 w-4" />AI Film Studio<span aria-hidden="true">â†—</span></Link>
        </div>
      </header>
      <QueueHealthBanner />

      {studioMode === "home" && (
        <StudioHome
          workspace={workspace}
          stylePreset={stylePreset}
          onStylePresetChange={setStylePreset}
          cameraProfileId={cameraProfileId}
          onCameraProfileChange={setCameraProfileId}
          loudnessPreset={loudnessPreset}
          onLoudnessPresetChange={setLoudnessPreset}
          onRefresh={loadWorkspace}
          onStartEdit={handleStartNewEdit}
          onOpenAiTools={() => switchStudioMode("ai")}
          onOpenJob={handleOpenJob}
        />
      )}

      {studioMode === "ai" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 px-1 pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-violet-300/80">AI tools</p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-white">Transform and extend your footage</h1>
              <p className="mt-1 text-xs text-zinc-400">Search, transform and generate media. Requests queue for staff review.</p>
            </div>
            <button
              type="button"
              onClick={handleStartNewEdit}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 transition hover:border-amber-400/60 hover:bg-amber-500/15"
            >
              <Clapperboard className="h-3.5 w-3.5" /> Open the Editor
            </button>
          </div>
          <AdvancedAiPanel
            jobId={activeJobId}
            galleryId={jobDetail?.galleryId ?? selectedGalleryId}
            sourceAssetIds={jobDetail?.sourceAssetIds ?? selectedVideoIds}
            activeSourceAssetId={activeSourceAssetId}
            providerAvailable={Boolean(workspace?.videoGenerationAvailable)}
            onRefresh={() => void loadWorkspace()}
            onOpenEditor={handleStartNewEdit}
          />
        </div>
      )}

      {studioMode === "editor" && (
      <div className="ve-toolbar flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 text-[11px] shadow-lg shadow-black/10">
        <span className="text-zinc-500">Workspace</span>
        {VIDEO_EDITOR_WORKSPACES.map((workspace) => (
          <button
            key={workspace.id}
            type="button"
            onClick={() => setEditorLayout(getWorkspaceLayout(workspace.id))}
            aria-pressed={editorLayout.workspace === workspace.id}
            title={workspace.description}
            className={`rounded px-2 py-1 ${
              editorLayout.workspace === workspace.id
                ? "bg-amber-400 text-black shadow-sm"
                : "text-zinc-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            {workspace.label}
          </button>
        ))}
        <details className="relative ml-auto">
          <summary className="cursor-pointer rounded px-2 py-1 text-zinc-400 hover:text-white">
            Panels
          </summary>
          <div className="absolute right-0 z-20 mt-1 w-60 space-y-1 rounded-xl border border-white/10 bg-zinc-900 p-3 shadow-2xl">
            {VIDEO_EDITOR_PANELS.map((panel) => (
              <label key={panel.id} className="flex items-center gap-2 text-zinc-300">
                <input
                  type="checkbox"
                  checked={isPanelVisible(editorLayout, panel.id)}
                  disabled={panel.id === "monitor"}
                  onChange={() => setEditorLayout((current) => toggleVideoEditorPanel(current, panel.id))}
                  className="accent-amber-400"
                />
                <span>{panel.label}</span>
              </label>
            ))}
            <p className="pt-1 text-[10px] text-zinc-500">
              Hidden panels keep their state and reappear exactly as they were.
            </p>
          </div>
        </details>
      </div>
      )}

      {studioMode === "editor" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-white">Shape the story in your footage</h1>
              <p className="mt-0.5 max-w-2xl text-xs text-zinc-400">
                Build a cut, refine the look and sound, then review a private master before delivery.
              </p>
            </div>
            <p className="max-w-xl rounded-xl border border-white/5 bg-black/20 px-3 py-2 text-[10px] leading-relaxed text-zinc-500">
              Source media stays private. Full-video analysis is opt-in and sends selected videos to the configured AI provider.
            </p>
          </div>
          {!jobDetail && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/15 bg-gradient-to-r from-amber-500/[0.07] via-zinc-900/60 to-zinc-950/60 px-4 py-3 text-xs text-zinc-300">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
                <Clapperboard className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 leading-relaxed">
                <span className="font-medium text-white">No project is open yet.</span> Pick clips in the media bin, direct the edit in the AI Inspector and queue your first cut. Studio settings below stay available while the worker is idle.
              </span>
              <a
                href="#studio-settings-inline"
                className="shrink-0 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-amber-400/50 hover:text-amber-100"
              >
                Jump to settings
              </a>
            </div>
          )}
        </>
      )}

      {pageError && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-900/70 bg-red-950/30 p-3 text-sm text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {pageError}
        </div>
      )}

      <div
        id="video-workspace"
        className={`${studioMode === "editor" ? "flex" : "hidden"} scroll-mt-24 flex-col items-start gap-2 xl:flex-row`}
        style={{ alignItems: "start" }}
      >
        <section
          id="video-sources"
          aria-label="Media bin and source monitor"
          className={panelClass("media", "ve-panel w-full min-w-0 space-y-3 overflow-auto rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/20 scroll-mt-4 xl:w-[var(--split-left)] xl:flex-none")}
          style={{ "--split-left": `${splitLeft}px`, maxWidth: "100%" } as React.CSSProperties}
        >
          <div className="flex items-center justify-between border-b border-zinc-700 pb-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-200">{t("videoEditor.media")}</h2>
            <span className="text-[10px] text-zinc-500">{selectedVideoIds.length}/5 selected</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => edlInputRef.current?.click()}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800"
            >
              Import EDL
            </button>
            <button
              type="button"
              onClick={() => otioInputRef.current?.click()}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800"
            >
              Import timeline
            </button>
            <input
              ref={edlInputRef}
              type="file"
              accept=".edl,text/plain"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleImportEdl(file);
                event.target.value = "";
              }}
            />
            <input
              ref={otioInputRef}
              type="file"
              accept=".otio,.json,.xml,.fcpxml,application/json,text/xml"
              className="hidden"
              aria-label="Import timeline file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleImportOtio(file);
                event.target.value = "";
              }}
            />
          </div>

          <input
            ref={directUploadInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv"
            className="hidden"
            aria-label="Upload video directly to the editor"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleDirectUpload(file);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => directUploadInputRef.current?.click()}
            disabled={isUploadingDirect}
            className="inline-flex items-center gap-2 rounded-sm border border-amber-500/60 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
          >
            {isUploadingDirect ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Upload video directly
          </button>

          <label className="block space-y-1 text-[11px] text-zinc-400">
            <span>Gallery bin</span>
            <select
              value={selectedGalleryId}
              onChange={(event) => handleGalleryChange(event.target.value)}
              className="w-full rounded-sm border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
              disabled={!workspace?.galleries.length}
            >
              {workspace?.galleries.length ? workspace.galleries.map((gallery) => (
                <option key={gallery.id} value={gallery.id}>{gallery.title}</option>
              )) : <option value="">No galleries with video assets</option>}
            </select>
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-zinc-500">
              <span>Video assets</span>
              <span>{selectedGallery?.videos.length ?? 0}</span>
            </div>
            {selectedGallery?.videos.length ? (
              <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                {selectedGallery.videos.map((video) => {
                  const checked = selectedVideoIds.includes(video.id);
                  const active = video.id === (activeSourceAssetId ?? selectedGallery.videos[0]?.id);
                  return (
                    <div
                      key={video.id}
                      className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-sm border px-2 py-1.5 ${
                        active ? "border-sky-600/70 bg-sky-950/40" : "border-transparent bg-zinc-950/50 hover:border-zinc-700"
                      }`}
                    >
                      <input
                        id={`source-video-${video.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleVideo(video.id)}
                        disabled={!checked && selectedVideoIds.length >= 5}
                        aria-label={`Add ${video.filename} to the edit`}
                        className="h-3.5 w-3.5 accent-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setActiveSourceAssetId(video.id)}
                        title={video.filename}
                        aria-current={active ? "true" : undefined}
                        className="min-w-0 truncate text-left text-[11px] text-zinc-200 hover:text-white"
                      >
                        {video.filename}
                      </button>
                      <span className="flex flex-col items-end gap-0.5 text-[9px] text-zinc-500">
                        <span>{formatBytes(video.sizeBytes)}</span>
                        {video.proxyStatus === "READY" ? (
                          <span className="rounded bg-emerald-950/70 px-1 text-[8px] text-emerald-300" title="Playback uses the small proxy. Final render uses the original.">Proxy ready</span>
                        ) : video.proxyStatus ? (
                          <span className={`rounded px-1 text-[8px] ${video.proxyStatus === "FAILED" ? "bg-red-950/70 text-red-300" : video.proxyStatus === "RUNNING" ? "bg-sky-950/70 text-sky-300" : "bg-zinc-800 text-zinc-400"}`} title="Proxy status for fast preview playback.">{`Proxy ${video.proxyStatus.toLowerCase()}`}</span>
                        ) : (
                          <button type="button" className="rounded bg-zinc-800 px-1 text-[8px] text-zinc-400 hover:text-zinc-200" title="Generate a proxy for faster preview playback" onClick={async (e) => { e.stopPropagation(); const res = await requestVideoProxyAction(video.id).catch((err) => ({ success: false as const, error: err instanceof Error ? err.message : "Could not queue proxy." })); if ((res as any).success) { void loadWorkspace(); } else { console.error((res as any).error ?? "Could not queue proxy."); } }}>Build proxy</button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-sm border border-dashed border-zinc-700 p-3 text-center text-xs text-zinc-500">
                Upload video assets to a gallery before creating an edit.
              </div>
            )}
          </div>

          <section className="space-y-2 border-t border-zinc-700 pt-3" aria-label="AI generated video shots">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-300">Generate or transform a shot</h3>
              <p className="mt-1 text-[10px] text-zinc-500">Create a new clip or transform the active source while preserving its motion. Gemini 4K generation is available and may cost more through the paid API.</p>
            </div>
            <label className="block space-y-1 text-[10px] text-zinc-400">
              <span>AI video operation</span>
              <select value={generationTask} onChange={(event) => setGenerationTask(event.target.value as "GENERATE" | "EDIT")} className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white">
                <option value="GENERATE">Generate new footage</option>
                <option value="EDIT">Transform active source video</option>
              </select>
            </label>
            {generationTask === "EDIT" && (
              <p className="rounded border border-violet-900/70 bg-violet-950/20 p-2 text-[10px] text-violet-200">
                Source: {activeSourceVideo?.filename ?? "Select a video above"}. The first {generationDuration} seconds are sent to Gemini for transformation; uploads over 500 MB or source clips shorter than this duration are rejected.
              </p>
            )}
            <textarea
              value={generationPrompt}
              onChange={(event) => setGenerationPrompt(event.target.value)}
              maxLength={4000}
              rows={3}
              placeholder="Describe the shot, subject, movement, lighting, and style. Avoid text that should appear inside the video."
              aria-label="Generated shot prompt"
              className="w-full resize-y rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white placeholder:text-zinc-600"
            />
            <div className="grid grid-cols-2 items-end gap-2">
              <label className="space-y-1 text-[10px] text-zinc-400">
                <span>Duration</span>
                <select value={generationDuration} onChange={(event) => setGenerationDuration(Number(event.target.value))} className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white">
                  {[3, 5, 6, 8, 10, 12, 15].map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] text-zinc-400">
                <span>Format</span>
                <select value={generationAspectRatio} onChange={(event) => setGenerationAspectRatio(event.target.value as "16:9" | "9:16")} className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white">
                  <option value="16:9">Landscape</option><option value="9:16">Portrait</option>
                </select>
              </label>
              <label className="space-y-1 text-[10px] text-zinc-400">
                <span>AI output resolution</span>
                <select value={generationResolution} onChange={(event) => setGenerationResolution(event.target.value as "720p" | "1080p" | "4k")} className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white">
                  <option value="720p">720p</option><option value="1080p">1080p</option><option value="4k">4K UHD</option>
                </select>
              </label>
              <button type="button" onClick={() => void handleGenerateShot()} disabled={!workspace?.videoGenerationAvailable || !selectedGalleryId || (generationTask === "EDIT" && !activeSourceVideo) || generationPrompt.trim().length < 10 || isGeneratingShot} className="col-span-2 inline-flex items-center justify-center gap-1 rounded border border-violet-700 bg-violet-950/50 px-2 py-1.5 text-[10px] font-medium text-violet-100 disabled:opacity-40">
                {isGeneratingShot ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                {isGeneratingShot ? "Queueingâ€¦" : generationTask === "EDIT" ? "Transform source" : "Generate shot"}
              </button>
            </div>
            {!workspace?.videoGenerationAvailable && <p className="text-[10px] text-amber-300">Set GEMINI_API_KEY for the app and worker to enable video generation.</p>}
            {generationNotice && <p role="status" className="text-[10px] text-sky-200">{generationNotice}</p>}
            {workspace?.generatedShots.slice(0, 6).map((shot) => (
              <div key={shot.id} className="space-y-1 rounded border border-zinc-800 bg-zinc-950/60 p-2">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-medium text-zinc-200">{shot.status === "COMPLETED" ? "Ready" : shot.status === "FAILED" ? "Failed" : `${shot.status.toLowerCase()} Â· ${shot.progress}%`} Â· {shot.task === "EDIT" ? "AI edit" : "Generated"}</span>
                  <span className="truncate text-zinc-500">{shot.galleryTitle}</span>
                </div>
                <p className="line-clamp-2 text-[10px] text-zinc-500">{shot.prompt}</p>
                {shot.error && <p className="line-clamp-3 break-words text-[10px] text-red-300" title={shot.error}>{shot.error}</p>}
                {shot.mediaAssetId && <button type="button" onClick={() => handleAddGeneratedShotAsSource(shot)} className="rounded border border-sky-800 px-2 py-1 text-[10px] text-sky-200 hover:bg-sky-950/40">Use shot as source</button>}
              </div>
            ))}
          </section>

          <div className="space-y-2 border-t border-zinc-700 pt-2">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-zinc-500">
              <h3 className="font-semibold text-zinc-300">Source monitor</h3>
              <span>LOCAL PREVIEW</span>
            </div>
            {activeSourceVideo ? (
              <SourceStoryboard
                key={activeSourceVideo.id}
                assetId={activeSourceVideo.id}
                filename={activeSourceVideo.filename}
                seekTargetSeconds={sourceSeekTarget}
              />
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-sm bg-black text-xs text-zinc-600">
                Select a source clip
              </div>
            )}
          </div>
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize monitor and inspector panels"
          className="hidden w-2 shrink-0 cursor-col-resize rounded bg-zinc-800 hover:bg-amber-500 xl:block"
          onMouseDown={(event) => startSplitterDrag("right", event)}
        />

        <section
          className={panelClass("inspector", "ve-panel w-full min-w-0 space-y-4 rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/20 xl:w-[var(--split-right)] xl:flex-none")}
          style={{ "--split-right": `${splitRight}px`, maxWidth: "100%" } as React.CSSProperties}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Film className="h-4 w-4 text-amber-400" /> AI Inspector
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
              <option value="MANUAL">Manual starter cut â€” no AI call</option>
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
              <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-white">
                {workspace?.aiProviders.TEXT
                  ? workspace.aiProviders.MINIMAX_M4 ? "MiniMax M4 (primary)" : "Configured text provider"
                  : "Text provider not configured"}
              </div>
              {!workspace?.aiProviders.TEXT && (
                <span className="block text-xs text-amber-300">
                  Configure MiniMax, OpenRouter, Gemini, or OpenAI for AI planning. Manual starter cuts work without AI credentials.
                </span>
              )}
            </label>
          )}

          {planningMode === "AI" && (
            <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <label className="flex items-start gap-2 text-sm text-zinc-200">
                <input
                  type="checkbox"
                  checked={useVisualUnderstanding}
                  onChange={(event) => setUseVisualUnderstanding(event.target.checked)}
                  className="mt-1 accent-amber-500"
                />
                <span>
                  Analyze picture, dialogue, and sound with AI
                  <span className="mt-1 block text-xs text-zinc-400">
                    Sends the full source videos and rendered preview, including audio, to the selected provider. It returns timestamped dialogue, visual highlights, music cues, and an advisory review. Provider use may incur charges.
                  </span>
                </span>
              </label>
              {useVisualUnderstanding && (
                <label className="block space-y-2 text-sm">
                  <span className="text-xs text-zinc-400">Video-understanding provider</span>
                  <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white">
                    Google Gemini{workspace?.aiProviders.GEMINI ? "" : " â€” add GEMINI_API_KEY"}
                  </div>
                  <span className="block text-xs text-amber-200">
                    Gemini receives a temporary upload that the app deletes after analysis. Provider use may incur charges.
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
            <label className={`flex items-start gap-2 text-sm ${workspace?.whisperAvailable ? "text-zinc-200" : "text-zinc-500"}`}>
              <input
                type="checkbox"
                checked={useWhisperTranscription}
                disabled={!workspace?.whisperAvailable}
                onChange={(event) => setUseWhisperTranscription(event.target.checked)}
                className="mt-1 accent-amber-500"
              />
              <span>
                Local word-level transcription (Whisper)
                <span className="mt-1 block text-xs text-zinc-400">
                  Runs on the video worker and stores word timings for editable captions. Source audio is not sent to a speech provider.
                </span>
              </span>
            </label>
            {!workspace?.whisperAvailable ? (
              <p className="text-xs text-amber-200">
                Install openai-whisper on the video worker and set VIDEO_EDITOR_WHISPER_ENABLED=true on the app to enable this option.
              </p>
            ) : useWhisperTranscription ? (
              <label className="block space-y-1 text-xs text-zinc-400">
                <span>Whisper model</span>
                <select
                  value={whisperModel}
                  onChange={(event) => {
                    if (event.target.value === "tiny" || event.target.value === "base" || event.target.value === "small") {
                      setWhisperModel(event.target.value);
                    }
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                >
                  <option value="tiny">Tiny Â· fastest, lowest memory</option>
                  <option value="base">Base Â· balanced</option>
                  <option value="small">Small Â· higher accuracy, more memory</option>
                </select>
                <span className="block">The first run downloads the selected model if it is not cached.</span>
              </label>
            ) : null}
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
              MP3, WAV, M4A, AAC, or OGG Â· up to 100 MB. You can choose original audio, music only, or a mix.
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
            disabled={isSubmitting || (planningMode === "AI" && (!workspace?.aiProviders.TEXT || prompt.trim().length < 10 || (useVisualUnderstanding && !workspace?.aiProviders[visualProvider]))) || !selectedGalleryId || selectedVideoIds.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? <LoaderCircle className="h-4 w-4 animate-spin" />
              : planningMode === "AI" ? <Sparkles className="h-4 w-4" /> : <Film className="h-4 w-4" />}
            {planningMode === "AI" ? "Queue AI edit" : "Create manual cut"}
          </button>
          {planningMode === "AI" && (
            <div className="space-y-1.5">
              <button type="button" onClick={handleCreateStoryDeliverables} disabled={isSubmitting || !workspace?.aiProviders.TEXT || (useVisualUnderstanding && !workspace?.aiProviders[visualProvider]) || !selectedGalleryId || selectedVideoIds.length === 0} className="inline-flex items-center gap-2 rounded-lg border border-violet-700 px-4 py-2 text-sm font-medium text-violet-100 hover:bg-violet-950/60 disabled:opacity-50">
                Queue 3 story deliverables
              </button>
              <p className="text-xs text-zinc-500">{VIDEO_STORY_DELIVERABLES.map((item) => `${item.label} Â· ${item.durationSeconds}s ${item.aspectRatio}`).join(" / ")}. Each uses the current creative direction.</p>
              {batchNotice && <p className="text-xs text-emerald-300">{batchNotice}</p>}
            </div>
          )}
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize media and monitor panels"
          className="hidden w-2 shrink-0 cursor-col-resize rounded bg-zinc-800 hover:bg-amber-500 xl:block"
          onMouseDown={(event) => startSplitterDrag("left", event)}
        />

        <section
          aria-label="Program monitor and edit timeline"
          className={panelClass("monitor", "ve-panel w-full min-w-0 space-y-3 rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/20 scroll-mt-4 xl:w-auto xl:flex-1")}
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-200">Program monitor</h2>
              <p className="mt-0.5 truncate text-[10px] text-zinc-500">
                {jobDetail?.plan?.title ?? "Rendered sequence output"}
              </p>
            </div>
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
                    <span>{jobDetail.status === "QUEUED" ? "Waiting for worker" : "Preparing video edit"}</span>
                    <span>{jobDetail.progress}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${jobDetail.progress}%` }} />
                  </div>
                  {jobDetail.status === "QUEUED" && (
                    <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/[.06] px-3 py-2 text-[11px] leading-5 text-amber-100/80">
                      This app queues edits but does not run the background worker. Start <code className="rounded bg-black/30 px-1 py-0.5 text-amber-100">pnpm video:worker</code> locally, or deploy the worker container as a separate always-on service with the appâ€™s database, R2, and Gemini environment variables. The worker is not started by Vercel.
                    </p>
                  )}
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

              {jobDetail.previewUrl ? (
                <div className="space-y-1">
                  {jobDetail.previousPreviewUrl ? (
                    <div className="grid gap-2 md:grid-cols-2">
                      <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wide text-zinc-500">Previous version</p>
                        <video key={jobDetail.previousPreviewUrl} controls preload="metadata" src={jobDetail.previousPreviewUrl} className="aspect-video w-full rounded-sm border border-zinc-800 bg-black" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] uppercase tracking-wide text-amber-300">Current revision</p>
                        <video ref={programVideoRef} key={jobDetail.previewUrl} controls preload="metadata" src={jobDetail.previewUrl} className="aspect-video w-full rounded-sm border border-amber-900 bg-black" />
                      </div>
                    </div>
                  ) : (
                    <video
                      ref={programVideoRef}
                      key={jobDetail.previewUrl}
                      controls
                      preload="metadata"
                      src={jobDetail.previewUrl}
                      style={{ filter: buildLivePreviewCssFilter(editedPlan, 0) }}
                      onTimeUpdate={(event) => {
                        event.currentTarget.style.filter = buildLivePreviewCssFilter(editedPlan, event.currentTarget.currentTime);
                      }}
                      className="aspect-video w-full rounded-sm border border-black bg-black"
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[10px] text-zinc-500">
                    <span>PROGRAM Â· {jobDetail.plan?.frameRate ?? 30} FPS</span>
                    <div className="flex flex-wrap items-center gap-1">
                      <div className="flex flex-wrap gap-1" role="group" aria-label="Shuttle transport">
                        <button
                          type="button"
                          onClick={() => startShuttle(shuttleRate < 0 ? Math.max(-8, shuttleRate * 2) : -1)}
                          title="Play backward (J). Press again for 2x and 4x."
                          aria-label="Shuttle backward"
                          aria-pressed={shuttleRate < 0}
                          className="rounded-sm border border-zinc-700 px-2 py-1 hover:bg-zinc-800 aria-pressed:border-amber-500 aria-pressed:text-amber-300"
                        >
                          J
                        </button>
                        <button
                          type="button"
                          onClick={stopShuttle}
                          title="Pause (K or Space)"
                          aria-label="Pause transport"
                          className="rounded-sm border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
                        >
                          K
                        </button>
                        <button
                          type="button"
                          onClick={() => startShuttle(shuttleRate > 0 ? Math.min(8, shuttleRate * 2) : 1)}
                          title="Play forward (L). Press again for 2x and 4x."
                          aria-label="Shuttle forward"
                          aria-pressed={shuttleRate > 0}
                          className="rounded-sm border border-zinc-700 px-2 py-1 hover:bg-zinc-800 aria-pressed:border-amber-500 aria-pressed:text-amber-300"
                        >
                          L
                        </button>
                      </div>
                      {shuttleRate !== 0 && (
                        <span className="rounded-sm bg-zinc-800 px-1.5 py-0.5 text-[9px] text-amber-300">
                          {shuttleRate > 0 ? `${shuttleRate}x` : `-${Math.abs(shuttleRate)}x`}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => stepProgramFrames(-1)}
                        className="rounded-sm border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
                        aria-label="Step program video back one frame"
                      >
                        -1 frame
                      </button>
                      <button
                        type="button"
                        onClick={() => stepProgramFrames(1)}
                        className="rounded-sm border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
                        aria-label="Step program video forward one frame"
                      >
                        +1 frame
                      </button>
                    </div>
                    <div className="grid w-full gap-2 sm:grid-cols-2">
                      <LoudnessMeter mediaRef={programVideoRef} />
                      <VideoScopes mediaRef={programVideoRef} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex aspect-video items-center justify-center border border-black bg-black text-center">
                  <div>
                    <Film className="mx-auto mb-2 h-6 w-6 text-zinc-700" />
                    <p className="text-xs text-zinc-500">
                      {jobDetail.status === "QUEUED" || jobDetail.status === "PROCESSING"
                        ? "Rendering preview"
                        : "Program output appears here"}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-zinc-700">
                      {jobDetail.progress > 0 ? `${jobDetail.progress}%` : "00:00:00"}
                    </p>
                  </div>
                </div>
              )}

            </div>
          ) : (
            <div className="ve-idle-monitor relative overflow-hidden rounded-xl border border-white/10 bg-black">
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 p-6 text-center">
                <span className="ve-idle-glow flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/10 text-amber-300 shadow-inner shadow-amber-950/40">
                  <Clapperboard className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-medium text-zinc-100">Program monitor ready</p>
                  <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">
                    Queue an edit or open a recent project and your rendered sequence will appear here, with transport, scopes and loudness metering.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 bg-zinc-950/80 px-3 py-2 font-mono text-[10px] text-zinc-500">
                <span>PROGRAM Â· IDLE</span>
                <span>00:00:00:00</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {studioMode === "editor" && !jobDetail && (
        <div id="studio-settings-inline" className="scroll-mt-24">
          <StudioSettingsHub
            workspace={workspace}
            stylePreset={stylePreset}
            onStylePresetChange={setStylePreset}
            cameraProfileId={cameraProfileId}
            onCameraProfileChange={setCameraProfileId}
            loudnessPreset={loudnessPreset}
            onLoudnessPresetChange={setLoudnessPreset}
            onRefresh={loadWorkspace}
            hasActiveJob={false}
          />
        </div>
      )}

      {studioMode === "editor" && jobDetail && (
        <section
          aria-label="Edit workspace"
          className="ve-panel w-full min-w-0 space-y-4 rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/20"
        >
          <div className="space-y-4">
              {jobDetail.qualityReport && (
                <section className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-medium text-white">Automatic render checks</h3>
                    <span className={`rounded-full px-2 py-1 text-[10px] uppercase tracking-wider ${jobDetail.qualityReport.overall === "PASS" ? "bg-emerald-950 text-emerald-300" : "bg-amber-950 text-amber-300"}`}>
                      {jobDetail.qualityReport.overall === "PASS" ? "Passed" : "Review flags"}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500">Technical checks only; watch the preview for pacing, framing, and creative quality.</p>
                  {jobDetail.qualityReport.colorPipeline && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-zinc-800 bg-zinc-950/60 p-2.5 text-[11px] text-zinc-300">
                      <span><span className="text-zinc-500">Source space:</span> {jobDetail.qualityReport.colorPipeline.sourceSpaces.join(", ")}</span>
                      <span><span className="text-zinc-500">Output space:</span> {jobDetail.qualityReport.colorPipeline.outputSpace}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] ${jobDetail.qualityReport.colorPipeline.toneMapped ? "bg-amber-950 text-amber-300" : "bg-zinc-800 text-zinc-300"}`}>
                        {jobDetail.qualityReport.colorPipeline.label}
                      </span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] ${jobDetail.plan?.renderSource === "proxy" ? "bg-sky-950 text-sky-300" : "bg-zinc-800 text-zinc-300"}`}>
                        Render source: {jobDetail.plan?.renderSource === "proxy" ? "Proxy (preview)" : "Original"}
                      </span>
                      {(jobDetail.plan as { exportPresetId?: string } | null | undefined)?.exportPresetId && (
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                          Preset: {(jobDetail.plan as { exportPresetId?: string }).exportPresetId}
                        </span>
                      )}
                    </div>
                  )}
                  {jobDetail.qualityReport.scopes && <RenderedScopes scopes={jobDetail.qualityReport.scopes} />}
                  <div className="grid gap-2 sm:grid-cols-2">
                    {jobDetail.qualityReport.checks.map((check) => (
                      <div key={check.label} className="rounded border border-zinc-800 bg-zinc-950/60 p-2.5">
                        <div className="flex items-center gap-2 text-xs text-zinc-200">
                          <span className={check.status === "PASS" ? "text-emerald-400" : "text-amber-400"}>{check.status === "PASS" ? "âœ“" : "!"}</span>
                          {check.label}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{check.detail}</p>
                      </div>
                    ))}
                  </div>
                  {jobDetail.qualityReport.reviewNotice && (
                    <p className="rounded border border-amber-900/70 bg-amber-950/30 p-2.5 text-xs text-amber-200">{jobDetail.qualityReport.reviewNotice}</p>
                  )}
                  {jobDetail.qualityReport.editorialReview && (
                    <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/60 p-3">
                      <h4 className="text-xs font-medium text-zinc-200">AI editorial notes Â· advisory</h4>
                      <p className="text-xs text-zinc-400">{jobDetail.qualityReport.editorialReview.summary}</p>
                      {jobDetail.qualityReport.editorialReview.issues.length > 0 ? (
                        <div className="space-y-1.5">
                          {jobDetail.qualityReport.editorialReview.issues.map((issue, index) => (
                            <p key={`${issue.category}-${index}`} className={`text-xs ${issue.severity === "CHECK" ? "text-amber-200" : "text-zinc-400"}`}>
                              {issue.startSeconds !== undefined ? `${formatTime(issue.startSeconds)}${issue.endSeconds !== undefined ? `â€“${formatTime(issue.endSeconds)}` : ""} Â· ` : ""}
                              {issue.severity === "CHECK" ? "Check" : "Note"} Â· {issue.category.toLowerCase()} Â· {issue.description}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-emerald-300">No specific issues flagged. Please still review the video yourself.</p>
                      )}
                    </div>
                  )}
                </section>
              )}

              {(() => {
                const runReport = jobDetail.runReport as { warnings?: unknown; renderSource?: unknown; proxyFallback?: unknown; presetId?: unknown } | null;
                const warnings = Array.isArray(runReport?.warnings) ? runReport!.warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0) : [];
                const failure = (jobDetail.runReport as { failure?: { message?: string; at?: string } } | null)?.failure;
                if (warnings.length === 0 && !failure) return null;
                return (
                  <section className="space-y-2 rounded-lg border border-amber-900/40 bg-amber-950/10 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-medium text-amber-100">Render warnings & status</h3>
                      <span className="rounded-full bg-amber-950/70 px-2 py-1 text-[10px] uppercase tracking-wider text-amber-300">{warnings.length} warning{warnings.length === 1 ? "" : "s"}</span>
                    </div>
                    {failure?.message && (
                      <p className="rounded border border-red-900/60 bg-red-950/30 p-2.5 text-xs text-red-200">
                        Last render failure: {failure.message}
                      </p>
                    )}
                    {warnings.length > 0 && (
                      <ul className="space-y-1.5">
                        {warnings.map((warning, index) => (
                          <li key={`${index}-${warning.slice(0, 24)}`} className="rounded border border-amber-900/40 bg-zinc-950/40 px-2.5 py-2 text-xs text-amber-200">
                            {warning}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[11px] text-zinc-500">Warnings are non-blocking signals (proxy fallback, HDR tone-map, missing assets, preset adjustments). Verify the output before delivery.</p>
                  </section>
                );
              })()}

              {(() => {
                const plan = jobDetail.plan as any;
                const presetId = typeof plan?.exportPresetId === "string" ? plan.exportPresetId : null;
                const preset = presetId ? getExportPreset(presetId) : null;
                const preflight = preset ? validateExportPresetForPlan({
                  presetId: preset.id,
                  aspectRatio: plan?.aspectRatio ?? "16:9",
                  codec: plan?.codec ?? "h264",
                  captionDelivery: plan?.captionDelivery ?? preset.captionMode,
                  posterFrame: plan?.posterFrame ?? true,
                  exportDurationSeconds: 60,
                  sourceSizes: [],
                }) : null;
                if (!preset && !deliveryQc.data && !deliveryQc.error && !deliveryQc.loading) return null;
                return (
                  <section className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-medium text-white">Export QC / preflight</h3>
                      {preset ? <span className="rounded-full bg-zinc-800 px-2 py-1 text-[10px] text-zinc-300">{preset.label}</span> : null}
                    </div>
                    {preflight && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2 text-[11px]">
                          <span className={`rounded px-2 py-1 ${preflight.errors.length ? "bg-red-950 text-red-300" : "bg-emerald-950 text-emerald-300"}`}>{preflight.errors.length ? `${preflight.errors.length} blocking issue(s)` : "Preflight passed"}</span>
                          <span className="rounded bg-zinc-800 px-2 py-1 text-zinc-300">{preflight.warnings.length} warning(s)</span>
                        </div>
                        {preflight.errors.map((err) => <p key={err} className="rounded border border-red-900/60 bg-red-950/20 px-2.5 py-2 text-xs text-red-200">{err}</p>)}
                        {preflight.warnings.map((warn) => <p key={warn} className="rounded border border-amber-900/50 bg-amber-950/20 px-2.5 py-2 text-xs text-amber-200">{warn}</p>)}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <button type="button" disabled={deliveryQc.loading} onClick={async () => {
                        if (!activeJobId) return;
                        setDeliveryQc({ loading: true, data: null, error: null });
                        const res = await getVideoDeliveryPackageAction(activeJobId).catch((e) => ({ success: false as const, error: e instanceof Error ? e.message : "Failed to load delivery QC." }));
                        if ((res as any).success) setDeliveryQc({ loading: false, data: (res as any).deliveryPackage ?? null, error: null });
                        else setDeliveryQc({ loading: false, data: null, error: (res as any).error ?? "Failed to load delivery QC." });
                      }} className="rounded border border-zinc-700 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-50">{deliveryQc.loading ? "Loading..." : "Load delivery QC"}</button>
                      {deliveryQc.error && <span className="text-[11px] text-red-300">{deliveryQc.error}</span>}
                    </div>
                    {deliveryQc.data && (
                      <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/50 p-3 text-xs">
                        <div className="flex flex-wrap gap-2">
                          <span className={`rounded px-2 py-1 ${deliveryQc.data.status === "READY" ? "bg-emerald-950 text-emerald-300" : "bg-amber-950 text-amber-300"}`}>{deliveryQc.data.status}</span>
                          <span className="rounded bg-zinc-800 px-2 py-1 text-zinc-300">Preset: {deliveryQc.data.presetId}</span>
                        </div>
                        {deliveryQc.data.reason && <p className="text-zinc-300">{deliveryQc.data.reason}</p>}
                        {deliveryQc.data.qc?.checks && Array.isArray(deliveryQc.data.qc.checks) && (
                          <div className="space-y-1">
                            {deliveryQc.data.qc.checks.map((check: any, i: number) => (
                              <div key={i} className="flex items-start gap-2 text-[11px]">
                                <span className={check.status === "PASS" ? "text-emerald-400" : check.status === "WARN" ? "text-amber-400" : "text-red-400"}>{check.status ?? "?"}</span>
                                <span className="text-zinc-200">{check.label ?? "Check"}</span>
                                {check.detail && <span className="text-zinc-500">- {check.detail}</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })()}

              {jobDetail.visualAnalysis && (
                <section className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <h3 className="font-medium text-white">AI footage and audio analysis</h3>
                  <p className="text-sm text-zinc-300">{jobDetail.visualAnalysis.summary}</p>
                  <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/50 p-3">
                    <label className="block text-xs font-medium text-zinc-300" htmlFor="video-selects-search">Search analyzed footage</label>
                    <div className="flex gap-2">
                      <input id="video-selects-search" value={sourceSearch} onChange={(event) => setSourceSearch(event.target.value)} placeholder="Try: people, detail, movement, wedding..." className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600" />
                      <select value={sourceSearchKind} onChange={(e) => setSourceSearchKind(e.target.value as any)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-2 text-[11px] text-white">
                        <option value="ALL">All</option><option value="VISUAL">Visual</option><option value="AUDIO">Audio</option><option value="TRANSCRIPT">Transcript</option>
                      </select>
                      <button type="button" disabled={sourceSearchBusy || sourceSearch.trim().length < 2 || !activeJobId} onClick={async () => {
                        if (!activeJobId || sourceSearch.trim().length < 2) return;
                        setSourceSearchBusy(true);
                        const res = await searchVideoEditorSourcesAction({ jobId: activeJobId, query: sourceSearch.trim(), ...(sourceSearchKind !== "ALL" ? { kind: sourceSearchKind } : {}) }).catch((err) => ({ success: false as const, error: err instanceof Error ? err.message : "Search failed." }));
                        if ((res as any).success) setSourceSearchRemote((res as any).hits ?? []); setSourceSearchBusy(false);
                      }} className="rounded border border-zinc-700 px-2 py-2 text-[11px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-50">{sourceSearchBusy ? "..." : "Search"}</button>
                    </div>
                    {sourceSearch.trim() && (((sourceSearchRemote.length ? sourceSearchRemote : analysisSearchHits.map((hit) => ({ kind: "VISUAL" as const, clipNumber: hit.clipNumber, startSeconds: hit.startSeconds, text: hit.description, speaker: undefined as string | undefined }))).length) ? (
                      <div className="space-y-1">
                        {(sourceSearchRemote.length ? sourceSearchRemote : analysisSearchHits.map((hit) => ({ kind: "VISUAL" as const, clipNumber: hit.clipNumber, startSeconds: hit.startSeconds, text: hit.description, speaker: undefined as string | undefined }))).map((hit, index) => (
                          <button key={`${hit.kind}-${hit.clipNumber}-${hit.startSeconds}-${index}`} type="button" onClick={() => {
                            const sourceId = jobDetail.sourceAssetIds?.[hit.clipNumber - 1];
                            if (jobDetail.galleryId) setSelectedGalleryId(jobDetail.galleryId);
                            if (sourceId) setActiveSourceAssetId(sourceId);
                            setSourceSeekTarget(hit.startSeconds);
                          }} className="flex w-full items-start justify-between gap-3 rounded px-2 py-1.5 text-left text-[11px] hover:bg-zinc-800">
                            <span className="text-zinc-200"><span className="mr-1 rounded bg-zinc-800 px-1 py-0.5 text-[9px] uppercase text-zinc-400">{hit.kind}</span>Clip {hit.clipNumber}{hit.speaker ? ` ? ${hit.speaker}` : ""} ? {hit.text}</span>
                            <span className="shrink-0 font-mono text-sky-300">{formatTime(hit.startSeconds)}</span>
                          </button>
                        ))}
                      </div>
                    ) : <p className="text-[11px] text-zinc-500">No analyzed moments matched this search.</p>)}
                  </div>
                  {analysisCoverage && (
                    <div className="space-y-1.5 rounded border border-zinc-800 bg-zinc-950/50 p-3">
                      <p className="text-xs font-medium text-zinc-300">Coverage check Â· {analysisCoverage.shotCount} shots, {analysisCoverage.highlightCount} highlights</p>
                      <div className="flex flex-wrap gap-1.5">
                        {analysisCoverage.categories.map((category) => <span key={category.label} className={`rounded px-2 py-1 text-[10px] ${category.present ? "bg-emerald-950 text-emerald-300" : "bg-amber-950/70 text-amber-200"}`}>{category.present ? "âœ“" : "!"} {category.label}</span>)}
                        <span className="rounded bg-zinc-800 px-2 py-1 text-[10px] text-zinc-300">{analysisCoverage.movementVariety} camera moves</span>
                      </div>
                      {analysisCoverage.warnings.map((warning) => <p key={warning} className="text-[10px] text-amber-200">{warning}</p>)}
                    </div>
                  )}
                  {jobDetail.visualAnalysis.audioSummary && (
                    <p className="rounded border border-zinc-800 bg-zinc-950/60 p-2.5 text-xs text-zinc-400">Sound: {jobDetail.visualAnalysis.audioSummary}</p>
                  )}
                  <div className="space-y-3">
                    {jobDetail.visualAnalysis.clips.map((clip) => (
                      <div key={clip.clipNumber} className="space-y-1.5">
                        <p className="text-sm text-zinc-200">Clip {clip.clipNumber}: {clip.summary}</p>
                        {(clip.shots ?? []).map((shot, index) => (
                          <p key={`shot-${shot.startSeconds}-${index}`} className="pl-3 text-xs text-emerald-200/90">
                            {formatTime(shot.startSeconds)}â€“{formatTime(shot.endSeconds)} Â· {shot.shotType} Â· {shot.subjectDescription} Â· {shot.cameraMovement} ({Math.round(shot.confidence * 100)}% confidence)
                          </p>
                        ))}
                        {clip.highlights.map((highlight, index) => (
                          <p key={`${highlight.startSeconds}-${index}`} className="pl-3 text-xs text-zinc-400">
                            {formatTime(highlight.startSeconds)}â€“{formatTime(highlight.endSeconds)} Â· {highlight.description}
                          </p>
                        ))}
                        {(clip.dialogue ?? []).map((cue, index) => (
                          <p key={`dialogue-${cue.startSeconds}-${index}`} className="pl-3 text-xs text-sky-200">
                            {formatTime(cue.startSeconds)}â€“{formatTime(cue.endSeconds)} Â· {cue.speaker ? `${cue.speaker}: ` : ""}{cue.text}
                          </p>
                        ))}
                        {(clip.audioHighlights ?? []).map((cue, index) => (
                          <p key={`audio-${cue.startSeconds}-${index}`} className="pl-3 text-xs text-violet-300">
                            {formatTime(cue.startSeconds)}â€“{formatTime(cue.endSeconds)} Â· {cue.kind.toLowerCase()} Â· {cue.description}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {jobDetail.transcript && (
                <section className="space-y-2 rounded-lg border border-violet-900/60 bg-violet-950/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><input value={transcriptSearch} onChange={(event) => setTranscriptSearch(event.target.value)} placeholder="Search transcriptâ€¦" aria-label="Search transcript" className="rounded border border-violet-800/60 bg-black/30 px-2 py-1.5 text-xs text-white placeholder:text-zinc-600" /></div>
                  <h3 className="font-medium text-violet-100">Local Whisper transcript Â· {jobDetail.transcript.model}</h3>
                  <p className="text-xs text-violet-200/80">
                    {jobDetail.transcript.clips.map((clip) =>
                      `Clip ${clip.clipNumber}: ${clip.words.length.toLocaleString()} words Â· ${clip.language}`
                    ).join("  Â·  ")}
                  </p>
                  {(() => { const suggestions = findTranscriptReviewSuggestions(jobDetail.transcript); const fillers = suggestions.filter((item) => item.kind === "FILLER").length; const silences = suggestions.filter((item) => item.kind === "SILENCE").length; return <div className="rounded border border-violet-900/40 bg-black/20 p-2 text-[10px] text-zinc-400"><span className="text-violet-200">Review suggestions:</span> {fillers} filler word{fillers === 1 ? "" : "s"} Â· {silences} long silence gap{silences === 1 ? "" : "s"}. These are advisory only; adjust the timeline manually before rendering.{suggestions.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{suggestions.slice(0, 12).map((suggestion, index) => <span key={`${suggestion.clipNumber}-${suggestion.startSeconds}-${index}`} className={`rounded px-1.5 py-1 ${suggestion.kind === "FILLER" ? "bg-amber-950/50 text-amber-200" : "bg-sky-950/50 text-sky-200"}`}>C{suggestion.clipNumber} Â· {suggestion.kind.toLowerCase()} Â· {suggestion.text}</span>)}</div>}</div>; })()}
                  <div className="space-y-2">
                    {jobDetail.transcript.clips.map((clip) => (
                      <details key={clip.clipNumber} className="rounded border border-violet-900/40 bg-black/20 p-2">
                        <summary className="cursor-pointer text-xs text-zinc-300">Review word timings Â· Clip {clip.clipNumber}</summary>
                        <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1">
                          {clip.words.filter((word) => !transcriptSearch.trim() || word.text.toLowerCase().includes(transcriptSearch.trim().toLowerCase())).slice(0, 400).map((word, index) => (
                            <span
                              key={`${word.startSeconds}-${index}`}
                              title={`${formatTime(word.startSeconds)}â€“${formatTime(word.endSeconds)}${word.confidence === undefined ? "" : ` Â· confidence ${Math.round(word.confidence * 100)}%`}`}
                              className="text-[11px] text-violet-100"
                            >
                              <span className="mr-1 font-mono text-[9px] text-zinc-500">{formatTime(word.startSeconds)}</span>{word.text}
                            </span>
                          ))}
                        </div>
                        {clip.words.length > 400 && (
                          <p className="mt-2 text-[10px] text-zinc-500">Showing the first 400 of {clip.words.length.toLocaleString()} words. Caption generation uses the full transcript.</p>
                        )}
                      </details>
                    ))}
                  </div>
                </section>
              )}

              {jobDetail.plan && (
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                  <div>
                    <h3 className="font-medium text-white">{jobDetail.plan.title}</h3>
                    {jobDetail.plan.summary && (
                      <p className="mt-1 text-sm text-zinc-300">{jobDetail.plan.summary}</p>
                    )}
                    <p className="mt-1 text-xs capitalize text-zinc-400">
                      {jobDetail.plan.quality} Â· {jobDetail.plan.aspectRatio} Â· {jobDetail.plan.framing} framing Â· {jobDetail.plan.style} grade Â· {jobDetail.plan.transition} transition Â· {jobDetail.plan.audio} audio
                    </p>
                    {jobDetail.plan.cameraProfileId && (
                      <p className="mt-1 text-[10px] text-sky-200/80">
                        Camera profile used: {findAvailableCameraProfile(jobDetail.plan.cameraProfileId)?.name ?? jobDetail.plan.cameraProfileId}
                      </p>
                    )}
                  </div>
                  {jobDetail.status === "AWAITING_PLAN_REVIEW" && editedPlan && jobDetail.sourceDurations ? (
                    <div className="space-y-3">
                      <p className="text-xs text-zinc-400">
                        Adjust the cut, playback speed, transitions, soundtrack, and timed text before rendering. Export limit: 60 minutes.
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
                          {planSaveStatus === "saving" ? "Savingâ€¦" :
                            planSaveStatus === "saved" ? "Draft saved" :
                              planSaveStatus === "error" ? "Save failed" : "Unsaved changes"}
                        </span>
                        <span className="hidden text-[10px] text-zinc-600 sm:inline" title="Live preview filters">
                          {buildLivePreviewFilters(editedPlan).join(" Â· ") || "no filters"}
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-zinc-500">Versions:</span>
                        <button
                          type="button"
                          onClick={() => handleCreateVersion(checkpointName || `Version ${planVersions.length + 1}`)}
                          disabled={!editedPlan}
                          className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                        >
                          Save version
                        </button>
                        {planVersions.map((version) => (
                          <button
                            key={version.id}
                            type="button"
                            onClick={() => handleRestoreVersion(version)}
                            className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                          >
                            {version.name}
                          </button>
                        ))}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-3 rounded border border-amber-900/60 bg-amber-950/10 p-3 sm:col-span-2">
                          <div>
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-200">Staff production presets</h4>
                            <p className="mt-1 text-[10px] text-zinc-500">Save a reusable customer-package profile. Presets apply to the internal draft only; customers never receive studio access.</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {workspace?.presets.map((preset) => (
                              <div key={preset.id} className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1">
                                <button type="button" onClick={() => applyProductionPreset(preset)} className="text-xs text-zinc-200 hover:text-amber-200">{preset.name}{preset.scope === "studio" ? " Â· shared" : ""}</button>
                                <button type="button" onClick={() => void deleteProductionPreset(preset.id)} aria-label={`Delete ${preset.name}`} className="text-zinc-600 hover:text-red-300"><Trash2 className="h-3 w-3" /></button>
                              </div>
                            ))}
                            {!workspace?.presets.length && <span className="text-[10px] text-zinc-600">No saved presets yet.</span>}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input value={presetName} onChange={(event) => setPresetName(event.target.value)} maxLength={60} placeholder="Preset name, e.g. Wedding social package" className="min-w-56 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white placeholder:text-zinc-600" />
                            <select value={presetScope} onChange={(event) => setPresetScope(event.target.value === "studio" ? "studio" : "private")} aria-label="Preset visibility" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white">
                              <option value="private">Private to me</option>
                              <option value="studio">Shared with studio</option>
                            </select>
                            <button type="button" onClick={() => void saveProductionPreset()} disabled={isSavingPreset || !presetName.trim()} className="rounded border border-amber-700 px-2.5 py-1.5 text-xs text-amber-200 disabled:opacity-40">{isSavingPreset ? "Savingâ€¦" : "Save current profile"}</button>
                          </div>
                          {presetNotice && <p role="status" className="text-[10px] text-sky-200">{presetNotice}</p>}
                        </div>
                        {editedPlan && (
                          <BrandKitPanel
                            brandKits={workspace?.brandKits ?? []}
                            durationSeconds={getVideoEditDuration(editedPlan as never)}
                            onRefresh={() => loadWorkspace()}
                            onApply={(snapshot, insertLowerThirdAtSeconds) => updatePlanDraft((current) => {
                              if (!current) return current;
                              const withDuration = { ...current, duration: getVideoEditDuration(current as never) };
                              return applyBrandKitToPlan(withDuration, snapshot, { addLowerThirdAtSeconds: insertLowerThirdAtSeconds }) as unknown as EditPlan;
                            })}
                          />
                        )}
                        <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/50 p-3 sm:col-span-2">
                          <label className="block space-y-1 text-xs text-zinc-400">
                            <span>Production treatment preset</span>
                            <select value={stylePreset} onChange={(event) => {
                              const selected = VIDEO_STYLE_PRESETS.find((preset) => preset.id === event.target.value);
                              if (selected) setStylePreset(selected.id);
                            }} className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-white">
                              {VIDEO_STYLE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label} â€” {preset.description}</option>)}
                            </select>
                          </label>
                          <button type="button" onClick={() => updatePlanDraft((current) => current ? applyVideoStylePreset(current, stylePreset) : current)} className="rounded border border-violet-700 px-2.5 py-1.5 text-xs text-violet-200 hover:bg-violet-950/50">Apply treatment to draft</button>
                          <p className="text-[10px] text-zinc-500">Applies a consistent color look, transition, caption treatment, aspect ratio, and loudness target. All settings remain editable.</p>
                        </div>
                        <div className="space-y-2 rounded border border-sky-900/60 bg-sky-950/10 p-3 sm:col-span-2">
                          <label className="block space-y-1 text-xs text-sky-200">
                            <span>Camera profile</span>
                            <select
                              value={cameraProfileId}
                              onChange={(event) => setCameraProfileId(event.target.value)}
                              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-white"
                            >
                              {availableCameraProfiles.map((profile) => (
                                <option key={profile.id} value={profile.id}>
                                  {profile.name} â€” {profile.identity.logMode} Â· {profile.identity.bitDepth}-bit{profile.isBuiltIn ? "" : " Â· Studio"}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updatePlanDraft((current) => current ? applyCameraProfileToPlan(current, cameraProfileId, { storedProfiles: storedCameraProfiles }) : current)}
                              className="rounded border border-sky-700 px-2.5 py-1.5 text-xs text-sky-100 hover:bg-sky-950/50"
                            >
                              Apply camera profile to draft
                            </button>
                            <button
                              type="button"
                              disabled={!editedPlan.cameraProfileId}
                              onClick={() => updatePlanDraft((current) => current ? {
                                ...current,
                                cameraProfileId: undefined,
                                cameraProfileSnapshots: undefined,
                                segments: current.segments.map((segment) => ({ ...segment, cameraProfileId: undefined })),
                              } : current)}
                              className="rounded border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 disabled:opacity-40"
                            >
                              Clear profile link
                            </button>
                            <span className="text-[10px] text-sky-200/80">
                              {editedPlan.cameraProfileId
                                ? `Active: ${availableCameraProfiles.find((profile) => profile.id === editedPlan.cameraProfileId)?.name ?? editedPlan.cameraProfileId}`
                                : "No camera profile applied"}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-500">
                            Sets log conversion, color, noise reduction, sharpening, camera-mic audio cleanup and output settings. A profile corrects color and noise; it cannot add detail that the source video does not have, or fix focus misses, heavy blur or clipped highlights.
                          </p>
                          <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950/60 p-2.5">
                            <h4 className="text-[11px] font-medium text-zinc-200">Match cameras</h4>
                            <p className="text-[10px] text-zinc-500">Match the colour of other clips to one reference clip. The solved values are written to each target clip&apos;s grade.</p>
                            {(() => {
                              const clipCount = Math.min(5, Math.max(1, jobDetail?.sourceAssetIds?.length ?? 0));
                              const clips = Array.from({ length: clipCount }, (_, index) => index + 1);
                              return (
                                <div className="flex flex-wrap items-end gap-2">
                                  <label className="space-y-1 text-[10px] text-zinc-400">
                                    <span>Reference</span>
                                    <select value={matchReferenceClip} onChange={(event) => setMatchReferenceClip(Number(event.target.value))} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white">
                                      {clips.map((clip) => <option key={clip} value={clip}>Clip {clip}</option>)}
                                    </select>
                                  </label>
                                  <div className="space-y-1 text-[10px] text-zinc-400">
                                    <span>Targets</span>
                                    <div className="flex flex-wrap gap-1">
                                      {clips.filter((clip) => clip !== matchReferenceClip).map((clip) => (
                                        <button key={clip} type="button" onClick={() => setMatchTargetClips((current) => current.includes(clip) ? current.filter((item) => item !== clip) : [...current, clip])} className={`rounded px-2 py-1 text-[10px] ${matchTargetClips.includes(clip) ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-400"}`}>
                                          Clip {clip}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  <label className="space-y-1 text-[10px] text-zinc-400">
                                    <span>Strength {Math.round(matchStrength * 100)}%</span>
                                    <input type="range" min={0} max={1} step={0.1} value={matchStrength} onChange={(event) => setMatchStrength(Number(event.target.value))} className="w-28 accent-sky-500" />
                                  </label>
                                  <button
                                    type="button"
                                    disabled={matchBusy || !jobDetail?.id || matchTargetClips.length === 0}
                                    onClick={() => {
                                      if (!jobDetail?.id) return;
                                      const targets = matchTargetClips.filter((clip) => clip !== matchReferenceClip);
                                      if (targets.length === 0) return;
                                      setMatchBusy(true);
                                      setMatchNotice(null);
                                      void matchVideoEditorCamerasAction({ jobId: jobDetail.id, referenceClipNumber: matchReferenceClip, targetClipNumbers: targets, strength: matchStrength })
                                        .then((result) => {
                                          if (!result.success) { setMatchNotice(result.error); return; }
                                          updatePlanDraft(() => result.plan as unknown as EditPlan);
                                          setJobDetail((current) => current ? { ...current, matchReport: result.report } : current);
                                          setMatchNotice(result.targets.some((target) => target.warnings.length) ? result.targets.map((target) => `Clip ${target.clipNumber}: ${target.warnings.join(" ")}`).join(" ") : "Colour match applied.");
                                        })
                                        .catch(() => setMatchNotice("Colour match failed."))
                                        .finally(() => setMatchBusy(false));
                                    }}
                                    className="rounded border border-sky-700 px-2.5 py-1.5 text-xs text-sky-100 hover:bg-sky-950/50 disabled:opacity-40"
                                  >
                                    {matchBusy ? "Matchingâ€¦" : "Match cameras"}
                                  </button>
                                </div>
                              );
                            })()}
                            {matchNotice ? <p role="status" className="text-[10px] text-sky-200">{matchNotice}</p> : null}
                            {(() => {
                              const report = jobDetail?.matchReport as { referenceClipNumber?: number; strength?: number; createdAt?: string; results?: Array<{ clipNumber: number; confidence: number; warnings: string[]; deltas?: Record<string, number> | null; applied?: boolean }> } | null;
                              if (!report?.results?.length) return null;
                              return (
                                <div className="space-y-1 rounded border border-zinc-800 bg-zinc-950/40 p-2 text-[10px] text-zinc-400">
                                  <p className="uppercase tracking-wide text-zinc-500">
                                    Saved match report â€” reference clip {report.referenceClipNumber}, strength {report.strength?.toFixed(2)}{report.createdAt ? `, ${new Date(report.createdAt).toLocaleString()}` : ""}
                                  </p>
                                  {report.results.map((item) => (
                                    <div key={item.clipNumber} className="border-t border-zinc-800 pt-1">
                                      <p className="text-zinc-300">Clip {item.clipNumber} â€” {item.applied === false ? "not applied" : "applied"}, confidence {(item.confidence * 100).toFixed(0)}%</p>
                                      {item.deltas && (
                                        <p className="font-mono">
                                          exp {Number(item.deltas.exposure ?? 0).toFixed(3)}, temp {Number(item.deltas.temperature ?? 0).toFixed(2)}, tint {Number(item.deltas.tint ?? 0).toFixed(2)}, contrast {Number(item.deltas.contrast ?? 1).toFixed(3)}, saturation {Number(item.deltas.saturation ?? 1).toFixed(3)}
                                        </p>
                                      )}
                                      {item.warnings?.length > 0 && <p className="text-amber-400">{item.warnings.join(" ")}</p>}
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                          <CameraProfileManager
                            allProfiles={availableCameraProfiles}
                            storedProfiles={storedCameraProfiles}
                            selectedProfileId={cameraProfileId}
                            storageAvailable={workspace?.cameraProfileStorageAvailable ?? false}
                            onSelectProfile={setCameraProfileId}
                            onProfilesChanged={loadWorkspace}
                            onProfileDeleted={(profileId) => updatePlanDraft((current) => current ? {
                              ...current,
                              cameraProfileId: current.cameraProfileId === profileId ? undefined : current.cameraProfileId,
                              cameraProfileSnapshots: current.cameraProfileSnapshots?.filter((snapshot) => snapshot.id !== profileId),
                              segments: current.segments.map((segment) => segment.cameraProfileId === profileId ? { ...segment, cameraProfileId: undefined } : segment),
                            } : current)}
                          />
                        </div>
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
                          <span>Timeline frame rate</span>
                          <select
                            value={editedPlan.frameRate}
                            onChange={(event) => {
                              const frameRate = Number(event.target.value);
                              if (frameRate === 23.976 || frameRate === 24 || frameRate === 25 || frameRate === 29.97 ||
                                frameRate === 30 || frameRate === 50 || frameRate === 59.94 || frameRate === 60) {
                                updatePlanDraft((current) => current ? {
                                  ...current,
                                  frameRate,
                                  transitionDurationSeconds: snapTransitionToFrame(
                                    current.transitionDurationSeconds,
                                    frameRate
                                  ),
                                  segments: current.segments.map((segment) => ({
                                    ...segment,
                                    startSeconds: snapSecondsToFrame(segment.startSeconds, frameRate),
                                    endSeconds: Math.min(
                                      snapSecondsToFrame(segment.endSeconds, frameRate),
                                      Math.floor(
                                        (jobDetail.sourceDurations?.[segment.clipNumber - 1] ?? segment.endSeconds) *
                                        getFramesPerSecond(frameRate) + 1e-6
                                      ) / getFramesPerSecond(frameRate)
                                    ),
                                  })),
                                  overlays: current.overlays.map((overlay) => ({
                                    ...overlay,
                                    startSeconds: snapSecondsToFrame(overlay.startSeconds, frameRate),
                                    endSeconds: snapSecondsToFrame(overlay.endSeconds, frameRate),
                                  })),
                                } : current);
                              }
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            <option value={23.976}>23.976 fps â€” film</option>
                            <option value={24}>24 fps â€” film</option>
                            <option value={25}>25 fps â€” PAL</option>
                            <option value={29.97}>29.97 fps â€” broadcast</option>
                            <option value={30}>30 fps â€” web</option>
                            <option value={50}>50 fps</option>
                            <option value={59.94}>59.94 fps</option>
                            <option value={60}>60 fps â€” smooth motion</option>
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
                            <option value="fit">Fit â€” show entire clip</option>
                            <option value="fill">Fill â€” crop to frame</option>
                          </select>
                        </label>
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Transition</span>
                          <select
                            value={editedPlan.transition}
                            onChange={(event) => {
                              const transition = event.target.value as VideoEditTransition;
                              updatePlanDraft((current) => current ? { ...current, transition } : current);
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            {VIDEO_EDIT_TRANSITION_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </label>
                        {editedPlan.transition !== "cut" && (
                          <label className="space-y-1 text-xs text-zinc-400">
                            <span>Transition duration (sec)</span>
                            <input
                              type="number"
                              min={0.1}
                              max={1.5}
                              step={1 / getFramesPerSecond(editedPlan.frameRate)}
                              value={editedPlan.transitionDurationSeconds}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                transitionDurationSeconds: snapTransitionToFrame(
                                  Number(event.target.value),
                                  current.frameRate
                                ),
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
                        {editedPlan.audio !== "mute" && (
                          <label className="space-y-1 text-xs text-zinc-400">
                            <span>Master volume ({Math.round((editedPlan.masterVolume ?? 1) * 100)}%)</span>
                            <input
                              type="range"
                              min={0}
                              max={2}
                              step={0.05}
                              value={editedPlan.masterVolume ?? 1}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                masterVolume: Number(event.target.value),
                              } : current)}
                              className="w-full accent-amber-500"
                            />
                          </label>
                        )}
                        <label className="space-y-1 text-xs text-zinc-400">
                          <span>Export codec</span>
                          <select
                            value={editedPlan.codec ?? "h264"}
                            onChange={(event) => {
                              const codec = event.target.value as VideoEditCodec;
                              updatePlanDraft((current) => current ? { ...current, codec } : current);
                            }}
                            className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                          >
                            {VIDEO_EDIT_CODEC_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </label>
                        <div className="space-y-1 text-xs text-zinc-400 sm:col-span-2">
                          <div className="flex items-center justify-between">
                            <span>Export range</span>
                            <span className="text-[10px] text-zinc-500">
                              {editedPlan.exportRange
                                ? `${editedPlan.exportRange.startSeconds.toFixed(2)}s â€“ ${editedPlan.exportRange.endSeconds.toFixed(2)}s ` +
                                  `(${(editedPlan.exportRange.endSeconds - editedPlan.exportRange.startSeconds).toFixed(2)}s) of ` +
                                  `${getVideoEditDuration(editedPlan).toFixed(2)}s`
                                : `Full sequence Â· ${getVideoEditDuration(editedPlan).toFixed(2)}s`}
                            </span>
                          </div>
                          <div className="flex items-end gap-2">
                            <label className="flex-1 space-y-1 text-[10px]">
                              <span>In</span>
                              <input
                                type="number"
                                min={0}
                                step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                value={editedPlan.exportRange?.startSeconds ?? 0}
                                onChange={(event) => {
                                  const startSeconds = Math.max(
                                    0,
                                    snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate)
                                  );
                                  updatePlanDraft((current) => current ? {
                                    ...current,
                                    exportRange: {
                                      startSeconds,
                                      endSeconds: Math.max(
                                        startSeconds + 0.2,
                                        current.exportRange?.endSeconds ?? getVideoEditDuration(current)
                                      ),
                                    },
                                  } : current);
                                }}
                                aria-label="Export range in point"
                                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                              />
                            </label>
                            <label className="flex-1 space-y-1 text-[10px]">
                              <span>Out</span>
                              <input
                                type="number"
                                min={0}
                                step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                value={editedPlan.exportRange?.endSeconds ?? getVideoEditDuration(editedPlan)}
                                onChange={(event) => {
                                  const endSeconds = Math.max(
                                    0.2,
                                    snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate)
                                  );
                                  updatePlanDraft((current) => current ? {
                                    ...current,
                                    exportRange: {
                                      startSeconds: Math.min(current.exportRange?.startSeconds ?? 0, endSeconds - 0.2),
                                      endSeconds,
                                    },
                                  } : current);
                                }}
                                aria-label="Export range out point"
                                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => updatePlanDraft((current) => current ? {
                                ...current,
                                exportRange: undefined,
                              } : current)}
                              disabled={!editedPlan.exportRange}
                              className="rounded border border-zinc-700 px-2 py-1.5 text-[10px] text-zinc-300 disabled:opacity-40"
                            >
                              Full sequence
                            </button>
                          </div>
                          <p className="text-[10px] text-zinc-500">
                            Renders only this span of the finished timeline; overlays, captions, grades and audio inside it are kept.
                          </p>
                        </div>
                        {editedPlan.audio !== "mute" && (
                          <label className="flex items-start gap-2 text-xs text-zinc-300 sm:col-span-2">
                            <input
                              type="checkbox"
                              checked={editedPlan.normalizeLoudness ?? false}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                normalizeLoudness: event.currentTarget.checked,
                              } : current)}
                              className="mt-0.5 accent-amber-500"
                            />
                            <span>
                              Normalize loudness (EBU R128, âˆ’16 LUFS)
                              <span className="mt-0.5 block text-[10px] text-zinc-500">
                                Applies a final one-pass loudnorm to the mixed program audio.
                              </span>
                            </span>
                          </label>
                        )}
                        <details className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-2 sm:col-span-2">
                          <summary className="cursor-pointer text-[11px] font-medium text-zinc-300">
                            Audio processing chain
                          </summary>
                          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <label className="space-y-1 text-[10px] text-zinc-400">
                              <span>High-pass (Hz)</span>
                              <input
                                type="number"
                                min={0}
                                max={2000}
                                step={10}
                                value={editedPlan.audioChain?.highpassHz ?? 0}
                                onChange={(event) => {
                                  const value = Number(event.target.value);
                                  updatePlanDraft((current) => current ? {
                                    ...current,
                                    audioChain: { ...current.audioChain, highpassHz: value > 0 ? value : undefined },
                                  } : current);
                                }}
                                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                              />
                            </label>
                            <label className="space-y-1 text-[10px] text-zinc-400">
                              <span>Low-pass (Hz)</span>
                              <input
                                type="number"
                                min={0}
                                max={20000}
                                step={100}
                                value={editedPlan.audioChain?.lowpassHz ?? 0}
                                onChange={(event) => {
                                  const value = Number(event.target.value);
                                  updatePlanDraft((current) => current ? {
                                    ...current,
                                    audioChain: { ...current.audioChain, lowpassHz: value > 0 ? value : undefined },
                                  } : current);
                                }}
                                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                              />
                            </label>
                            {([
                              ["denoise", "Denoise"],
                              ["compressor", "Compressor"],
                              ["limiter", "True-peak limiter"],
                            ] as const).map(([key, label]) => (
                              <label key={key} className="flex items-center gap-2 text-[10px] text-zinc-300">
                                <input
                                  type="checkbox"
                                  checked={editedPlan.audioChain?.[key] ?? false}
                                  onChange={(event) => updatePlanDraft((current) => current ? {
                                    ...current,
                                    audioChain: { ...current.audioChain, [key]: event.currentTarget.checked || undefined },
                                  } : current)}
                                  className="accent-amber-500"
                                />
                                {label}
                              </label>
                            ))}
                            {editedPlan.audio === "mix" && (
                              <label className="col-span-2 flex items-center gap-2 text-[10px] text-zinc-300">
                                <input
                                  type="checkbox"
                                  checked={editedPlan.duckMusic ?? false}
                                  onChange={(event) => updatePlanDraft((current) => current ? {
                                    ...current,
                                    duckMusic: event.currentTarget.checked,
                                  } : current)}
                                  className="accent-amber-500"
                                />
                                Duck music under the program audio
                              </label>
                            )}
                            {editedPlan.audio === "mix" && editedPlan.duckMusic && (
                              <label className="space-y-1 text-[10px] text-zinc-400">
                                <span>Duck depth (dB, {editedPlan.duckAmountDb ?? -12})</span>
                                <input
                                  type="range"
                                  min={-30}
                                  max={-3}
                                  step={1}
                                  value={editedPlan.duckAmountDb ?? -12}
                                  onChange={(event) => updatePlanDraft((current) => current ? {
                                    ...current,
                                    duckAmountDb: Number(event.target.value),
                                  } : current)}
                                  className="w-full accent-amber-500"
                                />
                              </label>
                            )}
                            <div className="col-span-full space-y-2 rounded border border-emerald-900/50 bg-emerald-950/10 p-2">
                              <span className="text-[11px] font-medium text-emerald-200">Speech cleanup</span>
                              <div className="flex flex-wrap items-end gap-2">
                                <label className="space-y-0.5 text-[10px] text-zinc-400">
                                  <span>Auto speech chain preset</span>
                                  <select
                                    defaultValue=""
                                    onChange={(event) => {
                                      const kind = event.target.value as "camera-mic" | "lav" | "room-mic" | "";
                                      if (!kind) return;
                                      const preset = buildSpeechChainPreset(kind);
                                      updatePlanDraft((current) => current ? {
                                        ...current,
                                        audioChain: { ...current.audioChain, ...preset },
                                      } : current);
                                      event.target.value = "";
                                    }}
                                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white"
                                  >
                                    <option value="">Choose mic typeâ€¦</option>
                                    <option value="camera-mic">Camera mic</option>
                                    <option value="lav">Lav mic</option>
                                    <option value="room-mic">Room mic (with de-reverb)</option>
                                  </select>
                                </label>
                                <label className="space-y-0.5 text-[10px] text-zinc-400">
                                  <span>Voice isolation</span>
                                  <select
                                    value={editedPlan.audioChain?.voiceIsolation?.mode ?? "off"}
                                    onChange={(event) => updatePlanDraft((current) => current ? {
                                      ...current,
                                      audioChain: {
                                        ...current.audioChain,
                                        voiceIsolation: event.target.value === "off" ? undefined : {
                                          mode: event.target.value as "arnndn" | "cloud",
                                          strength: current.audioChain?.voiceIsolation?.strength ?? 0.6,
                                        },
                                      },
                                    } : current)}
                                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white"
                                  >
                                    <option value="off">Off</option>
                                    <option value="arnndn">Noise model (arnndn)</option>
                                    <option value="cloud" disabled>Cloud (not configured in this build)</option>
                                  </select>
                                </label>
                                <label className="space-y-0.5 text-[10px] text-zinc-400">
                                  <span>De-reverb ({(editedPlan.audioChain?.deReverb?.strength ?? 0).toFixed(2)})</span>
                                  <input
                                    type="range" min={0} max={1} step={0.05}
                                    value={editedPlan.audioChain?.deReverb?.strength ?? 0}
                                    onChange={(event) => {
                                      const strength = Number(event.target.value);
                                      updatePlanDraft((current) => current ? {
                                        ...current,
                                        audioChain: { ...current.audioChain, deReverb: strength > 0 ? { strength } : undefined },
                                      } : current);
                                    }}
                                    className="w-28 accent-emerald-500"
                                  />
                                </label>
                                <label className="space-y-0.5 text-[10px] text-zinc-400">
                                  <span>Noise reduction ({(editedPlan.audioChain?.noisePrint?.reductionDb ?? 12)} dB) Â· no noise-print asset</span>
                                  <input
                                    type="range" min={0} max={30} step={1}
                                    value={editedPlan.audioChain?.noisePrint?.reductionDb ?? 12}
                                    onChange={(event) => {
                                      const reductionDb = Number(event.target.value);
                                      updatePlanDraft((current) => current ? {
                                        ...current,
                                        audioChain: { ...current.audioChain, noisePrint: reductionDb > 0 ? { ...(current.audioChain?.noisePrint ?? { assetKey: "room-tone" }), reductionDb } : undefined },
                                      } : current);
                                    }}
                                    className="w-28 accent-emerald-500"
                                  />
                                </label>
                                <label className="space-y-0.5 text-[10px] text-zinc-400">
                                  <span>Loudness target</span>
                                  <select
                                    value={editedPlan.audioChain?.loudnessTarget ? Object.entries(LOUDNESS_PRESETS).find(([, preset]) => Math.abs(preset.lufs - editedPlan.audioChain!.loudnessTarget!.lufs) < 0.01)?.[0] ?? "custom" : editedPlan.normalizeLoudness ? "web" : "off"}
                                    onChange={(event) => {
                                      const id = event.target.value as LoudnessPresetId | "off";
                                      updatePlanDraft((current) => current ? {
                                        ...current,
                                        normalizeLoudness: id === "off" ? false : current.normalizeLoudness,
                                        audioChain: {
                                          ...current.audioChain,
                                          loudnessTarget: id === "off" ? undefined : { ...LOUDNESS_PRESETS[id] },
                                        },
                                      } : current);
                                    }}
                                    className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white"
                                  >
                                    <option value="off">Off</option>
                                    <option value="social">Social â€” âˆ’14 LUFS, âˆ’1 dBTP</option>
                                    <option value="web">Web â€” âˆ’16 LUFS, âˆ’1.5 dBTP</option>
                                    <option value="broadcast">Broadcast â€” âˆ’23 LUFS, âˆ’1 dBTP</option>
                                    <option value="cinema">Cinema â€” âˆ’27 LUFS, âˆ’1.5 dBTP</option>
                                  </select>
                                </label>
                              </div>
                              <p className="text-[10px] text-zinc-500">
                                Order: high-pass â†’ noise print / denoise â†’ voice isolation â†’ de-reverb â†’ EQ â†’ de-esser â†’ compressor â†’ limiter â†’ loudness target. Voice isolation and de-reverb models are optional; a missing model adds a job warning and falls back.
                              </p>
                            </div>
                          </div>
                        </details>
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
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>In (sec)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={jobDetail.sourceDurations?.[segment.clipNumber - 1] ?? 0}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={segment.startSeconds}
                                  onChange={(event) => updateSegment(index, {
                                    startSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Out (sec)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={jobDetail.sourceDurations?.[segment.clipNumber - 1] ?? 0}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={segment.endSeconds}
                                  onChange={(event) => updateSegment(index, {
                                    endSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Speed (Ã—)</span>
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
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Pan</span>
                                <input
                                  type="number"
                                  min={-1}
                                  max={1}
                                  step={0.05}
                                  value={segment.pan ?? 0}
                                  onChange={(event) => updateSegment(index, { pan: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Fade in (s)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  step={0.05}
                                  value={segment.fadeInSeconds ?? 0}
                                  onChange={(event) => updateSegment(index, { fadeInSeconds: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              <label className="space-y-1 text-xs text-zinc-400">
                                <span>Fade out (s)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  step={0.05}
                                  value={segment.fadeOutSeconds ?? 0}
                                  onChange={(event) => updateSegment(index, { fadeOutSeconds: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-white"
                                />
                              </label>
                              {index < editedPlan.segments.length - 1 && editedPlan.transition !== "cut" && (
                                <label className="col-span-4 flex items-center gap-2 text-[10px] text-zinc-400">
                                  <input
                                    type="checkbox"
                                    checked={segment.hardCutAfter}
                                    onChange={(event) => updateSegment(index, {
                                      hardCutAfter: event.currentTarget.checked,
                                    })}
                                    className="accent-amber-500"
                                  />
                                  Hard cut after this clip
                                </label>
                              )}
                            </div>
                            <details className="col-span-full rounded-lg border border-zinc-800 bg-zinc-950/40 p-2">
                              <summary className="cursor-pointer text-[11px] font-medium text-zinc-300">
                                Speed ramp and freeze frame
                                {segment.speedCurve ? " Â· ramp on" : ""}
                                {segment.freezeFrame ? ` Â· freeze ${segment.freezeFrame.durationSeconds.toFixed(1)}s` : ""}
                              </summary>
                              <div className="mt-2 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
                                  <span>
                                    Output duration {getSegmentOutputDuration(segment).toFixed(2)}s from {(segment.endSeconds - segment.startSeconds).toFixed(2)}s of source.
                                    {segment.speedCurve ? " The speed value above is ignored while a ramp is set." : ""}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const span = segment.endSeconds - segment.startSeconds;
                                      const playhead = programPlayheadSeconds();
                                      const atSourceSeconds = playhead >= segment.startSeconds && playhead <= segment.endSeconds
                                        ? snapSecondsToFrame(Math.min(segment.endSeconds, playhead), editedPlan.frameRate)
                                        : snapSecondsToFrame(segment.startSeconds + span / 2, editedPlan.frameRate);
                                      updateSegment(index, {
                                        freezeFrame: { atSourceSeconds, durationSeconds: 2 },
                                        speedCurve: undefined,
                                      });
                                    }}
                                    disabled={Boolean(segment.freezeFrame)}
                                    className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                    title="Hold one frame of this clip at the playhead for two seconds"
                                  >
                                    Freeze frame at playhead
                                  </button>
                                </div>
                                {segment.freezeFrame ? (
                                  <div className="flex flex-wrap items-end gap-2">
                                    <label className="space-y-0.5 text-[10px] text-zinc-400">
                                      <span>Hold frame at source (s)</span>
                                      <input
                                        type="number"
                                        min={segment.startSeconds}
                                        max={segment.endSeconds}
                                        step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                        value={segment.freezeFrame.atSourceSeconds}
                                        onChange={(event) => updateSegment(index, {
                                          freezeFrame: {
                                            ...segment.freezeFrame!,
                                            atSourceSeconds: Math.max(0, Number(event.target.value)),
                                          },
                                        })}
                                        className="w-28 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                    <label className="space-y-0.5 text-[10px] text-zinc-400">
                                      <span>Hold for (s)</span>
                                      <input
                                        type="number"
                                        min={0.1}
                                        max={60}
                                        step={0.1}
                                        value={segment.freezeFrame.durationSeconds}
                                        onChange={(event) => updateSegment(index, {
                                          freezeFrame: {
                                            ...segment.freezeFrame!,
                                            durationSeconds: Number(event.target.value),
                                          },
                                        })}
                                        className="w-24 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => updateSegment(index, { freezeFrame: undefined })}
                                      className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                                    >
                                      Remove freeze frame
                                    </button>
                                  </div>
                                ) : (
                                  <SpeedRampEditor
                                    curve={segment.speedCurve}
                                    sourceDuration={segment.endSeconds - segment.startSeconds}
                                    onChange={(curve) => updateSegment(index, {
                                      speedCurve: curve,
                                      ...(curve ? { freezeFrame: undefined } : {}),
                                    })}
                                  />
                                )}
                                {getMinimumSpeed(segment) < KEEP_AUDIO_NATURAL_BELOW_SPEED - 1e-9 && (
                                  <label className="flex items-start gap-2 text-[10px] text-zinc-400">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(segment.keepAudioNatural)}
                                      onChange={(event) => updateSegment(index, {
                                        keepAudioNatural: event.currentTarget.checked || undefined,
                                      })}
                                      className="mt-0.5 accent-amber-500"
                                    />
                                    <span>
                                      Keep audio natural (slow motion below 0.5x sounds robotic when stretched; audio then stays at normal speed and the rest of the slowed clip is silent).
                                    </span>
                                  </label>
                                )}
                              </div>
                            </details>
                            <details className="col-span-full rounded-lg border border-zinc-800 bg-zinc-950/40 p-2">
                              <summary className="cursor-pointer text-[11px] font-medium text-zinc-300">
                                Stabilization and lens correction
                                {segment.stabilize && segment.stabilize.mode !== "none" ? ` Â· stabilize ${segment.stabilize.mode}` : ""}
                                {segment.lensCorrection && (Math.abs(segment.lensCorrection.k1) > 1e-6 || Math.abs(segment.lensCorrection.k2) > 1e-6) ? " Â· lens fix on" : ""}
                              </summary>
                              <div className="mt-2 space-y-2 text-[10px] text-zinc-400">
                                <div className="flex flex-wrap items-end gap-2">
                                  <label className="space-y-0.5">
                                    <span>Stabilization</span>
                                    <select
                                      value={segment.stabilize?.mode ?? "none"}
                                      onChange={(event) => {
                                        const mode = event.target.value as "none" | "standard" | "strong";
                                        updateSegment(index, { stabilize: mode === "none" ? undefined : { mode, cropMode: segment.stabilize?.cropMode ?? "crop" } });
                                      }}
                                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white"
                                    >
                                      <option value="none">Off</option>
                                      <option value="standard">Standard (crop about 5%)</option>
                                      <option value="strong">Strong (crop about 15%)</option>
                                    </select>
                                  </label>
                                  <label className="space-y-0.5">
                                    <span>Border handling</span>
                                    <select
                                      value={segment.stabilize?.cropMode ?? "crop"}
                                      disabled={!segment.stabilize || segment.stabilize.mode === "none"}
                                      onChange={(event) => updateSegment(index, { stabilize: { mode: segment.stabilize?.mode === "strong" ? "strong" : "standard", cropMode: event.target.value as "crop" | "pad" | "none" } })}
                                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white disabled:opacity-40"
                                    >
                                      <option value="crop">Crop / scale to hide borders</option>
                                      <option value="pad">Pad with black</option>
                                      <option value="none">Leave borders (preview only)</option>
                                    </select>
                                  </label>
                                  <div className="ml-auto w-28 rounded border border-zinc-700 bg-zinc-950 p-1" aria-label="Crop preview">
                                    <div className="relative h-14 w-full rounded bg-zinc-800">
                                      <div
                                        className="absolute rounded border border-emerald-400/80"
                                        style={{ inset: `${segment.stabilize?.mode === "strong" ? 7.5 : segment.stabilize?.mode === "standard" ? 2.5 : 0}%` }}
                                      />
                                    </div>
                                    <p className="mt-1 text-center text-[9px] text-zinc-500">Crop preview</p>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-end gap-2">
                                  <span className="pb-1">Lens correction (negative k1 fixes barrel, positive fixes pincushion)</span>
                                  {(["k1", "k2"] as const).map((key) => (
                                    <label key={key} className="space-y-0.5">
                                      <span>{key} ({(segment.lensCorrection?.[key] ?? 0).toFixed(2)})</span>
                                      <input
                                        type="range" min={-0.6} max={0.6} step={0.01}
                                        value={segment.lensCorrection?.[key] ?? 0}
                                        onChange={(event) => updateSegment(index, {
                                          lensCorrection: {
                                            k1: segment.lensCorrection?.k1 ?? 0,
                                            k2: segment.lensCorrection?.k2 ?? 0,
                                            [key]: Number(event.target.value),
                                          },
                                        })}
                                        className="w-40 accent-emerald-500"
                                      />
                                    </label>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => updateSegment(index, { lensCorrection: undefined })}
                                    disabled={!segment.lensCorrection}
                                    className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 disabled:opacity-40"
                                  >
                                    Reset to neutral
                                  </button>
                                </div>
                                <p className="text-[10px] text-zinc-500">
                                  Order: lens correction â†’ stabilization â†’ log conversion â†’ grade â†’ effect â†’ motion. Stabilization needs spare pixels and does not fix rolling shutter. Very short clips (under 1 s) are skipped.
                                </p>
                              </div>
                            </details>
                            <details className="col-span-full rounded-lg border border-zinc-800 bg-zinc-950/40 p-2">
                              <summary className="cursor-pointer text-[11px] font-medium text-zinc-300">
                                Color grade and effect
                              </summary>
                              {(() => {
                                const effectiveProfileId = segment.cameraProfileId ?? editedPlan.cameraProfileId;
                                const effectiveProfile = findAvailableCameraProfile(effectiveProfileId);
                                return (
                                  <div className="mt-2 space-y-2 rounded border border-sky-900/50 bg-sky-950/10 p-2">
                                    <div className="flex flex-wrap items-end gap-2">
                                      <label className="min-w-52 flex-1 space-y-1 text-[10px] text-sky-200">
                                        <span>Camera profile for this clip</span>
                                        <select
                                          value={segment.cameraProfileId ?? ""}
                                          aria-label={`Clip ${index + 1} camera profile`}
                                          onChange={(event) => {
                                            const nextProfileId = event.target.value;
                                            if (!nextProfileId) {
                                              if (editedPlan.cameraProfileId) {
                                                updatePlanDraft((current) => current ? applyCameraProfileToPlan(current, current.cameraProfileId!, {
                                                  segmentIndexes: [index],
                                                  storedProfiles: storedCameraProfiles,
                                                  linkPlan: false,
                                                  applyAudio: false,
                                                  applyOutput: false,
                                                }) : current);
                                              } else {
                                                updateSegment(index, { cameraProfileId: undefined });
                                              }
                                              return;
                                            }
                                            updatePlanDraft((current) => current ? applyCameraProfileToPlan(current, nextProfileId, {
                                              segmentIndexes: [index],
                                              storedProfiles: storedCameraProfiles,
                                              linkPlan: false,
                                              applyAudio: false,
                                              applyOutput: false,
                                            }) : current);
                                          }}
                                          className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                                        >
                                          <option value="">
                                            {editedPlan.cameraProfileId ? "Inherit sequence profile" : "No clip profile"}
                                          </option>
                                          {availableCameraProfiles.map((profile) => (
                                            <option key={profile.id} value={profile.id}>
                                              {profile.name} â€” {profile.identity.logMode} Â· {profile.identity.bitDepth}-bit{profile.isBuiltIn ? "" : " Â· Studio"}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                      <button
                                        type="button"
                                        disabled={!effectiveProfile}
                                        onClick={() => {
                                          if (!effectiveProfileId) return;
                                          updatePlanDraft((current) => current ? applyCameraProfileToPlan(current, effectiveProfileId, {
                                            segmentIndexes: [index],
                                            storedProfiles: storedCameraProfiles,
                                            linkPlan: false,
                                            applyAudio: false,
                                            applyOutput: false,
                                          }) : current);
                                        }}
                                        className="rounded border border-sky-700 px-2 py-1.5 text-[11px] text-sky-100 hover:bg-sky-950/50 disabled:opacity-40"
                                      >
                                        Reset to profile
                                      </button>
                                      {segment.cameraProfileId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (editedPlan.cameraProfileId) {
                                              updatePlanDraft((current) => current ? applyCameraProfileToPlan(current, current.cameraProfileId!, {
                                                segmentIndexes: [index],
                                                storedProfiles: storedCameraProfiles,
                                                linkPlan: false,
                                                applyAudio: false,
                                                applyOutput: false,
                                              }) : current);
                                            } else {
                                              updateSegment(index, { cameraProfileId: undefined });
                                            }
                                          }}
                                          className="rounded border border-zinc-700 px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                                        >
                                          Remove clip override
                                        </button>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-sky-200/80">
                                      {effectiveProfile
                                        ? `Active on this clip: ${effectiveProfile.name} Â· ${effectiveProfile.identity.logMode} Â· ${effectiveProfile.identity.bitDepth}-bit${segment.cameraProfileId ? " (clip override)" : ""}`
                                        : "No camera profile on this clip"}
                                    </p>
                                  </div>
                                );
                              })()}
                              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {GRADE_SLIDERS.map((slider) => {
                                  const profile = findAvailableCameraProfile(segment.cameraProfileId ?? editedPlan.cameraProfileId);
                                  const bounds = profile
                                    ? getCameraProfileGradeBounds(profile, slider.key)
                                    : { min: slider.min, max: slider.max };
                                  const value = segment.grade?.[slider.key] ?? NEUTRAL_VIDEO_EDIT_GRADE[slider.key] ?? 0;
                                  const atProfileLimit = Boolean(profile?.limits) && (
                                    (bounds.min !== slider.min && value <= bounds.min + 1e-6) ||
                                    (bounds.max !== slider.max && value >= bounds.max - 1e-6)
                                  );
                                  return (
                                    <label key={slider.key} className="space-y-1 text-[10px] text-zinc-400">
                                      <span className="flex items-center justify-between gap-1">
                                        <span>{slider.label}</span>
                                        <span className="text-zinc-500">
                                          {value.toFixed(2)}
                                        </span>
                                      </span>
                                      <input
                                        type="range"
                                        min={bounds.min}
                                        max={bounds.max}
                                        step={slider.step}
                                        value={value}
                                        aria-label={`Clip ${index + 1} ${slider.label}`}
                                        onChange={(event) => updateSegment(index, {
                                          grade: clampClipGrade(editedPlan, segment, {
                                            ...NEUTRAL_VIDEO_EDIT_GRADE,
                                            ...(segment.grade ?? {}),
                                            [slider.key]: Number(event.target.value),
                                          }),
                                        })}
                                        className="w-full accent-amber-500"
                                      />
                                      {atProfileLimit && (
                                        <span className="block text-[9px] text-amber-300">Limited by profile</span>
                                      )}
                                    </label>
                                  );
                                })}
                              </div>
                              <div className="mt-2">
                                <ColorGrading
                                  grade={segment.grade}
                                  onChange={(patch) => updateSegment(index, {
                                    grade: clampClipGrade(editedPlan, segment, {
                                      ...NEUTRAL_VIDEO_EDIT_GRADE,
                                      ...(segment.grade ?? {}),
                                      ...patch,
                                    }),
                                  })}
                                />
                              </div>
                              <div className="mt-2 flex flex-wrap items-end gap-2">
                                <label className="min-w-40 flex-1 space-y-1 text-[10px] text-zinc-400">
                                  <span>Effect</span>
                                  <select
                                    value={segment.effect ?? "none"}
                                    aria-label={`Clip ${index + 1} effect`}
                                    onChange={(event) => updateSegment(index, {
                                      effect: event.target.value as VideoEditEffect,
                                    })}
                                    className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                                  >
                                    {VIDEO_EFFECT_OPTIONS.map((option) => (
                                      <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                  </select>
                                </label>
                                {(segment.effect ?? "none") !== "none" && (
                                  <label className="min-w-40 flex-1 space-y-1 text-[10px] text-zinc-400">
                                    <span className="flex items-center justify-between">
                                      <span>Effect strength</span>
                                      <span className="text-zinc-500">
                                        {Math.round((segment.effectIntensity ?? 0.6) * 100)}%
                                      </span>
                                    </span>
                                    <input
                                      type="range"
                                      min={0}
                                      max={1}
                                      step={0.05}
                                      value={segment.effectIntensity ?? 0.6}
                                      aria-label={`Clip ${index + 1} effect strength`}
                                      onChange={(event) => updateSegment(index, {
                                        effectIntensity: Number(event.target.value),
                                      })}
                                      className="w-full accent-amber-500"
                                    />
                                  </label>
                                )}
                                <button
                                  type="button"
                                  onClick={() => updateSegment(index, {
                                    grade: { ...NEUTRAL_VIDEO_EDIT_GRADE },
                                    effect: "none",
                                  })}
                                  className="rounded border border-zinc-700 px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  Reset look
                                </button>
                              </div>
                            </details>
                            <details className="col-span-full rounded-lg border border-zinc-800 bg-zinc-950/40 p-2">
                              <summary className="cursor-pointer text-[11px] font-medium text-zinc-300">
                                Motion, opacity and blend
                              </summary>
                              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                                {MOTION_SLIDERS.map((slider) => (
                                  <label key={slider.key} className="space-y-1 text-[10px] text-zinc-400">
                                    <span className="flex items-center justify-between">
                                      <span>{slider.label}</span>
                                      <span className="text-zinc-500">
                                        {(segment.motion?.[slider.key] ?? NEUTRAL_VIDEO_EDIT_MOTION[slider.key]).toFixed(2)}
                                      </span>
                                    </span>
                                    <input
                                      type="range"
                                      min={slider.min}
                                      max={slider.max}
                                      step={slider.step}
                                      value={segment.motion?.[slider.key] ?? NEUTRAL_VIDEO_EDIT_MOTION[slider.key]}
                                      aria-label={`Clip ${index + 1} ${slider.label}`}
                                      onChange={(event) => updateSegment(index, {
                                        motion: {
                                          ...(segment.motion ?? NEUTRAL_VIDEO_EDIT_MOTION),
                                          [slider.key]: Number(event.target.value),
                                        },
                                      })}
                                      className="w-full accent-amber-500"
                                    />
                                  </label>
                                ))}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
                                <span>Animated over the clip: zoom and pan ease from neutral to the selected values; rotation and opacity are applied for the whole clip.</span>
                                <button
                                  type="button"
                                  onClick={() => updateSegment(index, { motion: { ...NEUTRAL_VIDEO_EDIT_MOTION } })}
                                  className="rounded border border-zinc-700 px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  Reset motion
                                </button>
                              </div>
                              <div className="mt-3 space-y-2 border-t border-zinc-800 pt-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
                                  <span>
                                    Keyframes ({segment.keyframes?.length ?? 0}/12) â€” each channel eases from one keyframe to the next; times are seconds inside this clip.
                                  </span>
                                  <div className="flex gap-1">
                                    <button
                                      type="button"
                                      onClick={() => addMotionKeyframe(index)}
                                      disabled={(segment.keyframes?.length ?? 0) >= 12}
                                      className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                    >
                                      Add keyframe
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSegmentKeyframes(index, undefined)}
                                      disabled={!segment.keyframes?.length}
                                      className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
                                    >
                                      Clear
                                    </button>
                                  </div>
                                </div>
                                <div className="hidden gap-1 text-[9px] uppercase tracking-wide text-zinc-600 sm:grid sm:grid-cols-[64px_repeat(5,minmax(0,1fr))_88px_24px]">
                                  <span>Time</span>
                                  {MOTION_KEYFRAME_CHANNELS.map((channel) => (
                                    <span key={channel.key}>{channel.label}</span>
                                  ))}
                                  <span>Easing</span>
                                  <span />
                                </div>
                                {(segment.keyframes ?? []).map((keyframe, keyframeIndex) => (
                                  <div
                                    key={keyframeIndex}
                                    className="grid grid-cols-2 gap-1 sm:grid-cols-[64px_repeat(5,minmax(0,1fr))_88px_24px]"
                                  >
                                    <input
                                      type="number"
                                      min={0}
                                      step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                      value={keyframe.atSeconds}
                                      aria-label={`Keyframe ${keyframeIndex + 1} time`}
                                      onChange={(event) => updateMotionKeyframe(index, keyframeIndex, {
                                        atSeconds: Math.max(0, Number(event.target.value)),
                                      })}
                                      className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-white"
                                    />
                                    {MOTION_KEYFRAME_CHANNELS.map((channel) => (
                                      <input
                                        key={channel.key}
                                        type="number"
                                        min={channel.min}
                                        max={channel.max}
                                        step={channel.step}
                                        value={keyframe[channel.key]}
                                        aria-label={`Keyframe ${keyframeIndex + 1} ${channel.label}`}
                                        onChange={(event) => updateMotionKeyframe(index, keyframeIndex, {
                                          [channel.key]: Number(event.target.value),
                                        })}
                                        className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    ))}
                                    <select
                                      value={keyframe.easing}
                                      aria-label={`Keyframe ${keyframeIndex + 1} easing`}
                                      onChange={(event) => updateMotionKeyframe(index, keyframeIndex, {
                                        easing: event.target.value as VideoEditMotionKeyframe["easing"],
                                      })}
                                      className="rounded border border-zinc-700 bg-zinc-950 px-1 py-1 text-[11px] text-white"
                                    >
                                      <option value="linear">Linear</option>
                                      <option value="ease-in-out">Ease</option>
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => removeMotionKeyframe(index, keyframeIndex)}
                                      aria-label={`Remove keyframe ${keyframeIndex + 1}`}
                                      className="rounded p-1 text-red-300 hover:bg-zinc-800"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                                {(segment.keyframes?.length ?? 0) === 1 && (
                                  <p className="text-[10px] text-amber-400">Add a second keyframe to animate this clip.</p>
                                )}
                              </div>
                            </details>
                            <div className="flex items-center justify-end gap-1">
                              <button type="button" aria-label={`Move segment ${index + 1} up`} onClick={() => moveSegment(index, -1)} disabled={index === 0} className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30">
                                <ArrowUp className="h-4 w-4" />
                              </button>
                              <button type="button" aria-label={`Move segment ${index + 1} down`} onClick={() => moveSegment(index, 1)} disabled={index === editedPlan.segments.length - 1} className="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30">
                                <ArrowDown className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                title="Open trim and slip monitor"
                                aria-label={`Open trim monitor for segment ${index + 1}`}
                                onClick={() => setTrimMonitorIndex(index)}
                                className="rounded px-1.5 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800"
                              >
                                monitor
                              </button>
                              <button
                                type="button"
                                title="Slip source 0.5s earlier"
                                aria-label={`Slip segment ${index + 1} earlier`}
                                onClick={() => handleSlipSegment(index, -0.5)}
                                className="rounded px-1.5 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800"
                              >
                                slip â—€
                              </button>
                              <button
                                type="button"
                                title="Slip source 0.5s later"
                                aria-label={`Slip segment ${index + 1} later`}
                                onClick={() => handleSlipSegment(index, 0.5)}
                                className="rounded px-1.5 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800"
                              >
                                slip â–¶
                              </button>
                              {index < editedPlan.segments.length - 1 && (
                                <>
                                  <button
                                    type="button"
                                    title="Roll the cut 0.5s earlier"
                                    aria-label={`Roll cut after segment ${index + 1} earlier`}
                                    onClick={() => handleRollCut(index, -0.5)}
                                    className="rounded px-1.5 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800"
                                  >
                                    roll â—€
                                  </button>
                                  <button
                                    type="button"
                                    title="Roll the cut 0.5s later"
                                    aria-label={`Roll cut after segment ${index + 1} later`}
                                    onClick={() => handleRollCut(index, 0.5)}
                                    className="rounded px-1.5 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800"
                                  >
                                    roll â–¶
                                  </button>
                                </>
                              )}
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
                          <div key={index} className="space-y-1 rounded border border-zinc-800 bg-zinc-950/40 p-2">
                          <div className="grid gap-2 sm:grid-cols-[minmax(120px,1fr)_75px_75px_100px_auto]">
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
                              step={1 / getFramesPerSecond(editedPlan.frameRate)}
                              value={overlay.startSeconds}
                              onChange={(event) => updateOverlay(index, {
                                startSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                              })}
                              aria-label={`Caption start time ${index + 1}`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            />
                            <input
                              type="number"
                              min={0.1}
                              step={1 / getFramesPerSecond(editedPlan.frameRate)}
                              value={overlay.endSeconds}
                              onChange={(event) => updateOverlay(index, {
                                endSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                              })}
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
                            <details className="text-[10px] text-zinc-400">
                              <summary className="cursor-pointer text-zinc-500">Style</summary>
                              <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <label className="space-y-0.5">
                                  <span>Font</span>
                                  <select
                                    value={overlay.fontFamily ?? "sans"}
                                    onChange={(event) => updateOverlay(index, {
                                      fontFamily: event.target.value as "sans" | "serif" | "mono",
                                    })}
                                    aria-label={`Title font ${index + 1}`}
                                    className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
                                  >
                                    <option value="sans">Sans</option>
                                    <option value="serif">Serif</option>
                                    <option value="mono">Mono</option>
                                  </select>
                                </label>
                                <label className="space-y-0.5">
                                  <span>Weight</span>
                                  <select
                                    value={overlay.fontWeight ?? 600}
                                    onChange={(event) => updateOverlay(index, {
                                      fontWeight: Number(event.target.value) as 400 | 600 | 700 | 900,
                                    })}
                                    aria-label={`Title weight ${index + 1}`}
                                    className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
                                  >
                                    <option value={400}>Regular</option>
                                    <option value={600}>Semibold</option>
                                    <option value={700}>Bold</option>
                                    <option value={900}>Black</option>
                                  </select>
                                </label>
                                <label className="space-y-0.5">
                                  <span>Size {Math.round((overlay.fontSizeRatio ?? 0.055) * 1000) / 10}%</span>
                                  <input
                                    type="range"
                                    min={0.02}
                                    max={0.12}
                                    step={0.005}
                                    value={overlay.fontSizeRatio ?? 0.055}
                                    onChange={(event) => updateOverlay(index, { fontSizeRatio: Number(event.target.value) })}
                                    aria-label={`Title size ${index + 1}`}
                                    className="w-full accent-amber-500"
                                  />
                                </label>
                                <label className="space-y-0.5">
                                  <span>Align</span>
                                  <select
                                    value={overlay.align ?? "center"}
                                    onChange={(event) => updateOverlay(index, {
                                      align: event.target.value as "left" | "center" | "right",
                                    })}
                                    aria-label={`Title align ${index + 1}`}
                                    className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-white"
                                  >
                                    <option value="left">Left</option>
                                    <option value="center">Center</option>
                                    <option value="right">Right</option>
                                  </select>
                                </label>
                                <label className="space-y-0.5">
                                  <span>Text color</span>
                                  <input
                                    type="color"
                                    value={overlay.color ?? "#ffffff"}
                                    onChange={(event) => updateOverlay(index, { color: event.target.value })}
                                    aria-label={`Title color ${index + 1}`}
                                    className="h-7 w-full rounded border border-zinc-700 bg-zinc-950"
                                  />
                                </label>
                                <label className="space-y-0.5">
                                  <span>Outline</span>
                                  <div className="flex gap-1">
                                    <input
                                      type="color"
                                      value={overlay.outlineColor ?? "#000000"}
                                      onChange={(event) => updateOverlay(index, { outlineColor: event.target.value })}
                                      aria-label={`Title outline color ${index + 1}`}
                                      className="h-7 w-10 rounded border border-zinc-700 bg-zinc-950"
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      max={6}
                                      step={0.5}
                                      value={overlay.outlineWidth ?? 0}
                                      onChange={(event) => updateOverlay(index, { outlineWidth: Number(event.target.value) })}
                                      aria-label={`Title outline width ${index + 1}`}
                                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                                    />
                                  </div>
                                </label>
                                <label className="space-y-0.5">
                                  <span>Plate</span>
                                  <div className="flex gap-1">
                                    <input
                                      type="color"
                                      value={overlay.backgroundColor ?? "#000000"}
                                      onChange={(event) => updateOverlay(index, { backgroundColor: event.target.value })}
                                      aria-label={`Title plate color ${index + 1}`}
                                      className="h-7 w-10 rounded border border-zinc-700 bg-zinc-950"
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      max={1}
                                      step={0.05}
                                      value={overlay.backgroundOpacity ?? 0.5}
                                      onChange={(event) => updateOverlay(index, { backgroundOpacity: Number(event.target.value) })}
                                      aria-label={`Title plate opacity ${index + 1}`}
                                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                                    />
                                  </div>
                                </label>
                                <label className="flex items-center gap-1 pt-3">
                                  <input
                                    type="checkbox"
                                    checked={overlay.uppercase ?? false}
                                    onChange={(event) => updateOverlay(index, { uppercase: event.target.checked })}
                                    className="accent-amber-500"
                                  />
                                  Uppercase
                                </label>
                                <label className="flex items-center gap-1 pt-3">
                                  <input
                                    type="checkbox"
                                    checked={overlay.shadow ?? false}
                                    onChange={(event) => updateOverlay(index, { shadow: event.target.checked })}
                                    className="accent-amber-500"
                                  />
                                  Shadow
                                </label>
                                <label className="flex items-center gap-1 pt-3">
                                  <input
                                    type="checkbox"
                                    checked={overlay.italic ?? false}
                                    onChange={(event) => updateOverlay(index, { italic: event.target.checked })}
                                    aria-label={`Title ${index + 1} italic`}
                                    className="accent-amber-500"
                                  />
                                  Italic
                                </label>
                                <label className="flex items-center gap-1 pt-3">
                                  <input
                                    type="checkbox"
                                    checked={overlay.smallCaps ?? false}
                                    onChange={(event) => updateOverlay(index, { smallCaps: event.target.checked })}
                                    aria-label={`Title ${index + 1} small caps`}
                                    className="accent-amber-500"
                                  />
                                  Small caps
                                </label>
                                <label className="space-y-0.5">
                                  <span>Letter spacing</span>
                                  <input
                                    type="range"
                                    min={-0.1}
                                    max={0.3}
                                    step={0.01}
                                    value={overlay.letterSpacing ?? 0}
                                    onChange={(event) => updateOverlay(index, { letterSpacing: Number(event.target.value) })}
                                    aria-label={`Title ${index + 1} letter spacing`}
                                    className="w-full accent-amber-500"
                                  />
                                </label>
                                <label className="space-y-0.5">
                                  <span>Offset X</span>
                                  <input
                                    type="range"
                                    min={-0.4}
                                    max={0.4}
                                    step={0.01}
                                    value={overlay.offsetX ?? 0}
                                    onChange={(event) => updateOverlay(index, { offsetX: Number(event.target.value) })}
                                    aria-label={`Title horizontal offset ${index + 1}`}
                                    className="w-full accent-amber-500"
                                  />
                                </label>
                                <label className="space-y-0.5">
                                  <span>Offset Y</span>
                                  <input
                                    type="range"
                                    min={-0.4}
                                    max={0.4}
                                    step={0.01}
                                    value={overlay.offsetY ?? 0}
                                    onChange={(event) => updateOverlay(index, { offsetY: Number(event.target.value) })}
                                    aria-label={`Title vertical offset ${index + 1}`}
                                    className="w-full accent-amber-500"
                                  />
                                </label>
                              </div>
                            </details>
                          </div>
                        ))}
                        <div className="space-y-2 border-t border-zinc-800 pt-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="text-xs font-medium text-zinc-300">Shapes</h4>
                              <p className="mt-0.5 text-[10px] text-zinc-500">
                                Rectangle, ellipse, pen polygon and SVG path plates for lower thirds, bars and masks.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={addShape}
                              disabled={(editedPlan.shapes ?? []).length >= 8}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" /> Add shape
                            </button>
                          </div>
                          {(editedPlan.shapes ?? []).map((shape, index) => (
                            <div
                              key={index}
                              className="grid gap-2 rounded border border-zinc-800 bg-zinc-950/50 p-2 sm:grid-cols-3 xl:grid-cols-6"
                            >
                              <label className="space-y-0.5 text-[9px] text-zinc-500">
                                <span>Kind</span>
                                <select
                                  value={shape.kind}
                                  onChange={(event) => changeShapeKind(index, event.target.value as NonNullable<EditPlan["shapes"]>[number]["kind"])}
                                  aria-label={`Shape ${index + 1} kind`}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-[10px] text-white"
                                >
                                  <option value="rect">Rectangle</option>
                                  <option value="ellipse">Ellipse</option>
                                  <option value="polygon">Polygon</option>
                                  <option value="path">SVG path</option>
                                </select>
                              </label>
                              {shape.kind === "path" ? (
                                <label className="space-y-0.5 text-[9px] text-zinc-500 sm:col-span-3 xl:col-span-4">
                                  <span>Path data (M, L, C, Q, Z)</span>
                                  <input
                                    type="text"
                                    value={shape.path ?? ""}
                                    onChange={(event) => updateShape(index, { path: event.target.value })}
                                    aria-label={`Shape ${index + 1} path data`}
                                    placeholder="M 0.1 0.1 L 0.5 0.1 L 0.3 0.4 Z"
                                    className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-1 font-mono text-[10px] text-white"
                                  />
                                </label>
                              ) : shape.kind === "polygon" ? (
                                <div className="space-y-1 sm:col-span-3 xl:col-span-4">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] text-zinc-500">Pen points</span>
                                    <div className="flex gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const points = shape.points ?? [];
                                          if (points.length >= 24) return;
                                          const last = points[points.length - 1] ?? { x: 0.5, y: 0.5 };
                                          updateShape(index, {
                                            points: [...points, { x: Math.min(1, last.x + 0.1), y: last.y }],
                                          });
                                        }}
                                        disabled={(shape.points ?? []).length >= 24}
                                        className="rounded border border-zinc-700 px-1.5 py-0.5 text-[9px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                      >
                                        Add point
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const points = shape.points ?? [];
                                          if (points.length <= 3) return;
                                          updateShape(index, { points: points.slice(0, -1) });
                                        }}
                                        disabled={(shape.points ?? []).length <= 3}
                                        className="rounded border border-zinc-700 px-1.5 py-0.5 text-[9px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                      >
                                        Remove last
                                      </button>
                                    </div>
                                  </div>
                                  <svg
                                    viewBox="0 0 100 100"
                                    preserveAspectRatio="none"
                                    role="img"
                                    aria-label={`Shape ${index + 1} pen preview`}
                                    onPointerMove={(event) => moveShapePoint(event, index)}
                                    onPointerUp={() => setDraggingShapePoint(null)}
                                    onPointerLeave={() => setDraggingShapePoint(null)}
                                    className="h-20 w-full touch-none rounded border border-zinc-800 bg-zinc-950"
                                  >
                                    <polygon
                                      points={(shape.points ?? []).map((point) => `${point.x * 100},${point.y * 100}`).join(" ")}
                                      fill={shape.color}
                                      fillOpacity={shape.opacity}
                                      stroke="#71717a"
                                      strokeWidth="0.5"
                                    />
                                    {(shape.points ?? []).map((point, pointIndex) => (
                                      <circle
                                        key={pointIndex}
                                        cx={point.x * 100}
                                        cy={point.y * 100}
                                        r="2.5"
                                        role="button"
                                        aria-label={`Drag shape ${index + 1} point ${pointIndex + 1}`}
                                        onPointerDown={(event) => {
                                          event.preventDefault();
                                          setDraggingShapePoint({ shapeIndex: index, pointIndex });
                                        }}
                                        className="cursor-grab fill-amber-400"
                                      />
                                    ))}
                                  </svg>
                                  <div className="grid grid-cols-2 gap-1">
                                    {(shape.points ?? []).map((point, pointIndex) => (
                                      <div key={pointIndex} className="flex items-center gap-1 text-[9px] text-zinc-500">
                                        <span className="w-6">P{pointIndex + 1}</span>
                                        {(["x", "y"] as const).map((axis) => (
                                          <input
                                            key={axis}
                                            type="number"
                                            min={0}
                                            max={1}
                                            step={0.01}
                                            value={point[axis]}
                                            aria-label={`Shape ${index + 1} point ${pointIndex + 1} ${axis}`}
                                            onChange={(event) => {
                                              const points = (shape.points ?? []).map((entry, entryIndex) =>
                                                entryIndex === pointIndex
                                                  ? { ...entry, [axis]: Number(event.target.value) }
                                                  : entry
                                              );
                                              updateShape(index, { points });
                                            }}
                                            className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                                          />
                                        ))}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                (["x", "y", "width", "height"] as const).map((key) => (
                                  <label key={key} className="space-y-0.5 text-[9px] text-zinc-500">
                                    <span>{key === "width" ? "Width" : key === "height" ? "Height" : key.toUpperCase()}</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={1}
                                      step={0.01}
                                      value={shape[key]}
                                      onChange={(event) => updateShape(index, { [key]: Number(event.target.value) } as Partial<NonNullable<EditPlan["shapes"]>[number]>)}
                                      aria-label={`Shape ${index + 1} ${key}`}
                                      className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-1 text-[10px] text-white"
                                    />
                                  </label>
                                ))
                              )}
                              <label className="space-y-0.5 text-[9px] text-zinc-500">
                                <span>Opacity</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.05}
                                  value={shape.opacity}
                                  onChange={(event) => updateShape(index, { opacity: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-1 text-[10px] text-white"
                                />
                              </label>
                              <label className="space-y-0.5 text-[9px] text-zinc-500">
                                <span>Color</span>
                                <input
                                  type="color"
                                  value={shape.color}
                                  onChange={(event) => updateShape(index, { color: event.target.value })}
                                  aria-label={`Shape ${index + 1} color`}
                                  className="h-7 w-full rounded border border-zinc-700 bg-zinc-950"
                                />
                              </label>
                              <label className="space-y-0.5 text-[9px] text-zinc-500">
                                <span>Rotation</span>
                                <input
                                  type="number"
                                  min={-180}
                                  max={180}
                                  step={1}
                                  value={shape.rotation}
                                  onChange={(event) => updateShape(index, { rotation: Number(event.target.value) })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-1 text-[10px] text-white"
                                />
                              </label>
                              <label className="space-y-0.5 text-[9px] text-zinc-500">
                                <span>Start</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={shape.startSeconds}
                                  onChange={(event) => updateShape(index, {
                                    startSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-1 text-[10px] text-white"
                                />
                              </label>
                              <label className="space-y-0.5 text-[9px] text-zinc-500">
                                <span>End</span>
                                <input
                                  type="number"
                                  min={0.1}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={shape.endSeconds}
                                  onChange={(event) => updateShape(index, {
                                    endSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-1 py-1 text-[10px] text-white"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => removeShape(index)}
                                aria-label={`Remove shape ${index + 1}`}
                                className="self-end justify-self-end rounded p-1.5 text-red-300 hover:bg-zinc-800"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                        {editedPlan.overlays.length > 0 && (
                          <p className="text-xs text-zinc-500">Each text overlay has a maximum of 120 characters. Times are measured on the finished timeline.</p>
                        )}
                      </div>
                      <div className="space-y-2 rounded-lg border border-zinc-800 p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-medium text-zinc-300">Captions â€” SRT and WebVTT</h4>
                            <p className="mt-0.5 text-[10px] text-zinc-500">
                              Import cues, edit them, burn them into the next render, or download the sequence captions.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {jobDetail.visualAnalysis?.clips.some((clip) => (clip.dialogue?.length ?? 0) > 0) && (
                              <button
                                type="button"
                                onClick={addAnalyzedDialogueCaptions}
                                disabled={(editedPlan.captions?.length ?? 0) >= 200}
                                className="rounded border border-sky-800 bg-sky-950/40 px-2 py-1.5 text-xs text-sky-200 hover:bg-sky-900/50 disabled:opacity-40"
                              >
                                Add analyzed dialogue
                              </button>
                            )}
                            {jobDetail.transcript && (
                              <>
                                <button
                                  type="button"
                                  onClick={addWhisperTranscriptCaptions}
                                  disabled={(editedPlan.captions?.length ?? 0) >= 200}
                                  className="rounded border border-violet-800 bg-violet-950/40 px-2 py-1.5 text-xs text-violet-200 hover:bg-violet-900/50 disabled:opacity-40"
                                >
                                  Build captions from Whisper words
                                </button>
                                <button
                                  type="button"
                                  onClick={repairTranscriptCuts}
                                  className="rounded border border-emerald-800 bg-emerald-950/40 px-2 py-1.5 text-xs text-emerald-200 hover:bg-emerald-900/50"
                                >
                                  Repair cuts inside words
                                </button>
                              </>
                            )}
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">
                              <Upload className="h-3.5 w-3.5" /> Import file
                              <input
                                type="file"
                                accept=".srt,.vtt,text/vtt,application/x-subrip"
                                className="hidden"
                                aria-label="Import caption file"
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  if (file) void file.text().then((text) => importCaptions(text, "append"));
                                  event.target.value = "";
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => handleDownloadCaptions("srt")}
                              disabled={(editedPlan.captions?.length ?? 0) === 0}
                              className="rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                            >
                              Download SRT
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadCaptions("vtt")}
                              disabled={(editedPlan.captions?.length ?? 0) === 0}
                              className="rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                            >
                              Download VTT
                            </button>
                          </div>
                        </div>
                        {captionNotice && (
                          <p role="status" className="text-xs text-sky-200">{captionNotice}</p>
                        )}
                        <textarea
                          value={captionDraft}
                          onChange={(event) => setCaptionDraft(event.target.value)}
                          rows={3}
                          placeholder={"00:00:00,000 --> 00:00:02,500\nWedding day, first look"}
                          aria-label="Paste SRT or WebVTT cues"
                          className="w-full resize-y rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono text-[11px] text-white placeholder:text-zinc-600"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => importCaptions(captionDraft, "append")}
                            disabled={captionDraft.trim().length === 0}
                            className="rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                          >
                            Append pasted cues
                          </button>
                          <button
                            type="button"
                            onClick={() => importCaptions(captionDraft, "replace")}
                            disabled={captionDraft.trim().length === 0}
                            className="rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                          >
                            Replace cues
                          </button>
                          <span className="self-center text-[10px] text-zinc-500">
                              {editedPlan.captions?.length ?? 0}/200 cues Â· burned in at the selected position
                          </span>
                        </div>
                        <div className="grid gap-2 rounded border border-zinc-800 bg-zinc-950/50 p-2 sm:grid-cols-[100px_100px_80px_1fr_auto]">
                          <label className="space-y-1 text-[10px] text-zinc-400">
                            <span>Caption position</span>
                            <select
                              value={editedPlan.captionStyle?.position ?? "bottom"}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                captionStyle: { ...current.captionStyle, position: event.target.value as "top" | "center" | "bottom" },
                              } : current)}
                              className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-xs text-white"
                            >
                              <option value="bottom">Bottom</option><option value="center">Center</option><option value="top">Top</option>
                            </select>
                          </label>
                          <label className="space-y-1 text-[10px] text-zinc-400">
                            <span>Typeface</span>
                            <select
                              value={editedPlan.captionStyle?.fontFamily ?? "sans"}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                captionStyle: { ...current.captionStyle, fontFamily: event.target.value as "sans" | "serif" | "mono" },
                              } : current)}
                              className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-xs text-white"
                            >
                              <option value="sans">Sans</option><option value="serif">Serif</option><option value="mono">Mono</option>
                            </select>
                          </label>
                          <label className="space-y-1 text-[10px] text-zinc-400">
                            <span>Text color</span>
                            <input
                              type="color"
                              value={editedPlan.captionStyle?.color ?? "#ffffff"}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                captionStyle: { ...current.captionStyle, color: event.target.value },
                              } : current)}
                              className="h-7 w-full rounded border border-zinc-700 bg-zinc-900 p-0.5"
                            />
                          </label>
                          <label className="space-y-1 text-[10px] text-zinc-400">
                            <span>Background strength</span>
                            <input
                              type="range" min={0} max={1} step={0.05}
                              value={editedPlan.captionStyle?.backgroundOpacity ?? 0.5}
                              onChange={(event) => updatePlanDraft((current) => current ? {
                                ...current,
                                captionStyle: { ...current.captionStyle, backgroundOpacity: Number(event.target.value) },
                              } : current)}
                              className="mt-2 w-full accent-amber-500"
                            />
                          </label>
                          <div className="flex items-end gap-1">
                            <input
                              value={captionTargetLanguage}
                              onChange={(event) => setCaptionTargetLanguage(event.target.value)}
                              aria-label="Caption translation language"
                              maxLength={60}
                              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                              placeholder="Language"
                            />
                            <button type="button" onClick={() => void translateCaptions()} disabled={isTranslatingCaptions || !(editedPlan.captions?.length) || captionTargetLanguage.trim().length < 2 || !workspace?.aiProviders.TEXT} className="rounded border border-violet-800 px-2 py-1.5 text-[10px] text-violet-200 disabled:opacity-40">
                              {isTranslatingCaptions ? "Translatingâ€¦" : "Translate"}
                            </button>
                          </div>
                        </div>
                        {(editedPlan.captions ?? []).map((caption, index) => (
                          <div key={index} className="grid gap-2 sm:grid-cols-[40px_75px_75px_minmax(120px,1fr)_100px_auto]">
                            <span className="self-center text-[10px] text-zinc-500">#{index + 1}</span>
                            <input
                              type="number"
                              min={0}
                              step={1 / getFramesPerSecond(editedPlan.frameRate)}
                              value={caption.startSeconds}
                              onChange={(event) => updateCaption(index, {
                                startSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                              })}
                              aria-label={`Cue ${index + 1} start`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            />
                            <input
                              type="number"
                              min={0.1}
                              step={1 / getFramesPerSecond(editedPlan.frameRate)}
                              value={caption.endSeconds}
                              onChange={(event) => updateCaption(index, {
                                endSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                              })}
                              aria-label={`Cue ${index + 1} end`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              maxLength={200}
                              value={caption.text}
                              onChange={(event) => updateCaption(index, { text: event.target.value })}
                              aria-label={`Cue ${index + 1} text`}
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white"
                            />
                            <input
                              type="text"
                              maxLength={80}
                              value={caption.speaker ?? ""}
                              onChange={(event) => updateCaption(index, { speaker: event.target.value || undefined })}
                              aria-label={`Cue ${index + 1} speaker`}
                              placeholder="Speaker"
                              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => removeCaption(index)}
                              aria-label={`Remove cue ${index + 1}`}
                              className="rounded p-1.5 text-red-300 hover:bg-zinc-800"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-2 rounded-lg border border-zinc-800 p-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="text-xs font-medium text-zinc-300">B-roll / picture-in-picture</h4>
                            <p className="mt-0.5 text-[10px] text-zinc-500">
                              Add a source clip above the main sequence. Its source audio is not mixed into A1.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={addVideoLayer}
                            disabled={editedPlan.videoLayers.length >= 6 || !jobDetail.sourceDurations?.length}
                            className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add B-roll
                          </button>
                        </div>
                        {editedPlan.videoLayers.map((layer, index) => {
                          const sourceDuration = jobDetail.sourceDurations?.[layer.clipNumber - 1] ?? 0;
                          const layerDuration = (layer.sourceEndSeconds - layer.sourceStartSeconds) / layer.speed;
                          const maxTimelineStart = Math.max(0, getVideoEditDuration(editedPlan) - layerDuration);
                          return (
                            <div
                              key={`${index}-${layer.clipNumber}`}
                              className="grid gap-2 rounded border border-zinc-800 bg-zinc-950/50 p-2 sm:grid-cols-2 xl:grid-cols-3"
                            >
                              <label className="space-y-1 text-[10px] text-zinc-500">
                                <span>Source clip</span>
                                <select
                                  value={layer.clipNumber}
                                  onChange={(event) => {
                                    const clipNumber = Number(event.target.value);
                                    const duration = jobDetail.sourceDurations?.[clipNumber - 1] ?? 0;
                                    const frameRate = editedPlan.frameRate;
                                    const sourceEndSeconds = Math.min(
                                      snapSecondsToFrame(Math.min(3, duration), frameRate),
                                      Math.floor(duration * getFramesPerSecond(frameRate) + 1e-6) /
                                        getFramesPerSecond(frameRate)
                                    );
                                    updateVideoLayer(index, {
                                      clipNumber,
                                      sourceStartSeconds: 0,
                                      sourceEndSeconds: sourceEndSeconds >= 0.5 ? sourceEndSeconds : duration,
                                    });
                                  }}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                >
                                  {(jobDetail.sourceDurations ?? []).map((duration, clipIndex) => (
                                    <option key={clipIndex} value={clipIndex + 1}>
                                      Clip {clipIndex + 1} ({formatTime(duration)})
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="space-y-1 text-[10px] text-zinc-500">
                                <span>Source in (sec)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={sourceDuration}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={layer.sourceStartSeconds}
                                  onChange={(event) => updateVideoLayer(index, {
                                    sourceStartSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                />
                              </label>
                              <label className="space-y-1 text-[10px] text-zinc-500">
                                <span>Source out (sec)</span>
                                <input
                                  type="number"
                                  min={0.5}
                                  max={sourceDuration}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={layer.sourceEndSeconds}
                                  onChange={(event) => updateVideoLayer(index, {
                                    sourceEndSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                />
                              </label>
                              <label className="space-y-1 text-[10px] text-zinc-500">
                                <span>Timeline in (sec)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={maxTimelineStart}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={layer.timelineStartSeconds}
                                  onChange={(event) => updateVideoLayer(index, {
                                    timelineStartSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                />
                              </label>
                              <label className="space-y-1 text-[10px] text-zinc-500">
                                <span>Playback speed</span>
                                <input
                                  type="number"
                                  min={0.25}
                                  max={2}
                                  step={0.05}
                                  value={layer.speed}
                                  onChange={(event) => updateVideoLayer(index, {
                                    speed: Number(event.target.value),
                                  })}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                />
                              </label>
                              {(layer.blend ?? "normal") === "normal" ? (
                                <>
                                  <label className="space-y-1 text-[10px] text-zinc-500">
                                    <span>Frame size ({Math.round(layer.scale * 100)}%)</span>
                                    <input
                                      type="range"
                                      min={0.15}
                                      max={1}
                                      step={0.05}
                                      value={layer.scale}
                                      onChange={(event) => updateVideoLayer(index, {
                                        scale: Number(event.target.value),
                                      })}
                                      className="w-full accent-amber-500"
                                    />
                                  </label>
                                  <label className="space-y-1 text-[10px] text-zinc-500">
                                    <span>Corner position</span>
                                    <select
                                      value={layer.position}
                                      onChange={(event) => {
                                        const position = event.target.value;
                                        if (position === "top-left" || position === "top-right" ||
                                          position === "bottom-left" || position === "bottom-right") {
                                          updateVideoLayer(index, { position });
                                        }
                                      }}
                                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                    >
                                      <option value="top-left">Top left</option>
                                      <option value="top-right">Top right</option>
                                      <option value="bottom-left">Bottom left</option>
                                      <option value="bottom-right">Bottom right</option>
                                    </select>
                                  </label>
                                </>
                              ) : (
                                <p className="sm:col-span-2 rounded border border-zinc-800 bg-zinc-950/40 px-2 py-2 text-[10px] text-zinc-500">
                                  Non-normal blends render as full-frame layers. Switch to Normal to control size and corner position.
                                </p>
                              )}
                              <label className="space-y-1 text-[10px] text-zinc-500">
                                <span>Blend mode</span>
                                <select
                                  value={layer.blend ?? "normal"}
                                  onChange={(event) => {
                                    const blend = event.target.value as VideoEditBlendMode;
                                    updateVideoLayer(index, { blend });
                                  }}
                                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white"
                                >
                                  {VIDEO_BLEND_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>{option.label}</option>
                                  ))}
                                </select>
                              </label>
                              <div className="flex flex-wrap items-center gap-1 self-end sm:col-span-2 xl:col-span-3">
                                <span className="mr-1 text-[9px] uppercase tracking-wide text-zinc-600">Slip</span>
                                <button
                                  type="button"
                                  title="Slip source 0.5s earlier"
                                  aria-label={`Slip B-roll layer ${index + 1} earlier`}
                                  onClick={() => handleLayerSlip(index, -0.5)}
                                  className="rounded border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  â—€
                                </button>
                                <button
                                  type="button"
                                  title="Slip source 0.5s later"
                                  aria-label={`Slip B-roll layer ${index + 1} later`}
                                  onClick={() => handleLayerSlip(index, 0.5)}
                                  className="rounded border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  â–¶
                                </button>
                                <span className="ml-2 mr-1 text-[9px] uppercase tracking-wide text-zinc-600">Roll in</span>
                                <button
                                  type="button"
                                  aria-label={`Roll B-roll layer ${index + 1} in point earlier`}
                                  onClick={() => handleLayerRoll(index, "in", -0.5)}
                                  className="rounded border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  â—€
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Roll B-roll layer ${index + 1} in point later`}
                                  onClick={() => handleLayerRoll(index, "in", 0.5)}
                                  className="rounded border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  â–¶
                                </button>
                                <span className="ml-2 mr-1 text-[9px] uppercase tracking-wide text-zinc-600">Roll out</span>
                                <button
                                  type="button"
                                  aria-label={`Shorten B-roll layer ${index + 1} out point`}
                                  onClick={() => handleLayerRoll(index, "out", -0.5)}
                                  className="rounded border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  â—€
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Extend B-roll layer ${index + 1} out point`}
                                  onClick={() => handleLayerRoll(index, "out", 0.5)}
                                  className="rounded border border-zinc-700 px-1.5 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                                >
                                  â–¶
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => updatePlanDraft((current) => current ? {
                                  ...current,
                                  videoLayers: current.videoLayers.filter((_, layerIndex) => layerIndex !== index),
                                } : current)}
                                aria-label={`Remove B-roll layer ${index + 1}`}
                                className="self-end justify-self-end rounded p-1.5 text-red-300 hover:bg-zinc-800"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                      <AudioMixer
                        tracks={editedPlan.tracks ?? []}
                        buses={editedPlan.audioBuses ?? []}
                        getPlayheadSeconds={programPlayheadSeconds}
                        onChangeTrack={(trackId, patch) => updateTrack(trackId, patch)}
                        onChangeBus={updateBus}
                        onAddBus={addBus}
                        onRemoveBus={removeBus}
                      />
                      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
                        <h4 className="text-xs font-medium text-zinc-300">Audio output</h4>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="space-y-1 text-[10px] text-zinc-500">
                            <span>Channel layout</span>
                            <select value={(editedPlan as any).audioOutputLayout ?? "stereo"} onChange={(e) => updatePlanDraft({ ...(editedPlan as any), audioOutputLayout: e.target.value as "mono" | "stereo" | "5.1" })} className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-white">
                              <option value="mono">Mono</option>
                              <option value="stereo">Stereo</option>
                              <option value="5.1">5.1 surround</option>
                            </select>
                          </label>
                          <label className="space-y-1 text-[10px] text-zinc-500">
                            <span>Stereo width ({Number((editedPlan as any).audioSpatialWidth ?? 1).toFixed(2)})</span>
                            <input type="range" min={0} max={2} step={0.05} value={Number((editedPlan as any).audioSpatialWidth ?? 1)} onChange={(e) => updatePlanDraft({ ...(editedPlan as any), audioSpatialWidth: Number(e.target.value) })} className="w-full" />
                          </label>
                        </div>
                        <p className="text-[10px] text-zinc-500">AI can also set these via plan/commands (audioOutputLayout, audioSpatialWidth).</p>
                      </div>
                      <div className="space-y-2 rounded-lg border border-zinc-800 p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-medium text-zinc-300">Multi-track timeline (V2/A2 and above)</h4>
                            <p className="mt-0.5 text-[10px] text-zinc-500">
                              Tracks stack above the main V1/A1 sequence. Clips land at the program playhead: overwrite replaces what is underneath, insert ripples everything after it. Locked tracks ignore edits. Patch picks the track that receives new clips; Sync makes a track follow inserts on other tracks.
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => addTrack("video")}
                              disabled={(editedPlan.tracks ?? []).length >= 6}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" /> Video track
                            </button>
                            <button
                              type="button"
                              onClick={() => addTrack("audio")}
                              disabled={(editedPlan.tracks ?? []).length >= 6}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 px-2 py-1.5 text-xs text-zinc-200 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" /> Audio track
                            </button>
                          </div>
                        </div>
                        {(editedPlan.tracks ?? []).length === 0 && (
                          <p className="text-[10px] text-zinc-500">
                            No extra tracks yet. V1 and A1 keep rendering exactly as before.
                          </p>
                        )}
                        {activeJobId && jobDetail?.sourceDurations && jobDetail.sourceDurations.length > 1 && (
                          <MulticamSyncPanel
                            jobId={activeJobId}
                            clipNumbers={jobDetail.sourceDurations.map((_, index) => index + 1)}
                            onApply={(offsets) => updatePlanDraft((current) => {
                              if (!current?.tracks) return current;
                              const sourceDurations: Record<number, number> = {};
                              jobDetail.sourceDurations?.forEach((duration, index) => { sourceDurations[index + 1] = duration; });
                              return {
                                ...current,
                                tracks: current.tracks.map((track) => ({
                                  ...track,
                                  clips: applySyncOffsets(track.clips, offsets, sourceDurations),
                                })),
                              };
                            })}
                          />
                        )}
                        {(editedPlan.tracks ?? []).map((track) => (
                          <div key={track.id} className="space-y-2 rounded border border-zinc-800 bg-zinc-950/50 p-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-medium text-zinc-200">{track.name}</span>
                              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-zinc-400">
                                {track.kind}
                              </span>
                              {([
                                ["enabled", "On"],
                                ["muted", "Mute"],
                                ["solo", "Solo"],
                                ["locked", "Lock"],
                                ["syncLock", "Sync"],
                              ] as const).map(([key, label]) => (
                                <label key={key} className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                                  <input
                                    type="checkbox"
                                    checked={track[key]}
                                    onChange={(event) => setTrackFlag(track.id, key, event.target.checked)}
                                    className="accent-amber-500"
                                  />
                                  {label}
                                </label>
                              ))}
                              <label className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                                {track.kind === "audio" ? "Volume" : "Opacity"}
                                <input
                                  type="range"
                                  min={0}
                                  max={1}
                                  step={0.05}
                                  value={track.kind === "audio" ? track.volume ?? 1 : track.opacity ?? 1}
                                  onChange={(event) => {
                                    const value = Number(event.target.value);
                                    if (track.kind === "audio") setTrackFader(track.id, value);
                                    else updateTrack(track.id, { opacity: value });
                                  }}
                                  className="w-20 accent-amber-500"
                                />
                              </label>
                              <select
                                aria-label={`${track.name} source clip`}
                                value={trackSources[track.id] ?? 1}
                                onChange={(event) => setTrackSources((current) => ({
                                  ...current,
                                  [track.id]: Number(event.target.value),
                                }))}
                                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-white"
                              >
                                {(jobDetail.sourceDurations ?? []).map((duration, clipIndex) => (
                                  <option key={clipIndex} value={clipIndex + 1}>
                                    Clip {clipIndex + 1} ({formatTime(duration)})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => patchTrack(track.id)}
                                title="Source patching: this track receives the next inserted clip"
                                aria-pressed={
                                  (track.kind === "video"
                                    ? editedPlan.targeting?.videoTrackId
                                    : editedPlan.targeting?.audioTrackId) === track.id
                                }
                                className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 aria-pressed:border-amber-500 aria-pressed:text-amber-300"
                              >
                                Patch
                              </button>
                              <button
                                type="button"
                                onClick={() => addTrackClipAtPlayhead(track.id)}
                                disabled={track.locked || !jobDetail.sourceDurations?.length}
                                className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                              >
                                Add clip at playhead
                              </button>
                              <button
                                type="button"
                                title="Insert at the playhead and ripple every sync-locked track"
                                onClick={() => insertTrackClipAtPlayhead(track.id)}
                                disabled={track.locked || !jobDetail.sourceDurations?.length}
                                className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                              >
                                Insert at playhead
                              </button>
                              <button
                                type="button"
                                onClick={() => addEditAtPlayhead(track.id)}
                                disabled={track.locked}
                                className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                              >
                                Add edit
                              </button>
                              <button
                                type="button"
                                title="Multicam: cut to the selected angle from the playhead on"
                                onClick={() => cutTrackToAngleAtPlayhead(track.id, trackSources[track.id] ?? 1)}
                                disabled={track.locked || !jobDetail.sourceDurations?.length}
                                className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                              >
                                Cut to angle
                              </button>
                              <div className="flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200">
                                <span>Nest</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={nestRanges[track.id]?.start ?? 0}
                                  onChange={(event) => setNestRanges((current) => ({
                                    ...current,
                                    [track.id]: { start: Number(event.target.value), end: current[track.id]?.end ?? 0 },
                                  }))}
                                  className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                                />
                                <span>to</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                  value={nestRanges[track.id]?.end ?? 0}
                                  onChange={(event) => setNestRanges((current) => ({
                                    ...current,
                                    [track.id]: { start: current[track.id]?.start ?? 0, end: Number(event.target.value) },
                                  }))}
                                  className="w-14 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[10px] text-white"
                                />
                                <button
                                  type="button"
                                  disabled={track.locked}
                                  onClick={() => nestTrackRangeAt(track.id, nestRanges[track.id]?.start ?? 0, nestRanges[track.id]?.end ?? 0)}
                                  className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                >
                                  Nest
                                </button>
                              </div>
                              {(editedPlan.nestedSequences ?? []).filter((nest) => nest.trackId === track.id).map((nest) => (
                                <button
                                  key={nest.id}
                                  type="button"
                                  onClick={() => unnestSequence(nest.id)}
                                  className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800"
                                >
                                  Unnest {nest.name}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => removeTrack(track.id)}
                                aria-label={`Remove track ${track.name}`}
                                className="rounded p-1.5 text-red-300 hover:bg-zinc-800"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            {track.clips.length === 0 ? (
                              <p className="text-[10px] text-zinc-600">No clips on this track.</p>
                            ) : (
                              <div className="space-y-1.5">
                                {track.clips.map((clip, index) => (
                                  <div
                                    key={`${index}-${clip.clipNumber}`}
                                    className="grid gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-2 sm:grid-cols-2 xl:grid-cols-7"
                                  >
                                    <label className="space-y-0.5 text-[9px] text-zinc-500">
                                      <span>Clip {clip.clipNumber} in</span>
                                      <input
                                        type="number"
                                        min={0}
                                        step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                        value={clip.sourceStartSeconds}
                                        onChange={(event) => updateTrackClip(track.id, index, {
                                          sourceStartSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                        })}
                                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-white"
                                      />
                                    </label>
                                    <label className="space-y-0.5 text-[9px] text-zinc-500">
                                      <span>Clip {clip.clipNumber} out</span>
                                      <input
                                        type="number"
                                        min={0}
                                        step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                        value={clip.sourceEndSeconds}
                                        onChange={(event) => updateTrackClip(track.id, index, {
                                          sourceEndSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                        })}
                                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-white"
                                      />
                                    </label>
                                    <label className="space-y-0.5 text-[9px] text-zinc-500">
                                      <span>Timeline in</span>
                                      <input
                                        type="number"
                                        min={0}
                                        step={1 / getFramesPerSecond(editedPlan.frameRate)}
                                        value={clip.timelineStartSeconds}
                                        onChange={(event) => updateTrackClip(track.id, index, {
                                          timelineStartSeconds: snapSecondsToFrame(Number(event.target.value), editedPlan.frameRate),
                                        })}
                                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-white"
                                      />
                                    </label>
                                    <label className="space-y-0.5 text-[9px] text-zinc-500">
                                      <span>Speed</span>
                                      <input
                                        type="number"
                                        min={0.25}
                                        max={2}
                                        step={0.05}
                                        value={clip.speed}
                                        onChange={(event) => updateTrackClip(track.id, index, { speed: Number(event.target.value) })}
                                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-white"
                                      />
                                    </label>
                                    <label className="space-y-0.5 text-[9px] text-zinc-500">
                                      <span>Clip level</span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={2}
                                        step={0.05}
                                        value={clip.volume}
                                        onChange={(event) => updateTrackClip(track.id, index, { volume: Number(event.target.value) })}
                                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[10px] text-white"
                                      />
                                    </label>
                                    <div className="flex items-end gap-1 xl:col-span-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setTrimMonitorIndex(null);
                                          setTrimTrackClip({ trackId: track.id, clipIndex: index });
                                        }}
                                        className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800"
                                      >
                                        Trimâ€¦
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => moveTrackClipToPlayhead(track.id, index, "overwrite")}
                                        disabled={track.locked}
                                        className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                      >
                                        Overwrite @ playhead
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => moveTrackClipToPlayhead(track.id, index, "insert")}
                                        disabled={track.locked}
                                        className="rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                                      >
                                        Insert @ playhead
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => removeTrackClip(track.id, index)}
                                        aria-label={`Remove clip ${index + 1} from ${track.name}`}
                                        className="rounded p-1.5 text-red-300 hover:bg-zinc-800"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                    <details className="col-span-full rounded border border-zinc-800 bg-zinc-950/40 p-1.5">
                                      <summary className="cursor-pointer text-[10px] font-medium text-zinc-300">
                                        Speed ramp Â· output {getTrackClipDuration(clip).toFixed(2)}s from {(clip.sourceEndSeconds - clip.sourceStartSeconds).toFixed(2)}s of source
                                        {clip.speedCurve ? " Â· ramp on" : ""}
                                        {clip.freezeFrame ? ` Â· freeze ${clip.freezeFrame.durationSeconds.toFixed(1)}s` : ""}
                                      </summary>
                                      <div className="mt-2 space-y-2">
                                        <SpeedRampEditor
                                          curve={clip.speedCurve}
                                          sourceDuration={clip.sourceEndSeconds - clip.sourceStartSeconds}
                                          disabled={track.locked}
                                          onChange={(curve) => updateTrackClip(track.id, index, {
                                            speedCurve: curve,
                                            ...(curve ? { freezeFrame: undefined } : {}),
                                          })}
                                        />
                                        {track.kind === "audio" && getMinimumSpeed(clip) < KEEP_AUDIO_NATURAL_BELOW_SPEED - 1e-9 && (
                                          <label className="flex items-start gap-2 text-[10px] text-zinc-400">
                                            <input
                                              type="checkbox"
                                              checked={Boolean(clip.keepAudioNatural)}
                                              disabled={track.locked}
                                              onChange={(event) => updateTrackClip(track.id, index, {
                                                keepAudioNatural: event.currentTarget.checked || undefined,
                                              })}
                                              className="mt-0.5 accent-amber-500"
                                            />
                                            <span>
                                              Keep audio natural (audio stays at normal speed; the rest of the slowed clip is silent).
                                            </span>
                                          </label>
                                        )}
                                      </div>
                                    </details>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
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
                          <span>{formatTime(segment.startSeconds)} â€“ {formatTime(segment.endSeconds)}</span>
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
                <div id="video-exports" className="ve-panel space-y-3 rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900 to-zinc-950 p-5 shadow-xl shadow-black/20 scroll-mt-4">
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
                  <div className="space-y-2 border-t border-zinc-800 pt-3">
                    <div>
                      <h3 className="text-sm font-medium text-white">Interchange exports</h3>
                      <p className="mt-1 text-xs text-zinc-400">
                        Download the validated timeline for another NLE. EDL, FCPXML and OpenTimelineIO all carry the same cuts and frame rate.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleInterchangeExport("edl")}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Export CMX 3600 EDL
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInterchangeExport("fcpxml")}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Export FCPXML
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInterchangeExport("xmeml")}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Export FCP 7 XML
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInterchangeExport("otio")}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Export OpenTimelineIO
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInterchangeExport("scc")}
                        disabled={(editedPlan?.captions?.length ?? jobDetail.plan?.captions?.length ?? 0) === 0}
                        title="CEA-608 Scenarist closed captions for broadcast QC"
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                      >
                        Export SCC captions
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInterchangeExport("aaf")}
                        title="AAF XML sidecar for Avid/Resolve (binary AAF needs the AAF SDK)"
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Export AAF XML
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublishExport("youtube")}
                        title="Queue an approved render for publishing on YouTube"
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Publish to YouTube
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportProjectJson()}
                        title="Save this project to the server snapshot"
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Save cloud snapshot
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePullCloudSnapshot()}
                        title="Load the saved server snapshot"
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Load cloud snapshot
                      </button>
                      <button
                        type="button"
                        onClick={() => projectJsonInputRef.current?.click()}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Import project JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVoiceClone()}
                        title="Clone the approved render audio with ElevenLabs"
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Clone voice
                      </button>
                      {jobDetail.voiceCloneUrl ? (
                        <a
                          href={jobDetail.voiceCloneUrl}
                          className="rounded border border-emerald-700 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-950/40"
                        >
                          Download cloned voice
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={handleShowRenderFailures}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Render failures
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleScanWatchFolder()}
                        className="rounded border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Scan watch folder
                      </button>
                      <input
                        ref={projectJsonInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void handleImportProjectJson(file);
                          if (projectJsonInputRef.current) projectJsonInputRef.current.value = "";
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW", "APPROVED"].includes(jobDetail.status) && (
                <ExportPresetsPanel
                  jobId={jobDetail.id}
                  status={jobDetail.status}
                  plan={editedPlan ?? jobDetail.plan}
                  canManage={Boolean(workspace?.canApprove)}
                  monitorTimeSeconds={() => programVideoRef.current?.currentTime ?? 0}
                  onQueued={() => { void loadWorkspace(); }}
                />
              )}

              {["AWAITING_PLAN_REVIEW", "AWAITING_REVIEW", "APPROVED"].includes(jobDetail.status) && (
                <ProductionToolsPanel
                  editedPlan={editedPlan}
                  planVersions={planVersions}
                  onCreateVersion={(name) => void handleCreateVersion(name)}
                  onDeleteVersion={(versionId) => void handleDeleteVersion(versionId)}
                  onRestoreVersion={handleRestoreVersion}
                  onScanWatchFolder={handleScanWatchFolder}
                  renderFailures={(jobDetail.runReport as { failure?: { message: string; at: string } } | null)?.failure ? [(jobDetail.runReport as { failure: { message: string; at: string } }).failure] : []}
                  onApplyObjectRemoval={(segmentIndex, region) => void handleObjectRemovalApply(segmentIndex, region)}
                  jobId={jobDetail.id}
                  onImportedPlan={(plan) => updatePlanDraft(plan as unknown as EditPlan)}
                />
              )}

              {jobDetail?.transcript && (
                <TranscriptPanel
                  transcript={jobDetail.transcript}
                  plan={editedPlan as unknown as VideoEditPlan | null}
                  onPlanChange={(plan) => updatePlanDraft(plan as unknown as EditPlan)}
                  onSeek={(seconds) => setSourceSeekTarget(seconds)}
                />
              )}

              {["AWAITING_REVIEW", "APPROVED"].includes(jobDetail.status) && (
                <ReviewLinksPanel
                  jobId={jobDetail.id}
                  status={jobDetail.status}
                  canManage={Boolean(workspace?.canApprove)}
                  onCommentsChange={setReviewComments}
                  onUseNotes={(notes) => setRevisionPrompt(notes)}
                />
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
                  {(jobDetail.qualityReport?.editorialReview?.issues.length ?? 0) > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setRevisionPrompt(buildReviewRevisionPrompt() ?? "")}
                        className="rounded border border-sky-800 bg-sky-950/40 px-2.5 py-1.5 text-xs text-sky-200 hover:bg-sky-900/50"
                      >
                        Draft revision from AI review notes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const prompt = buildReviewRevisionPrompt();
                          if (prompt) void handleAiRevision(prompt);
                        }}
                        title="Queues a new revision from these notes. The new render still requires review before approval."
                        disabled={isAiRevising || !workspace?.aiProviders.TEXT}
                        className="inline-flex items-center gap-1.5 rounded border border-amber-700/70 bg-amber-950/40 px-2.5 py-1.5 text-xs text-amber-200 hover:bg-amber-900/50 disabled:opacity-40"
                      >
                        {isAiRevising ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        Create revision from notes
                      </button>
                    </>
                  )}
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
                      onClick={() => void handleAiRevision()}
                      disabled={isAiRevising || revisionPrompt.trim().length < 10 || !workspace?.aiProviders.TEXT}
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
        </section>
      )}

      <section
        id="video-timeline"
        aria-label="Sequence timeline"
        className={studioMode === "editor" ? panelClass("timeline", "ve-panel scroll-mt-4 rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/20") : "hidden"}
      >
        <div className="mb-2 flex items-center justify-between border-b border-zinc-700 pb-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-200">Timeline</h2>
          <span className="font-mono text-[10px] text-zinc-500">
            {jobDetail?.plan ? formatTime(getVideoEditDuration(editedPlan ?? jobDetail.plan)) : "No active sequence"}
          </span>
        </div>
        {jobDetail?.plan ? (
          <TimelineOverview
            plan={jobDetail.status === "AWAITING_PLAN_REVIEW"
              ? editedPlan ?? jobDetail.plan
              : jobDetail.plan}
            editable={jobDetail.status === "AWAITING_PLAN_REVIEW" && Boolean(editedPlan)}
            sourceDurations={jobDetail.sourceDurations ?? []}
            reviewComments={reviewComments}
            profileLabels={timelineProfileLabels}
            onReorder={reorderSegments}
            onTrim={trimSegment}
            onSplitAtPlayhead={splitSegmentAtPlayhead}
            onMoveVideoLayer={(index, timelineStartSeconds) => updateVideoLayer(index, { timelineStartSeconds })}
            onAddMarker={addTimelineMarker}
            onRenameMarker={renameTimelineMarker}
            onRemoveMarker={removeTimelineMarker}
            onSeek={(seconds) => {
              const video = programVideoRef.current;
              if (video) video.currentTime = Math.min(video.duration || seconds, seconds);
            }}
          />
        ) : (
          <div className="flex min-h-20 items-center justify-center rounded-sm border border-dashed border-zinc-700 text-xs text-zinc-500">
            Queue an edit or open a recent project to populate the timeline.
          </div>
        )}
      </section>

      <section className={studioMode === "editor" ? panelClass("recent", "ve-panel rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/20") : "hidden"}>
        <div className="mb-2 flex items-center justify-between border-b border-zinc-700 pb-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-200">Recent projects</h2>
          <span className="text-[10px] text-zinc-500">{workspace?.jobs.length ?? 0} recent</span>
        </div>
        {workspace?.jobs.length ? (
          <div className="divide-y divide-zinc-800/80">
            {workspace.jobs.map((job) => (
              <button
                key={job.id}
                type="button"
                onClick={() => handleOpenJob(job)}
                className="grid w-full gap-2 py-2 text-left transition hover:bg-zinc-900/60 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:px-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs text-zinc-200">{job.prompt}</span>
                  <span className="mt-0.5 block text-[10px] text-zinc-500">{job.galleryTitle}</span>
                </span>
                <span className="text-[10px] capitalize text-zinc-400">{statusLabel(job.status)}</span>
                <span className="text-[10px] text-zinc-500">{new Date(job.createdAt).toLocaleString()}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="py-2 text-xs text-zinc-500">No edits have been requested yet.</p>
        )}
      </section>

      {trimMonitorIndex !== null && editedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Trim and slip monitor">
          <div className="w-full max-w-3xl rounded-lg border border-zinc-700 bg-[#1d1d1d] p-4 shadow-2xl">
            {(() => {
              const segment = editedPlan.segments[trimMonitorIndex];
              const assetId = jobDetail?.sourceAssetIds?.[segment?.clipNumber ? segment.clipNumber - 1 : -1];
              const sourceDuration = jobDetail?.sourceDurations?.[segment?.clipNumber ? segment.clipNumber - 1 : -1] ?? 0;
              if (!segment) return null;
              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">Trim monitor Â· Clip {segment.clipNumber}</h2>
                    <button type="button" onClick={() => setTrimMonitorIndex(null)} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800">Close</button>
                  </div>
                  {assetId ? (
                    <video
                      controls
                      preload="metadata"
                      src={`/api/admin/video-editor/sources/${encodeURIComponent(assetId)}`}
                      onTimeUpdate={(event) => {
                        const video = event.currentTarget;
                        if (trimLooping && video.currentTime >= segment.endSeconds - 1e-3) {
                          video.currentTime = segment.startSeconds;
                        }
                        if (segment.speedCurve) {
                          const span = segment.endSeconds - segment.startSeconds;
                          const localSource = Math.max(0, Math.min(span, video.currentTime - segment.startSeconds));
                          video.playbackRate = getEffectiveSpeedAtSourceTime(segment, localSource, span);
                        } else {
                          video.playbackRate = segment.speed;
                        }
                      }}
                      className="aspect-video w-full rounded-sm border border-black bg-black"
                    />
                  ) : (
                    <div className="rounded border border-dashed border-zinc-700 p-6 text-center text-xs text-zinc-500">Source preview unavailable.</div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs text-zinc-300">
                      <span>In point (seconds)</span>
                      <input
                        type="number"
                        step={1 / getFramesPerSecond(editedPlan.frameRate)}
                        min={0}
                        max={Math.max(0, sourceDuration - getMinimumSegmentDuration(editedPlan.frameRate))}
                        value={segment.startSeconds}
                        onChange={(event) => trimSegment(trimMonitorIndex, Number(event.target.value), segment.endSeconds)}
                        className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
                      />
                    </label>
                    <label className="space-y-1 text-xs text-zinc-300">
                      <span>Out point (seconds)</span>
                      <input
                        type="number"
                        step={1 / getFramesPerSecond(editedPlan.frameRate)}
                        min={segment.startSeconds + getMinimumSegmentDuration(editedPlan.frameRate)}
                        max={sourceDuration}
                        value={segment.endSeconds}
                        onChange={(event) => trimSegment(trimMonitorIndex, segment.startSeconds, Number(event.target.value))}
                        className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                    <span>Source: {formatTimecode(0, editedPlan.frameRate)}â€“{formatTimecode(sourceDuration, editedPlan.frameRate)}</span>
                    <span>Selected: {formatTimecode(segment.startSeconds, editedPlan.frameRate)}â€“{formatTimecode(segment.endSeconds, editedPlan.frameRate)}</span>
                    <span>Duration: {(segment.endSeconds - segment.startSeconds).toFixed(2)}s</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        const video = event.currentTarget.closest("div[role=dialog]")?.querySelector("video");
                        if (!video) return;
                        if (trimLooping) {
                          setTrimLooping(false);
                          video.pause();
                          return;
                        }
                        setTrimLooping(true);
                        video.currentTime = segment.startSeconds;
                        void video.play().catch(() => setTrimLooping(false));
                      }}
                      className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                    >
                      {trimLooping ? "Stop loop" : "Play loop"}
                    </button>
                    <button type="button" onClick={() => handleSlipSegment(trimMonitorIndex, -0.5)} className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Slip source 0.5s earlier</button>
                    <button type="button" onClick={() => handleSlipSegment(trimMonitorIndex, 0.5)} className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Slip source 0.5s later</button>
                    <button type="button" onClick={() => setTrimMonitorIndex(null)} className="ml-auto rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Done</button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {trimTrackClip !== null && editedPlan && (() => {
        const track = (editedPlan.tracks ?? []).find((entry) => entry.id === trimTrackClip.trackId);
        const clip = track?.clips[trimTrackClip.clipIndex];
        if (!track || !clip) return null;
        const assetId = jobDetail?.sourceAssetIds?.[clip.clipNumber - 1];
        const sourceDuration = jobDetail?.sourceDurations?.[clip.clipNumber - 1] ?? 0;
        const frameStep = 1 / getFramesPerSecond(editedPlan.frameRate);
        const minimum = getMinimumSegmentDuration(editedPlan.frameRate);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Track clip trim monitor">
            <div className="w-full max-w-3xl rounded-lg border border-zinc-700 bg-[#1d1d1d] p-4 shadow-2xl">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Trim monitor Â· {track.name} Â· Clip {clip.clipNumber}
                  </h2>
                  <button type="button" onClick={() => setTrimTrackClip(null)} className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800">Close</button>
                </div>
                {assetId ? (
                  <video
                    controls
                    preload="metadata"
                    src={`/api/admin/video-editor/sources/${encodeURIComponent(assetId)}`}
                    onTimeUpdate={(event) => {
                      const video = event.currentTarget;
                      if (trimLooping && video.currentTime >= clip.sourceEndSeconds - 1e-3) {
                        video.currentTime = clip.sourceStartSeconds;
                      }
                    }}
                    className="aspect-video w-full rounded-sm border border-black bg-black"
                  />
                ) : (
                  <div className="rounded border border-dashed border-zinc-700 p-6 text-center text-xs text-zinc-500">Source preview unavailable.</div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs text-zinc-300">
                    <span>In point (seconds)</span>
                    <input
                      type="number"
                      step={frameStep}
                      min={0}
                      max={Math.max(0, clip.sourceEndSeconds - minimum)}
                      value={clip.sourceStartSeconds}
                      onChange={(event) => handleTrimTrackClip(track.id, trimTrackClip.clipIndex, "in", Number(event.target.value))}
                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-zinc-300">
                    <span>Out point (seconds)</span>
                    <input
                      type="number"
                      step={frameStep}
                      min={clip.sourceStartSeconds + minimum}
                      max={sourceDuration}
                      value={clip.sourceEndSeconds}
                      onChange={(event) => handleTrimTrackClip(track.id, trimTrackClip.clipIndex, "out", Number(event.target.value))}
                      className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                  <span>Timeline in: {formatTimecode(clip.timelineStartSeconds, editedPlan.frameRate)}</span>
                  <span>Selected: {formatTimecode(clip.sourceStartSeconds, editedPlan.frameRate)}â€“{formatTimecode(clip.sourceEndSeconds, editedPlan.frameRate)}</span>
                  <span>Duration: {getSegmentOutputDuration(clip).toFixed(2)}s</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={(event) => {
                      const video = event.currentTarget.closest("div[role=dialog]")?.querySelector("video");
                      if (!video) return;
                      if (trimLooping) {
                        setTrimLooping(false);
                        video.pause();
                        return;
                      }
                      setTrimLooping(true);
                      video.currentTime = clip.sourceStartSeconds;
                      void video.play().catch(() => setTrimLooping(false));
                    }}
                    className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    {trimLooping ? "Stop loop" : "Play loop"}
                  </button>
                  <button type="button" onClick={() => handleSlipTrackClip(track.id, trimTrackClip.clipIndex, -0.5)} className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Slip source 0.5s earlier</button>
                  <button type="button" onClick={() => handleSlipTrackClip(track.id, trimTrackClip.clipIndex, 0.5)} className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Slip source 0.5s later</button>
                  <button type="button" onClick={() => setTrimTrackClip(null)} className="ml-auto rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">Done</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/75 p-3 backdrop-blur-sm md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Studio settings"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSettingsOpen(false);
          }}
        >
          <div className="mx-auto w-full max-w-5xl space-y-3">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-950/90 px-4 py-2.5 shadow-xl shadow-black/30 backdrop-blur">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">
                <Settings2 className="h-4 w-4" /> Studio settings
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                autoFocus
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-zinc-300 transition hover:bg-white/5 hover:text-white"
              >
                <X className="h-3.5 w-3.5" /> Close
              </button>
            </div>
            <StudioSettingsHub
              workspace={workspace}
              stylePreset={stylePreset}
              onStylePresetChange={setStylePreset}
              cameraProfileId={cameraProfileId}
              onCameraProfileChange={setCameraProfileId}
              loudnessPreset={loudnessPreset}
              onLoudnessPresetChange={setLoudnessPreset}
              onApplyLoudnessToDraft={editedPlan ? (preset) => updatePlanDraft((current) => current ? ({ ...current, normalizeLoudness: true, audioChain: { ...(current.audioChain ?? {}), loudnessTarget: { ...LOUDNESS_PRESETS[preset] } } }) : current) : undefined}
              onApplyGradeToDraft={editedPlan ? (grade) => updatePlanDraft((current) => current ? ({ ...current, segments: current.segments.map((segment) => ({ ...segment, grade: { ...(segment.grade ?? NEUTRAL_VIDEO_EDIT_GRADE), ...grade } })) }) : current) : undefined}
              onApplyStyleToDraft={editedPlan ? (preset) => updatePlanDraft((current) => current ? applyVideoStylePreset(current, preset) : current) : undefined}
              onApplyCameraToDraft={editedPlan ? (id) => updatePlanDraft((current) => current ? ({ ...current, cameraProfileId: id || undefined }) : current) : undefined}
              onRefresh={loadWorkspace}
              hasActiveJob={Boolean(activeJobId && jobDetail)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

