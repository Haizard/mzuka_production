"use client";

import {
  ArrowRight,
  Camera,
  Clapperboard,
  FolderOpen,
  Gauge,
  Layers,
  Palette,
  Play,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import { StudioSettingsHub } from "./studio-settings";
import type { BrandKitListItem } from "./brand-kit-panel";
import type { CameraProfile } from "@/lib/camera-profiles";
import type { VideoStylePresetId } from "@/lib/video-style-presets";

export interface StudioHomeJob {
  id: string;
  prompt: string;
  status: string;
  progress: number;
  galleryTitle: string;
  createdAt: string;
}

interface StudioHomeWorkspace {
  canApprove: boolean;
  whisperAvailable: boolean;
  videoGenerationAvailable: boolean;
  aiProviders: { TEXT: boolean; MINIMAX_M4: boolean; GEMINI: boolean };
  galleries: Array<{ id: string; title: string }>;
  jobs: StudioHomeJob[];
  presets: Array<{ id: string }>;
  cameraProfiles: CameraProfile[];
  cameraProfileStorageAvailable: boolean;
  brandKits?: BrandKitListItem[];
}

const STATUS_TONES: Record<string, string> = {
  QUEUED: "border-sky-500/30 bg-sky-500/10 text-sky-200",
  PROCESSING: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  PAUSED: "border-zinc-500/30 bg-zinc-500/10 text-zinc-200",
  AWAITING_UPLOAD: "border-orange-500/30 bg-orange-500/10 text-orange-200",
  AWAITING_PLAN_REVIEW: "border-violet-500/30 bg-violet-500/10 text-violet-200",
  AWAITING_REVIEW: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  APPROVED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
  FAILED: "border-red-500/30 bg-red-500/10 text-red-200",
  CANCELLED: "border-zinc-500/30 bg-zinc-500/10 text-zinc-400",
};

const DEMO_TRACKS = [
  { label: "V1", tone: "from-amber-300/85 to-amber-500/70", widths: [34, 20, 30, 16] },
  { label: "A1", tone: "from-sky-400/75 to-sky-600/55", widths: [54, 28, 18] },
  { label: "A2", tone: "from-fuchsia-400/65 to-violet-600/55", widths: [22, 42, 36] },
];

function formatStatus(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function StudioHome({
  workspace,
  stylePreset,
  onStylePresetChange,
  cameraProfileId,
  onCameraProfileChange,
  loudnessPreset,
  onLoudnessPresetChange,
  onRefresh,
  onStartEdit,
  onOpenAiTools,
  onOpenJob,
}: Readonly<{
  workspace: StudioHomeWorkspace | null;
  stylePreset: VideoStylePresetId;
  onStylePresetChange: (preset: VideoStylePresetId) => void;
  cameraProfileId: string;
  onCameraProfileChange: (profileId: string) => void;
  loudnessPreset: "social" | "web" | "broadcast" | "cinema";
  onLoudnessPresetChange: (preset: "social" | "web" | "broadcast" | "cinema") => void;
  onRefresh: () => Promise<void> | void;
  onStartEdit: () => void;
  onOpenAiTools: () => void;
  onOpenJob: (job: StudioHomeJob) => void;
}>) {
  const jobs = workspace?.jobs ?? [];
  const galleries = workspace?.galleries ?? [];
  const presets = workspace?.presets ?? [];
  const brandKits = workspace?.brandKits ?? [];
  const aiReady = Boolean(workspace?.aiProviders.TEXT);

  const scrollToSettings = () => {
    document.getElementById("studio-settings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const stats = [
    {
      label: "Recent projects",
      value: jobs.length,
      hint: jobs.length ? "Continue where you left off" : "Your first edit starts here",
      icon: FolderOpen,
      tone: "border-amber-500/25 bg-amber-500/10 text-amber-200",
    },
    {
      label: "Media galleries",
      value: galleries.length,
      hint: galleries.length ? "Source footage ready in the bin" : "Upload footage to get started",
      icon: Layers,
      tone: "border-sky-500/25 bg-sky-500/10 text-sky-200",
    },
    {
      label: "Production presets",
      value: presets.length,
      hint: "Reusable delivery profiles",
      icon: Gauge,
      tone: "border-violet-500/25 bg-violet-500/10 text-violet-200",
    },
    {
      label: "Brand kits",
      value: brandKits.length,
      hint: "Colours, logos and type",
      icon: Palette,
      tone: "border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-200",
    },
  ];

  return (
    <div className="space-y-5">
      <section className="ve-home-hero relative overflow-hidden rounded-3xl border border-white/10 p-5 md:p-8">
        <div aria-hidden="true" className="ve-hero-grid pointer-events-none absolute inset-0" />
        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-center">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200">
              <Sparkles className="h-3.5 w-3.5" /> AI post production studio
            </div>
            <h1 className="mt-4 max-w-2xl text-3xl font-semibold leading-[1.08] tracking-tight text-white md:text-[2.6rem]">
              Your edit bay, ready when you are.
              <span className="mt-1 block bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                Cut, grade and deliver in one place.
              </span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-400">
              Bring your footage, describe the story and let AI plan a first cut — or shape the timeline yourself.
              Studio settings, looks, cameras and brand kits stay open even when the worker is idle.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onStartEdit}
                className="group inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 py-2.5 text-sm font-semibold text-black shadow-lg shadow-amber-950/40 transition hover:-translate-y-0.5 hover:brightness-105"
              >
                <Plus className="h-4 w-4" /> Start a new edit
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenAiTools}
                className="inline-flex items-center gap-2 rounded-xl border border-violet-500/35 bg-violet-500/10 px-4 py-2.5 text-sm font-medium text-violet-100 transition hover:border-violet-400/60 hover:bg-violet-500/15"
              >
                <Wand2 className="h-4 w-4" /> AI tools
              </button>
              <button
                type="button"
                onClick={scrollToSettings}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
              >
                <Settings2 className="h-4 w-4" /> Studio settings
              </button>
            </div>
            <div className="mt-5 flex flex-wrap gap-2 text-[10px] text-zinc-400">
              <span className="ve-chip">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300/80" /> Source media stays private
              </span>
              <span className="ve-chip">
                <Camera className="h-3.5 w-3.5 text-sky-300/80" /> Camera profiles ready
              </span>
              <span className="ve-chip">
                <Sparkles className="h-3.5 w-3.5 text-amber-300/80" />
                {aiReady ? "Gemini planner connected" : "Manual cuts work without AI keys"}
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div aria-hidden="true" className="absolute -inset-6 rounded-[2rem] bg-amber-500/10 blur-3xl" />
            <div className="relative rounded-2xl border border-white/10 bg-zinc-950/85 p-3 shadow-2xl shadow-black/50 backdrop-blur">
              <div className="flex items-center justify-between px-1 pb-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-red-400/80" />
                  <span className="h-2 w-2 rounded-full bg-amber-300/80" />
                  <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
                </div>
                <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-zinc-500">
                  Program · 16:9
                </span>
              </div>
              <div className="ve-hero-screen relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-white/5">
                <div aria-hidden="true" className="ve-hero-grid absolute inset-0 opacity-70" />
                <div className="relative flex flex-col items-center gap-2 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/30 bg-black/40 text-amber-200 shadow-lg shadow-amber-950/40">
                    <Play className="ml-0.5 h-5 w-5" />
                  </span>
                  <span className="text-[9px] uppercase tracking-[0.25em] text-zinc-500">
                    Your story, cut with precision
                  </span>
                </div>
                <div className="absolute bottom-2 left-2 rounded-lg border border-white/10 bg-black/55 px-2 py-1 font-mono text-[9px] text-amber-200/90 backdrop-blur">
                  00:00:00:00
                </div>
                <div className="absolute bottom-2 right-2 rounded-lg border border-white/10 bg-black/55 px-2 py-1 text-[9px] font-medium text-emerald-200 backdrop-blur">
                  4K · Colour managed
                </div>
              </div>
              <div className="mt-3 space-y-1.5 rounded-xl border border-white/5 bg-black/40 p-2.5">
                {DEMO_TRACKS.map((track) => (
                  <div key={track.label} className="flex items-center gap-2">
                    <span className="w-5 font-mono text-[8px] text-zinc-500">{track.label}</span>
                    <div className="flex h-3 flex-1 items-center gap-1 overflow-hidden">
                      {track.widths.map((width, index) => (
                        <span
                          key={index}
                          className={`h-full basis-0 rounded-sm bg-gradient-to-r ${track.tone}`}
                          style={{ flexGrow: width }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
                <div className="relative h-0.5 rounded bg-white/5">
                  <span className="absolute -top-1 left-[43%] h-3 w-px bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.7)]" />
                </div>
              </div>
            </div>
            <div className="absolute -bottom-3 -left-3 hidden items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-[10px] text-zinc-300 shadow-xl backdrop-blur sm:flex">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> AI-assisted edit plans
            </div>
            <div className="absolute -right-2 -top-3 hidden items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-[10px] text-zinc-300 shadow-xl backdrop-blur sm:flex">
              <Camera className="h-3.5 w-3.5 text-sky-300" /> Studio camera profiles
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="ve-panel flex items-center gap-3 rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900/90 to-zinc-950 p-4 shadow-lg shadow-black/15 transition hover:-translate-y-0.5 hover:border-white/15"
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${stat.tone}`}>
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xl font-semibold leading-none tracking-tight text-white">{stat.value}</p>
                <p className="mt-1 truncate text-[11px] font-medium text-zinc-300">{stat.label}</p>
                <p className="mt-0.5 truncate text-[10px] text-zinc-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div id="studio-settings" className="scroll-mt-24">
        <StudioSettingsHub
          workspace={workspace}
          stylePreset={stylePreset}
          onStylePresetChange={onStylePresetChange}
          cameraProfileId={cameraProfileId}
          onCameraProfileChange={onCameraProfileChange}
          loudnessPreset={loudnessPreset}
          onLoudnessPresetChange={onLoudnessPresetChange}
          onRefresh={onRefresh}
          hasActiveJob={Boolean(jobs.some((job) => ["QUEUED", "PROCESSING", "PAUSED"].includes(job.status)))}
        />
      </div>

      <section className="ve-panel rounded-3xl border border-white/10 bg-gradient-to-b from-zinc-900/95 to-zinc-950 p-5 shadow-xl shadow-black/20 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
              Recent projects
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">Pick up where you left off</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Open a project to review its cut, continue editing or queue exports.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-[10px] text-zinc-400">
              {jobs.length} {jobs.length === 1 ? "project" : "projects"}
            </span>
            <button
              type="button"
              onClick={onStartEdit}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 transition hover:border-amber-400/60 hover:bg-amber-500/15"
            >
              <Plus className="h-3.5 w-3.5" /> New edit
            </button>
          </div>
        </div>

        {jobs.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {jobs.map((job) => {
              const tone = STATUS_TONES[job.status] ?? "border-zinc-700 bg-zinc-800/60 text-zinc-300";
              const isWorking = job.status === "QUEUED" || job.status === "PROCESSING";
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => onOpenJob(job)}
                  className="group flex w-full flex-col gap-3 rounded-2xl border border-white/[0.07] bg-zinc-950/60 p-4 text-left transition hover:-translate-y-0.5 hover:border-amber-500/35 hover:bg-zinc-900/70 hover:shadow-lg hover:shadow-black/30"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${tone}`}>
                      {formatStatus(job.status)}
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {new Date(job.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-zinc-100 group-hover:text-white">
                      {job.prompt || "Untitled edit"}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-zinc-500">{job.galleryTitle}</p>
                  </div>
                  {isWorking ? (
                    <div className="h-1 overflow-hidden rounded-full bg-white/5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500"
                        style={{ width: `${Math.max(4, Math.min(100, job.progress))}%` }}
                      />
                    </div>
                  ) : null}
                  <span className="mt-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300/85 transition group-hover:text-amber-200">
                    Open project
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 bg-black/20 px-5 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/10 text-amber-200">
              <Clapperboard className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-medium text-zinc-100">No edits yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">
                Upload footage to a gallery, choose your clips and describe the story. Your first project will appear here.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartEdit}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 py-2 text-xs font-semibold text-black shadow-lg shadow-amber-950/30 transition hover:brightness-105"
            >
              <Plus className="h-3.5 w-3.5" /> Start your first edit
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
