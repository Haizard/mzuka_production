"use client";

import { useId, useState } from "react";
import {
  Camera,
  Check,
  Film,
  Palette,
  RotateCcw,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Type,
  Volume2,
} from "lucide-react";
import { CameraProfileManager } from "./camera-profile-manager";
import { ColorGrading } from "./color-grading";
import { AudioMixer, type MixerBus, type MixerTrack } from "./audio-mixer";
import { BrandKitPanel, type BrandKitListItem } from "./brand-kit-panel";
import { BUILT_IN_CAMERA_PROFILES, type CameraProfile } from "@/lib/camera-profiles";
import { NEUTRAL_VIDEO_EDIT_GRADE, type VideoEditGrade } from "@/lib/video-edit-plan";
import { LOUDNESS_PRESETS } from "@/lib/video-edit-dialogue";
import { VIDEO_STYLE_PRESETS, type VideoStylePresetId } from "@/lib/video-style-presets";
import { EXPORT_PRESET_LIST } from "@/lib/video-export-presets";

type SettingsTab = "looks" | "cameras" | "audio" | "brand" | "export";

const TABS: ReadonlyArray<{
  id: SettingsTab;
  label: string;
  icon: typeof Camera;
}> = [
  { id: "looks", label: "Looks", icon: Palette },
  { id: "cameras", label: "Cameras", icon: Camera },
  { id: "audio", label: "Audio", icon: Volume2 },
  { id: "brand", label: "Brand", icon: Type },
  { id: "export", label: "Export", icon: Send },
];

const LOOK_SWATCH: Record<VideoStylePresetId, string> = {
  documentary: "from-slate-200 via-sky-400 to-slate-800",
  warm_event: "from-amber-200 via-orange-400 to-rose-800",
  social_energy: "from-fuchsia-400 via-violet-500 to-sky-500",
  luxury_editorial: "from-yellow-100 via-amber-500 to-stone-800",
};

const LOUDNESS_LABELS: Record<keyof typeof LOUDNESS_PRESETS, string> = {
  social: "Social",
  web: "Web",
  broadcast: "Broadcast",
  cinema: "Cinema",
};

const LOUDNESS_COPY: Record<keyof typeof LOUDNESS_PRESETS, string> = {
  social: "Fast-moving feeds and reels",
  web: "Web players and client previews",
  broadcast: "Strict broadcast delivery",
  cinema: "Cinema and festival masters",
};

const DEFAULT_TRACKS: MixerTrack[] = [
  {
    id: "studio-a1",
    name: "A1 · Dialogue",
    kind: "audio",
    volume: 1,
    pan: 0,
    automation: "off",
    inserts: [],
    sends: [],
    output: "master",
  },
  {
    id: "studio-a2",
    name: "A2 · Music",
    kind: "audio",
    volume: 0.8,
    pan: 0,
    automation: "off",
    inserts: [],
    sends: [],
    output: "master",
  },
];

const DEFAULT_BUSES: MixerBus[] = [
  { id: "master", name: "Master", kind: "submix", faderDb: 0 },
];

type CardTone = "amber" | "sky" | "fuchsia" | "emerald" | "violet";

const CARD_TONES: Record<CardTone, string> = {
  amber: "border-amber-500/25 bg-amber-500/10 text-amber-200",
  sky: "border-sky-500/25 bg-sky-500/10 text-sky-200",
  fuchsia: "border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-200",
  emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-200",
  violet: "border-violet-500/25 bg-violet-500/10 text-violet-200",
};

function SettingsCard({
  icon: Icon,
  title,
  description,
  tone = "amber",
  action,
  children,
}: Readonly<{
  icon: typeof Camera;
  title: string;
  description?: string;
  tone?: CardTone;
  action?: React.ReactNode;
  children: React.ReactNode;
}>) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-gradient-to-b from-zinc-900/70 to-zinc-950/50 p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${CARD_TONES[tone]}`}>
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold tracking-tight text-white">{title}</h3>
            {description ? (
              <p className="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-zinc-400">{description}</p>
            ) : null}
          </div>
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

export function StudioSettingsHub({
  workspace,
  stylePreset,
  onStylePresetChange,
  cameraProfileId,
  onCameraProfileChange,
  loudnessPreset,
  onLoudnessPresetChange,
  onApplyLoudnessToDraft,
  onApplyGradeToDraft,
  onApplyStyleToDraft,
  onApplyCameraToDraft,
  onRefresh,
  hasActiveJob,
  className = "",
}: Readonly<{
  workspace: {
    cameraProfiles: CameraProfile[];
    cameraProfileStorageAvailable: boolean;
    brandKits?: BrandKitListItem[];
  } | null;
  stylePreset: VideoStylePresetId;
  onStylePresetChange: (preset: VideoStylePresetId) => void;
  cameraProfileId: string;
  onCameraProfileChange: (profileId: string) => void;
  loudnessPreset: keyof typeof LOUDNESS_PRESETS;
  onLoudnessPresetChange: (preset: keyof typeof LOUDNESS_PRESETS) => void;
  onApplyLoudnessToDraft?: (preset: keyof typeof LOUDNESS_PRESETS) => void;
  onApplyGradeToDraft?: (grade: VideoEditGrade) => void;
  onApplyStyleToDraft?: (stylePreset: VideoStylePresetId) => void;
  onApplyCameraToDraft?: (cameraProfileId: string) => void;
  onRefresh: () => Promise<void> | void;
  hasActiveJob: boolean;
  className?: string;
}>) {
  const idPrefix = useId();
  const [tab, setTab] = useState<SettingsTab>("looks");
  const storedProfiles = workspace?.cameraProfiles ?? [];
  const allProfiles = [...BUILT_IN_CAMERA_PROFILES, ...storedProfiles];
  const resolvedProfileId = allProfiles.some((profile) => profile.id === cameraProfileId)
    ? cameraProfileId
    : BUILT_IN_CAMERA_PROFILES[0]?.id ?? "";
  const selectedProfile = allProfiles.find((profile) => profile.id === resolvedProfileId);
  const [grade, setGrade] = useState<VideoEditGrade>(NEUTRAL_VIDEO_EDIT_GRADE);
  const [tracks, setTracks] = useState<MixerTrack[]>(DEFAULT_TRACKS);
  const [buses, setBuses] = useState<MixerBus[]>(DEFAULT_BUSES);
  const [brandNotice, setBrandNotice] = useState<string | null>(null);

  const applyNote = hasActiveJob
    ? "A project is open. Starter look, camera profile, and loudness defaults are saved for new edits and can be applied to the open draft from the Editor controls."
    : "No job is running. Configure looks, cameras, audio, brand and delivery now. Saved defaults are used when you create a new edit.";

  return (
    <section
      aria-label="Studio settings"
      className={`ve-panel scroll-mt-24 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-zinc-900/95 to-zinc-950 shadow-2xl shadow-black/30 ${className}`}
    >
      <div className="relative border-b border-white/[0.06] px-5 py-5 md:px-6 md:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-amber-500/10 blur-3xl"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-300/80">
                <Settings2 className="h-3.5 w-3.5" /> Studio settings
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                  hasActiveJob
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-amber-500/25 bg-amber-500/10 text-amber-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasActiveJob ? "animate-pulse bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {hasActiveJob ? "Project open" : "Worker idle · setup available"}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-white md:text-2xl">
              Configure once. Create faster.
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{applyNote}</p>
          </div>
          <div className="hidden items-center gap-2 rounded-2xl border border-white/[0.06] bg-black/30 px-3 py-2 text-[10px] text-zinc-500 md:flex">
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300/70" />
            Available even when the worker is idle
          </div>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Studio settings sections"
        className="flex flex-wrap gap-1.5 border-b border-white/[0.06] bg-black/30 px-4 py-3 md:px-6"
      >
        {TABS.map((entry) => {
          const Icon = entry.icon;
          const active = tab === entry.id;
          return (
            <button
              key={entry.id}
              id={`${idPrefix}-tab-${entry.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${idPrefix}-panel-${entry.id}`}
              onClick={() => setTab(entry.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                active
                  ? "bg-gradient-to-r from-amber-300 to-amber-500 text-black shadow-lg shadow-amber-950/30"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {entry.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${idPrefix}-panel-${tab}`}
        aria-labelledby={`${idPrefix}-tab-${tab}`}
        className="space-y-4 p-4 md:p-6"
      >
        {tab === "looks" && (
          <>
            <SettingsCard
              icon={Sparkles}
              title="Starter look"
              description="Choose the treatment you reach for most. Each look sets the colour direction, transition feel, caption style and framing for your drafts."
              tone="amber"
              action={
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[10px] font-medium text-amber-200">
                    Default · {VIDEO_STYLE_PRESETS.find((preset) => preset.id === stylePreset)?.label ?? stylePreset}
                  </span>
                  {onApplyStyleToDraft && hasActiveJob ? (
                    <button type="button" onClick={() => onApplyStyleToDraft(stylePreset)} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-100 transition hover:bg-amber-500/20">
                      <Check className="h-3.5 w-3.5" /> Apply to open draft
                    </button>
                  ) : null}
                </div>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {VIDEO_STYLE_PRESETS.map((preset) => {
                  const active = stylePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onStylePresetChange(preset.id)}
                      aria-pressed={active}
                      className={`group overflow-hidden rounded-2xl border p-2.5 text-left transition ${
                        active
                          ? "border-amber-400/70 bg-amber-400/[0.08] shadow-lg shadow-amber-950/30"
                          : "border-white/[0.07] bg-zinc-950/60 hover:-translate-y-0.5 hover:border-white/15 hover:bg-zinc-900/70"
                      }`}
                    >
                      <span
                        className={`ve-swatch-gloss relative block h-16 w-full overflow-hidden rounded-xl bg-gradient-to-br ${LOOK_SWATCH[preset.id]}`}
                      >
                        {active ? (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-amber-200 backdrop-blur">
                            <Check className="h-3 w-3" />
                          </span>
                        ) : null}
                        <span className="absolute bottom-1.5 left-2 font-mono text-[8px] uppercase tracking-[0.18em] text-white/80">
                          {preset.id.replace(/_/g, " ")}
                        </span>
                      </span>
                      <span className="mt-2.5 block text-xs font-semibold text-zinc-100">{preset.label}</span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-zinc-500">{preset.description}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">
                Apply the selected look to an open project from the Edit workspace with <span className="text-zinc-400">Apply treatment to draft</span>. Every setting stays editable afterwards.
              </p>
            </SettingsCard>

            <SettingsCard
              icon={Palette}
              title="Look lab"
              description="Preview and tune colour wheels, curves and HSL secondary. Save applies to new defaults only where supported; use Apply to draft to make this grade real on the open timeline."
              tone="violet"
              action={
                <div className="flex flex-wrap gap-2">
                  {onApplyGradeToDraft && hasActiveJob ? (
                    <button type="button" onClick={() => onApplyGradeToDraft(grade)} className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/10 px-3 py-1.5 text-[11px] text-violet-100 transition hover:bg-violet-500/20">
                      <Check className="h-3.5 w-3.5" /> Apply to open draft
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setGrade(NEUTRAL_VIDEO_EDIT_GRADE)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-[11px] text-zinc-300 transition hover:border-white/20 hover:bg-white/5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset preview
                  </button>
                </div>
              }
            >
              <ColorGrading
                grade={grade}
                onChange={(patch) => setGrade((current) => ({ ...current, ...patch }))}
              />
            </SettingsCard>
          </>
        )}

        {tab === "cameras" && (
          <>
            <SettingsCard
              icon={Camera}
              title="Default camera profile"
              description="Pick the camera profile you want ready for new drafts. Profiles correct log footage, colour, noise and camera-mic audio."
              tone="sky"
              action={
                selectedProfile ? (
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-1 text-[10px] font-medium text-sky-200">
                      {selectedProfile.name}
                    </span>
                    {onApplyCameraToDraft && hasActiveJob ? (
                      <button type="button" onClick={() => onApplyCameraToDraft(selectedProfile.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-100 transition hover:bg-sky-500/20">
                        <Check className="h-3.5 w-3.5" /> Apply to open draft
                      </button>
                    ) : null}
                  </div>
                ) : null
              }
            >
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {allProfiles.map((profile) => {
                  const active = profile.id === resolvedProfileId;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => onCameraProfileChange(profile.id)}
                      aria-pressed={active}
                      className={`rounded-xl border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-sky-400/60 bg-sky-500/10 shadow-lg shadow-sky-950/30"
                          : "border-white/[0.07] bg-zinc-950/60 hover:border-white/15 hover:bg-zinc-900/70"
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-zinc-100">{profile.name}</span>
                        {active ? <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" /> : null}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                        <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono uppercase text-sky-200/80">
                          {profile.identity.logMode}
                        </span>
                        <span>{profile.identity.bitDepth}-bit</span>
                        <span>·</span>
                        <span>{profile.identity.cameraModel}</span>
                        {!profile.isBuiltIn ? (
                          <span className="rounded bg-fuchsia-500/10 px-1.5 py-0.5 text-fuchsia-200">Studio</span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">
                Apply the default profile to an open draft from the Edit workspace with <span className="text-zinc-400">Apply camera profile to draft</span>.
              </p>
            </SettingsCard>

            <SettingsCard
              icon={SlidersHorizontal}
              title="Profile library"
              description="Create, edit or duplicate camera profiles for your studio. Built-in profiles always stay unchanged."
              tone="sky"
            >
              <CameraProfileManager
                allProfiles={allProfiles}
                storedProfiles={storedProfiles}
                selectedProfileId={resolvedProfileId}
                storageAvailable={workspace?.cameraProfileStorageAvailable ?? false}
                onSelectProfile={onCameraProfileChange}
                onProfilesChanged={onRefresh}
                onProfileDeleted={(profileId) => {
                  if (profileId === resolvedProfileId) {
                    onCameraProfileChange(BUILT_IN_CAMERA_PROFILES[0]?.id ?? "");
                  }
                }}
              />
            </SettingsCard>
          </>
        )}

        {tab === "audio" && (
          <>
            <SettingsCard
              icon={Volume2}
              title="Default delivery loudness"
              description="Saved as your studio default for new edits. New jobs use this target; apply it to the open draft to make it take effect now."
              tone="sky"
              action={onApplyLoudnessToDraft && hasActiveJob ? (
                <button type="button" onClick={() => onApplyLoudnessToDraft(loudnessPreset)} className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-100 transition hover:bg-sky-500/20">
                  <Check className="h-3.5 w-3.5" /> Apply to open draft
                </button>
              ) : null}
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {(Object.keys(LOUDNESS_PRESETS) as Array<keyof typeof LOUDNESS_PRESETS>).map((key) => {
                  const target = LOUDNESS_PRESETS[key];
                  const active = loudnessPreset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onLoudnessPresetChange(key)}
                      aria-pressed={active}
                      className={`rounded-2xl border p-3 text-left transition ${
                        active
                          ? "border-sky-400/60 bg-sky-500/10 shadow-lg shadow-sky-950/30"
                          : "border-white/[0.07] bg-zinc-950/60 hover:-translate-y-0.5 hover:border-white/15 hover:bg-zinc-900/70"
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-100">{LOUDNESS_LABELS[key]}</span>
                        {active ? <Check className="h-3.5 w-3.5 text-sky-300" /> : null}
                      </span>
                      <span className="mt-1 block font-mono text-[10px] text-amber-200/85">
                        {target.lufs} LUFS · {target.truePeakDb} dBTP
                      </span>
                      <span className="mt-1.5 block text-[10px] leading-relaxed text-zinc-500">
                        {LOUDNESS_COPY[key]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </SettingsCard>

            <SettingsCard
              icon={SlidersHorizontal}
              title="Mixer preview (not saved)"
              description="Preview channel strips, inserts, sends and buses. This layout is not saved as a studio default — use the Mixer inside an open project to make real timeline audio changes."
              tone="violet"
            >
              <AudioMixer
                tracks={tracks}
                buses={buses}
                getPlayheadSeconds={() => 0}
                onChangeTrack={(trackId, patch) =>
                  setTracks((current) =>
                    current.map((track) => (track.id === trackId ? { ...track, ...patch } : track))
                  )
                }
                onChangeBus={(busId, patch) =>
                  setBuses((current) =>
                    current.map((bus) => (bus.id === busId ? { ...bus, ...patch } : bus))
                  )
                }
                onAddBus={() =>
                  setBuses((current) => [
                    ...current,
                    {
                      id: `bus-${current.length + 1}`,
                      name: `Bus ${current.length}`,
                      kind: "submix",
                      faderDb: 0,
                    },
                  ])
                }
                onRemoveBus={(busId) =>
                  setBuses((current) => current.filter((bus) => bus.id !== busId || bus.id === "master"))
                }
              />
            </SettingsCard>
          </>
        )}

        {tab === "brand" && (
          <SettingsCard
            icon={Type}
            title="Brand kits"
            description="Create brand kits with colours, logos and fonts. They stay saved for every edit and can be applied to an open draft."
            tone="fuchsia"
          >
            <BrandKitPanel
              brandKits={workspace?.brandKits ?? []}
              durationSeconds={30}
              onRefresh={onRefresh}
              onApply={() => {
                setBrandNotice(
                  hasActiveJob
                    ? "Open the Edit workspace to apply this brand kit to the timeline."
                    : "Create or open a project, then apply this brand kit to its timeline."
                );
              }}
            />
            {brandNotice ? (
              <p
                role="status"
                className="mt-3 rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200"
              >
                {brandNotice}
              </p>
            ) : null}
          </SettingsCard>
        )}

        {tab === "export" && (
          <SettingsCard
            icon={Send}
            title="Platform export presets"
            description="Read-only reference for the delivery presets built into every project. Open a project to queue an export."
            tone="emerald"
          >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {EXPORT_PRESET_LIST.map((preset) => (
                <div
                  key={preset.id}
                  className="rounded-2xl border border-white/[0.07] bg-zinc-950/60 p-4 transition hover:border-white/15 hover:bg-zinc-900/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100">{preset.label}</span>
                    <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-200">
                      {preset.platform}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">{preset.description}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-zinc-500">
                    <div>
                      <dt className="text-zinc-600">Frame</dt>
                      <dd className="font-mono text-zinc-300">
                        {preset.width && preset.height ? `${preset.width}×${preset.height}` : "Source size"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Codec</dt>
                      <dd className="font-mono text-zinc-300">{preset.codec}</dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Loudness</dt>
                      <dd className="font-mono text-zinc-300">
                        {preset.loudnessTarget ? `${preset.loudnessTarget.lufs} LUFS` : "Edit target"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Captions</dt>
                      <dd className="text-zinc-300">
                        {preset.captionMode === "none" ? "None" : preset.captionMode}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
            <p className="mt-3 inline-flex items-center gap-1.5 text-[10px] text-zinc-500">
              <Film className="h-3.5 w-3.5 text-zinc-600" />
              Exports are queued from the Edit workspace once a project timeline is open.
            </p>
          </SettingsCard>
        )}
      </div>
    </section>
  );
}
